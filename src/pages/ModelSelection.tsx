import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Slider } from '../components/ui/Slider';
import {
  BrainCircuit, GitMerge, LineChart, Network,
  ArrowRight, FlaskConical, Plus, Info,
  ChevronDown, ChevronUp, Cpu, Layers,
  Sparkles, BookOpen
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
  description: string;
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
      { key: 'n_estimators', label: 'Number of Estimators', type: 'slider', min: 50, max: 500, step: 50, default: 200, description: 'Total number of boosting rounds or decision trees in the ensemble. Higher values improve accuracy but increase training time.' },
      { key: 'max_depth', label: 'Max Tree Depth', type: 'slider', min: 2, max: 12, step: 1, default: 6, description: 'Maximum depth of each decision tree. Deeper trees capture more complex patterns but risk overfitting to noise.' },
      { key: 'learning_rate', label: 'Learning Rate (×100)', type: 'slider', min: 1, max: 30, step: 1, unit: '%', default: 10, description: 'Step size shrinkage to prevent overfitting. Lower values require more estimators but often yield better generalisation.' },
      { key: 'algorithm', label: 'Algorithm', type: 'select', options: ['XGBoost', 'Random Forest', 'SVM (RBF)', 'Logistic Regression'], default: 'XGBoost', description: 'The base classification algorithm. XGBoost is generally best for tabular microbiome data; SVM excels with smaller sample sizes.' },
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
      { key: 'n_clusters', label: 'Number of Clusters (k)', type: 'slider', min: 2, max: 15, step: 1, default: 4, description: 'Expected number of distinct community types. Use the elbow method or silhouette analysis to guide this choice.' },
      { key: 'embedding_dim', label: 'Embedding Dimension', type: 'slider', min: 16, max: 256, step: 16, default: 64, description: 'Dimensionality of the learned representation space. Higher dimensions capture more nuance but need more data to train.' },
      { key: 'temperature', label: 'Contrastive Temperature (×100)', type: 'slider', min: 5, max: 50, step: 5, unit: '', default: 10, description: 'Controls the sharpness of the contrastive loss. Lower values make the model more discriminative between similar samples.' },
      { key: 'backbone', label: 'Backbone', type: 'select', options: ['SimCLR', 'TS2Vec', 'TS-TCC', 'CDCC', 'CPC'], default: 'SimCLR', description: 'The contrastive framework architecture. SimCLR is a strong default; TS-TCC and CDCC are designed for temporal data.' },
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
      { key: 'alpha', label: 'Significance Level (α × 100)', type: 'slider', min: 1, max: 10, step: 1, unit: '%', default: 5, description: 'The probability threshold for rejecting the null hypothesis. A value of 5% is standard; use 1% for stricter control.' },
      { key: 'min_fold_change', label: 'Min. Log₂ Fold Change', type: 'slider', min: 1, max: 6, step: 1, default: 2, description: 'Minimum effect size to be considered biologically meaningful. Filters out statistically significant but small differences.' },
      { key: 'method', label: 'DA Method', type: 'select', options: ['DESeq2', 'ALDEx2', 'ANCOM-BC', 'MaAsLin2'], default: 'DESeq2', description: 'Differential abundance algorithm. DESeq2 uses negative binomial models; ALDEx2 handles compositionality via CLR transform.' },
      { key: 'correction', label: 'Multiple Testing Correction', type: 'select', options: ['BH (FDR)', 'Bonferroni', 'BY', 'None'], default: 'BH (FDR)', description: 'Adjusts p-values for multiple comparisons. BH controls false discovery rate; Bonferroni is more conservative.' },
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
      { key: 'n_latent', label: 'Latent Dimensions', type: 'slider', min: 2, max: 32, step: 2, default: 8, description: 'Number of latent factors capturing temporal dynamics. More dimensions model richer trajectories but may overfit sparse series.' },
      { key: 'max_lag', label: 'Maximum Lag (timepoints)', type: 'slider', min: 1, max: 12, step: 1, default: 3, description: 'How far back in time the model looks to predict the next state. Longer lags capture slower biological processes.' },
      { key: 'model_arch', label: 'Architecture', type: 'select', options: ['tSSM', 'LSTM-VAE', 'Linear Mixed Model', 'GP-LVM'], default: 'tSSM', description: 'The temporal modelling framework. tSSM is best for state-space dynamics; GP-LVM handles irregular sampling gracefully.' },
      { key: 'interpolate', label: 'Interpolation Strategy', type: 'select', options: ['Linear', 'Cubic Spline', 'GP', 'None'], default: 'Linear', description: 'How to handle missing timepoints. Gaussian Process (GP) interpolation is most accurate but computationally expensive.' },
    ],
  },
];

