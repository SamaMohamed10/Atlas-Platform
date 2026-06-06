import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  Download, FlaskConical, Trophy, Loader2,
  AlertCircle, CheckCircle, BarChart3, ArrowUpRight,
  Target, Activity, Sigma, Layers,
} from 'lucide-react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
  ScatterChart, Scatter, Legend, BarChart, Bar, Cell
} from 'recharts';
import { cn } from '../utils/cn';
import { getState, loadExperiments, useAppStore } from '../store/appStore';
import { fetchDatasets, fetchExperiment, fetchPipeline } from '../services/api';
import type { DatasetItem, ExperimentItem, ExperimentMetrics, PipelineDetailResponse } from '../services/api';

// ── Helpers ───────────────────────────────────────────────────────────────────

function getStepLabel(step: any): string {
  if (typeof step === 'string') {
    return step.replace(/_/g, ' ');
  }
  const type = typeof step?.type === 'string' ? step.type : '';
  const params = step?.params || {};
  switch (type) {
    case 'rarefaction':
      return `Rarefaction (depth: ${params.minReadCount ?? 10000})`;
    case 'prevalence':
      if (params.prevalenceType === 'percentage') {
        return `Prevalence (>=${params.minPrevalencePct ?? 10}%)`;
      }
      return `Prevalence (>=${params.minPrevalenceCount ?? 5} samples)`;
    case 'zero_inflation':
      return `Pseudo-count (eps: ${params.epsilon ?? 1e-6})`;
    case 'multiplicative_replacement':
      return `Multiplicative Replacement (delta: ${params.delta ?? 1e-6})`;
    case 'clr_ilr':
      return 'CLR Transform';
    case 'alr_transform':
      return `ALR Transform (ref: ${params.referenceCol || 'default'})`;
    case 'ilr_transform':
      return 'ILR Transform';
    case 'batch_correction':
      return 'Batch Correction';
    case 'custom_filter':
      return `Custom Filter (${params.column || '?'} ${params.operator || '=='} ${params.value || ''})`;
    default:
      return type.replace(/_/g, ' ');
  }
}

function fmtDate(iso: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

function fmtDuration(secs: number | null) {
  if (secs == null) return '—';
  if (secs < 60) return `${secs.toFixed(1)}s`;
  return `${Math.floor(secs / 60)}m ${Math.round(secs % 60)}s`;
}

function formatKeyLabel(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function formatValue(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return value.toLocaleString();
    return value.toFixed(4);
  }
  if (Array.isArray(value)) return value.length ? value.join(', ') : '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function pickValue(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = source[key];
    if (value != null && value !== '') return value;
  }
  return null;
}

const EMPTY_METRICS: ExperimentMetrics = {
  accuracy: null,
  f1_weighted: null,
  roc_auc: null,
  silhouette: null,
  ari: null,
  nmi: null,
  calinski_harabasz: null,
  davies_bouldin: null,
  extra: null,
};

function normalizeExperiment(exp: ExperimentItem): ExperimentItem {
  const metrics = exp.metrics ?? EMPTY_METRICS;
  const extra = metrics.extra && typeof metrics.extra === 'object' && !Array.isArray(metrics.extra)
    ? metrics.extra
    : null;

  return {
    ...exp,
    model_type: exp.model_type ?? '',
    model_category: exp.model_category ?? '',
    preprocessing_steps: Array.isArray(exp.preprocessing_steps) ? exp.preprocessing_steps : [],
    metrics: {
      ...EMPTY_METRICS,
      ...metrics,
      extra,
    },
  };
}

function normalizePipelineDetail(detail: PipelineDetailResponse): PipelineDetailResponse {
  const rawPipeline = (detail as any).pipeline ?? {};
  const hyperparameters = rawPipeline.hyperparameters && typeof rawPipeline.hyperparameters === 'object' && !Array.isArray(rawPipeline.hyperparameters)
    ? rawPipeline.hyperparameters
    : null;

  return {
    pipeline: {
      pipeline_id: Number(rawPipeline.pipeline_id) || 0,
      name: typeof rawPipeline.name === 'string' ? rawPipeline.name : '',
      model_type: typeof rawPipeline.model_type === 'string' ? rawPipeline.model_type : null,
      hyperparameters,
      operations_queue: Array.isArray(rawPipeline.operations_queue) ? rawPipeline.operations_queue : [],
    },
    experiments: Array.isArray((detail as any).experiments)
      ? (detail as any).experiments.map(normalizeExperiment)
      : [],
  };
}

type MetricRow = {
  key: string;
  label: string;
  value: number | null;
  description: string;
  range: string;
  icon: typeof Target;
  good: 'high' | 'low' | null
  desc?: string;
};

