import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  FlaskConical, Plus, Trophy, Clock, CheckCircle,
  AlertCircle, Loader2, ChevronRight, BarChart3,
  RefreshCw, ArrowUpRight, BrainCircuit, Layers,
  SlidersHorizontal, Microscope,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { getState, loadExperiments, useAppStore } from '../store/appStore';
import type { ExperimentItem } from '../services/api';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

function fmtDuration(secs: number | null) {
  if (secs == null) return '—';
  if (secs < 60) return `${secs.toFixed(1)}s`;
  return `${Math.floor(secs / 60)}m ${Math.round(secs % 60)}s`;
}

function primaryMetric(exp: ExperimentItem): { label: string; value: number | null } {
  const m = exp.metrics;
  if (m.accuracy != null)     return { label: 'Accuracy',   value: m.accuracy };
  if (m.ari != null)          return { label: 'ARI',        value: m.ari };
  if (m.silhouette != null)   return { label: 'Silhouette', value: m.silhouette };
  if (m.f1_weighted != null)  return { label: 'F1',         value: m.f1_weighted };
  if (m.roc_auc != null)      return { label: 'ROC-AUC',    value: m.roc_auc };
  // Statistical
  const extra = m.extra ?? {};
  const mean_shannon = extra['mean_shannon'];
  if (typeof mean_shannon === 'number') return { label: 'Shannon', value: mean_shannon };
  return { label: '—', value: null };
}

function bestExperiment(experiments: ExperimentItem[]): ExperimentItem | null {
  const completed = experiments.filter(e => e.status === 'completed');
  if (!completed.length) return null;
  return completed.reduce((best, curr) => {
    const { value: bv } = primaryMetric(best);
    const { value: cv } = primaryMetric(curr);
    if (cv == null) return best;
    if (bv == null) return curr;
    return cv > bv ? curr : best;
  });
}

function categoryIcon(category: string) {
  switch (category.toLowerCase()) {
    case 'supervised':      return BrainCircuit;
    case 'unsupervised':    return Layers;
    case 'self_supervised': return Microscope;
    case 'statistical':     return SlidersHorizontal;
    default:                return FlaskConical;
  }
}

function categoryColor(category: string): 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' {
  switch (category.toLowerCase()) {
    case 'supervised':      return 'cyan';
    case 'unsupervised':    return 'blue';
    case 'self_supervised': return 'emerald';
    case 'statistical':     return 'violet';
    default:                return 'amber';
  }
}

const colorMap = {
  cyan:    { bg: 'bg-cyan-500/10',    text: 'text-cyan-400',    badge: 'cyan'    as const },
  blue:    { bg: 'bg-blue-500/10',    text: 'text-blue-400',    badge: 'blue'    as const },
  violet:  { bg: 'bg-violet-500/10',  text: 'text-violet-400',  badge: 'violet'  as const },
  emerald: { bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
  amber:   { bg: 'bg-amber-500/10',   text: 'text-amber-400',   badge: 'amber'   as const },
};

// ── Status pill ───────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  if (status === 'completed') return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full">
      <CheckCircle size={11} /> Completed
    </span>
  );
  if (status === 'running') return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full">
      <Loader2 size={11} className="animate-spin" /> Running
    </span>
  );
  if (status === 'failed') return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-400 bg-rose-500/10 px-2.5 py-1 rounded-full">
      <AlertCircle size={11} /> Failed
    </span>
  );
  return <span className="text-[11px] text-slate-600">{status}</span>;
}

// ── Metric chip ───────────────────────────────────────────────────────────────

function MetricChip({ label, value }: { label: string; value: number | null }) {
  if (value == null) return null;
  return (
    <div className="flex flex-col items-center px-3 py-2 bg-slate-900/60 rounded-xl min-w-[64px]">
      <p className="text-[10px] text-slate-500 mb-0.5">{label}</p>
      <p className="text-sm font-bold text-slate-200">{value.toFixed(3)}</p>
    </div>
  );
}

// ── Experiment card ───────────────────────────────────────────────────────────

