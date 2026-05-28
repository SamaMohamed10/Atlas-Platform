import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Play, Save, Database, History, AlertCircle, CheckCircle, Info, Trash } from 'lucide-react';
import { cn } from '../utils/cn';
import { getState, useAppStore, loadExperiments } from '../store/appStore';
import { fetchDatasets, fetchDatasetColumns, previewPreprocessing, saveOrRunPipeline, runExperiment } from '../services/api';
import type { DatasetItem, DatasetColumn, PreprocessingStepInstance } from '../services/api';
import { MODEL_CATEGORIES, type ModelCategoryConfig } from './pipeline/modelConfig';
import { PREPROCESSING_STEP_DEFS } from './pipeline/types';
import { fetchPipelines, deletePipeline } from '../services/api';
import { PreprocessingPipeline } from './pipeline/PreprocessingPipeline';
import { ModelCategoryPicker } from './pipeline/ModelCategoryPicker';
import { PreviewModal } from './pipeline/PreviewModal';
import { NameModal } from './NameModal';

// Re-export types/defs that external code may reference
export { PREPROCESSING_STEP_DEFS } from './pipeline/types';
export type { PreprocessingStepDef } from './pipeline/types';

// ─── Toast types ───────────────────────────────────────────────────────────────

type Toast = { id: string; message: string; type: 'success' | 'error' | 'warning' | 'info' };

// ─── Pipeline (main page) ──────────────────────────────────────────────────────