function buildMetricRows(metrics: ExperimentMetrics, _cat: string): MetricRow[] {
  const rows: MetricRow[] = [];
  const push = (
    key: string, label: string, value: number | null,
    desc: string, range: string, icon: typeof Target, good: 'high' | 'low' | null
  ) => { if (value != null && !isNaN(Number(value))) rows.push({ key, label, value, desc, description: desc, range, icon, good }); };

  const extra = metrics.extra ?? {};
  const ex = (k: string): number | null => {
    const v = extra[k]; if (v == null) return null;
    const n = Number(v); return isNaN(n) ? null : n;
  };

  // ── Supervised ─────────────────────────────────────────────────────────────
  push('accuracy',     'Accuracy',     metrics.accuracy,     'Fraction of correctly classified samples. 1.0 = perfect.',            '[0, 1]',  Target,     'high');
  push('f1_weighted',  'F1 (Weighted)', metrics.f1_weighted,  'Harmonic mean of precision & recall weighted by class frequency.',   '[0, 1]',  Activity,   'high');
  push('roc_auc',      'ROC-AUC',      metrics.roc_auc,      'Area under ROC curve. 0.5 = random guessing, 1.0 = perfect.',        '[0, 1]',  BarChart3,  'high');

  // ── Clustering / unsupervised ──────────────────────────────────────────────
  push('silhouette',        'Silhouette Score',   metrics.silhouette,        'How tightly samples fit their cluster vs others. ≥0.5 = strong.',  '[-1, 1]', Layers,     'high');
  push('ari',               'Adjusted Rand Index',metrics.ari,               'Clustering vs ground-truth agreement, chance-corrected.',          '[-1, 1]', CheckCircle,'high');
  push('nmi',               'NMI',                metrics.nmi,               'Normalised Mutual Information between clusters and labels.',        '[0, 1]',  Sigma,      'high');
  push('calinski_harabasz', 'Calinski-Harabász',  metrics.calinski_harabasz, 'Between-cluster / within-cluster dispersion. Higher = tighter.',   '[0, ∞]',  BarChart3,  'high');
  push('davies_bouldin',    'Davies-Bouldin',      metrics.davies_bouldin,   'Avg inter-cluster similarity. Lower = more separated.',            '[0, ∞]',  BarChart3,  'low');
  push('dunn_index',        'Dunn Index',         ex('dunn_index'),          'Min inter-cluster distance / max intra-cluster distance. Higher = better.', '[0, ∞]',  Target,     'high');

  // ── Extra scalars from unsupervised trainers ────────────────────────────────
  push('inertia',           'K-Means Inertia',    ex('inertia'),           'Sum of squared distances to centres. Lower = tighter clusters.',   '[0, ∞]',  BarChart3,  'low');
  push('n_clusters_found',  'Clusters Found',     ex('n_clusters_found'),  'Number of distinct clusters the algorithm identified.',            '[1, ∞]',  Layers,     null);
  push('noise_points',      'Noise / Outliers',   ex('noise_points'),      'Samples not assigned to any cluster (DBSCAN).',                    '[0, n]',  AlertCircle,null);
  push('cumulative_variance_explained','Cumulative Variance', ex('cumulative_variance_explained'), 'Fraction of variance captured by the selected principal components.', '[0, 1]', BarChart3, 'high');
  push('reconstruction_mse','Reconstruction MSE', ex('reconstruction_mse'),'Autoencoder mean squared error. Lower = better reconstruction.',   '[0, ∞]',  Activity,   'low');
  push('reconstruction_mae','Reconstruction MAE', ex('reconstruction_mae'),'Autoencoder mean absolute error.',                                  '[0, ∞]',  Activity,   'low');

  // ── Self-supervised ────────────────────────────────────────────────────────
  push('contrastive_alignment',      'Contrastive Alignment',      ex('contrastive_alignment'),      'SimCLR: cosine similarity between augmented view pairs. Higher = better.',   '[-1, 1]', Activity,   'high');
  push('representation_uniformity',  'Representation Uniformity',  ex('representation_uniformity'),  'SimCLR: spread of embeddings on hypersphere. Less negative = more uniform.',  '[-∞, 0]', Sigma,      null);
  push('masked_reconstruction_mse',  'Masked Recon. MSE',          ex('masked_reconstruction_mse'),  'MAE: reconstruction error on 50%-masked features only.',                      '[0, ∞]',  Activity,   'low');
  push('masked_reconstruction_mae',  'Masked Recon. MAE',          ex('masked_reconstruction_mae'),  'MAE: mean absolute error on masked positions.',                               '[0, ∞]',  Activity,   'low');
  push('reconstruction_r2',          'Reconstruction R²',          ex('reconstruction_r2'),           'MAE: fraction of masked variance explained by reconstruction.',               '[0, 1]',  BarChart3,  'high');
  push('temporal_consistency',       'Temporal Consistency',       ex('temporal_consistency'),        'TS2Vec: avg cosine similarity between consecutive time-window embeddings.',   '[-1, 1]', Activity,   'high');
  push('cpc_nce_accuracy',           'CPC NCE Accuracy',           ex('cpc_nce_accuracy'),            'CPC: fraction of samples where matched target ranks highest by similarity.', '[0, 1]',  Target,     'high');
  push('predictive_r2',              'Predictive R²',              ex('predictive_r2'),               'CPC: how well context embeddings predict future-step targets.',               '[0, 1]',  BarChart3,  'high');
  push('n_components_learned',       'Latent Dimensions',          ex('n_components_learned'),        'Number of learned embedding dimensions.',                                      '[1, ∞]',  Layers,     null);

  // ── Statistical / alpha diversity ──────────────────────────────────────────
  push('mean_shannon',  'Mean Shannon Entropy', ex('mean_shannon'),  'Avg per-sample α-diversity. Higher = richer, more even community.',    '[0, ∞]',  Activity,  'high');
  push('std_shannon',   'Shannon Std Dev',      ex('std_shannon'),   'Spread of per-sample entropy across the cohort.',                       '[0, ∞]',  Activity,  null);
  push('min_shannon',   'Min Shannon',          ex('min_shannon'),   'Least diverse sample in the cohort.',                                   '[0, ∞]',  Activity,  null);
  push('max_shannon',   'Max Shannon',          ex('max_shannon'),   'Most diverse sample in the cohort.',                                    '[0, ∞]',  Activity,  null);
  push('mean_richness', 'Mean Taxon Richness',  ex('mean_richness'), 'Average number of observed taxa per sample.',                           '[0, ∞]',  Layers,    'high');
  push('mean_evenness', 'Pielou Evenness',      ex('mean_evenness'), 'Pielou\'s J: 1.0 = perfectly even abundance distribution.',            '[0, 1]',  Sigma,     'high');

  // ── Beta diversity ──────────────────────────────────────────────────────────
  push('mean_bray_curtis', 'Mean Bray-Curtis',   ex('mean_bray_curtis'), 'Avg β-dissimilarity. 0 = identical communities, 1 = no overlap.',  '[0, 1]',  Sigma,    null);
  push('std_bray_curtis',  'Bray-Curtis Std Dev',ex('std_bray_curtis'),  'Spread of pairwise dissimilarity across the cohort.',              '[0, 1]',  Sigma,    null);

  // ── Differential abundance ──────────────────────────────────────────────────
  push('n_significant_proxy','Diff. Abundant Taxa',  ex('n_significant_proxy'), 'Taxa in top-10% variance — proxy for differential abundance.', '[0, n]',  Target,   'high');
  push('pct_significant',    '% Taxa Significant',   ex('pct_significant'),     'Percentage of taxa flagged as differentially abundant.',        '[0, 100]',BarChart3,'high');
  push('n_taxa_tested',      'Total Taxa Tested',    ex('n_taxa_tested'),       'Total number of taxa evaluated in this analysis.',              '[0, n]',  Layers,   null);

  return rows;
}

function metricGrade(value: number, range: string, good: 'high' | 'low' | null): 'excellent' | 'good' | 'fair' | 'neutral' {
  if (good == null) return 'neutral';
  // Determine if value is in [0,1] range
  const isNormalized = range.includes('1]') && range.startsWith('[');
  if (!isNormalized) return 'neutral';
  const v = good === 'low' ? 1 - value : value;
  if (v >= 0.8) return 'excellent';
  if (v >= 0.6) return 'good';
  if (v >= 0.4) return 'fair';
  return 'neutral';
}

const gradeStyle = {
  excellent: { bar: 'bg-emerald-400', text: 'text-emerald-400', label: 'Excellent' },
  good:      { bar: 'bg-cyan-400',    text: 'text-cyan-400',    label: 'Good' },
  fair:      { bar: 'bg-amber-400',   text: 'text-amber-400',   label: 'Fair' },
  neutral:   { bar: 'bg-slate-600',   text: 'text-slate-400',   label: '' },
};

// ── Metric visualization ──────────────────────────────────────────────────────