function ExperimentCard({
  exp, isBest, onClick,
}: {
  exp: ExperimentItem; isBest: boolean; onClick: () => void;
}) {
  const cat = categoryColor(exp.model_category);
  const c = colorMap[cat];
  const Icon = categoryIcon(exp.model_category);
  const { label: pLabel, value: pValue } = primaryMetric(exp);

  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full text-left p-5 rounded-2xl border transition-all duration-200 hover:scale-[1.01] group',
        isBest
          ? 'border-amber-500/40 bg-gradient-to-br from-amber-500/5 to-slate-900/60 ring-1 ring-amber-500/20'
          : 'border-[#1e2d45] bg-gradient-to-br from-[#111827] to-[#0d1220] hover:border-slate-700'
      )}
    >
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0', c.bg)}>
            <Icon size={18} className={c.text} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-slate-200 group-hover:text-white transition-colors">
                {exp.experiment_name}
              </p>
              {isBest && (
                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full">
                  <Trophy size={9} /> BEST
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{exp.model_type}</p>
          </div>
        </div>
        <ChevronRight size={15} className="text-slate-700 group-hover:text-slate-400 transition-colors mt-0.5" />
      </div>

      {/* Status + duration */}
      <div className="flex items-center gap-3 mb-4">
        <StatusBadge status={exp.status} />
        {exp.duration_seconds != null && (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <Clock size={10} /> {fmtDuration(exp.duration_seconds)}
          </span>
        )}
        <Badge variant={c.badge} className="text-[9px]">{exp.model_category}</Badge>
      </div>

      {/* Primary metric hero */}
      {pValue != null && (
        <div className={cn('rounded-xl px-4 py-3 mb-4', c.bg)}>
          <p className="text-[10px] text-slate-500 mb-0.5">{pLabel}</p>
          <p className={cn('text-2xl font-bold', c.text)}>{pValue.toFixed(4)}</p>
        </div>
      )}

      {/* All metrics row */}
      <div className="flex flex-wrap gap-2 mb-4">
        {exp.metrics.accuracy != null    && <MetricChip label="Accuracy"   value={exp.metrics.accuracy} />}
        {exp.metrics.ari != null         && <MetricChip label="ARI"        value={exp.metrics.ari} />}
        {exp.metrics.nmi != null         && <MetricChip label="NMI"        value={exp.metrics.nmi} />}
        {exp.metrics.silhouette != null  && <MetricChip label="Silhouette" value={exp.metrics.silhouette} />}
        {exp.metrics.f1_weighted != null && <MetricChip label="F1"         value={exp.metrics.f1_weighted} />}
        {exp.metrics.roc_auc != null     && <MetricChip label="ROC-AUC"    value={exp.metrics.roc_auc} />}
        {exp.metrics.extra?.mean_shannon != null && (
          <MetricChip label="Shannon" value={Number(exp.metrics.extra.mean_shannon)} />
        )}
      </div>

      {/* Steps */}
      {exp.preprocessing_steps.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {exp.preprocessing_steps.map(s => (
            <Badge key={s} variant="muted" className="text-[9px]">{s}</Badge>
          ))}
        </div>
      )}

      {/* Timestamp */}
      <p className="text-[10px] text-slate-600 mt-3">{fmtDate(exp.created_at)}</p>
    </button>
  );
}

// ── Best experiment banner ─────────────────────────────────────────────────────

