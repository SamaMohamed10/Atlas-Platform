import { useMemo, useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';
import { Slider } from '../components/ui/Slider';
import {
  Sliders, ChevronDown, ChevronUp, Play, Info,
  TreePine, Layers, Zap, GitBranch, SlidersHorizontal, FlaskConical,
  ArrowUp, ArrowDown, Save, Database, BrainCircuit
} from 'lucide-react';
import { cn } from '../utils/cn';

type StepId = 'clr_ilr' | 'zero_inflation' | 'batch_correction' | 'rarefaction' | 'prevalence' | 'phylogenetic_ilr';

type PipelineStepConfig = {
  id: StepId;
  label: string;
  shortLabel: string;
  icon: typeof Sliders;
  color: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
  description: string;
  detail: string;
  reference?: string;
  referenceUrl?: string;
};

const pipelineSteps: PipelineStepConfig[] = [
  {
    id: 'clr_ilr',
    label: 'CLR / ILR Transformation',
    shortLabel: 'CLR/ILR',
    icon: Zap,
    color: 'cyan',
    description: 'Converts relative abundance values into mathematically valid coordinates for modelling.',
    detail: 'The Centered Log-Ratio (CLR) and Isometric Log-Ratio (ILR) transformations address the compositional nature of microbiome data by removing the constraint that relative abundances sum to 1.',
    reference: 'Aitchison, 1986',
    referenceUrl: 'https://doi.org/10.1007/978-94-009-4109-0',
  },
  {
    id: 'zero_inflation',
    label: 'Zero-Inflation Denoising',
    shortLabel: 'mbDenoise',
    icon: Layers,
    color: 'blue',
    description: 'Separates genuine bacterial absence from missed detections due to low sequencing depth.',
    detail: 'mbDenoise applies a probabilistic two-component model to distinguish structural zeros (true biological absence) from sampling zeros (missed due to insufficient depth).',
    reference: 'Zhang et al., 2021',
    referenceUrl: 'https://doi.org/10.1186/s13059-021-02442-3',
  },
  {
    id: 'batch_correction',
    label: 'Batch Correction (ConQuR)',
    shortLabel: 'ConQuR',
    icon: GitBranch,
    color: 'violet',
    description: 'Removes lab-handling artefacts from multi-run datasets while preserving genuine biological differences.',
    detail: 'ConQuR uses a conditional quantile regression framework to remove technical batch effects without distorting biological signal, making it especially suitable for microbiome count data.',
    reference: 'Jiang et al., 2022',
    referenceUrl: 'https://doi.org/10.1093/biostatistics/kxac006',
  },
  {
    id: 'rarefaction',
    label: 'Rarefaction Depth Filter',
    shortLabel: 'Rarefaction',
    icon: SlidersHorizontal,
    color: 'emerald',
    description: 'Standardises sequencing effort across samples. Set minimum read count threshold.',
    detail: 'Samples with fewer reads than the threshold are removed. Remaining samples are optionally subsampled to the same depth to remove sampling effort bias.',
    reference: 'McMurdie & Holmes, 2014',
    referenceUrl: 'https://doi.org/10.1371/journal.pcbi.1003531',
  },
  {
    id: 'prevalence',
    label: 'Prevalence Filter',
    shortLabel: 'Prevalence',
    icon: FlaskConical,
    color: 'amber',
    description: 'Removes taxa present in fewer than N% of samples to reduce noise before modelling.',
    detail: 'Low-prevalence taxa contribute mainly noise to clustering and statistical tests. Filtering them reduces dimensionality and computational cost.',
  },
  {
    id: 'phylogenetic_ilr',
    label: 'Phylogenetic ILR Basis',
    shortLabel: 'Phyl. ILR',
    icon: TreePine,
    color: 'rose',
    description: 'Encodes evolutionary relationships between species into the feature space before training.',
    detail: 'Uses a phylogenetic tree (e.g., from 16S sequences) to construct an ILR basis aligned with the evolutionary structure, ensuring that related taxa are treated similarly in the model.',
    reference: 'Silverman et al., 2017',
    referenceUrl: 'https://doi.org/10.1038/s41598-017-01960-5',
  },
];

const colorMap = {
  cyan: { border: 'border-cyan-500/30', bg: 'bg-cyan-500/10', text: 'text-cyan-400', badge: 'cyan' as const },
  blue: { border: 'border-blue-500/30', bg: 'bg-blue-500/10', text: 'text-blue-400', badge: 'blue' as const },
  violet: { border: 'border-violet-500/30', bg: 'bg-violet-500/10', text: 'text-violet-400', badge: 'violet' as const },
  emerald: { border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
  amber: { border: 'border-amber-500/30', bg: 'bg-amber-500/10', text: 'text-amber-400', badge: 'amber' as const },
  rose: { border: 'border-rose-500/30', bg: 'bg-rose-500/10', text: 'text-rose-400', badge: 'rose' as const },
};

type ModelTypeId = 'supervised' | 'statistical' | 'unsupervised' | 'self_supervised';

type ParamDef = {
  key: string;
  label: string;
  type: 'slider' | 'select' | 'toggle';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: string[];
  default: number | string | boolean;
};

type ModelTypeConfig = {
  id: ModelTypeId;
  label: string;
  description: string;
  models: string[];
  color: 'cyan' | 'blue' | 'violet' | 'emerald';
  params: ParamDef[];
};

const modelTypes: ModelTypeConfig[] = [
  {
    id: 'supervised',
    label: 'Supervised',
    description: 'Use labelled data to predict clinical or phenotype groups.',
    models: ['Logistic Regression', 'Random Forest', 'SVM', 'Neural Network'],
    color: 'cyan',
    params: [
      { key: 'supervised_model', label: 'Model', type: 'select', options: ['Logistic Regression', 'Random Forest', 'SVM', 'Neural Network'], default: 'Random Forest' },
      { key: 'c_regularization', label: 'Regularization (C × 10)', type: 'slider', min: 1, max: 50, step: 1, default: 10 },
      { key: 'n_estimators', label: 'Trees (Random Forest)', type: 'slider', min: 50, max: 500, step: 50, default: 200 },
      { key: 'class_weight', label: 'Use Class Weights', type: 'toggle', default: true },
    ],
  },
  {
    id: 'statistical',
    label: 'Statistical',
    description: 'Rigorous differential abundance and diversity testing.',
    models: ['ANCOM-BC2', 'Alpha Diversity', 'Beta Diversity', 'SPIEC-EASI'],
    color: 'violet',
    params: [
      { key: 'statistical_method', label: 'Primary Method', type: 'select', options: ['ANCOM-BC2', 'SPIEC-EASI', 'Alpha Diversity', 'Beta Diversity'], default: 'ANCOM-BC2' },
      { key: 'alpha', label: 'Significance Level (α × 100)', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5 },
      { key: 'correction', label: 'Multiple Testing Correction', type: 'select', options: ['BH (FDR)', 'Bonferroni', 'None'], default: 'BH (FDR)' },
    ],
  },
  {
    id: 'unsupervised',
    label: 'Unsupervised',
    description: 'Cluster or embed samples without labels.',
    models: ['SimCLR', 'LSTM'],
    color: 'blue',
    params: [
      { key: 'unsupervised_model', label: 'Model', type: 'select', options: ['SimCLR', 'LSTM'], default: 'SimCLR' },
      { key: 'embedding_dim', label: 'Embedding Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64 },
      { key: 'n_clusters', label: 'Clusters (k)', type: 'slider', min: 2, max: 12, step: 1, default: 4 },
    ],
  },
  {
    id: 'self_supervised',
    label: 'Self-supervised',
    description: 'Pretrain representations before downstream tasks.',
    models: ['BYOL', 'MoCo v3'],
    color: 'emerald',
    params: [
      { key: 'ssl_model', label: 'Model', type: 'select', options: ['BYOL', 'MoCo v3'], default: 'BYOL' },
      { key: 'temperature', label: 'Temperature (×100)', type: 'slider', min: 5, max: 50, step: 5, default: 10 },
      { key: 'pretrain_epochs', label: 'Pretrain Epochs', type: 'slider', min: 10, max: 200, step: 10, default: 50 },
    ],
  },
];

type NameModalProps = {
  open: boolean;
  title: string;
  description: string;
  value: string;
  placeholder: string;
  error: string;
  confirmLabel: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  onClose: () => void;
};

function NameModal({
  open,
  title,
  description,
  value,
  placeholder,
  error,
  confirmLabel,
  onChange,
  onConfirm,
  onClose,
}: NameModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <input
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
        />
        {error && (
          <p className="text-[11px] text-rose-400 mt-2">{error}</p>
        )}
        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={onConfirm} disabled={Boolean(error) || value.trim().length === 0}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Pipeline() {
  const [enabled, setEnabled] = useState<Record<StepId, boolean>>({
    clr_ilr: true,
    zero_inflation: false,
    batch_correction: false,
    rarefaction: true,
    prevalence: true,
    phylogenetic_ilr: false,
  });
  const [stepOrder, setStepOrder] = useState<StepId[]>(pipelineSteps.map(step => step.id));
  const [expanded, setExpanded] = useState<StepId | null>('clr_ilr');
  const [clrMethod, setClrMethod] = useState<'clr' | 'ilr'>('clr');
  const [rarefactionDepth, setRarefactionDepth] = useState(10000);
  const [minPrevalence, setMinPrevalence] = useState(10);
  const [batchCovariate, setBatchCovariate] = useState('collection_site');

  const [selectedModelType, setSelectedModelType] = useState<ModelTypeId>('supervised');
  const [paramValues, setParamValues] = useState<Record<string, number | string | boolean>>(() => {
    const defaults: Record<string, number | string | boolean> = {};
    modelTypes.forEach(model => {
      model.params.forEach(param => {
        defaults[param.key] = param.default;
      });
    });
    return defaults;
  });
  const [modelBackbone, setModelBackbone] = useState('');

  const [pipelineName, setPipelineName] = useState('Untitled Pipeline');
  const [pipelineNameDraft, setPipelineNameDraft] = useState('');
  const [templateNameDraft, setTemplateNameDraft] = useState('');
  const [experimentNameDraft, setExperimentNameDraft] = useState('');

  const [pipelineModalOpen, setPipelineModalOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [experimentModalOpen, setExperimentModalOpen] = useState(false);

  const [savedPipelines, setSavedPipelines] = useState<string[]>([
    'Baseline CLR Pipeline',
    'IBD Preprocess v2',
  ]);
  const [savedTemplates, setSavedTemplates] = useState<string[]>([
    'CRC Template',
  ]);
  const [savedExperiments, setSavedExperiments] = useState<string[]>([
    'HMP2-CLR-Supervised',
  ]);

  const [loadedPipeline, setLoadedPipeline] = useState('');
  const [selectedDataset, setSelectedDataset] = useState('HMP2 Cohort A');

  const datasets = ['HMP2 Cohort A', 'CRC Study 2024', 'IBD Multi-site', 'Neonatal Gut Pilot'];

  const orderedSteps = useMemo(
    () => stepOrder.map(id => pipelineSteps.find(step => step.id === id)).filter(Boolean) as PipelineStepConfig[],
    [stepOrder]
  );

  const activeCount = Object.values(enabled).filter(Boolean).length;

  const activeModel = modelTypes.find(model => model.id === selectedModelType) ?? modelTypes[0];
  const modelColor = colorMap[activeModel.color];

  const setParam = (key: string, value: number | string | boolean) => {
    setParamValues(prev => ({ ...prev, [key]: value }));
  };

  const toggleStep = (id: StepId, val: boolean) => {
    setEnabled(e => ({ ...e, [id]: val }));
  };

  const moveStep = (id: StepId, direction: 'up' | 'down') => {
    setStepOrder(order => {
      const index = order.indexOf(id);
      if (index < 0) return order;
      const nextIndex = direction === 'up' ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= order.length) return order;
      const updated = [...order];
      [updated[index], updated[nextIndex]] = [updated[nextIndex], updated[index]];
      return updated;
    });
  };

  const isUniqueName = (name: string, list: string[]) => (
    !list.some(item => item.toLowerCase() === name.trim().toLowerCase())
  );

  const pipelineNameError = pipelineNameDraft.trim().length === 0
    ? ''
    : isUniqueName(pipelineNameDraft, savedPipelines)
      ? ''
      : 'This pipeline name already exists.';

  const templateNameError = templateNameDraft.trim().length === 0
    ? ''
    : isUniqueName(templateNameDraft, savedTemplates)
      ? ''
      : 'This template name already exists.';

  const experimentNameError = experimentNameDraft.trim().length === 0
    ? ''
    : isUniqueName(experimentNameDraft, savedExperiments)
      ? ''
      : 'This experiment name already exists.';

  return (
    <PageLayout
      title="Pipeline Builder"
      subtitle="Design preprocessing and model selection in one place"
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={<Save size={13} />}
            onClick={() => {
              setTemplateNameDraft('');
              setTemplateModalOpen(true);
            }}
          >
            Save Template
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Play size={13} />}
            onClick={() => {
              setExperimentNameDraft('');
              setExperimentModalOpen(true);
            }}
          >
            Start Experiment
          </Button>
        </div>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Pipeline context */}
        <Card className="p-5">
          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr_1fr] gap-4">
            <div>
              <p className="text-xs text-slate-500 mb-1">Pipeline Name</p>
              <div className="flex items-center gap-3">
                <p className="text-lg font-semibold text-slate-100 truncate">{pipelineName}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Sliders size={12} />}
                  onClick={() => {
                    setPipelineNameDraft('');
                    setPipelineModalOpen(true);
                  }}
                >
                  Name Pipeline
                </Button>
              </div>
              <p className="text-xs text-slate-600 mt-1">Names are unique. No overrides allowed.</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Load Saved Pipeline</p>
              <select
                value={loadedPipeline}
                onChange={event => {
                  setLoadedPipeline(event.target.value);
                  if (event.target.value) setPipelineName(event.target.value);
                }}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="">Select pipeline...</option>
                {savedPipelines.map(name => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Apply To Dataset</p>
              <select
                value={selectedDataset}
                onChange={event => setSelectedDataset(event.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50"
              >
                {datasets.map(dataset => (
                  <option key={dataset} value={dataset}>{dataset}</option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Preprocessing Pipeline</h3>
            <p className="text-xs text-slate-600">Choose what to include and re-order steps to match your study design.</p>
          </div>

          {/* Pipeline summary bar */}
          <Card className="p-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-500 mr-1">Active pipeline:</span>
              {orderedSteps.map(s => {
                if (!enabled[s.id]) return null;
                const c = colorMap[s.color];
                return (
                  <Badge key={s.id} variant={c.badge}>{s.shortLabel}</Badge>
                );
              })}
              {activeCount === 0 && <span className="text-xs text-slate-600 italic">No steps selected</span>}
              <div className="ml-auto flex items-center gap-1.5">
                <span className="text-xs text-slate-500">Est. runtime:</span>
                <span className="text-xs font-mono text-cyan-400">~{activeCount * 2}–{activeCount * 5} min</span>
              </div>
            </div>
          </Card>
        </div>

        {/* Step cards */}
        {orderedSteps.map((step, idx) => {
          const Icon = step.icon;
          const c = colorMap[step.color];
          const isExpanded = expanded === step.id;
          const isEnabled = enabled[step.id];

          return (
            <Card
              key={step.id}
              className={cn(
                'transition-all duration-200',
                isEnabled && `border-opacity-60 ${c.border}`
              )}
            >
              {/* Header row */}
              <div className="flex items-center gap-4 px-5 py-4">
                {/* Order */}
                <div className={cn(
                  'w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0',
                  isEnabled ? `${c.bg} ${c.text}` : 'bg-slate-900 text-slate-700'
                )}>
                  {String(idx + 1).padStart(2, '0')}
                </div>

                {/* Icon + label */}
                <div className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0',
                  isEnabled ? c.bg : 'bg-slate-900'
                )}>
                  <Icon size={18} className={isEnabled ? c.text : 'text-slate-700'} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={cn('text-sm font-semibold', isEnabled ? 'text-slate-100' : 'text-slate-600')}>
                      {step.label}
                    </p>
                    {step.reference && (
                      <Badge variant="muted" className="text-[10px]">{step.reference}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{step.description}</p>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => moveStep(step.id, 'up')}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-300 hover:bg-slate-800/60 transition-colors"
                      disabled={idx === 0}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      onClick={() => moveStep(step.id, 'down')}
                      className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-300 hover:bg-slate-800/60 transition-colors"
                      disabled={idx === orderedSteps.length - 1}
                    >
                      <ArrowDown size={13} />
                    </button>
                  </div>
                  <Toggle
                    checked={isEnabled}
                    onChange={v => toggleStep(step.id, v)}
                    color={step.color === 'amber' || step.color === 'rose' ? 'violet' : step.color}
                  />
                  <button
                    onClick={() => setExpanded(isExpanded ? null : step.id)}
                    className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-300 hover:bg-slate-800/60 transition-colors"
                  >
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </div>

              {/* Expanded params */}
              {isExpanded && (
                <div className="border-t border-[#1e2d45] px-5 pb-5 pt-4">
                  <div className="flex gap-3 mb-4">
                    <Info size={14} className="text-slate-600 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-500 leading-relaxed">{step.detail}</p>
                  </div>

                  {step.referenceUrl && (
                    <a
                      href={step.referenceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 text-xs text-cyan-400 hover:text-cyan-300 mb-4"
                    >
                      <Database size={13} />
                      View original paper
                    </a>
                  )}

                  {/* CLR/ILR params */}
                  {step.id === 'clr_ilr' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-slate-400">Transformation Method</p>
                      <div className="flex gap-3">
                        {(['clr', 'ilr'] as const).map(m => (
                          <button
                            key={m}
                            onClick={() => setClrMethod(m)}
                            className={cn(
                              'px-4 py-2 rounded-xl border text-xs font-mono font-semibold uppercase tracking-wider transition-all',
                              clrMethod === m
                                ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-300'
                                : 'border-slate-800 text-slate-600 hover:border-slate-700'
                            )}
                          >
                            {m.toUpperCase()}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-slate-600">
                        {clrMethod === 'clr'
                          ? 'CLR: symmetric, produces D-1 features, good default for most models.'
                          : 'ILR: orthonormal basis, produces D-1 uncorrelated features, optimal for linear models.'}
                      </p>
                    </div>
                  )}

                  {/* Rarefaction params */}
                  {step.id === 'rarefaction' && (
                    <div className="space-y-4">
                      <Slider
                        label="Minimum Read Depth"
                        min={1000}
                        max={50000}
                        step={500}
                        value={rarefactionDepth}
                        onChange={setRarefactionDepth}
                        unit=" reads"
                        color="cyan"
                      />
                      <div className="bg-slate-900/50 rounded-xl p-3 text-xs text-slate-500">
                        At this threshold, <span className="text-emerald-400 font-semibold">298 / 312</span> samples will be retained (4.5% removed).
                      </div>
                    </div>
                  )}

                  {/* Prevalence params */}
                  {step.id === 'prevalence' && (
                    <div className="space-y-4">
                      <Slider
                        label="Minimum Prevalence"
                        min={1}
                        max={50}
                        step={1}
                        value={minPrevalence}
                        onChange={setMinPrevalence}
                        unit="%"
                        color="blue"
                      />
                      <div className="bg-slate-900/50 rounded-xl p-3 text-xs text-slate-500">
                        <span className="text-amber-400 font-semibold">1,204 taxa</span> will be removed (≤{minPrevalence}% prevalence). <span className="text-slate-400">1,643 taxa</span> will be retained.
                      </div>
                    </div>
                  )}

                  {/* Batch correction params */}
                  {step.id === 'batch_correction' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-slate-400">Batch Variable</p>
                      <select
                        value={batchCovariate}
                        onChange={e => setBatchCovariate(e.target.value)}
                        className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-violet-500/50 transition-colors w-full md:w-72"
                      >
                        {['collection_site', 'sequencing_batch', 'extraction_kit', 'operator'].map(v => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Generic enabled/disabled notice */}
                  {!isEnabled && (
                    <div className="flex items-center gap-2 p-3 bg-slate-900/40 rounded-xl text-xs text-slate-600">
                      <Info size={13} />
                      Enable this step to configure its parameters.
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}

        {/* Model selection */}
        <div className="space-y-4 pt-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Model Selection</h3>
            <p className="text-xs text-slate-600">Pick a model family, choose a backbone, and tune hyperparameters.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {modelTypes.map(model => {
              const mc = colorMap[model.color];
              const isSelected = selectedModelType === model.id;
              return (
                <button
                  key={model.id}
                  onClick={() => setSelectedModelType(model.id)}
                  className={cn(
                    'text-left p-5 rounded-2xl border transition-all duration-200 hover:scale-[1.02]',
                    isSelected
                      ? `${mc.border} ${mc.bg} ring-1 ring-cyan-500/20`
                      : 'border-[#1e2d45] bg-gradient-to-br from-[#111827] to-[#0d1220] hover:border-slate-700'
                  )}
                >
                  <div className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-all',
                    isSelected ? mc.bg : 'bg-slate-900'
                  )}>
                    <BrainCircuit size={20} className={isSelected ? mc.text : 'text-slate-600'} />
                  </div>
                  <p className={cn('text-sm font-semibold mb-1', isSelected ? 'text-slate-100' : 'text-slate-500')}>
                    {model.label}
                  </p>
                  <p className="text-[10px] text-slate-600 leading-relaxed line-clamp-2">{model.description}</p>
                  <div className="flex flex-wrap gap-1 mt-3">
                    {model.models.map(item => (
                      <Badge key={item} variant={mc.badge} className="text-[9px]">{item}</Badge>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_2fr] gap-6">
            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <BrainCircuit size={16} className={modelColor.text} />
                <p className="text-sm font-semibold text-slate-200">{activeModel.label}</p>
              </div>
              <p className="text-xs text-slate-500 mb-4">{activeModel.description}</p>
              <p className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">Included Models</p>
              <div className="flex flex-wrap gap-2">
                {activeModel.models.map(item => (
                  <Badge key={item} variant={modelColor.badge}>{item}</Badge>
                ))}
              </div>
              <div className="mt-4">
                <label className="text-xs text-slate-500 mb-2 block">Model Backbone</label>
                <input
                  value={modelBackbone}
                  onChange={event => setModelBackbone(event.target.value)}
                  placeholder="e.g., SimCLR encoder or linear head"
                  className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                />
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#1e2d45]">
                <div className="flex items-center gap-2">
                  <Sliders size={16} className="text-slate-500" />
                  <p className="text-sm font-semibold text-slate-200">Hyperparameters</p>
                  <Badge variant="muted">{activeModel.params.length} params</Badge>
                </div>
              </div>
              <div className="p-6 space-y-6">
                {activeModel.params.map(param => (
                  <div key={param.key}>
                    {param.type === 'slider' && (
                      <Slider
                        label={param.label}
                        min={param.min!}
                        max={param.max!}
                        step={param.step}
                        value={paramValues[param.key] as number}
                        onChange={value => setParam(param.key, value)}
                        unit={param.unit}
                        color="cyan"
                      />
                    )}
                    {param.type === 'select' && (
                      <div>
                        <label className="text-sm text-slate-400 mb-2 block">{param.label}</label>
                        <select
                          value={paramValues[param.key] as string}
                          onChange={event => setParam(param.key, event.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        >
                          {param.options?.map(option => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    {param.type === 'toggle' && (
                      <div className="flex items-center justify-between">
                        <p className="text-sm text-slate-400">{param.label}</p>
                        <Toggle
                          checked={Boolean(paramValues[param.key])}
                          onChange={value => setParam(param.key, value)}
                          color="cyan"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>

      <NameModal
        open={pipelineModalOpen}
        title="Name this pipeline"
        description="Save a unique name for reuse and sharing."
        value={pipelineNameDraft}
        placeholder="e.g., HMP2 CLR + ANCOM"
        error={pipelineNameError}
        confirmLabel="Save Name"
        onChange={setPipelineNameDraft}
        onClose={() => setPipelineModalOpen(false)}
        onConfirm={() => {
          const name = pipelineNameDraft.trim();
          if (!name || pipelineNameError) return;
          setPipelineName(name);
          setSavedPipelines(list => [...list, name]);
          setLoadedPipeline(name);
          setPipelineModalOpen(false);
        }}
      />

      <NameModal
        open={templateModalOpen}
        title="Save pipeline as template"
        description="Store the configuration without running an experiment."
        value={templateNameDraft}
        placeholder="e.g., CRC Preprocess Template"
        error={templateNameError}
        confirmLabel="Save Template"
        onChange={setTemplateNameDraft}
        onClose={() => setTemplateModalOpen(false)}
        onConfirm={() => {
          const name = templateNameDraft.trim();
          if (!name || templateNameError) return;
          setSavedTemplates(list => [...list, name]);
          setTemplateModalOpen(false);
        }}
      />

      <NameModal
        open={experimentModalOpen}
        title="Start experiment"
        description="Provide a unique experiment name for MLflow tracking."
        value={experimentNameDraft}
        placeholder="e.g., IBD-CLR-RF-v1"
        error={experimentNameError}
        confirmLabel="Start"
        onChange={setExperimentNameDraft}
        onClose={() => setExperimentModalOpen(false)}
        onConfirm={() => {
          const name = experimentNameDraft.trim();
          if (!name || experimentNameError) return;
          setSavedExperiments(list => [...list, name]);
          setExperimentModalOpen(false);
        }}
      />
    </PageLayout>
  );
}