function TrainingLossChart({ extra }: { extra: Record<string, any> }) {
  const keyMap = {
    loss_curve: 'Loss Curve',
    contrastive_loss_per_epoch: 'Contrastive Loss',
    info_nce_loss_per_epoch: 'InfoNCE Loss',
    masked_loss_per_epoch: 'Masked Recon Loss',
    temporal_contrastive_loss_per_epoch: 'Temporal Loss',
    contextual_loss_per_epoch: 'Contextual Loss',
    cross_domain_loss_per_epoch: 'Cross Domain Loss',
    intra_domain_loss_per_epoch: 'Intra Domain Loss',
  };

  const activeKeys = useMemo(() => {
    return Object.entries(keyMap)
      .filter(([key]) => Array.isArray(extra[key]) && extra[key].length > 0)
      .map(([key, label]) => ({ key, label }));
  }, [extra]);

  if (activeKeys.length === 0) return null;

  const maxLength = Math.max(...activeKeys.map(({ key }) => extra[key].length));

  const chartData = Array.from({ length: maxLength }, (_, idx) => {
    const row: Record<string, any> = { epoch: idx + 1 };
    for (const { key } of activeKeys) {
      if (idx < extra[key].length) {
        row[key] = extra[key][idx];
      }
    }
    return row;
  });

  const colors = ['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#3b82f6'];

  return (
    <Card className="p-5 mb-6 bg-slate-900/40 border-slate-800/70">
      <div className="flex items-center gap-2 mb-4">
        <Activity size={16} className="text-cyan-400" />
        <p className="text-sm font-bold text-slate-200">Training Loss Progression</p>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
            <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="epoch" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
            <RechartsTooltip 
              contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
              itemStyle={{ fontSize: '12px' }}
              labelStyle={{ color: '#94a3b8', fontSize: '12px' }}
              formatter={(value: any) => [typeof value === 'number' ? value.toFixed(4) : value]}
            />
            {activeKeys.map(({ key, label }, index) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                name={label}
                stroke={colors[index % colors.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
              />
            ))}
            {activeKeys.length > 1 && (
              <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '11px', color: '#94a3b8', paddingTop: '10px' }} />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed text-center">
        The chart above visualizes the model's loss curve during training. A steadily decreasing curve indicates that the model is learning successfully over time.
      </div>
    </Card>
  );
}

function EmbeddingScatterChart({ extra }: { extra: Record<string, any> }) {
  const rawData = extra.scatter_data;

  // Group data by label so that we can have separate Scatters, or we can use a single Scatter with custom colors per Cell.
  const groups = useMemo(() => {
    if (!Array.isArray(rawData) || rawData.length === 0) return {};
    const map: Record<string, typeof rawData> = {};
    for (const pt of rawData) {
      const lbl = pt.label ?? 'Unknown';
      if (!map[lbl]) {
        map[lbl] = [];
      }
      map[lbl].push(pt);
    }
    return map;
  }, [rawData]);

  if (!Array.isArray(rawData) || rawData.length === 0) return null;

  const colors = [
    '#22d3ee', // Cyan
    '#a855f7', // Purple
    '#f43f5e', // Rose
    '#10b981', // Emerald
    '#f59e0b', // Amber
    '#3b82f6', // Blue
    '#ec4899', // Pink
    '#14b8a6', // Teal
    '#6366f1', // Indigo
    '#84cc16', // Lime
  ];

  const groupNames = Object.keys(groups);

  return (
    <Card className="p-5 mb-6 bg-slate-900/40 border-slate-800/70">
      <div className="flex items-center gap-2 mb-4">
        <Activity size={16} className="text-cyan-400" />
        <p className="text-sm font-bold text-slate-200">2D Projection / Embedding Space</p>
      </div>
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
            <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={true} />
            <XAxis type="number" dataKey="x" name="Dimension 1" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
            <YAxis type="number" dataKey="y" name="Dimension 2" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={['auto', 'auto']} />
            <RechartsTooltip
              cursor={{ strokeDasharray: '3 3' }}
              contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
              itemStyle={{ color: '#22d3ee' }}
              labelStyle={{ color: '#94a3b8', fontSize: '12px' }}
              formatter={(value: any, name: any) => [typeof value === 'number' ? value.toFixed(4) : value, name]}
            />
            {groupNames.map((groupName, index) => (
              <Scatter
                key={groupName}
                name={groupName}
                data={groups[groupName]}
                fill={colors[index % colors.length]}
                shape="circle"
              />
            ))}
            <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '11px', color: '#94a3b8', paddingTop: '10px' }} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed text-center">
        This scatter plot visualizes the dataset in 2D space generated by the dimensionality reduction model. Points are colored based on their classification label or source metadata, letting you check how well samples cluster or separate.
      </div>
    </Card>
  );
}

