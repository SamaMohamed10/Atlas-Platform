import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';
import { Slider } from '../components/ui/Slider';
import {
  Sliders, ChevronDown, ChevronUp, Play, Save,
  TreePine, Layers, Zap, GitBranch, SlidersHorizontal, FlaskConical,
  ArrowUp, ArrowDown, BrainCircuit, Database, AlertCircle, CheckCircle,
  History,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { getState, submitExperiment, useAppStore, loadExperiments } from '../store/appStore';
import { fetchDatasets } from '../services/api';
import type { DatasetItem } from '../services/api';
import { useEffect } from 'react';

// ─── Pipeline steps ───────────────────────────────────────────────────────────

type StepId = 'clr_ilr' | 'zero_inflation' | 'batch_correction' | 'rarefaction' | 'prevalence' | 'phylogenetic_ilr';

type PipelineStepConfig = {
  id: StepId;
  label: string;
  icon: typeof Sliders;
  color: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
  description: string;
  detail: string;
};

const pipelineSteps: PipelineStepConfig[] = [
  { id: 'clr_ilr', label: 'CLR / ILR Transformation', icon: Zap, color: 'cyan',
    description: 'Converts relative abundances into log-ratio coordinates.',
    detail: 'Centered Log-Ratio (CLR) addresses the compositional nature of microbiome data, removing the constant-sum constraint and enabling standard multivariate statistics.' },
  { id: 'zero_inflation', label: 'Zero-Inflation Smoothing', icon: Layers, color: 'blue',
    description: 'Separates genuine absence from missed detections.',
    detail: 'Applies pseudo-count smoothing (ε = 1e-6) to distinguish structural zeros from sampling zeros before log-ratio transforms.' },
  { id: 'batch_correction', label: 'Batch Correction', icon: GitBranch, color: 'violet',
    description: 'Removes lab-handling artefacts while preserving biology.',
    detail: 'Median-centering removes technical batch effects. For full ConQuR-style correction, provide a batch covariate column.' },
  { id: 'rarefaction', label: 'Rarefaction Depth Filter', icon: SlidersHorizontal, color: 'emerald',
    description: 'Removes low-depth samples below a read-count threshold.',
    detail: 'Samples with fewer reads than the minimum threshold are dropped to equalise sequencing effort across samples.' },
  { id: 'prevalence', label: 'Prevalence Filter', icon: FlaskConical, color: 'amber',
    description: 'Drops taxa present in fewer than N% of samples.',
    detail: 'Low-prevalence taxa contribute mainly noise. Removing them reduces dimensionality and improves model stability.' },
  { id: 'phylogenetic_ilr', label: 'Phylogenetic ILR Basis', icon: TreePine, color: 'rose',
    description: 'Encodes evolutionary relationships into the feature space.',
    detail: 'Uses the phylogenetic tree topology to construct an ILR basis aligned with evolutionary structure, capturing clade-level signals.' },
];

const colorMap = {
  cyan:    { border: 'border-cyan-500/30',    bg: 'bg-cyan-500/10',    text: 'text-cyan-400',    badge: 'cyan'    as const },
  blue:    { border: 'border-blue-500/30',    bg: 'bg-blue-500/10',    text: 'text-blue-400',    badge: 'blue'    as const },
  violet:  { border: 'border-violet-500/30',  bg: 'bg-violet-500/10',  text: 'text-violet-400',  badge: 'violet'  as const },
  emerald: { border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
  amber:   { border: 'border-amber-500/30',   bg: 'bg-amber-500/10',   text: 'text-amber-400',   badge: 'amber'   as const },
  rose:    { border: 'border-rose-500/30',    bg: 'bg-rose-500/10',    text: 'text-rose-400',    badge: 'rose'    as const },
};

// ─── Model definitions ────────────────────────────────────────────────────────
// label       = what user SEES in UI
// backendKey  = what is sent to the backend API
// description = shown in select dropdown tooltip

type ModelOption = { label: string; backendKey: string; description: string };
type ParamDef    = {
  key: string; label: string; type: 'slider' | 'select' | 'toggle';
  min?: number; max?: number; step?: number; unit?: string;
  options?: ModelOption[];
  default: number | string | boolean;
};
type ModelCategoryConfig = {
  id: 'supervised' | 'statistical' | 'unsupervised' | 'self_supervised';
  label: string; description: string; color: 'cyan' | 'blue' | 'violet' | 'emerald';
  models: ModelOption[];
  params: ParamDef[];
};

const MODEL_CATEGORIES: ModelCategoryConfig[] = [
  {
    id: 'supervised', label: 'Supervised', color: 'cyan',
    description: 'Predict clinical/phenotype labels using labelled samples.',
    models: [
      { label: 'Random Forest',       backendKey: 'random_forest',       description: 'Ensemble of decision trees; robust, handles high-dim data well.' },
      { label: 'Logistic Regression', backendKey: 'logistic_regression', description: 'Linear classifier; interpretable coefficients per taxon.' },
      { label: 'SVM (RBF kernel)',    backendKey: 'svm',                 description: 'Maximum-margin classifier; effective in high dimensions.' },
      { label: 'Neural Network (MLP)',backendKey: 'neural_network',      description: 'Multi-layer perceptron; captures non-linear taxon interactions.' },
    ],
    params: [
      { key: 'supervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'Random Forest',        backendKey: 'random_forest',       description: '' },
          { label: 'Logistic Regression',  backendKey: 'logistic_regression', description: '' },
          { label: 'SVM (RBF kernel)',     backendKey: 'svm',                 description: '' },
          { label: 'Neural Network (MLP)', backendKey: 'neural_network',      description: '' },
        ],
        default: 'random_forest' },
      { key: 'n_estimators',    label: 'Trees (Random Forest)', type: 'slider', min: 50,  max: 500, step: 50, default: 200 },
      { key: 'c_regularization',label: 'Regularization C',      type: 'slider', min: 1,   max: 50,  step: 1,  default: 10 },
      { key: 'class_weight',    label: 'Balance class weights',  type: 'toggle', default: true },
    ],
  },
  {
    id: 'unsupervised', label: 'Unsupervised', color: 'blue',
    description: 'Discover sample clusters and patterns without labels.',
    models: [
      { label: 'K-Means',       backendKey: 'kmeans',       description: 'Partitions samples into k clusters by centroid distance.' },
      { label: 'DBSCAN',        backendKey: 'dbscan',       description: 'Density-based clustering; finds arbitrary shapes and outliers.' },
      { label: 'Hierarchical',  backendKey: 'hierarchical', description: 'Agglomerative clustering; produces interpretable dendrograms.' },
      { label: 'PCA',           backendKey: 'pca',          description: 'Linear reduction; identifies major axes of microbiome variance.' },
      { label: 'UMAP',          backendKey: 'umap',         description: 'Non-linear embedding; preserves local neighbourhood structure.' },
      { label: 'Autoencoder',   backendKey: 'autoencoder',  description: 'Deep bottleneck; learns compressed latent representations.' },
    ],
    params: [
      { key: 'unsupervised_model', label: 'Algorithm', type: 'select',
        options: [
          { label: 'K-Means',      backendKey: 'kmeans',       description: '' },
          { label: 'DBSCAN',       backendKey: 'dbscan',       description: '' },
          { label: 'Hierarchical', backendKey: 'hierarchical', description: '' },
          { label: 'PCA',          backendKey: 'pca',          description: '' },
          { label: 'UMAP',         backendKey: 'umap',         description: '' },
          { label: 'Autoencoder',  backendKey: 'autoencoder',  description: '' },
        ],
        default: 'kmeans' },
      { key: 'n_clusters', label: 'Number of clusters (k)', type: 'slider', min: 2, max: 15, step: 1, default: 5 },
      { key: 'n_components', label: 'PCA / embedding components', type: 'slider', min: 2, max: 20, step: 1, default: 10 },
    ],
  },
  {
    id: 'statistical', label: 'Statistical', color: 'violet',
    description: 'Differential abundance and diversity significance testing.',
    models: [
      { label: 'ANCOM-BC2',      backendKey: 'ancom_bc2',       description: 'Differential abundance with bias correction; controls FDR.' },
      { label: 'Alpha Diversity', backendKey: 'alpha_diversity', description: 'Per-sample Shannon entropy and richness metrics.' },
      { label: 'Beta Diversity',  backendKey: 'beta_diversity',  description: 'Between-sample Bray-Curtis dissimilarity matrix.' },
      { label: 'SPIEC-EASI',     backendKey: 'spiec_easi',      description: 'Sparse co-occurrence network via regularised precision matrix.' },
    ],
    params: [
      { key: 'statistical_method', label: 'Analysis Type', type: 'select',
        options: [
          { label: 'ANCOM-BC2',       backendKey: 'ancom_bc2',       description: '' },
          { label: 'Alpha Diversity',  backendKey: 'alpha_diversity', description: '' },
          { label: 'Beta Diversity',   backendKey: 'beta_diversity',  description: '' },
          { label: 'SPIEC-EASI',       backendKey: 'spiec_easi',      description: '' },
        ],
        default: 'ancom_bc2' },
      { key: 'alpha_level', label: 'Significance level α', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5 },
    ],
  },
  {
    id: 'self_supervised', label: 'Self-Supervised', color: 'emerald',
    description: 'Learn representations from unlabelled data via contrastive learning.',
    models: [
      { label: 'SimCLR',  backendKey: 'simclr', description: 'Contrastive learning via augmentation pairs; adapts visual SSL to microbiome OTU tables.' },
      { label: 'BYOL',    backendKey: 'byol',   description: 'Bootstrap your own latent; no negative pairs needed.' },
      { label: 'MAE',     backendKey: 'mae',    description: 'Masked autoencoder; reconstructs randomly masked OTU features.' },
      { label: 'TS2Vec',  backendKey: 'ts2vec', description: 'Hierarchical contrastive learning; captures long-term temporal dependencies without labels.' },
      { label: 'CPC',     backendKey: 'cpc',    description: 'Contrastive predictive coding; predicts future latent states from past context.' },
      { label: 'TS-TCC',  backendKey: 'tstcc',  description: 'Temporal & Contextual Contrasting; learns robust, separable features via strong/weak augmentation.' },
      { label: 'CDCC',    backendKey: 'cdcc',   description: 'Cross-Domain Contrastive Coding; integrates time + frequency domains for noise-robust representations.' },
    ],
    params: [
      { key: 'ssl_model', label: 'Architecture', type: 'select',
        options: [
          { label: 'SimCLR', backendKey: 'simclr', description: 'Adapts visual contrastive learning to microbiome data. Simple implementation; generic augmentations are less effective for sequential data.' },
          { label: 'BYOL',   backendKey: 'byol',   description: 'Bootstrap Your Own Latent — no negative pairs. Works well on small cohorts.' },
          { label: 'MAE',    backendKey: 'mae',    description: 'Masked Autoencoder — BERT-style reconstruction of masked OTU features.' },
          { label: 'TS2Vec', backendKey: 'ts2vec', description: 'Hierarchical contrastive learning — superior to visual augmentations for sequential microbiome data (2022).' },
          { label: 'CPC',    backendKey: 'cpc',    description: 'Contrastive Predictive Coding — predicts future latent states; designed for longitudinal data.' },
          { label: 'TS-TCC', backendKey: 'tstcc',  description: 'Temporal & Contextual Contrasting — learns robust, separable features via dual strong/weak augmentation branches (2021).' },
          { label: 'CDCC',   backendKey: 'cdcc',   description: 'Cross-Domain Contrastive Coding — leverages frequency-domain information for noise-robust biological time-series (2024).' },
        ],
        default: 'simclr' },
      { key: 'pretrain_epochs', label: 'Pretrain Epochs',  type: 'slider', min: 10, max: 200, step: 10, default: 50 },
      { key: 'latent_dim',      label: 'Latent Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64 },
      { key: 'temperature',     label: 'Contrastive Temperature (×100)', type: 'slider', min: 5, max: 100, step: 5, default: 50 },
    ],
  },
];

const modelColorMap = {
  cyan:    { border: 'border-cyan-500/30',    bg: 'bg-cyan-500/10',    text: 'text-cyan-400',    badge: 'cyan'    as const },
  blue:    { border: 'border-blue-500/30',    bg: 'bg-blue-500/10',    text: 'text-blue-400',    badge: 'blue'    as const },
  violet:  { border: 'border-violet-500/30',  bg: 'bg-violet-500/10',  text: 'text-violet-400',  badge: 'violet'  as const },
  emerald: { border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
};

// ─── Name modal ────────────────────────────────────────────────────────────────

function NameModal({
  open, title, description, value, placeholder, error, loading,
  onChange, onConfirm, onClose,
}: {
  open: boolean; title: string; description: string; value: string;
  placeholder: string; error: string; loading?: boolean;
  onChange: (v: string) => void; onConfirm: () => void; onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0d1220] p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <input
          value={value} onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60"
        />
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

// ─── Main component ────────────────────────────────────────────────────────────

export function Pipeline() {
  const navigate = useNavigate();
  useAppStore();
  const { activeDatasetId, activeDatasetName, runningExperiment, runExperimentError } = getState();

  // Dataset selector (re-use old datasets)
  const [datasets, setDatasets]     = useState<DatasetItem[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState<number | null>(activeDatasetId);
  const [loadingDatasets, setLoadingDatasets]     = useState(false);

  useEffect(() => {
    setLoadingDatasets(true);
    fetchDatasets()
      .then(ds => { setDatasets(ds); if (!selectedDatasetId && ds.length > 0) setSelectedDatasetId(ds[0].data_id); })
      .catch(() => {})
      .finally(() => setLoadingDatasets(false));
  }, []);

  useEffect(() => { if (activeDatasetId) setSelectedDatasetId(activeDatasetId); }, [activeDatasetId]);

  const selectedDataset = datasets.find(d => d.data_id === selectedDatasetId) ?? null;
  const displayDatasetName = selectedDataset?.file_name ?? activeDatasetName ?? null;

  // Preprocessing state
  const [enabled, setEnabled] = useState<Record<StepId, boolean>>({
    clr_ilr: false,
    zero_inflation: false,
    batch_correction: false,
    rarefaction: false,
    prevalence: false,
    phylogenetic_ilr: false,
  });
  const [stepOrder, setStepOrder] = useState<StepId[]>(pipelineSteps.map(s => s.id));
  const [expanded, setExpanded]   = useState<StepId | null>('clr_ilr');
  const [rarefactionDepth, setRarefactionDepth] = useState(10000);
  const [minPrevalence, setMinPrevalence]       = useState(10);

  // Model state
  const [selectedCategoryId, setSelectedCategoryId] = useState<ModelCategoryConfig['id']>('unsupervised');
  // paramValues stores backendKey for select params
  const [paramValues, setParamValues] = useState<Record<string, number | string | boolean>>(() => {
    const d: Record<string, number | string | boolean> = {};
    MODEL_CATEGORIES.forEach(m => m.params.forEach(p => { d[p.key] = p.default; }));
    return d;
  });

  // Experiment modal
  const [modalOpen, setModalOpen]       = useState(false);
  const [expNameDraft, setExpNameDraft] = useState('');
  const [usedNames, setUsedNames]       = useState<string[]>([]);
  const [successMsg, setSuccessMsg]     = useState<string | null>(null);
  const [localError, setLocalError]     = useState<string | null>(null);

  const orderedSteps = useMemo(
    () => stepOrder.map(id => pipelineSteps.find(s => s.id === id)).filter(Boolean) as PipelineStepConfig[],
    [stepOrder]
  );
  const activeCount    = Object.values(enabled).filter(Boolean).length;
  const activeCategory = MODEL_CATEGORIES.find(m => m.id === selectedCategoryId) ?? MODEL_CATEGORIES[0];
  const mc             = modelColorMap[activeCategory.color];

  const setParam = (key: string, value: number | string | boolean) =>
    setParamValues(prev => ({ ...prev, [key]: value }));

  const moveStep = (id: StepId, dir: 'up' | 'down') => {
    setStepOrder(order => {
      const idx = order.indexOf(id);
      const nxt = dir === 'up' ? idx - 1 : idx + 1;
      if (nxt < 0 || nxt >= order.length) return order;
      const u = [...order]; [u[idx], u[nxt]] = [u[nxt], u[idx]]; return u;
    });
  };

  // Resolve the backendKey for the selected algorithm
  const resolveModelType = (): string => {
    const selectorKey: Record<string, string> = {
      supervised:      'supervised_model',
      statistical:     'statistical_method',
      unsupervised:    'unsupervised_model',
      self_supervised: 'ssl_model',
    };
    const key = selectorKey[selectedCategoryId];
    return key ? String(paramValues[key] ?? activeCategory.models[0].backendKey) : activeCategory.models[0].backendKey;
  };

  const resolveHyperparams = (): Record<string, unknown> => {
    const hp: Record<string, unknown> = {};
    activeCategory.params.forEach(p => {
      // Always pass non-selector params; selector params are already resolved as model_type
      if (p.type !== 'select') hp[p.key] = paramValues[p.key];
    });
    hp['minReadCount']   = rarefactionDepth;
    hp['minPrevalence']  = minPrevalence;
    hp['n_clusters']     = paramValues['n_clusters'] ?? 5;
    hp['n_components']   = paramValues['n_components'] ?? 10;
    return hp;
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
        preprocessing_steps: orderedSteps.filter(s => enabled[s.id]).map(s => s.id),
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
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" icon={<Save size={13} />}>Save Template</Button>
          <Button variant="primary" size="sm" icon={<Play size={13} />}
            loading={runningExperiment}
            onClick={() => { setExpNameDraft(''); setLocalError(null); setSuccessMsg(null); setModalOpen(true); }}>
            {runningExperiment ? 'Running…' : 'Start Experiment'}
          </Button>
        </div>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">

        {/* ── Dataset selector ──────────────────────────────────────────── */}
        <Card className="p-5">
          <div className="flex items-center gap-3 flex-wrap">
            <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
              selectedDatasetId ? 'bg-emerald-500/10' : 'bg-slate-800')}>
              <Database size={16} className={selectedDatasetId ? 'text-emerald-400' : 'text-slate-600'} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-500">Dataset</p>
              <p className="text-sm font-semibold text-slate-200 truncate">{displayDatasetName ?? 'None selected'}</p>
            </div>

            {datasets.length > 0 ? (
              <div className="flex items-center gap-2">
                <History size={13} className="text-slate-500" />
                <select
                  value={selectedDatasetId ?? ''}
                  onChange={e => setSelectedDatasetId(Number(e.target.value))}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50"
                >
                  {datasets.map(d => (
                    <option key={d.data_id} value={d.data_id}>
                      {d.file_name ?? `Dataset #${d.data_id}`}
                      {d.row_count ? ` (${d.row_count} samples)` : ''}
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

        {/* ── Status messages ───────────────────────────────────────────── */}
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

        {/* ── Preprocessing steps ───────────────────────────────────────── */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Preprocessing Steps</h3>
            <Badge variant="muted">{activeCount} / {pipelineSteps.length} active</Badge>
          </div>
          <div className="space-y-2.5">
            {orderedSteps.map((step, idx) => {
              const c = colorMap[step.color];
              const isOn = enabled[step.id];
              const isExp = expanded === step.id;
              return (
                <Card key={step.id} className={cn('overflow-hidden transition-all', isOn ? c.border : 'border-slate-800/50 opacity-70')}>
                  <div className="flex items-center gap-3 px-4 py-3.5">
                    <div className="flex flex-col gap-0.5 shrink-0">
                      <button onClick={() => moveStep(step.id, 'up')} disabled={idx === 0}
                        className="p-0.5 text-slate-700 hover:text-slate-400 disabled:opacity-20"><ArrowUp size={11} /></button>
                      <button onClick={() => moveStep(step.id, 'down')} disabled={idx === orderedSteps.length - 1}
                        className="p-0.5 text-slate-700 hover:text-slate-400 disabled:opacity-20"><ArrowDown size={11} /></button>
                    </div>
                    <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', isOn ? c.bg : 'bg-slate-900')}>
                      <step.icon size={15} className={isOn ? c.text : 'text-slate-600'} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={cn('text-sm font-semibold', isOn ? 'text-slate-200' : 'text-slate-600')}>{step.label}</p>
                      <p className="text-[11px] text-slate-600 truncate">{step.description}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <Toggle checked={isOn} onChange={val => setEnabled(e => ({ ...e, [step.id]: val }))} color="cyan" />
                      <button onClick={() => setExpanded(isExp ? null : step.id)} className="text-slate-600 hover:text-slate-400">
                        {isExp ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>
                  </div>
                  {isExp && (
                    <div className="border-t border-slate-800/60 px-5 py-4 space-y-4 bg-slate-900/30">
                      <p className="text-xs text-slate-500 leading-relaxed">{step.detail}</p>
                      {step.id === 'rarefaction' && (
                        <Slider label="Minimum Read Count" min={1000} max={50000} step={1000}
                          value={rarefactionDepth} onChange={setRarefactionDepth} color="cyan" />
                      )}
                      {step.id === 'prevalence' && (
                        <Slider label="Minimum Prevalence (%)" min={1} max={50} step={1}
                          value={minPrevalence} onChange={setMinPrevalence} unit="%" color="blue" />
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>

        {/* ── Model category picker ─────────────────────────────────────── */}
        <div>
          <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Model Category</h3>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {MODEL_CATEGORIES.map(cat => {
              const c = modelColorMap[cat.color];
              const isSelected = selectedCategoryId === cat.id;
              return (
                <button key={cat.id} onClick={() => setSelectedCategoryId(cat.id)}
                  className={cn(
                    'text-left p-4 rounded-2xl border transition-all duration-200 hover:scale-[1.01]',
                    isSelected ? `${c.border} ${c.bg} ring-1 ring-inset ring-white/5` : 'border-[#1e2d45] bg-[#111827]/80 hover:border-slate-700'
                  )}>
                  <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center mb-3', isSelected ? c.bg : 'bg-slate-900')}>
                    <BrainCircuit size={18} className={isSelected ? c.text : 'text-slate-600'} />
                  </div>
                  <p className={cn('text-sm font-semibold mb-1', isSelected ? 'text-slate-100' : 'text-slate-500')}>{cat.label}</p>
                  <p className="text-[10px] text-slate-600 leading-relaxed line-clamp-2">{cat.description}</p>
                  <div className="flex flex-wrap gap-1 mt-3">
                    {cat.models.slice(0, 3).map(m => (
                      <Badge key={m.backendKey} variant={c.badge} className="text-[9px]">{m.label}</Badge>
                    ))}
                    {cat.models.length > 3 && <Badge variant="muted" className="text-[9px]">+{cat.models.length - 3}</Badge>}
                  </div>
                </button>
              );
            })}
          </div>

          {/* ── Hyperparameters ────────────────────────────────────────── */}
          <Card className="mt-4">
            <div className="flex items-center gap-2 px-5 py-4 border-b border-[#1e2d45]">
              <Sliders size={15} className="text-slate-500" />
              <p className="text-sm font-semibold text-slate-200">Configure — {activeCategory.label}</p>
            </div>
            <div className="p-5 space-y-5">
              {activeCategory.params.map(param => {
                if (param.type === 'select' && param.options) {
                  return (
                    <div key={param.key}>
                      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">{param.label}</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {param.options.map(opt => {
                          const isActive = paramValues[param.key] === opt.backendKey;
                          return (
                            <button key={opt.backendKey}
                              onClick={() => setParam(param.key, opt.backendKey)}
                              className={cn(
                                'text-left px-4 py-3 rounded-xl border text-sm transition-all',
                                isActive
                                  ? `${mc.border} ${mc.bg} ${mc.text} font-semibold`
                                  : 'border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-400'
                              )}>
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                }
                if (param.type === 'slider') {
                  return (
                    <Slider key={param.key} label={param.label}
                      min={param.min!} max={param.max!} step={param.step}
                      value={paramValues[param.key] as number}
                      onChange={v => setParam(param.key, v)}
                      unit={param.unit} color="cyan" />
                  );
                }
                if (param.type === 'toggle') {
                  return (
                    <div key={param.key} className="flex items-center justify-between">
                      <p className="text-sm text-slate-400">{param.label}</p>
                      <Toggle checked={Boolean(paramValues[param.key])} onChange={v => setParam(param.key, v)} color="cyan" />
                    </div>
                  );
                }
                return null;
              })}
            </div>
          </Card>
        </div>
      </div>

      <NameModal
        open={modalOpen}
        title="Name this Experiment"
        description={`${activeCount} preprocessing step(s) · ${activeCategory.label} · ${resolveModelType()} · Dataset ID ${selectedDatasetId ?? '—'}`}
        value={expNameDraft}
        placeholder="e.g., IBD-CLR-KMeans-v1"
        error={!selectedDatasetId ? 'Please select a dataset.' : expNameError}
        loading={runningExperiment}
        onChange={setExpNameDraft}
        onClose={() => setModalOpen(false)}
        onConfirm={handleRun}
      />
    </PageLayout>
  );
}