const colorMap = {
  cyan: { border: 'border-cyan-500/40', bg: 'bg-cyan-500/10', text: 'text-cyan-400', badge: 'cyan' as const, ring: 'ring-cyan-500/30', gradient: 'from-cyan-500/5 to-transparent', glow: 'shadow-[0_0_30px_rgba(0,200,212,0.06)]' },
  blue: { border: 'border-blue-500/40', bg: 'bg-blue-500/10', text: 'text-blue-400', badge: 'blue' as const, ring: 'ring-blue-500/30', gradient: 'from-blue-500/5 to-transparent', glow: 'shadow-[0_0_30px_rgba(59,130,246,0.06)]' },
  violet: { border: 'border-violet-500/40', bg: 'bg-violet-500/10', text: 'text-violet-400', badge: 'violet' as const, ring: 'ring-violet-500/30', gradient: 'from-violet-500/5 to-transparent', glow: 'shadow-[0_0_30px_rgba(139,92,246,0.06)]' },
  emerald: { border: 'border-emerald-500/40', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const, ring: 'ring-emerald-500/30', gradient: 'from-emerald-500/5 to-transparent', glow: 'shadow-[0_0_30px_rgba(16,185,129,0.06)]' },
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

        {/* Unified model info + parameters panel */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <Card className={cn('overflow-hidden transition-all duration-300', c.border, c.glow)}>

              {/* ── Model Overview Section ── */}
              <div className={cn('relative px-6 py-5 bg-gradient-to-r', c.gradient)}>
                {/* Decorative accent line */}
                <div className={cn('absolute top-0 left-0 right-0 h-[2px]', c.bg.replace('/10', '/40'))} />

                <div className="flex items-start gap-4">
                  <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0', c.bg)}>
                    {(() => {
                      const Icon = activeModel.icon;
                      return <Icon size={22} className={c.text} />;
                    })()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <h3 className="text-base font-bold text-slate-100">{activeModel.label}</h3>
                      <Badge variant={c.badge} className="text-[9px]">{activeModel.category}</Badge>
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed mb-3">{activeModel.description}</p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Sparkles size={12} className={c.text} />
                      <span className="text-[10px] text-slate-500 font-medium">{activeModel.badge}</span>
                      <span className="text-slate-800 mx-1">·</span>
                      {activeModel.useCases.map(uc => (
                        <span key={uc} className="text-[10px] text-slate-600 bg-slate-900/60 px-2 py-0.5 rounded-full">
                          {uc}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* ── Hyperparameters Header ── */}
              <div
                className="flex items-center justify-between px-6 py-3.5 border-t border-b border-[#1e2d45] cursor-pointer hover:bg-slate-900/30 transition-colors"
                onClick={() => setExpandedParams(e => !e)}
              >
                <div className="flex items-center gap-2">
                  <Cpu size={14} className={c.text} />
                  <p className="text-sm font-semibold text-slate-200">Hyperparameters</p>
                  <Badge variant={c.badge} className="text-[9px]">{activeModel.params.length} params</Badge>
                </div>
                <button className="text-slate-600 hover:text-slate-300 transition-colors">
                  {expandedParams ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
              </div>

              {/* ── Parameters Body ── */}
              {expandedParams && (
                <div className="p-6 space-y-5">
                  {activeModel.params.map((param, idx) => (
                    <div
                      key={param.key}
                      className={cn(
                        'rounded-xl border border-[#1e2d45]/60 bg-slate-950/40 p-4 transition-all duration-200',
                        'hover:border-slate-700/60'
                      )}
                    >
                      {param.type === 'slider' && (
                        <>
                          <Slider
                            label={param.label}
                            min={param.min!}
                            max={param.max!}
                            step={param.step}
                            value={paramValues[param.key] as number}
                            onChange={v => setParam(param.key, v)}
                            unit={param.unit}
                            color={activeModel.color}
                          />
                          <p className="text-[10px] text-slate-600 leading-relaxed mt-2 pl-0.5">
                            <Info size={9} className="inline-block mr-1 opacity-60 -translate-y-px" />
                            {param.description}
                          </p>
                        </>
                      )}
                      {param.type === 'select' && (
                        <>
                          <label className="text-sm text-slate-400 mb-2 block">{param.label}</label>
                          <select
                            value={paramValues[param.key] as string}
                            onChange={e => setParam(param.key, e.target.value)}
                            className={cn(
                              'w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300',
                              'focus:outline-none transition-colors',
                              `focus:border-${activeModel.color === 'emerald' ? 'emerald' : activeModel.color}-500/50`
                            )}
                          >
                            {param.options?.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                          <p className="text-[10px] text-slate-600 leading-relaxed mt-2 pl-0.5">
                            <Info size={9} className="inline-block mr-1 opacity-60 -translate-y-px" />
                            {param.description}
                          </p>
                        </>
                      )}
                    </div>
                  ))}

                  {/* Parameter summary */}
                  <div className="pt-4 border-t border-slate-900">
                    <div className="flex items-center gap-2 mb-3">
                      <BookOpen size={12} className="text-slate-600" />
                      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Current Config Preview</p>
                    </div>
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

              {/* ── Footer ── */}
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
          </div>

          {/* Right sidebar */}
          <div className="lg:col-span-1 space-y-4">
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

            {/* Sweep config */}
            <Card className="p-5">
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
