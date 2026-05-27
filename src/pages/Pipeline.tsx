import { useMemo, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Play, Save, Database, History, AlertCircle, CheckCircle, Info } from 'lucide-react';
import { cn } from '../utils/cn';
import { getState, submitExperiment, useAppStore, loadExperiments } from '../store/appStore';
import { fetchDatasets, fetchDatasetColumns, previewPreprocessing } from '../services/api';
import type { DatasetItem, DatasetColumn, PreprocessingStepInstance } from '../services/api';
import { MODEL_CATEGORIES, type ModelCategoryConfig } from './pipeline/modelConfig';
import { PreprocessingPipeline } from './pipeline/PreprocessingPipeline';
import { ModelCategoryPicker } from './pipeline/ModelCategoryPicker';
import { PreviewModal } from './pipeline/PreviewModal';

// Re-export types/defs that external code may reference
export { PREPROCESSING_STEP_DEFS } from './pipeline/types';
export type { PreprocessingStepDef } from './pipeline/types';

// ─── Toast types ───────────────────────────────────────────────────────────────

type Toast = { id: string; message: string; type: 'success' | 'error' | 'warning' | 'info' };

// ─── NameModal ─────────────────────────────────────────────────────────────────

function NameModal({ open, title, description, value, placeholder, error, loading, onChange, onConfirm, onClose }: {
  open: boolean; title: string; description: string; value: string;
  placeholder: string; error: string; loading?: boolean;
  onChange: (v: string) => void; onConfirm: () => void; onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
          className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
        {error && <p className="text-[11px] text-rose-400 mt-2">{error}</p>}
        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={onConfirm}
            disabled={Boolean(error) || value.trim().length === 0} loading={loading}>
            Run Experiment
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Pipeline (main page) ──────────────────────────────────────────────────────

export function Pipeline() {
  const navigate = useNavigate();
  useAppStore();
  const { activeDatasetId, activeDatasetName, runningExperiment, runExperimentError } = getState();

  // Dataset state
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(activeDatasetId);
  const [columns, setColumns] = useState<DatasetColumn[]>([]);

  useEffect(() => {
    fetchDatasets()
      .then(ds => { setDatasets(ds); if (!selectedDatasetId && ds.length > 0) setSelectedDatasetId(ds[0].data_id); })
      .catch(() => {});
  }, []);

  useEffect(() => { if (activeDatasetId) setSelectedDatasetId(activeDatasetId); }, [activeDatasetId]);

  useEffect(() => {
    if (selectedDatasetId) {
      fetchDatasetColumns(selectedDatasetId).then(setColumns).catch(() => setColumns([]));
    } else {
      setColumns([]);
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
  const [expNameDraft, setExpNameDraft] = useState('');
  const [usedNames, setUsedNames] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (message: string, type: Toast['type'] = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  const expNameError = usedNames.some(n => n.toLowerCase() === expNameDraft.trim().toLowerCase())
    ? 'Name already used in this session.' : '';

  const handleRun = async () => {
    const name = expNameDraft.trim();
    if (!name || expNameError) return;
    if (!selectedDatasetId) { setLocalError('Select a dataset first.'); setModalOpen(false); return; }
    setLocalError(null); setSuccessMsg(null);
    try {
      const result = await submitExperiment({
        experiment_name: name,
        data_id: selectedDatasetId,
        preprocessing_steps: steps.filter(s => s.enabled).map(s => ({ id: s.id, enabled: s.enabled, type: s.type, params: s.params })),
        model_category: selectedCategoryId,
        model_type: resolveModelType(),
        hyperparameters: resolveHyperparams(),
      });
      setUsedNames(prev => [...prev, name]);
      setModalOpen(false);
      setSuccessMsg(`"${result.experiment_name}" ${result.status}. Redirecting…`);
      void loadExperiments();
      setTimeout(() => navigate('/experiments'), 1600);
    } catch (err) {
      setModalOpen(false);
      setLocalError(err instanceof Error ? err.message : 'Experiment failed.');
    }
  };

  return (
    <PageLayout
      title="Pipeline Builder"
      subtitle="Configure preprocessing and model training"
      actions={
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" icon={<Save size={13} />}>Save Template</Button>
            <Button variant="primary" size="sm" icon={<Play size={13} />} loading={runningExperiment}
              onClick={() => {
                if (totalErrorsCount > 0) { addToast(`Cannot start: pipeline has ${totalErrorsCount} error(s).`, 'error'); return; }
                setExpNameDraft(''); setLocalError(null); setSuccessMsg(null); setModalOpen(true);
              }}>
              {runningExperiment ? 'Running…' : 'Start Experiment'}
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
        {(localError || runExperimentError) && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-3 text-xs text-rose-200">
            <AlertCircle size={14} className="shrink-0" /> {localError ?? runExperimentError}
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
        title="Name this Experiment"
        description={`${steps.filter(s => s.enabled).length} step(s) · ${activeCategory.label} · ${resolveModelType()} · Dataset ID ${selectedDatasetId ?? '—'}`}
        value={expNameDraft}
        placeholder="e.g., IBD-CLR-KMeans-v1"
        error={!selectedDatasetId ? 'Please select a dataset.' : expNameError}
        loading={runningExperiment}
        onChange={setExpNameDraft}
        onClose={() => setModalOpen(false)}
        onConfirm={handleRun}
      />
      <PreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} dataId={selectedDatasetId} steps={steps} />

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
