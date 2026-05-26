import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Slider } from '../components/ui/Slider';
import {
  BrainCircuit, GitMerge, LineChart, Network,
  ArrowRight, FlaskConical, Plus, Info,
  ChevronDown, ChevronUp, Cpu, Layers
} from 'lucide-react';
import { cn } from '../utils/cn';

type ModelId = 'supervised_classification' | 'contrastive_clustering' | 'statistical' | 'time_series';

type ModelConfig = {
  id: ModelId;
  label: string;
  category: string;
  icon: typeof BrainCircuit;
  color: 'cyan' | 'blue' | 'violet' | 'emerald';
  description: string;
  useCases: string[];
  badge: string;
  params: ParamDef[];
};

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
  description?: string;
};

const models: ModelConfig[] = [
  {
    id: 'supervised_classification',
    label: 'Supervised Classification',
    category: 'Supervised Learning',
    icon: BrainCircuit,
    color: 'cyan',
    description: 'Learn to classify samples into predefined groups (disease vs. healthy, responder vs. non-responder) using labelled training data.',
    useCases: ['Disease classification', 'Treatment response prediction', 'Host-phenotype association'],
    badge: 'XGBoost · Random Forest · SVM',
    params: [
      { key: 'n_estimators', label: 'Number of Estimators', type: 'slider', min: 50, max: 500, step: 50, default: 200 },
      { key: 'max_depth', label: 'Max Tree Depth', type: 'slider', min: 2, max: 12, step: 1, default: 6 },
      { key: 'learning_rate', label: 'Learning Rate (×100)', type: 'slider', min: 1, max: 30, step: 1, unit: '%', default: 10 },
      { key: 'algorithm', label: 'Algorithm', type: 'select', options: ['XGBoost', 'Random Forest', 'SVM (RBF)', 'Logistic Regression'], default: 'XGBoost' },
    ],
  },
  {
    id: 'contrastive_clustering',
    label: 'Contrastive Clustering',
    category: 'Unsupervised Learning',
    icon: Network,
    color: 'blue',
    description: 'Discover unknown microbiome community types (enterotypes / dysbiosis states) without predefined labels using contrastive self-supervised learning.',
    useCases: ['Enterotype discovery', 'Dysbiosis state identification', 'Longitudinal trajectory clustering'],
    badge: 'SimCLR · TS-TCC · CDCC',
    params: [
      { key: 'n_clusters', label: 'Number of Clusters (k)', type: 'slider', min: 2, max: 15, step: 1, default: 4 },
      { key: 'embedding_dim', label: 'Embedding Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64 },
      { key: 'temperature', label: 'Contrastive Temperature (×100)', type: 'slider', min: 5, max: 50, step: 5, unit: '', default: 10 },
      { key: 'backbone', label: 'Backbone', type: 'select', options: ['SimCLR', 'BYOL', 'TS2Vec', 'TS-TCC', 'CDCC', 'CPC'], default: 'SimCLR' },
    ],
  },
  {
    id: 'statistical',
    label: 'Statistical Testing',
    category: 'Statistical Methods',
    icon: GitMerge,
    color: 'violet',
    description: 'Hypothesis-driven differential abundance and diversity analysis. Rigorously test which taxa differ between groups with appropriate multiple testing correction.',
    useCases: ['Differential abundance', 'Alpha/Beta diversity comparison', 'Compositional ANOVA'],
    badge: 'DESeq2 · ALDEx2 · ANCOM-BC',
    params: [
      { key: 'alpha', label: 'Significance Level (α × 100)', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5 },
      { key: 'min_fold_change', label: 'Min. Log₂ Fold Change', type: 'slider', min: 1, max: 6, step: 1, default: 2 },
      { key: 'method', label: 'DA Method', type: 'select', options: ['DESeq2', 'ALDEx2', 'ANCOM-BC', 'MaAsLin2'], default: 'DESeq2' },
      { key: 'correction', label: 'Multiple Testing Correction', type: 'select', options: ['BH (FDR)', 'Bonferroni', 'BY', 'None'], default: 'BH (FDR)' },
    ],
  },
  {
    id: 'time_series',
    label: 'Time Series Analysis',
    category: 'Longitudinal Analysis',
    icon: LineChart,
    color: 'emerald',
    description: 'Model microbiome community dynamics across timepoints. Identify temporal patterns, recovery trajectories, and subject-specific deviation from cohort trends.',
    useCases: ['Antibiotic recovery dynamics', 'Longitudinal dysbiosis', 'Cohort trajectory modelling'],
    badge: 'tSSM · LMM · LSTM',
    params: [
      { key: 'n_latent', label: 'Latent Dimensions', type: 'slider', min: 2, max: 32, step: 2, default: 8 },
      { key: 'max_lag', label: 'Maximum Lag (timepoints)', type: 'slider', min: 1, max: 12, step: 1, default: 3 },
      { key: 'model_arch', label: 'Architecture', type: 'select', options: ['tSSM', 'LSTM-VAE', 'Linear Mixed Model', 'GP-LVM'], default: 'tSSM' },
      { key: 'interpolate', label: 'Interpolation Strategy', type: 'select', options: ['Linear', 'Cubic Spline', 'GP', 'None'], default: 'Linear' },
    ],
  },
];

const colorMap = {
  cyan: { border: 'border-cyan-500/40', bg: 'bg-cyan-500/10', text: 'text-cyan-400', badge: 'cyan' as const, ring: 'ring-cyan-500/30' },
  blue: { border: 'border-blue-500/40', bg: 'bg-blue-500/10', text: 'text-blue-400', badge: 'blue' as const, ring: 'ring-blue-500/30' },
  violet: { border: 'border-violet-500/40', bg: 'bg-violet-500/10', text: 'text-violet-400', badge: 'violet' as const, ring: 'ring-violet-500/30' },
  emerald: { border: 'border-emerald-500/40', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const, ring: 'ring-emerald-500/30' },
};

export function ModelSelection() {
  const [selectedModel, setSelectedModel] = useState<ModelId>('contrastive_clustering');
  const [expandedParams, setExpandedParams] = useState(true);
  const [paramValues, setParamValues] = useState<Record<string, number | string | boolean>>({
    n_estimators: 200, max_depth: 6, learning_rate: 10, algorithm: 'XGBoost',
    n_clusters: 4, embedding_dim: 64, temperature: 10, backbone: 'SimCLR',
    alpha: 5, min_fold_change: 2, method: 'DESeq2', correction: 'BH (FDR)',
    n_latent: 8, max_lag: 3, model_arch: 'tSSM', interpolate: 'Linear',
  });
  const [experimentName, setExperimentName] = useState('');

  const activeModel = models.find(m => m.id === selectedModel)!;
  const c = colorMap[activeModel.color];

  const setParam = (key: string, val: number | string | boolean) => {
    setParamValues(p => ({ ...p, [key]: val }));
  };

  return (
    <PageLayout
      title="Model Selection"
      subtitle="Choose your analysis approach and configure hyperparameters"
      actions={
        <Button variant="primary" size="sm" icon={<FlaskConical size={13} />}>
          Launch Experiment
        </Button>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Model cards */}
        <div>
          <h3 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Select Analysis Type</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {models.map(model => {
              const Icon = model.icon;
              const mc = colorMap[model.color];
              const isSelected = selectedModel === model.id;
              return (
                <button
                  key={model.id}
                  onClick={() => setSelectedModel(model.id)}
                  className={cn(
                    'text-left p-5 rounded-2xl border transition-all duration-200 hover:scale-[1.02]',
                    isSelected
                      ? `${mc.border} ${mc.bg} ring-1 ${mc.ring}`
                      : 'border-[#1e2d45] bg-gradient-to-br from-[#111827] to-[#0d1220] hover:border-slate-700'
                  )}
                >
                  <div className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-all',
                    isSelected ? mc.bg : 'bg-slate-900'
                  )}>
                    <Icon size={20} className={isSelected ? mc.text : 'text-slate-600'} />
                  </div>
                  <p className={cn('text-sm font-semibold mb-1', isSelected ? 'text-slate-100' : 'text-slate-500')}>
                    {model.label}
                  </p>
                  <p className="text-[10px] text-slate-600 leading-relaxed line-clamp-2">{model.description}</p>
                  <Badge variant={mc.badge} className="mt-2 text-[9px]">{model.category}</Badge>
                </button>
              );
            })}
          </div>
        </div>

        {/* Model detail + params */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Detail panel */}
          <div className="lg:col-span-1 space-y-4">
            <Card className={`p-5 ${c.border}`}>
              <div className={`w-12 h-12 rounded-2xl ${c.bg} flex items-center justify-center mb-4`}>
                {(() => {
                  const Icon = activeModel.icon;
                  return <Icon size={24} className={c.text} />;
                })()}
              </div>
              <h3 className="text-base font-bold text-slate-100 mb-1">{activeModel.label}</h3>
              <Badge variant={c.badge} className="mb-3">{activeModel.badge}</Badge>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">{activeModel.description}</p>

              <div>
                <p className="text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wider">Use Cases</p>
                <ul className="space-y-1.5">
                  {activeModel.useCases.map(uc => (
                    <li key={uc} className="flex items-center gap-2 text-xs text-slate-400">
                      <div className={`w-1 h-1 rounded-full ${c.bg.replace('/10', '/80')} flex-shrink-0`} />
                      {uc}
                    </li>
                  ))}
                </ul>
              </div>
            </Card>

            {/* MLflow experiment naming */}
            <Card className="p-5">
              <div className="flex items-center gap-2 mb-3">
                <FlaskConical size={15} className="text-violet-400" />
                <p className="text-sm font-semibold text-slate-300">MLflow Experiment</p>
              </div>
              <input
                type="text"
                placeholder="e.g., HMP2-CLR-SimCLR-k4"
                value={experimentName}
                onChange={e => setExperimentName(e.target.value)}
                className="w-full bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2.5 text-sm text-slate-300 placeholder:text-slate-700 focus:outline-none focus:border-violet-500/50 transition-colors"
              />
              <p className="text-[10px] text-slate-600 mt-2">Name this run for reproducibility tracking. Leave blank for auto-name.</p>
            </Card>
          </div>

          {/* Hyperparameters */}
          <div className="lg:col-span-2">
            <Card>
              <div
                className="flex items-center justify-between px-6 py-4 border-b border-[#1e2d45] cursor-pointer"
                onClick={() => setExpandedParams(e => !e)}
              >
                <div className="flex items-center gap-2">
                  <Cpu size={16} className="text-slate-500" />
                  <p className="text-sm font-semibold text-slate-200">Hyperparameters</p>
                  <Badge variant="muted">{activeModel.params.length} params</Badge>
                </div>
                <button className="text-slate-600 hover:text-slate-300 transition-colors">
                  {expandedParams ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
              </div>

              {expandedParams && (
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
                          onChange={v => setParam(param.key, v)}
                          unit={param.unit}
                          color="cyan"
                        />
                      )}
                      {param.type === 'select' && (
                        <div>
                          <label className="text-sm text-slate-400 mb-2 block">{param.label}</label>
                          <select
                            value={paramValues[param.key] as string}
                            onChange={e => setParam(param.key, e.target.value)}
                            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50 transition-colors"
                          >
                            {param.options?.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Parameter summary */}
                  <div className="pt-4 border-t border-slate-900">
                    <p className="text-xs font-semibold text-slate-500 mb-3 uppercase tracking-wider">Current Config Preview</p>
                    <div className="bg-slate-950/60 rounded-xl p-4 font-mono text-xs text-slate-400 leading-relaxed">
                      <span className="text-slate-600">{'{'}</span><br />
                      {activeModel.params.map(p => (
                        <div key={p.key} className="pl-4">
                          <span className="text-blue-400">"{p.key}"</span>
                          <span className="text-slate-600">: </span>
                          <span className="text-emerald-400">
                            {typeof paramValues[p.key] === 'string'
                              ? `"${paramValues[p.key]}"`
                              : String(paramValues[p.key])}
                          </span>
                          <span className="text-slate-600">,</span>
                        </div>
                      ))}
                      <span className="text-slate-600">{'}'}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="px-6 pb-5 flex items-center justify-between border-t border-[#1e2d45] pt-4">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <Info size={13} />
                  <span>All runs are tracked in MLflow with full reproducibility</span>
                </div>
                <div className="flex items-center gap-3">
                  <Button variant="ghost" size="sm" icon={<Plus size={13} />}>
                    Save as Template
                  </Button>
                  <Button variant="primary" size="sm" icon={<FlaskConical size={13} />}>
                    Launch Experiment
                  </Button>
                </div>
              </div>
            </Card>

            {/* Experiment queue */}
            <Card className="mt-4 p-5">
              <div className="flex items-center gap-2 mb-4">
                <Layers size={15} className="text-slate-500" />
                <p className="text-sm font-semibold text-slate-300">Sweep Config</p>
                <Badge variant="muted">Grid Search</Badge>
              </div>
              <p className="text-xs text-slate-500 mb-3">
                Queue multiple runs with different hyperparameter combinations for systematic comparison.
              </p>
              <div className="flex items-center gap-3">
                <Button variant="outline" size="sm" icon={<Plus size={13} />}>
                  Add Sweep
                </Button>
                <Button variant="secondary" size="sm" icon={<ArrowRight size={13} />}>
                  Configure Grid
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