export function Pipeline() {
  const navigate = useNavigate();
  useAppStore();
  const { activeDatasetId, activeDatasetName } = getState();

  // Dataset state
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(activeDatasetId);
  const [columns, setColumns] = useState<DatasetColumn[]>([]);
  const [columnsLoading, setColumnsLoading] = useState(false);

  useEffect(() => {
    fetchDatasets()
      .then(ds => { setDatasets(ds); if (!selectedDatasetId && ds.length > 0) setSelectedDatasetId(ds[0].data_id); })
      .catch(() => {});
  }, []);

  useEffect(() => { if (activeDatasetId) setSelectedDatasetId(activeDatasetId); }, [activeDatasetId]);

  useEffect(() => {
    if (selectedDatasetId) {
      setColumnsLoading(true);
      fetchDatasetColumns(selectedDatasetId)
        .then(setColumns)
        .catch(() => setColumns([]))
        .finally(() => setColumnsLoading(false));
    } else {
      setColumns([]);
      setColumnsLoading(false);
    }
  }, [selectedDatasetId]);

  const displayDatasetName = datasets.find(d => d.data_id === selectedDatasetId)?.file_name ?? activeDatasetName ?? null;

  // Preprocessing steps state
  const [steps, setSteps] = useState<PreprocessingStepInstance[]>([]);
  const [stepStats, setStepStats] = useState<Record<string, { n_before: number; n_after: number; extra?: Record<string, unknown>; error?: string }>>({});

  useEffect(() => {
    if (!selectedDatasetId) { setStepStats({}); return; }
    previewPreprocessing({ data_id: selectedDatasetId, preprocessing_steps: steps })
      .then(res => {
        if (res.step_stats) {
          const map: typeof stepStats = {};
          res.step_stats.forEach(item => { if (item.id) map[item.id] = { n_before: item.n_before, n_after: item.n_after, extra: item.extra, error: item.error }; });
          setStepStats(map);
        }
      })
      .catch(() => {});
  }, [steps, selectedDatasetId]);

  // Validation
  const validationErrors = useMemo(() => {
    const errors: Record<string, string[]> = {};
    steps.forEach((step, idx) => {
      if (!step.enabled) return;
      const errs: string[] = [];
      if (['clr_ilr', 'alr_transform', 'ilr_transform'].includes(step.type)) {
        const hasZero = steps.slice(0, idx).some(s => s.enabled && ['zero_inflation', 'multiplicative_replacement'].includes(s.type));
        if (!hasZero) errs.push('Requires a preceding Zero Replacement step (Simple Pseudo-count or Multiplicative Replacement).');
      }
      if (step.type === 'multiplicative_replacement') {
        const hasDropEmpty = steps.slice(0, idx).some(s => s.enabled && s.type === 'drop_empty_samples');
        if (!hasDropEmpty) errs.push("Requires a preceding 'Drop Empty Samples' step to guarantee non-zero compositions.");
      }
      if (step.type === 'alr_transform' && !step.params.referenceCol) errs.push('Please select a reference column.');
      if (step.type === 'custom_filter') {
        if (!step.params.column) errs.push('Please select a column to filter.');
        if (step.params.value === '' || step.params.value === undefined) errs.push('Please provide a filter value.');
        else {
          const col = columns.find(c => c.name === step.params.column);
          if (col?.type === 'numeric' && isNaN(Number(step.params.value)))
            errs.push(`Filter value must be a valid number for numeric column "${step.params.column}".`);
        }
      }
      if (errs.length) errors[step.id] = errs;
    });
    return errors;
  }, [steps, columns]);

  const totalErrorsCount = Object.values(validationErrors).reduce((a, e) => a + e.length, 0);

  // Model state
  const [selectedCategoryId, setSelectedCategoryId] = useState<ModelCategoryConfig['id']>('unsupervised');
  const [paramValues, setParamValues] = useState<Record<string, number | string | boolean>>(() => {
    const d: Record<string, number | string | boolean> = {};
    MODEL_CATEGORIES.forEach(m => m.params.forEach(p => { d[p.key] = p.default; }));
    return d;
  });

  const activeCategory = MODEL_CATEGORIES.find(m => m.id === selectedCategoryId) ?? MODEL_CATEGORIES[0];

  const resolveModelType = (): string => {
    const key = { supervised: 'supervised_model', statistical: 'statistical_method', unsupervised: 'unsupervised_model', self_supervised: 'ssl_model' }[selectedCategoryId];
    return key ? String(paramValues[key] ?? activeCategory.models[0].backendKey) : activeCategory.models[0].backendKey;
  };

  const resolveHyperparams = () => {
    const hp: Record<string, unknown> = {};
    activeCategory.params.forEach(p => { if (p.type !== 'select') hp[p.key] = paramValues[p.key]; });
    hp['n_clusters'] = paramValues['n_clusters'] ?? 5;
    hp['n_components'] = paramValues['n_components'] ?? 10;
    return hp;
  };

  // Modals & toasts
  const [previewOpen, setPreviewOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'save' | 'run'>('run');
  const [pipelineNameDraft, setPipelineNameDraft] = useState('');
  const [expNameDraft, setExpNameDraft] = useState('');
  const [usedNames, setUsedNames] = useState<string[]>([]);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templates, setTemplates] = useState<import('../services/api').PipelineItem[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);
  const [templateDatasetId, setTemplateDatasetId] = useState<number | null>(null);
  const [templateExpName, setTemplateExpName] = useState<string>('');
  const [templateRunning, setTemplateRunning] = useState(false);
  const [templateIsPublic, setTemplateIsPublic] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteSelectedId, setDeleteSelectedId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalIsPublic, setModalIsPublic] = useState(false);
  const [runShouldSave, setRunShouldSave] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (message: string, type: Toast['type'] = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  const expNameError = usedNames.some(n => n.toLowerCase() === expNameDraft.trim().toLowerCase())
    ? 'Name already used in this session.' : '';

  const openSaveModal = () => {
    setModalMode('save');
    setPipelineNameDraft(displayDatasetName ? displayDatasetName.replace(/\.[^.]+$/, '') : '');
    setExpNameDraft('');
    setModalError('');
    setLocalError(null);
    setSuccessMsg(null);
    setModalOpen(true);
  };

  const openTemplates = async () => {
    setTemplatesOpen(true);
    setTemplatesLoading(true);
    try {
      const items = await fetchPipelines();
      setTemplates(items);
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to load templates', 'error');
    } finally {
      setTemplatesLoading(false);
    }
  };

  const applyTemplate = (p: import('../services/api').PipelineItem) => {
    // Build steps from operations_queue
    const makeId = () => Math.random().toString(36).substr(2, 9);
    const ops: string[] = p.operations_queue || [];
    const newSteps: any[] = [];
    ops.forEach(op => {
      const def = PREPROCESSING_STEP_DEFS.find(d => d.type === op);
      if (!def) return;
      newSteps.push({ id: makeId(), type: def.type, enabled: true, params: { ...def.defaultParams } });
    });
    if (newSteps.length) setSteps(newSteps);

    // Apply hyperparameters
    if (p.hyperparameters) {
      setParamValues(prev => ({ ...prev, ...(p.hyperparameters as Record<string, any>) }));
    }

    // Try to set model category based on model_type
    if (p.model_type) {
      let found: string | null = null;
      MODEL_CATEGORIES.forEach(cat => {
        if (cat.models.some(m => m.backendKey === p.model_type)) found = cat.id;
      });
      if (found) setSelectedCategoryId(found as any);
    }

    // Open the run modal prefilled with the pipeline name so the user can pick data and provide an experiment name
    setPipelineNameDraft(p.name ?? '');
    setExpNameDraft('');
    setModalMode('run');
    // do not save the pipeline when running a reused template
    setRunShouldSave(false);
    setModalOpen(true);
    setTemplatesOpen(false);
    addToast(`Loaded template '${p.name}'. Provide an experiment name and dataset to run (pipeline will NOT be saved).`, 'info');
  };

  const openRunModal = () => {
    setModalMode('run');
    setPipelineNameDraft(displayDatasetName ? displayDatasetName.replace(/\.[^.]+$/, '') : '');
    setExpNameDraft('');
    setModalError('');
    setLocalError(null);
    setSuccessMsg(null);
    setRunShouldSave(true);
    setModalOpen(true);
  };

  const handleAction = async () => {
    const pipelineName = pipelineNameDraft.trim();
    const experimentName = expNameDraft.trim();

    if (!pipelineName) {
      setModalError('Pipeline name is required.');
      return;
    }
    if (modalMode === 'run' && !experimentName) {
      setModalError('Experiment name is required.');
      return;
    }
    if (modalMode === 'run' && !selectedDatasetId) {
      setLocalError('Select a dataset first.');
      setModalOpen(false);
      return;
    }

    setActionBusy(true);
    setLocalError(null);
    setSuccessMsg(null);
    try {
        if (modalMode === 'run' && !runShouldSave) {
        // Run experiment without saving pipeline
        const runRes = await runExperiment({
          experiment_name: experimentName,
          data_id: selectedDatasetId ?? 0,
          preprocessing_steps: steps.filter(s => s.enabled),
          model_category: selectedCategoryId,
          model_type: resolveModelType(),
            hyperparameters: resolveHyperparams(),
            is_public: modalIsPublic,
        });
        setUsedNames(prev => [...prev, experimentName]);
        setModalOpen(false);
        setSuccessMsg(`"${runRes.experiment_name}" ${runRes.status}. Redirecting…`);
        void loadExperiments();
        setTimeout(() => navigate('/experiments'), 1600);
      } else {
        const result = await saveOrRunPipeline({
          pipeline_name: pipelineName,
          experiment_name: modalMode === 'run' ? experimentName : null,
          data_id: selectedDatasetId ?? null,
          preprocessing_steps: steps.filter(s => s.enabled).map(s => s.id),
          model_category: selectedCategoryId,
          model_type: resolveModelType(),
          hyperparameters: resolveHyperparams(),
          is_public: modalIsPublic,
        });

        if (modalMode === 'run') {
          setUsedNames(prev => [...prev, experimentName]);
        }

        setModalOpen(false);
        if (result.experiment) {
          setSuccessMsg(`"${result.experiment.experiment_name}" ${result.experiment.status}. Redirecting…`);
          void loadExperiments();
          setTimeout(() => navigate('/experiments'), 1600);
        } else {
          setSuccessMsg(`Pipeline "${result.pipeline.name}" saved.`);
        }
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <PageLayout
      title="Pipeline Builder"
      subtitle="Configure preprocessing and model training"
      actions={
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2">
            <button onClick={() => { setDeleteModalOpen(true); if (templates.length === 0) { setTemplatesLoading(true); fetchPipelines().then(items => setTemplates(items)).catch(()=>{}).finally(()=>setTemplatesLoading(false)); } }}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rose-600 text-rose-400 text-sm font-semibold hover:bg-rose-600/10">
              <Trash size={14} />
              Delete Template
            </button>
            <Button variant="outline" size="sm" icon={<Save size={13} />} onClick={openSaveModal}>Save Template</Button>
            <Button variant="outline" size="sm" icon={<Database size={13} />} onClick={openTemplates}>Reuse Template</Button>
            <Button variant="primary" size="sm" icon={<Play size={13} />} loading={actionBusy}
              onClick={() => {
                if (totalErrorsCount > 0) { addToast(`Cannot start: pipeline has ${totalErrorsCount} error(s).`, 'error'); return; }
                openRunModal();
              }}>
              {actionBusy ? 'Running…' : 'Start Experiment'}
            </Button>
          </div>
          {totalErrorsCount > 0 && (
            <button onClick={() => {
              const id = Object.keys(validationErrors)[0];
              if (id) {
                setTimeout(() => { const el = document.getElementById(`step-card-${id}`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 150);
              }
            }} className="text-[10px] text-rose-400 hover:text-rose-300 font-semibold underline flex items-center gap-1 cursor-pointer">
              <AlertCircle size={10} /> ({totalErrorsCount} errors)
            </button>
          )}
        </div>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Dataset selector */}
        <Card className="p-5">
          <div className="flex items-center gap-3 flex-wrap">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', selectedDatasetId ? 'bg-emerald-500/10' : 'bg-slate-800')}>
              <Database size={16} className={selectedDatasetId ? 'text-emerald-400' : 'text-slate-600'} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-500">Dataset</p>
              <p className="text-sm font-semibold text-slate-200 truncate">{displayDatasetName ?? 'None selected'}</p>
            </div>
            {datasets.length > 0 ? (
              <div className="flex items-center gap-2">
                <History size={13} className="text-slate-500" />
                <select value={selectedDatasetId ?? ''} onChange={e => setSelectedDatasetId(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50 cursor-pointer">
                  {datasets.map(d => (
                    <option key={d.data_id} value={d.data_id}>
                      {d.file_name ?? `Dataset #${d.data_id}`}{d.row_count ? ` (${d.row_count} samples)` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => navigate('/ingest')}>Upload Dataset</Button>
            )}
            {selectedDatasetId && <Badge variant="emerald">ID {selectedDatasetId}</Badge>}
          </div>
        </Card>

        {/* Status messages */}
        {localError && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-3 text-xs text-rose-200">
            <AlertCircle size={14} className="shrink-0" /> {localError}
          </div>
        )}
        {successMsg && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 flex items-center gap-3 text-xs text-emerald-200">
            <CheckCircle size={14} className="shrink-0" /> {successMsg}
          </div>
        )}

        {/* Preprocessing pipeline */}
        <PreprocessingPipeline
          steps={steps}
          setSteps={setSteps}
          stepStats={stepStats}
          validationErrors={validationErrors}
          columns={columns}
          columnsLoading={columnsLoading}
          selectedDatasetId={selectedDatasetId}
          onOpenPreview={() => setPreviewOpen(true)}
        />

        {/* Model category picker */}
        <ModelCategoryPicker
          selectedCategoryId={selectedCategoryId}
          setSelectedCategoryId={setSelectedCategoryId}
          paramValues={paramValues}
          setParam={(key, val) => setParamValues(prev => ({ ...prev, [key]: val }))}
        />
      </div>

      {/* Modals */}
      <NameModal
        open={modalOpen}
        title={modalMode === 'run' ? 'Name your pipeline and experiment' : 'Name your pipeline'}
        description={modalMode === 'run'
          ? `${steps.filter(s => s.enabled).length} step(s) · ${activeCategory.label} · ${resolveModelType()} · Dataset ID ${selectedDatasetId ?? '—'}`
          : `${steps.filter(s => s.enabled).length} step(s) · ${activeCategory.label} · save pipeline only`}
        pipelineName={pipelineNameDraft}
        pipelinePlaceholder="e.g., IBD preprocessing pipeline"
        experimentName={expNameDraft}
        experimentPlaceholder="e.g., IBD-CLR-KMeans-v1"
        showExperimentName={modalMode === 'run'}
        error={modalError || (!selectedDatasetId && modalMode === 'run' ? 'Please select a dataset.' : expNameError)}
        loading={actionBusy}
        datasets={datasets}
        selectedDatasetId={selectedDatasetId}
        onDatasetChange={id => setSelectedDatasetId(id)}
        isPublic={modalIsPublic}
        onIsPublicChange={v => setModalIsPublic(v)}
        onPipelineNameChange={setPipelineNameDraft}
        onExperimentNameChange={setExpNameDraft}
        onClose={() => setModalOpen(false)}
        onConfirm={handleAction}
      />
      {/* Templates picker modal */}
      {templatesOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-100">Choose a saved template</h3>
              <div>
                <Button variant="ghost" size="sm" onClick={() => setTemplatesOpen(false)}>Close</Button>
              </div>
            </div>
            {templatesLoading ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {templates.length === 0 && <p className="text-sm text-slate-500">No saved templates found.</p>}
                {templates.map(t => (
                  <div key={t.pipeline_id} className="p-3 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-200">{t.name}</div>
                        <div className="text-[11px] text-slate-500">{t.model_type ?? '—'}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => { setSelectedTemplateId(t.pipeline_id); setTemplateDatasetId(selectedDatasetId); setTemplateExpName(''); }}>Run</Button>
                        <Button variant="ghost" size="sm" onClick={() => applyTemplate(t)}>Load Into Builder</Button>
                        <Button variant="ghost" size="sm" onClick={async () => {
                          if (!confirm('Delete this template? This will also delete its experiments.')) return;
                          try {
                            await deletePipeline(t.pipeline_id);
                            setTemplates(prev => prev.filter(p => p.pipeline_id !== t.pipeline_id));
                            addToast('Template deleted.', 'success');
                          } catch (err) {
                            addToast(err instanceof Error ? err.message : 'Failed to delete template', 'error');
                          }
                        }}>Delete</Button>
                      </div>
                    </div>
                    {selectedTemplateId === t.pipeline_id && (
                      <div className="mt-2 flex flex-col md:flex-row md:items-center gap-3">
                        <div className="flex-1 flex items-center gap-3">
                          <div className="flex-1">
                            <label className="text-xs text-slate-400 mb-1 block">Dataset</label>
                            <select value={templateDatasetId ?? ''} onChange={e => setTemplateDatasetId(Number(e.target.value))}
                              className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2 text-sm text-slate-200">
                              <option value="">Select dataset…</option>
                              {datasets.map(d => (
                                <option key={d.data_id} value={d.data_id}>{d.file_name ?? `Dataset #${d.data_id}`}{d.row_count ? ` (${d.row_count} samples)` : ''}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex-1">
                            <label className="text-xs text-slate-400 mb-1 block">Experiment name</label>
                            <input value={templateExpName} onChange={e => setTemplateExpName(e.target.value)}
                              className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2 text-sm text-slate-200" placeholder="e.g., my-run-v1" />
                          </div>
                        </div>
                        <div className="flex items-center gap-4 md:ml-4">
                          <label className="flex items-center gap-2 text-xs text-slate-400">
                            <input type="checkbox" checked={templateIsPublic} onChange={e => setTemplateIsPublic(e.target.checked)} className="w-4 h-4" />
                            <span>Public</span>
                          </label>
                          <div className="flex items-center gap-2">
                            <Button variant="primary" size="sm" onClick={async () => {
                              if (!templateDatasetId || !templateExpName) { addToast('Select dataset and enter experiment name', 'error'); return; }
                              setTemplateRunning(true);
                              try {
                                const resp = await (await import('../services/api')).runExperimentOnPipeline(t.pipeline_id, { experiment_name: templateExpName, data_id: templateDatasetId, is_public: templateIsPublic });
                                setTemplatesOpen(false);
                                addToast(`Experiment '${resp.experiment_name}' started. Redirecting…`, 'success');
                                void loadExperiments();
                                setTimeout(() => navigate('/experiments'), 1200);
                              } catch (err) {
                                addToast(err instanceof Error ? err.message : 'Failed to start experiment', 'error');
                              } finally {
                                setTemplateRunning(false);
                                setSelectedTemplateId(null);
                              }
                            }} loading={templateRunning}>Run</Button>
                            <Button variant="ghost" size="sm" onClick={() => setSelectedTemplateId(null)}>Cancel</Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {/* Delete template modal */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
          <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-slate-100">Delete a saved template</h3>
              <Button variant="ghost" size="sm" onClick={() => setDeleteModalOpen(false)}>Close</Button>
            </div>
            <p className="text-sm text-slate-400 mb-3">Select a template to delete. This will remove the pipeline and its experiments.</p>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Template</label>
              <select value={deleteSelectedId ?? ''} onChange={e => setDeleteSelectedId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2 text-sm text-slate-200">
                <option value="">Select template…</option>
                {templates.map(t => (
                  <option key={t.pipeline_id} value={t.pipeline_id}>{t.name ?? `Template ${t.pipeline_id}`}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-end gap-2 mt-5">
              <Button variant="ghost" size="sm" onClick={() => setDeleteModalOpen(false)} disabled={deleteBusy}>Cancel</Button>
              <Button variant="primary" size="sm" onClick={async () => {
                if (!deleteSelectedId) return;
                if (!confirm('Are you sure you want to permanently delete this template and its experiments?')) return;
                setDeleteBusy(true);
                try {
                  await deletePipeline(deleteSelectedId);
                  setTemplates(prev => prev.filter(p => p.pipeline_id !== deleteSelectedId));
                  setDeleteModalOpen(false);
                  addToast('Template deleted.', 'success');
                } catch (err) {
                  addToast(err instanceof Error ? err.message : 'Failed to delete template', 'error');
                } finally {
                  setDeleteBusy(false);
                }
              }} loading={deleteBusy} className="bg-rose-600 hover:bg-rose-700">Delete</Button>
            </div>
          </div>
        </div>
      )}
      <PreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} dataId={selectedDatasetId} steps={steps} columns={columns} />

      {/* Toast container */}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
        {toasts.map(toast => (
          <div key={toast.id} className={cn(
            'px-4 py-3 rounded-xl border text-xs font-semibold shadow-2xl flex items-center gap-2.5 pointer-events-auto transition-all',
            toast.type === 'error' ? 'bg-rose-950/90 border-rose-500/30 text-rose-200' :
            toast.type === 'success' ? 'bg-emerald-950/90 border-emerald-500/30 text-emerald-200' :
            toast.type === 'warning' ? 'bg-amber-950/90 border-amber-500/30 text-amber-200' :
            'bg-slate-950/90 border-slate-800 text-slate-200'
          )}>
            {toast.type === 'error' && <AlertCircle size={14} className="text-rose-400 shrink-0" />}
            {toast.type === 'success' && <CheckCircle size={14} className="text-emerald-400 shrink-0" />}
            {toast.type === 'info' && <Info size={14} className="text-cyan-400 shrink-0" />}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
              className="text-slate-500 hover:text-slate-300 p-0.5 rounded cursor-pointer shrink-0">&times;</button>
          </div>
        ))}
      </div>
    </PageLayout>
  );
}