function BestExperimentBanner({ exp, onView }: { exp: ExperimentItem; onView: () => void }) {
  const { label, value } = primaryMetric(exp);
  const cat = categoryColor(exp.model_category);
  const c = colorMap[cat];

  return (
    <Card className="p-5 border-amber-500/30 bg-gradient-to-r from-amber-500/5 via-transparent to-transparent">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 flex items-center justify-center">
            <Trophy size={22} className="text-amber-400" />
          </div>
          <div>
            <p className="text-xs text-amber-400 font-semibold uppercase tracking-wider mb-0.5">Best Experiment</p>
            <p className="text-base font-bold text-slate-100">{exp.experiment_name}</p>
            <p className="text-xs text-slate-500 mt-0.5">{exp.model_type} · {exp.model_category}</p>
          </div>
        </div>
        <div className="flex items-center gap-6">
          {value != null && (
            <div className={cn('px-5 py-3 rounded-2xl text-center', c.bg)}>
              <p className="text-[10px] text-slate-500 mb-0.5">{label}</p>
              <p className={cn('text-2xl font-bold', c.text)}>{value.toFixed(4)}</p>
            </div>
          )}
          <Button variant="outline" size="sm" icon={<ArrowUpRight size={13} />} onClick={onView}>
            View Results
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

type FilterMode = 'all' | 'completed' | 'failed' | 'supervised' | 'unsupervised' | 'statistical' | 'self_supervised';

export function Experiments() {
  const navigate = useNavigate();
  useAppStore();
  const { experiments, experimentsLoading, experimentsError } = getState();
  const [filter, setFilter] = useState<FilterMode>('all');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { void loadExperiments(); }, []);

  const best = useMemo(() => bestExperiment(experiments), [experiments]);

  const filtered = useMemo(() => {
    switch (filter) {
      case 'completed':      return experiments.filter(e => e.status === 'completed');
      case 'failed':         return experiments.filter(e => e.status === 'failed');
      case 'supervised':     return experiments.filter(e => e.model_category === 'supervised');
      case 'unsupervised':   return experiments.filter(e => e.model_category === 'unsupervised');
      case 'statistical':    return experiments.filter(e => e.model_category === 'statistical');
      case 'self_supervised':return experiments.filter(e => e.model_category === 'self_supervised');
      default:               return experiments;
    }
  }, [experiments, filter]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadExperiments();
    setRefreshing(false);
  };

  const filterButtons: { id: FilterMode; label: string }[] = [
    { id: 'all',            label: `All (${experiments.length})` },
    { id: 'completed',      label: 'Completed' },
    { id: 'failed',         label: 'Failed' },
    { id: 'supervised',     label: 'Supervised' },
    { id: 'unsupervised',   label: 'Unsupervised' },
    { id: 'statistical',    label: 'Statistical' },
    { id: 'self_supervised',label: 'Self-sup.' },
  ];

  return (
    <PageLayout
      title="Experiments"
      subtitle="Track, compare, and analyse all your experiment runs"
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm"
            icon={<RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            Refresh
          </Button>
          <Button
            variant="primary" size="sm"
            icon={<Plus size={13} />}
            onClick={() => navigate('/pipeline')}
          >
            New Experiment
          </Button>
        </div>
      }
    >
      <div className="max-w-7xl mx-auto space-y-6">

        {/* Loading */}
        {experimentsLoading && (
          <div className="flex items-center gap-3 text-slate-400 text-sm py-8 justify-center">
            <Loader2 size={18} className="animate-spin" />
            Loading experiments…
          </div>
        )}

        {/* Error */}
        {experimentsError && !experimentsLoading && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center gap-3 text-xs text-rose-200">
            <AlertCircle size={15} className="shrink-0" />
            {experimentsError}
            <button className="ml-auto text-rose-400 hover:text-rose-200 underline" onClick={handleRefresh}>
              Retry
            </button>
          </div>
        )}

        {/* Empty state */}
        {!experimentsLoading && !experimentsError && experiments.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="w-16 h-16 rounded-3xl bg-slate-900 flex items-center justify-center mb-4">
              <FlaskConical size={28} className="text-slate-600" />
            </div>
            <p className="text-slate-400 font-semibold mb-1">No experiments yet</p>
            <p className="text-sm text-slate-600 mb-5">Upload a dataset, configure a pipeline, and run your first experiment.</p>
            <div className="flex gap-3">
              <Button variant="outline" size="sm" onClick={() => navigate('/ingest')}>Upload Dataset</Button>
              <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => navigate('/pipeline')}>
                New Experiment
              </Button>
            </div>
          </div>
        )}

        {experiments.length > 0 && !experimentsLoading && (
          <>
            {/* Best experiment banner */}
            {best && (
              <BestExperimentBanner
                exp={best}
                onView={() => navigate(`/evaluation?experiment=${best.experiment_id}`)}
              />
            )}

            {/* Summary stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Total Runs',  value: experiments.length,                               color: 'text-slate-200' },
                { label: 'Completed',   value: experiments.filter(e => e.status === 'completed').length, color: 'text-emerald-400' },
                { label: 'Running',     value: experiments.filter(e => e.status === 'running').length,   color: 'text-amber-400' },
                { label: 'Failed',      value: experiments.filter(e => e.status === 'failed').length,    color: 'text-rose-400' },
              ].map(s => (
                <Card key={s.label} className="p-5 text-center">
                  <p className={`text-3xl font-bold mb-1 ${s.color}`}>{s.value}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </Card>
              ))}
            </div>

            {/* Filter pills */}
            <div className="flex flex-wrap gap-2">
              {filterButtons.map(btn => (
                <button
                  key={btn.id}
                  onClick={() => setFilter(btn.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-150',
                    filter === btn.id
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                      : 'text-slate-500 border border-slate-800 hover:border-slate-700 hover:text-slate-400'
                  )}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* Experiment grid */}
            {filtered.length === 0 ? (
              <p className="text-sm text-slate-600 py-4 text-center">No experiments match this filter.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filtered.map(exp => (
                  <ExperimentCard
                    key={exp.experiment_id}
                    exp={exp}
                    isBest={best?.experiment_id === exp.experiment_id}
                    onClick={() => navigate(`/evaluation?experiment=${exp.experiment_id}`)}
                  />
                ))}
              </div>
            )}

            {/* Compare CTA */}
            {filtered.filter(e => e.status === 'completed').length >= 2 && (
              <div className="flex justify-center">
                <Card className="p-5 inline-flex items-center gap-5">
                  <BarChart3 size={20} className="text-violet-400" />
                  <div>
                    <p className="text-sm font-semibold text-slate-200">Compare Experiments</p>
                    <p className="text-xs text-slate-500">Open Evaluation to compare metrics side-by-side.</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => navigate('/evaluation')}>Open Evaluation</Button>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </PageLayout>
  );
}
