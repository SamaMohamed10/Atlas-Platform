import { AlertCircle, FlaskConical, Loader2, Minus, Plus, Search } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import type { PublicExperimentItem, ExperimentMetrics } from '../../services/api';

export type ExperimentCard = {
  id: string;
  name: string;
  model: string;
  steps: string[];
  status: PublicExperimentItem['status'];
  metrics: ExperimentMetrics;
  createdAt: string;
  duration: string | null;
  owner: string;
  visibility: 'public';
  description: string;
  tags: string[];
  templateLabel?: string;
};

type Props = {
  experiments: ExperimentCard[];
  query: string;
  onQueryChange: (value: string) => void;
  status: 'all' | 'completed' | 'running' | 'failed';
  onStatusChange: (value: 'all' | 'completed' | 'running' | 'failed') => void;
  attachedIds: string[];
  onToggleAttach: (id: string) => void;
  loading: boolean;
  error: string | null;
  total: number;
  page: number;
  hasMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
};

function fmtDateShort(iso: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

function matchesFilter(exp: ExperimentCard, query: string, status: Props['status']) {
  const q = query.trim().toLowerCase();
  const matchesQuery = !q || [exp.name, exp.owner, exp.description, exp.model, exp.tags.join(' ')].some(value => value.toLowerCase().includes(q));
  const matchesStatus = status === 'all' ? true : exp.status === status;
  return matchesQuery && matchesStatus;
}

// Metric helpers copied from Evaluation to keep behaviour consistent for public cards
type MetricRow = {
  key: string;
  label: string;
  value: number | null;
  description: string;
  range: string;
};

function buildMetricRows(metrics: ExperimentMetrics): MetricRow[] {
  const rows: MetricRow[] = [];
  const push = (
    key: string, label: string, value: number | null,
    desc: string, range: string
  ) => { if (value != null && !isNaN(Number(value))) rows.push({ key, label, value, description: desc, range }); };

  const extra = metrics.extra ?? {};
  const ex = (k: string): number | null => {
    const v = extra[k]; if (v == null) return null; const n = Number(v); return isNaN(n) ? null : n;
  };

  push('accuracy', 'Accuracy', metrics.accuracy, 'Accuracy', '[0,1]');
  push('f1_weighted', 'F1 (Weighted)', metrics.f1_weighted, 'F1', '[0,1]');
  push('roc_auc', 'ROC-AUC', metrics.roc_auc, 'ROC-AUC', '[0,1]');
  push('silhouette', 'Silhouette', metrics.silhouette, 'Silhouette', '[-1,1]');
  push('ari', 'ARI', metrics.ari, 'ARI', '[-1,1]');
  push('nmi', 'NMI', metrics.nmi, 'NMI', '[0,1]');
  push('calinski_harabasz', 'Calinski-Harabasz', metrics.calinski_harabasz, 'Calinski', '[0,∞]');
  push('davies_bouldin', 'Davies-Bouldin', metrics.davies_bouldin, 'DB', '[0,∞]');

  // Extras
  push('inertia', 'Inertia', ex('inertia'), 'Inertia', '[0,∞]');
  push('n_clusters_found', 'Clusters Found', ex('n_clusters_found'), 'Clusters Found', '[1,∞]');
  push('n_significant_proxy', 'Diff. Abundant Taxa', ex('n_significant_proxy'), 'Diff taxa', '[0,n]');
  push('pct_significant', '% Taxa Significant', ex('pct_significant'), '% Significant', '[0,100]');
  push('n_taxa_tested', 'Total Taxa Tested', ex('n_taxa_tested'), 'Taxa tested', '[0,n]');

  return rows;
}

function selectSummaryRows(rows: MetricRow[], modelCategory?: string, count = 3): MetricRow[] {
  const priorities: Record<string, string[]> = {
    supervised: ['accuracy', 'f1_weighted', 'roc_auc'],
    classification: ['accuracy', 'f1_weighted', 'roc_auc'],
    clustering: ['silhouette', 'ari', 'nmi'],
    statistical: ['n_significant_proxy', 'pct_significant', 'n_taxa_tested'],
    default: [],
  };
  const cat = (modelCategory || '').toLowerCase();
  const keys = priorities[cat] ?? priorities['default'];
  if (keys.length > 0) {
    const picked: MetricRow[] = [];
    for (const k of keys) {
      const f = rows.find(r => r.key === k);
      if (f) picked.push(f);
      if (picked.length >= count) break;
    }
    if (picked.length > 0) return picked.slice(0, count);
  }
  return rows.slice(0, count);
}

export function PublicExperimentsPanel({
  experiments,
  query,
  onQueryChange,
  status,
  onStatusChange,
  attachedIds,
  onToggleAttach,
  loading,
  error,
  total,
  page,
  hasMore,
  onLoadMore,
  onRetry,
}: Props) {
  const filteredExperiments = experiments.filter(exp => matchesFilter(exp, query, status));
  const showEmpty = !loading && !error && experiments.length === 0;
  const showNoResults = !loading && !error && experiments.length > 0 && filteredExperiments.length === 0;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-slate-200">MLflow Public Experiments</h4>
        <Badge variant="blue">{total > 0 ? `${experiments.length}/${total}` : `${experiments.length}`} templates</Badge>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
          <input
            value={query}
            onChange={event => onQueryChange(event.target.value)}
            placeholder="Search public experiments..."
            className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/50"
          />
        </div>
        <select
          value={status}
          onChange={event => onStatusChange(event.target.value as Props['status'])}
          className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500/50"
        >
          <option value="all">All statuses</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </select>
      </div>
      {loading && experiments.length === 0 && (
        <div className="flex items-center gap-2 text-slate-500 text-xs py-6 justify-center">
          <Loader2 size={14} className="animate-spin" />
          Loading public experiments...
        </div>
      )}
      {error && !loading && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle size={14} className="shrink-0" />
          {error}
          <button className="ml-auto text-rose-200/80 hover:text-rose-100 underline" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
      <div className="space-y-3">
        {filteredExperiments.map(exp => (
          <Card key={exp.id} className="p-4 border-slate-800/80">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-slate-200">{exp.name}</p>
                  <Badge variant="muted" className="text-[10px]">Public</Badge>
                </div>
                <p className="text-xs text-slate-600 mt-1">{exp.description}</p>
                <p className="text-[10px] text-slate-600 mt-2">Shared by {exp.owner}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={attachedIds.includes(exp.id) ? <Minus size={14} /> : <Plus size={14} />}
                  onClick={() => onToggleAttach(exp.id)}
                >
                  {attachedIds.includes(exp.id) ? 'Detach' : 'Attach'}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1 mt-3">
              {exp.tags.map(tag => (
                <Badge key={tag} variant="muted" className="text-[9px] px-1.5 py-0.5">{tag}</Badge>
              ))}
              {exp.templateLabel && (
                <Badge variant="cyan" className="text-[9px] px-1.5 py-0.5">{exp.templateLabel}</Badge>
              )}
            </div>
            {(() => {
              const rows = buildMetricRows(exp.metrics || { accuracy: null, f1_weighted: null, roc_auc: null, silhouette: null, ari: null, nmi: null, calinski_harabasz: null, davies_bouldin: null, extra: null });
              const tiles = selectSummaryRows(rows, exp.templateLabel ?? exp.model, 3);
              if (!tiles || tiles.length === 0) return <p className="text-[10px] text-slate-600 mt-3">No metrics yet</p>;
              return (
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {tiles.map(metric => (
                    <div key={metric.key} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                      <p className="text-[9px] text-slate-600">{metric.label}</p>
                      <p className="text-xs font-bold text-blue-400">{metric.value == null ? '--' : Number(metric.value).toFixed(4)}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
            <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
              <span>{fmtDateShort(exp.createdAt)}</span>
              <span>{exp.duration ?? 'Active run'}</span>
            </div>
          </Card>
        ))}

        {showEmpty && (
          <div className="text-center py-10 text-slate-600">
            <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No public experiments yet</p>
          </div>
        )}

        {showNoResults && (
          <div className="text-center py-10 text-slate-600">
            <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
            <p className="text-sm">No public experiments match your search</p>
          </div>
        )}

        {hasMore && filteredExperiments.length > 0 && (
          <div className="pt-1 flex justify-center">
            <Button variant="outline" size="sm" onClick={onLoadMore} disabled={loading} icon={loading ? <Loader2 size={12} className="animate-spin" /> : undefined}>
              {loading ? 'Loading more' : `Load more page ${page + 1}`}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}