function ConfusionMatrixHeatmap({ extra }: { extra: Record<string, any> }) {
  const matrix = extra.confusion_matrix;
  const classNames = extra.class_names;

  if (!Array.isArray(matrix) || !Array.isArray(classNames) || matrix.length === 0 || classNames.length === 0) {
    return null;
  }

  const n = classNames.length;

  // Compute row sums for percentages
  const rowSums = matrix.map((row: any) => {
    if (!Array.isArray(row)) return 0;
    return row.reduce((sum: number, val: any) => sum + (Number(val) || 0), 0);
  });

  return (
    <Card className="p-5 mb-6 bg-slate-900/40 border-slate-800/70">
      <div className="flex items-center gap-2 mb-4">
        <Layers size={16} className="text-cyan-400" />
        <p className="text-sm font-bold text-slate-200">Confusion Matrix Heatmap</p>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[500px] select-none">
          {/* Header Row */}
          <div className="grid grid-cols-[120px_1fr] gap-2 items-center mb-1">
            <div className="text-[10px] font-semibold text-slate-500 text-right pr-2">True \ Pred</div>
            <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
              {classNames.map((name) => (
                <div key={name} className="text-[10px] font-bold text-slate-400 text-center truncate px-1" title={name}>
                  {name}
                </div>
              ))}
            </div>
          </div>

          {/* Matrix Rows */}
          <div className="space-y-1">
            {classNames.map((trueName, i) => {
              const rowSum = rowSums[i] || 1;
              return (
                <div key={trueName} className="grid grid-cols-[120px_1fr] gap-2 items-stretch">
                  {/* True label header */}
                  <div className="text-[10px] font-bold text-slate-400 flex items-center justify-end pr-2 text-right truncate" title={trueName}>
                    {trueName}
                  </div>

                  {/* Matrix cells */}
                  <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
                    {classNames.map((predName, j) => {
                      const value = Number(matrix[i]?.[j]) || 0;
                      const percentage = ((value / rowSum) * 100).toFixed(1);
                      const isDiagonal = i === j;
                      const cellStyle = isDiagonal
                        ? value > 0 
                          ? { backgroundColor: `rgba(6, 182, 212, ${Math.max(0.15, value / rowSum)})`, border: '1px solid rgba(6, 182, 212, 0.4)' }
                          : { backgroundColor: 'transparent', border: '1px solid rgba(51, 65, 85, 0.4)' }
                        : value > 0
                          ? { backgroundColor: `rgba(244, 63, 94, ${Math.max(0.1, value / rowSum * 0.8)})`, border: '1px solid rgba(244, 63, 94, 0.3)' }
                          : { backgroundColor: 'transparent', border: '1px solid rgba(51, 65, 85, 0.4)' };

                      return (
                        <div
                          key={predName}
                          style={cellStyle}
                          className="aspect-square rounded-lg flex flex-col items-center justify-center p-2 text-center transition-all duration-200 hover:scale-[1.03] group relative cursor-pointer"
                        >
                          <span className="text-sm font-bold text-slate-100">{value}</span>
                          <span className="text-[9px] text-slate-400 mt-0.5">{percentage}%</span>

                          {/* Hover tooltip */}
                          <div className="absolute z-20 hidden group-hover:block bg-slate-950 border border-slate-800 text-[10px] text-slate-300 rounded-lg p-2 shadow-xl -top-12 left-1/2 -translate-x-1/2 whitespace-nowrap">
                            True: <span className="font-semibold text-slate-100">{trueName}</span><br />
                            Predicted: <span className="font-semibold text-slate-100">{predName}</span><br />
                            Count: <span className="font-semibold text-cyan-400">{value}</span> ({percentage}%)
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed text-center">
        The confusion matrix maps true classes (rows) against predicted classes (columns). Strong diagonal values (colored in <span className="text-cyan-400 font-semibold">cyan</span>) indicate correct classifications, while off-diagonal cells (colored in <span className="text-rose-400 font-semibold">rose</span>) expose classification errors.
      </div>
    </Card>
  );
}

function ClassificationReportChart({ extra }: { extra: Record<string, any> }) {
  const report = extra.classification_report;

  const data = useMemo(() => {
    if (!report || typeof report !== 'object') return [];
    return Object.entries(report)
      .filter(([key]) => key !== 'accuracy' && key !== 'macro avg' && key !== 'weighted avg')
      .map(([className, val]: [string, any]) => ({
        name: className,
        Precision: Number(val?.['precision']) || 0,
        Recall: Number(val?.['recall']) || 0,
        'F1-Score': Number(val?.['f1-score']) || 0,
      }));
  }, [report]);

  if (!report || typeof report !== 'object') return null;
  if (data.length === 0) return null;

  return (
    <Card className="p-5 mb-6 bg-slate-900/40 border-slate-800/70">
      <div className="flex items-center gap-2 mb-4">
        <Activity size={16} className="text-cyan-400" />
        <p className="text-sm font-bold text-slate-200">Per-Class Performance Metrics</p>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, bottom: 5, left: -20 }}>
            <CartesianGrid stroke="#334155" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} domain={[0, 1]} ticks={[0, 0.2, 0.4, 0.6, 0.8, 1.0]} />
            <RechartsTooltip
              contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
              itemStyle={{ fontSize: '12px' }}
              labelStyle={{ color: '#94a3b8', fontSize: '12px', fontWeight: 'bold' }}
              formatter={(value: any) => [typeof value === 'number' ? value.toFixed(4) : value, '']}
            />
            <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '11px', color: '#94a3b8', paddingTop: '10px' }} />
            <Bar dataKey="Precision" fill="#22d3ee" radius={[4, 4, 0, 0]} />
            <Bar dataKey="Recall" fill="#a855f7" radius={[4, 4, 0, 0]} />
            <Bar dataKey="F1-Score" fill="#10b981" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed text-center">
        This chart displays the precision, recall, and F1-score for each class. Precision is the ratio of true positives to all predicted positives; recall is the ratio of true positives to all actual positives; F1-score is the harmonic mean of both.
      </div>
    </Card>
  );
}

function FeatureImportanceChart({ extra }: { extra: Record<string, any> }) {
  const topFeatures = extra.top_features;

  const data = useMemo(() => {
    if (!topFeatures || typeof topFeatures !== 'object') return [];
    return Object.entries(topFeatures)
      .map(([feature, val]) => ({
        name: feature,
        Importance: Number(val) || 0,
      }))
      .sort((a, b) => b.Importance - a.Importance)
      .slice(0, 10);
  }, [topFeatures]);

  if (!topFeatures || typeof topFeatures !== 'object') return null;
  if (data.length === 0) return null;

  return (
    <Card className="p-5 mb-6 bg-slate-900/40 border-slate-800/70">
      <div className="flex items-center gap-2 mb-4">
        <Target size={16} className="text-cyan-400" />
        <p className="text-sm font-bold text-slate-200">Top Taxon Feature Importances</p>
      </div>

      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 10, right: 20, bottom: 10, left: 60 }}
          >
            <CartesianGrid stroke="#334155" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
            <YAxis
              type="category"
              dataKey="name"
              stroke="#64748b"
              fontSize={10}
              tickLine={false}
              axisLine={false}
              width={100}
            />
            <RechartsTooltip
              contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
              itemStyle={{ color: '#22d3ee' }}
              labelStyle={{ color: '#94a3b8', fontSize: '11px', fontWeight: 'bold' }}
              formatter={(value: any) => [typeof value === 'number' ? value.toFixed(4) : value, 'Importance']}
            />
            <Bar dataKey="Importance" fill="#06b6d4" radius={[0, 4, 4, 0]}>
              {data.map((entry, index) => {
                return <Cell key={`cell-${index}`} fill={`rgba(6, 182, 212, ${1 - index * 0.08})`} />;
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-4 p-3 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400 leading-relaxed text-center">
        This chart shows the top 10 most influential features used by the model to classify or segment microbiome samples. Higher values indicate that changes in that feature's abundance had a greater impact on the model's decisions.
      </div>
    </Card>
  );
}

// ── Metric card ───────────────────────────────────────────────────────────────

function MetricCard({ row }: { row: MetricRow }) {
  const grade = metricGrade(row.value!, row.range, row.good);
  const style = gradeStyle[grade];
  const barWidth = row.range.includes('1]') && row.range.startsWith('[')
    ? Math.max(0, Math.min(100, row.value! * 100))
    : null;

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
            <row.icon size={15} className="text-slate-400" />
          </div>
          <div>
            <p className="text-xs text-slate-500">{row.label}</p>
            <p className={cn('text-2xl font-bold mt-0.5', style.text)}>
              {row.value!.toFixed(4)}
            </p>
          </div>
        </div>
        <div className="text-right">
          <Badge variant="muted" className="text-[9px]">{row.range}</Badge>
          {style.label && (
            <p className={cn('text-[10px] font-semibold mt-1', style.text)}>{style.label}</p>
          )}
        </div>
      </div>

      {barWidth != null && (
        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden mb-3">
          <div
            className={cn('h-full rounded-full transition-all duration-700', style.bar)}
            style={{ width: `${barWidth}%` }}
          />
        </div>
      )}

      <p className="text-[11px] text-slate-500 leading-relaxed">{row.desc ?? row.description}</p>
    </Card>
  );
}

// ── Export preview modal ──────────────────────────────────────────────────────

function ExportModal({
  open, exp, metricRows, onClose,
}: {
  open: boolean;
  exp: ExperimentItem | null;
  metricRows: MetricRow[];
  onClose: () => void;
}) {
  if (!open || !exp) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="text-base font-semibold text-slate-100">Export — {exp.experiment_name}</h3>
            <p className="text-xs text-slate-500">Pipeline, model, and all evaluation metrics.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500 mb-1">Experiment</p>
            <p className="text-sm font-semibold text-slate-200">{exp.experiment_name}</p>
            <div className="flex gap-2 mt-2 flex-wrap">
              <Badge variant="muted">{exp.model_type}</Badge>
              <Badge variant="muted">{exp.model_category}</Badge>
              <Badge variant="muted">{exp.status}</Badge>
            </div>
          </Card>


          <Card className="p-4">
            <p className="text-xs text-slate-500 mb-2">Preprocessing Pipeline</p>
            <div className="flex flex-wrap gap-2">
              {exp.preprocessing_steps.length === 0
                ? <Badge variant="muted">No steps</Badge>
                : exp.preprocessing_steps.map((s, idx) => (
                    <Badge key={typeof s === 'string' ? s + idx : (s.id || idx)} variant="muted">
                      {getStepLabel(s)}
                    </Badge>
                  ))}
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-slate-500 mb-3">Evaluation Metrics</p>
            <div className="grid grid-cols-2 gap-2">
              {metricRows.map(row => (
                <div key={row.key} className="flex items-center justify-between rounded-xl border border-slate-800 px-3 py-2">
                  <div>
                    <p className="text-xs text-slate-500">{row.label}</p>
                    <p className="text-[10px] text-slate-600">{row.range}</p>
                  </div>
                  <p className="text-sm font-bold text-cyan-400">{row.value!.toFixed(4)}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <p className="text-xs text-slate-500 mb-1">Run Details</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-slate-600">Date: </span><span className="text-slate-300">{fmtDate(exp.created_at)}</span></div>
              <div><span className="text-slate-600">Duration: </span><span className="text-slate-300">{fmtDuration(exp.duration_seconds)}</span></div>
              <div><span className="text-slate-600">Status: </span><span className="text-slate-300 capitalize">{exp.status}</span></div>
              <div><span className="text-slate-600">Experiment ID: </span><span className="text-slate-300">#{exp.experiment_id}</span></div>
            </div>
          </Card>
        </div>

        <div className="flex items-center justify-end gap-2 mt-5">
          <Button
            variant="outline" size="sm" icon={<Download size={12} />}
            onClick={() => {
              const blob = new Blob([JSON.stringify({ experiment: exp, metrics: metricRows }, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${exp.experiment_name.replace(/\s+/g, '_')}_results.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download JSON
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────


// ── Insights panel ────────────────────────────────────────────────────────────

function InsightsPanel({ exp }: { exp: ExperimentItem }) {
  const insights: { icon: string; color: string; text: string }[] = [];

  const m = exp.metrics;
  const extra = m.extra ?? {};

  // Supervised insights
  if (m.accuracy != null) {
    const pct = (m.accuracy * 100).toFixed(1);
    if (m.accuracy >= 0.85) insights.push({ icon: '🎯', color: 'emerald', text: `Strong classification: ${pct}% accuracy on ${extra['target_column'] ?? 'the target'}. The model reliably distinguishes between ${extra['n_classes'] ?? 'the'} classes.` });
    else if (m.accuracy >= 0.70) insights.push({ icon: '📊', color: 'cyan', text: `Moderate classification: ${pct}% accuracy. Consider additional preprocessing or hyperparameter tuning.` });
    else insights.push({ icon: '⚠️', color: 'amber', text: `Low accuracy (${pct}%). The classes may be highly overlapping in microbiome feature space.` });
  }
  if (m.roc_auc != null) {
    if (m.roc_auc >= 0.9) insights.push({ icon: '🏆', color: 'emerald', text: `Excellent discrimination (ROC-AUC ${m.roc_auc.toFixed(3)}). The model strongly separates the classes.` });
    else if (m.roc_auc >= 0.75) insights.push({ icon: '📈', color: 'cyan', text: `Good discrimination (ROC-AUC ${m.roc_auc.toFixed(3)}). The microbiome profile is informative for this classification task.` });
  }
  if (m.f1_weighted != null && m.accuracy != null) {
    const gap = Math.abs(m.f1_weighted - m.accuracy);
    if (gap > 0.05) insights.push({ icon: '⚖️', color: 'amber', text: `Accuracy vs F1 gap of ${(gap*100).toFixed(1)}% suggests class imbalance. The model may perform better on the majority class.` });
  }

  // Clustering insights
  if (m.silhouette != null) {
    if (m.silhouette >= 0.5) insights.push({ icon: '🔵', color: 'emerald', text: `Strong cluster separation (Silhouette ${m.silhouette.toFixed(3)}). The microbiome samples form distinct, well-separated groups.` });
    else if (m.silhouette >= 0.25) insights.push({ icon: '🔵', color: 'cyan', text: `Moderate clustering (Silhouette ${m.silhouette.toFixed(3)}). Some cluster overlap exists — consider increasing k or trying DBSCAN.` });
    else insights.push({ icon: '🔵', color: 'amber', text: `Weak clustering (Silhouette ${m.silhouette.toFixed(3)}). The data may not have strong natural groupings at this resolution.` });
  }

  // PCA insights
  const cumVar = extra['cumulative_variance_explained'];
  if (cumVar != null) {
    const pct = (Number(cumVar) * 100).toFixed(1);
    if (Number(cumVar) >= 0.8) insights.push({ icon: '📐', color: 'emerald', text: `${pct}% of microbiome variance is captured. This is a high-quality low-dimensional representation.` });
    else if (Number(cumVar) >= 0.5) insights.push({ icon: '📐', color: 'cyan', text: `${pct}% of variance captured. Increasing components may improve downstream classification.` });
    else insights.push({ icon: '📐', color: 'amber', text: `Only ${pct}% of variance captured. The microbiome signal is spread across many dimensions.` });
  }

  // SSL insights
  const align = extra['contrastive_alignment'];
  if (align != null) insights.push({ icon: '🔗', color: Number(align) > 0.7 ? 'emerald' : 'cyan', text: `SimCLR alignment score ${Number(align).toFixed(3)}: augmented views of the same sample are ${Number(align) > 0.7 ? 'strongly' : 'moderately'} similar in embedding space.` });

  const nceAcc = extra['cpc_nce_accuracy'];
  if (nceAcc != null) insights.push({ icon: '🎰', color: Number(nceAcc) > 0.5 ? 'emerald' : 'amber', text: `CPC correctly identifies ${(Number(nceAcc)*100).toFixed(1)}% of target samples from context. ${Number(nceAcc) > 0.5 ? 'The temporal structure is learnable.' : 'Consider longer context windows.'}` });

  const tempCons = extra['temporal_consistency'];
  if (tempCons != null) insights.push({ icon: '⏱️', color: Number(tempCons) > 0.5 ? 'emerald' : 'cyan', text: `TS2Vec temporal consistency ${Number(tempCons).toFixed(3)}: consecutive time windows are ${Number(tempCons) > 0.5 ? 'highly similar' : 'moderately correlated'} in embedding space.` });

  // Alpha diversity insights
  const shannon = extra['mean_shannon'];
  if (shannon != null) {
    const h = Number(shannon);
    if (h > 3.0) insights.push({ icon: '🌿', color: 'emerald', text: `High mean α-diversity (Shannon H = ${h.toFixed(3)}). The cohort has richly diverse microbiomes — typically associated with good gut health.` });
    else if (h > 2.0) insights.push({ icon: '🌿', color: 'cyan', text: `Moderate α-diversity (Shannon H = ${h.toFixed(3)}). Typical for a mixed clinical cohort.` });
    else insights.push({ icon: '🌿', color: 'amber', text: `Low α-diversity (Shannon H = ${h.toFixed(3)}). Some samples may be dysbiotic. Check richness and evenness metrics.` });
  }

  const evenness = extra['mean_evenness'];
  if (evenness != null) {
    const j = Number(evenness);
    if (j > 0.8) insights.push({ icon: '⚖️', color: 'emerald', text: `High Pielou evenness (J = ${j.toFixed(3)}): taxa are evenly distributed — no single taxon dominates.` });
    else if (j < 0.5) insights.push({ icon: '⚖️', color: 'amber', text: `Low evenness (J = ${j.toFixed(3)}): a few dominant taxa are driving the community signal.` });
  }

  // Beta diversity
  const bcMean = extra['mean_bray_curtis'];
  if (bcMean != null) {
    const bc = Number(bcMean);
    if (bc > 0.7) insights.push({ icon: '🗺️', color: 'amber', text: `High β-diversity (Bray-Curtis = ${bc.toFixed(3)}). Large inter-sample differences — the cohort is compositionally heterogeneous.` });
    else if (bc > 0.4) insights.push({ icon: '🗺️', color: 'cyan', text: `Moderate β-diversity (Bray-Curtis = ${bc.toFixed(3)}). Typical inter-subject variability.` });
    else insights.push({ icon: '🗺️', color: 'emerald', text: `Low β-diversity (Bray-Curtis = ${bc.toFixed(3)}). Samples share similar community structures.` });
  }

  // Differential abundance
  const pctSig = extra['pct_significant'];
  if (pctSig != null) {
    const p = Number(pctSig);
    const groupComp = extra['group_comparison'] ? ` (${extra['group_comparison']})` : '';
    if (p > 20) insights.push({ icon: '🔬', color: 'emerald', text: `${p.toFixed(1)}% of taxa show high variance${groupComp} — substantial differential abundance signal in this dataset.` });
    else insights.push({ icon: '🔬', color: 'cyan', text: `${p.toFixed(1)}% of taxa flagged as variable${groupComp}. Focused analyses with grouping metadata may increase sensitivity.` });
  }

  // Warning
  const warning = extra['_warning'];
  if (warning) insights.push({ icon: '⚠️', color: 'amber', text: String(warning) });

  if (insights.length === 0) return null;

  const colorMap2: Record<string, string> = {
    emerald: 'border-emerald-500/20 bg-emerald-500/5',
    cyan:    'border-cyan-500/20 bg-cyan-500/5',
    amber:   'border-amber-500/20 bg-amber-500/5',
    rose:    'border-rose-500/20 bg-rose-500/5',
  };
  const textMap: Record<string, string> = {
    emerald: 'text-emerald-300', cyan: 'text-cyan-300',
    amber: 'text-amber-300', rose: 'text-rose-300',
  };

  return (
    <Card className="p-5">
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-2">
        💡 Insights & Interpretation
      </p>
      <div className="space-y-3">
        {insights.map((ins, i) => (
          <div key={i} className={`rounded-xl border p-3.5 ${colorMap2[ins.color] ?? colorMap2.cyan}`}>
            <p className={`text-xs leading-relaxed ${textMap[ins.color] ?? textMap.cyan}`}>
              <span className="mr-2">{ins.icon}</span>{ins.text}
            </p>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function Evaluation() {
  const navigate = useNavigate();
  const location = useLocation();
  useAppStore();

  const params = new URLSearchParams(location.search);
  const experimentIdParam = params.get('experiment');
  const routeExperimentId = experimentIdParam ? Number(experimentIdParam) : null;
  const initialId = routeExperimentId && Number.isFinite(routeExperimentId) ? routeExperimentId : null;

  const { experiments, experimentsLoading } = getState();

  const [selectedId, setSelectedId] = useState<number | null>(initialId);
  const [detailExp, setDetailExp] = useState<ExperimentItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [pipelineDetail, setPipelineDetail] = useState<PipelineDetailResponse | null>(null);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [datasetDetail, setDatasetDetail] = useState<DatasetItem | null>(null);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  // Load experiments list on mount if not already loaded
  useEffect(() => {
    if (experiments.length === 0 && !experimentsLoading) {
      void loadExperiments();
    }
  }, []);

  useEffect(() => {
    if (initialId) {
      setSelectedId(initialId);
    }
  }, [initialId]);

  // Auto-select first experiment if none selected
  useEffect(() => {
    if (!selectedId && experiments.length > 0) {
      setSelectedId(experiments[0].experiment_id);
    }
  }, [experiments, selectedId]);

  // Fetch detail whenever selection changes
  useEffect(() => {
    if (!selectedId) return;

    // Try local store first (instant)
    const local = experiments.find(e => e.experiment_id === selectedId) ?? null;
    if (local) setDetailExp(normalizeExperiment(local));

    // Always re-fetch from server for accuracy
    setDetailLoading(true);
    setDetailError(null);
    fetchExperiment(selectedId)
      .then(exp => {
        setDetailExp(normalizeExperiment(exp));
        setDetailLoading(false);
      })
      .catch(err => {
        setDetailError(err instanceof Error ? err.message : 'Failed to load experiment.');
        setDetailLoading(false);
      });
  }, [selectedId]);

  const datasetId = useMemo(() => {
    if (!detailExp) return null;
    const extra = (detailExp.metrics.extra ?? {}) as Record<string, unknown>;
    const raw = extra['data_id'] ?? extra['dataset_id'];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '' && !Number.isNaN(Number(raw))) return Number(raw);
    return null;
  }, [detailExp]);

  useEffect(() => {
    if (!detailExp?.pipeline_id) return;
    let active = true;
    setPipelineLoading(true);
    setPipelineError(null);
    fetchPipeline(detailExp.pipeline_id)
      .then(res => {
        if (!active) return;
        setPipelineDetail(normalizePipelineDetail(res));
        setPipelineLoading(false);
      })
      .catch(err => {
        if (!active) return;
        setPipelineError(err instanceof Error ? err.message : 'Failed to load pipeline details.');
        setPipelineLoading(false);
      });
    return () => { active = false; };
  }, [detailExp?.pipeline_id]);

  useEffect(() => {
    if (!datasetId) {
      setDatasetDetail(null);
      setDatasetError(null);
      setDatasetLoading(false);
      return;
    }
    let active = true;
    setDatasetLoading(true);
    setDatasetError(null);
    fetchDatasets()
      .then(items => {
        if (!active) return;
        const match = items.find(item => item.data_id === datasetId) ?? null;
        setDatasetDetail(match);
        if (!match) setDatasetError('Dataset not found for this experiment.');
        setDatasetLoading(false);
      })
      .catch(err => {
        if (!active) return;
        setDatasetError(err instanceof Error ? err.message : 'Failed to load dataset details.');
        setDatasetLoading(false);
      });
    return () => { active = false; };
  }, [datasetId]);

  const metricRows = useMemo(
    () => detailExp ? buildMetricRows(detailExp.metrics, detailExp.model_category) : [],
    [detailExp]
  );

  const overallGrade = useMemo(() => {
    if (!metricRows.length) return null;
    const normalized = metricRows.filter(r => r.range.startsWith('[') && r.range.includes('1]'));
    if (!normalized.length) return null;
    const avg = normalized.reduce((sum, r) => sum + (r.good === 'low' ? 1 - r.value! : r.value!), 0) / normalized.length;
    if (avg >= 0.8) return { label: 'Excellent', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30' };
    if (avg >= 0.6) return { label: 'Good',      color: 'text-cyan-400',    bg: 'bg-cyan-500/10',    border: 'border-cyan-500/30' };
    if (avg >= 0.4) return { label: 'Fair',      color: 'text-amber-400',   bg: 'bg-amber-500/10',   border: 'border-amber-500/30' };
    return { label: 'Needs improvement', color: 'text-rose-400', bg: 'bg-rose-500/10', border: 'border-rose-500/30' };
  }, [metricRows]);

  const experimentDetails = useMemo(() => {
    if (!detailExp) return [];
    return [
      { label: 'Experiment Name', value: detailExp.experiment_name },
      { label: 'Experiment ID', value: `#${detailExp.experiment_id}` },
      { label: 'Status', value: detailExp.status },
      { label: 'Created At', value: fmtDate(detailExp.created_at) },
      { label: 'Duration', value: fmtDuration(detailExp.duration_seconds) },
      { label: 'Model Category', value: detailExp.model_category },
      { label: 'Public', value: detailExp.is_public },
    ];
  }, [detailExp]);

  const datasetDetails = useMemo(() => {
    if (!datasetDetail) return [];
    return [
      { label: 'Dataset ID', value: datasetDetail.data_id },
      { label: 'Dataset Name', value: datasetDetail.file_name },
      { label: 'Dataset Type', value: datasetDetail.abundance_type },
      { label: 'Rows', value: datasetDetail.row_count },
      { label: 'Columns', value: datasetDetail.column_count },
      { label: 'Time Series', value: datasetDetail.is_time_series },
      { label: 'Sample ID Header', value: datasetDetail.sample_id_header },
      { label: 'Patient ID Header', value: datasetDetail.patient_id_header },
      { label: 'Public', value: datasetDetail.is_public },
      { label: 'Abundance Join Column', value: datasetDetail.abundance_join_col },
      { label: 'Metadata Join Column', value: datasetDetail.metadata_join_col },
      { label: 'Abundance Prefix Add', value: datasetDetail.abundance_prefix_add },
      { label: 'Abundance Prefix Remove', value: datasetDetail.abundance_prefix_del },
      { label: 'Abundance Suffix Add', value: datasetDetail.abundance_suffix_add },
      { label: 'Abundance Suffix Remove', value: datasetDetail.abundance_suffix_del },
    ];
  }, [datasetDetail]);

  return (
    <PageLayout
      title="Experiment Details"
      subtitle="Complete experiment, dataset, pipeline, and metrics details"
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            icon={<ArrowUpRight size={13} />}
            onClick={() => navigate('/experiments')}
          >
            Back to Experiments
          </Button>
          <Button
            variant="primary" size="sm"
            icon={<Download size={13} />}
            disabled={!detailExp}
            onClick={() => setExportOpen(true)}
          >
            Export
          </Button>
        </div>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">

        {/* Experiment selector */}
        <Card className="p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center">
                <FlaskConical size={17} className="text-cyan-400" />
              </div>
              <div>
                <p className="text-xs text-slate-500">Select Experiment</p>
                <p className="text-sm font-semibold text-slate-200">
                  {experimentsLoading ? 'Loading…' : `${experiments.length} available`}
                </p>
              </div>
            </div>

            <select
              value={selectedId ?? ''}
              onChange={e => setSelectedId(Number(e.target.value))}
              disabled={experimentsLoading || experiments.length === 0}
              className="w-full md:w-96 bg-slate-900/60 border border-slate-800 rounded-xl px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50 disabled:opacity-50"
            >
              {experiments.length === 0 && !experimentsLoading && (
                <option value="">No experiments — run one first</option>
              )}
              {experiments.map(exp => (
                <option key={exp.experiment_id} value={exp.experiment_id}>
                  {exp.experiment_name} · {exp.model_type} · {exp.status}
                </option>
              ))}
            </select>
          </div>
        </Card>

        {/* Error */}
        {detailError && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-3 text-xs text-rose-200">
            <AlertCircle size={15} className="shrink-0" />
            {detailError}
          </div>
        )}

        {/* Loading spinner */}
        {detailLoading && !detailExp && (
          <div className="flex items-center justify-center py-16 gap-3 text-slate-400">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-sm">Loading experiment…</span>
          </div>
        )}

        {detailExp && (
          <>
            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Experiment Details</p>
                <Badge variant="muted">#{detailExp.experiment_id}</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {experimentDetails.map(item => (
                  <div key={item.label} className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2">
                    <p className="text-xs text-slate-500">{item.label}</p>
                    <p className="text-xs font-semibold text-slate-200 text-right">{formatValue(item.value)}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Dataset Details</p>
                <Badge variant="muted">{datasetDetail ? 'Linked' : datasetLoading ? 'Loading' : 'Unavailable'}</Badge>
              </div>
              {datasetLoading && (
                <div className="text-xs text-slate-500">Loading dataset details…</div>
              )}
              {datasetError && !datasetLoading && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {datasetError}
                </div>
              )}
              {!datasetLoading && datasetDetail ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {datasetDetails.map(item => (
                    <div key={item.label} className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2">
                      <p className="text-xs text-slate-500">{item.label}</p>
                      <p className="text-xs font-semibold text-slate-200 text-right">{formatValue(item.value)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                !datasetLoading && (
                  <div className="rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-500">
                    Dataset metadata is not linked to this experiment yet.
                  </div>
                )
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pipeline Details</p>
                <Badge variant="muted">#{detailExp.pipeline_id}</Badge>
              </div>
              {pipelineLoading && (
                <div className="text-xs text-slate-500">Loading pipeline details…</div>
              )}
              {pipelineError && !pipelineLoading && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {pipelineError}
                </div>
              )}
              {!pipelineLoading && pipelineDetail && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2">
                      <p className="text-xs text-slate-500">Pipeline Name</p>
                      <p className="text-xs font-semibold text-slate-200 text-right">{formatValue(pipelineDetail.pipeline.name)}</p>
                    </div>
                    <div className="flex items-center justify-between rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2">
                      <p className="text-xs text-slate-500">Model Type</p>
                      <p className="text-xs font-semibold text-slate-200 text-right">{formatValue(pipelineDetail.pipeline.model_type)}</p>
                    </div>
                  </div>
                  {pipelineDetail.pipeline.operations_queue && pipelineDetail.pipeline.operations_queue.length > 0 && (
                    <div>
                      <p className="text-[11px] text-slate-500 mb-2">Operations Queue</p>
                      <div className="flex flex-wrap gap-2">
                        {pipelineDetail.pipeline.operations_queue.map((op, idx) => (
                          <Badge key={`${typeof op === 'string' ? op : op?.id ?? op?.type ?? 'step'}-${idx}`} variant="muted" className="text-[10px]">
                            {getStepLabel(op)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}
                  {pipelineDetail.pipeline.hyperparameters && Object.keys(pipelineDetail.pipeline.hyperparameters).length > 0 && (
                    <div>
                      <p className="text-[11px] text-slate-500 mb-2">Hyperparameters</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {Object.entries(pipelineDetail.pipeline.hyperparameters).map(([key, value]) => (
                          <div key={key} className="flex items-center justify-between text-[11px] rounded-lg border border-slate-800/70 bg-slate-900/40 px-3 py-2">
                            <span className="text-slate-500">{formatKeyLabel(key)}</span>
                            <span className="text-slate-200">{formatValue(value)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {!pipelineLoading && !pipelineDetail && !pipelineError && (
                <div className="rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-500">
                  Pipeline metadata is not available yet.
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Preprocessing Pipeline</p>
                <Badge variant="muted">{detailExp.preprocessing_steps.length} steps</Badge>
              </div>
              {detailExp.preprocessing_steps.length === 0 ? (
                <div className="rounded-xl border border-slate-800/70 bg-slate-900/40 px-3 py-2 text-xs text-slate-500">
                  No preprocessing steps were applied.
                </div>
              ) : (
                <div className="space-y-3">
                  {detailExp.preprocessing_steps.map((step, idx) => {
                    const stepObj = typeof step === 'string' ? null : step;
                    const params = stepObj?.params ?? {};
                    const paramEntries = Object.entries(params);
                    return (
                      <div key={stepObj?.id ?? `${idx}`} className="rounded-xl border border-slate-800/70 bg-slate-900/40 p-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-slate-200">{getStepLabel(step)}</p>
                          {stepObj?.enabled === false && (
                            <Badge variant="muted" className="text-[10px]">Disabled</Badge>
                          )}
                        </div>
                        {paramEntries.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
                            {paramEntries.map(([key, value]) => (
                              <div key={key} className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-500">{formatKeyLabel(key)}</span>
                                <span className="text-slate-200">{formatValue(value)}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-600 mt-2">No parameters</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Overall grade */}
            {overallGrade && (
              <Card className={cn('p-5', overallGrade.border)}>
                <div className="flex items-center gap-4">
                  <Trophy size={22} className="text-amber-400 shrink-0" />
                  <div className="flex-1">
                    <p className="text-xs text-slate-500 mb-0.5">Overall Performance</p>
                    <p className={cn('text-lg font-bold', overallGrade.color)}>{overallGrade.label}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {detailExp.preprocessing_steps.map((s, idx) => (
                      <Badge key={typeof s === 'string' ? s + idx : (s.id || idx)} variant="muted" className="text-[9px]">
                        {getStepLabel(s)}
                      </Badge>
                    ))}
                    {detailExp.preprocessing_steps.length === 0 && (
                      <Badge variant="muted" className="text-[9px]">No preprocessing</Badge>
                    )}
                  </div>
                </div>
              </Card>
            )}

            {/* Metrics */}
            {(() => {
              const hasLossCurve = detailExp.metrics.extra && (
                Array.isArray(detailExp.metrics.extra.loss_curve) ||
                Array.isArray(detailExp.metrics.extra.contrastive_loss_per_epoch) ||
                Array.isArray(detailExp.metrics.extra.info_nce_loss_per_epoch) ||
                Array.isArray(detailExp.metrics.extra.masked_loss_per_epoch)
              );
              const hasScatterData = detailExp.metrics.extra && Array.isArray(detailExp.metrics.extra.scatter_data) && detailExp.metrics.extra.scatter_data.length > 0;
              const hasConfusionMatrix = detailExp.metrics.extra && Array.isArray(detailExp.metrics.extra.confusion_matrix) && detailExp.metrics.extra.confusion_matrix.length > 0;
              const hasClassReport = detailExp.metrics.extra && typeof detailExp.metrics.extra.classification_report === 'object' && detailExp.metrics.extra.classification_report !== null;
              const hasFeatureImportance = detailExp.metrics.extra && typeof detailExp.metrics.extra.top_features === 'object' && detailExp.metrics.extra.top_features !== null;
              
              const hasMetricsOrVisuals = metricRows.length > 0 || hasLossCurve || hasScatterData || hasConfusionMatrix || hasClassReport || hasFeatureImportance;

              if (!hasMetricsOrVisuals) {
                return (
                  <Card className="p-8 text-center">
                    <p className="text-slate-500 text-sm mb-1">No metrics available</p>
                    <p className="text-xs text-slate-600">
                      {detailExp.status === 'failed'
                        ? 'This experiment failed — check the pipeline configuration and try again.'
                        : 'Metrics will appear here once the experiment completes.'}
                    </p>
                  </Card>
                );
              }

              let badgeText = 'Metrics';
              if (metricRows.length > 0) {
                badgeText = `${metricRows.length} metrics`;
              } else if (hasScatterData) {
                badgeText = '2D Projection';
              } else if (hasLossCurve) {
                badgeText = 'Loss Progression';
              } else if (hasConfusionMatrix || hasClassReport) {
                badgeText = 'Classification Performance';
              }

              return (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Evaluation Metrics</h3>
                    <Badge variant="muted">{badgeText}</Badge>
                  </div>
                  
                  <TrainingLossChart extra={detailExp.metrics.extra ?? {}} />
                  <EmbeddingScatterChart extra={detailExp.metrics.extra ?? {}} />
                  <ConfusionMatrixHeatmap extra={detailExp.metrics.extra ?? {}} />
                  <ClassificationReportChart extra={detailExp.metrics.extra ?? {}} />
                  <FeatureImportanceChart extra={detailExp.metrics.extra ?? {}} />
                  
                  {metricRows.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {metricRows.map(row => <MetricCard key={row.key} row={row} />)}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Insights panel */}
            <InsightsPanel exp={detailExp} />

            {/* Extra statistical / count details */}
            {detailExp.metrics.extra && Object.keys(detailExp.metrics.extra).length > 0 && (
              <Card className="p-5">
                <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold mb-4">Additional Results</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {Object.entries(detailExp.metrics.extra)
                    .filter(([, v]) => typeof v === 'number' || typeof v === 'string')
                    .map(([k, v]) => {
                      // Format: integers (counts) show as whole numbers; floats show 4 dp
                      const display = typeof v === 'number'
                        ? Number.isInteger(v) || Math.abs(v - Math.round(v)) < 1e-9
                          ? Math.round(v).toLocaleString()
                          : v.toFixed(4)
                        : String(v);
                      // Human-readable key label
                      const label = k
                        .replace(/_/g, ' ')
                        .replace(/\b\w/g, c => c.toUpperCase());
                      return (
                        <div key={k} className="flex items-center justify-between p-3 bg-slate-900/40 rounded-xl">
                          <p className="text-xs text-slate-400">{label}</p>
                          <p className="text-xs font-semibold text-slate-200">{display}</p>
                        </div>
                      );
                    })}
                </div>
              </Card>
            )}

            {/* Navigate to next experiment */}
            {experiments.length > 1 && (
              <div className="flex justify-center gap-3">
                {(() => {
                  const idx = experiments.findIndex(e => e.experiment_id === selectedId);
                  const prev = experiments[idx + 1];
                  const next = experiments[idx - 1];
                  return (
                    <>
                      {prev && (
                        <Button variant="outline" size="sm" onClick={() => setSelectedId(prev.experiment_id)}>
                          ← {prev.experiment_name}
                        </Button>
                      )}
                      {next && (
                        <Button variant="outline" size="sm" onClick={() => setSelectedId(next.experiment_id)}>
                          {next.experiment_name} →
                        </Button>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </>
        )}

        {/* Empty — no experiments at all */}
        {!experimentsLoading && !detailLoading && experiments.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-3xl bg-slate-900 flex items-center justify-center mb-4">
              <FlaskConical size={28} className="text-slate-600" />
            </div>
            <p className="text-slate-400 font-semibold mb-1">No experiments yet</p>
            <p className="text-sm text-slate-600 mb-5">Run a pipeline experiment first, then come back to evaluate it.</p>
            <Button variant="primary" size="sm" onClick={() => navigate('/pipeline')}>Go to Pipeline</Button>
          </div>
        )}
      </div>

      <ExportModal
        open={exportOpen}
        exp={detailExp}
        metricRows={metricRows}
        onClose={() => setExportOpen(false)}
      />
    </PageLayout>
  );
}
