import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Database,
  FlaskConical,
  Globe2,
  Layers3,
  PlayCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { fetchDashboardExperiments, type DashboardExperimentItem } from '../services/api';
import { cn } from '../utils/cn';

type StatusKey = 'completed' | 'running' | 'failed' | 'other';

const statusMeta: Record<StatusKey, { label: string; variant: 'emerald' | 'amber' | 'rose' | 'muted'; icon: ReactNode }> = {
  completed: { label: 'Completed', variant: 'emerald', icon: <CheckCircle2 size={14} /> },
  running: { label: 'Running', variant: 'amber', icon: <CircleDashed size={14} /> },
  failed: { label: 'Failed', variant: 'rose', icon: <AlertCircle size={14} /> },
  other: { label: 'Other', variant: 'muted', icon: <Activity size={14} /> },
};

function normalizeStatus(status: string) {
  const value = status.toLowerCase();
  if (value.includes('complete')) return 'completed' as const;
  if (value.includes('run')) return 'running' as const;
  if (value.includes('fail') || value.includes('error')) return 'failed' as const;
  return 'other' as const;
}

function formatCompactNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatPercent(value: number) {
  return `${Math.round(value)}%`;
}

function formatResultType(value: string) {
  return value.replace(/_/g, ' ');
}

function formatResultsPreview(results: string | null) {
  if (!results) return 'No persisted payload yet.';

  const compact = results.replace(/\s+/g, ' ').trim();
  if (!compact) return 'Empty results payload.';

  try {
    const parsed = JSON.parse(results);
    if (Array.isArray(parsed)) return `${parsed.length} result entries stored.`;
    if (parsed && typeof parsed === 'object') {
      const keys = Object.keys(parsed);
      if (keys.length === 0) return 'Structured results payload received.';
      return `Keys: ${keys.slice(0, 3).join(', ')}${keys.length > 3 ? '…' : ''}`;
    }
  } catch {
    // fall through to clipped text preview
  }

  return compact.length > 118 ? `${compact.slice(0, 115)}…` : compact;
}

function StatCard({
  icon,
  label,
  value,
  note,
  accent,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note: string;
  accent: 'cyan' | 'blue' | 'violet' | 'emerald';
}) {
  const accentMap = {
    cyan: 'from-cyan-500/20 to-cyan-500/5 text-cyan-300 border-cyan-500/20',
    blue: 'from-blue-500/20 to-blue-500/5 text-blue-300 border-blue-500/20',
    violet: 'from-violet-500/20 to-violet-500/5 text-violet-300 border-violet-500/20',
    emerald: 'from-emerald-500/20 to-emerald-500/5 text-emerald-300 border-emerald-500/20',
  } as const;

  return (
    <Card glow={accent === 'emerald' ? 'emerald' : accent === 'violet' ? 'violet' : accent === 'blue' ? 'blue' : 'cyan'} className="p-5">
      <div className={cn('rounded-2xl border bg-gradient-to-br p-4', accentMap[accent])}>
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">
              {icon}
              {label}
            </div>
            <div className="text-3xl font-semibold tracking-tight text-white">{value}</div>
            <p className="text-sm text-slate-400">{note}</p>
          </div>
        </div>
      </div>
    </Card>
  );
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <Card className="overflow-hidden border border-[#243553] bg-[#08111f] p-6">
        <div className="h-4 w-32 rounded-full bg-slate-800/80" />
        <div className="mt-4 h-10 w-2/3 rounded-2xl bg-slate-800/80" />
        <div className="mt-3 h-4 w-5/6 rounded-full bg-slate-800/70" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-28 rounded-2xl border border-slate-800 bg-slate-900/50" />
          ))}
        </div>
      </Card>
      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.95fr]">
        <div className="h-96 rounded-3xl border border-slate-800 bg-slate-900/40" />
        <div className="h-96 rounded-3xl border border-slate-800 bg-slate-900/40" />
      </div>
    </div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const [experiments, setExperiments] = useState<DashboardExperimentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);

    try {
      const data = await fetchDashboardExperiments();
      setExperiments(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const metrics = useMemo(() => {
    const total = experiments.length;
    const completed = experiments.filter(exp => normalizeStatus(exp.status) === 'completed').length;
    const running = experiments.filter(exp => normalizeStatus(exp.status) === 'running').length;
    const failed = experiments.filter(exp => normalizeStatus(exp.status) === 'failed').length;
    const publicRuns = experiments.filter(exp => exp.is_public).length;
    const pipelines = new Set(experiments.map(exp => exp.pipeline_id)).size;
    const completionRate = total ? (completed / total) * 100 : 0;
    const publicRate = total ? (publicRuns / total) * 100 : 0;

    const modelCounts = experiments.reduce<Record<string, number>>((acc, exp) => {
      const key = (exp.model_type ?? 'unknown').replace(/_/g, ' ').toLowerCase();
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});

    const resultCounts = experiments.reduce<Record<string, number>>((acc, exp) => {
      const key = formatResultType(exp.results_type ?? 'unknown').toLowerCase();
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});

    const topModels = Object.entries(modelCounts).sort((left, right) => right[1] - left[1]).slice(0, 4);
    const topResultTypes = Object.entries(resultCounts).sort((left, right) => right[1] - left[1]).slice(0, 4);
    const recent = [...experiments].sort((left, right) => right.experiment_id - left.experiment_id).slice(0, 6);

    return {
      total,
      completed,
      running,
      failed,
      publicRuns,
      pipelines,
      completionRate,
      publicRate,
      topModels,
      topResultTypes,
      recent,
    };
  }, [experiments]);

  const topExperiment = metrics.recent[0] ?? null;

  return (
    <PageLayout
      title="Dashboard"
      subtitle="Atlas control tower for experiment health, throughput, and visibility"
      actions={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            icon={<RefreshCw size={14} />}
            onClick={() => void refresh()}
            loading={loading}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="primary"
            iconRight={<ArrowRight size={14} />}
            onClick={() => navigate('/pipeline')}
          >
            Build pipeline
          </Button>
        </div>
      }
    >
      <div className="space-y-6 pb-6">
        {loading ? (
          <LoadingSkeleton />
        ) : error ? (
          <Card className="border-rose-500/20 bg-rose-500/5 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-rose-300">Dashboard unavailable</p>
                <p className="mt-1 text-sm text-slate-400">{error}</p>
              </div>
              <Button variant="danger" icon={<RefreshCw size={14} />} onClick={() => void refresh()}>
                Retry
              </Button>
            </div>
          </Card>
        ) : (
          <>
            <section className="relative overflow-hidden rounded-3xl border border-[#243553] bg-linear-to-br from-[#08111f] via-[#0b1322] to-[#04070f] shadow-[0_24px_80px_rgba(0,0,0,0.35)]">
              <div className="absolute inset-0 grid-bg opacity-25" />
              <div className="absolute -right-24 -top-20 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
              <div className="absolute -bottom-20 left-1/3 h-72 w-72 rounded-full bg-violet-500/10 blur-3xl" />
              <div className="relative grid gap-8 p-6 lg:grid-cols-[1.25fr_0.95fr] lg:p-8">
                <div className="space-y-5">
                  <Badge variant="cyan" dot className="bg-cyan-500/10 backdrop-blur-sm">Live dashboard</Badge>
                  <div className="space-y-3 max-w-2xl">
                    <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                      Keep the microbiome platform moving without leaving the room.
                    </h1>
                    <p className="max-w-2xl text-base leading-7 text-slate-300">
                      This is your operational readout for Atlas: what is running, what is finished,
                      what is public, and where the next bottleneck is hiding.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <Button variant="primary" icon={<Sparkles size={14} />} onClick={() => navigate('/experiments')}>
                      Review experiments
                    </Button>
                    <Button variant="secondary" icon={<PlayCircle size={14} />} onClick={() => navigate('/pipeline')}>
                      Launch pipeline
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      { label: 'Runs tracked', value: formatCompactNumber(metrics.total) },
                      { label: 'Pipelines in view', value: formatCompactNumber(metrics.pipelines) },
                      { label: 'Completion rate', value: formatPercent(metrics.completionRate) },
                      { label: 'Public share', value: formatPercent(metrics.publicRate) },
                    ].map(item => (
                      <div key={item.label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 backdrop-blur-sm">
                        <p className="text-[11px] uppercase tracking-[0.24em] text-slate-500">{item.label}</p>
                        <p className="mt-2 text-2xl font-semibold text-white">{item.value}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <Card className="border-white/10 bg-white/5 shadow-2xl shadow-cyan-950/20 backdrop-blur-md">
                  <CardHeader className="px-5 py-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Signal summary</p>
                      <h2 className="mt-1 text-lg font-semibold text-white">Current health snapshot</h2>
                    </div>
                    <Badge variant="emerald" dot>
                      Healthy core
                    </Badge>
                  </CardHeader>
                  <CardBody className="space-y-5 p-5">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                        <p className="text-xs uppercase tracking-[0.22em] text-emerald-300/80">Completed</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{formatCompactNumber(metrics.completed)}</p>
                        <p className="mt-2 text-sm text-slate-400">{metrics.completionRate.toFixed(0)}% of recorded runs</p>
                      </div>
                      <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
                        <p className="text-xs uppercase tracking-[0.22em] text-amber-300/80">Running</p>
                        <p className="mt-2 text-3xl font-semibold text-white">{formatCompactNumber(metrics.running)}</p>
                        <p className="mt-2 text-sm text-slate-400">{metrics.failed} failed run{metrics.failed === 1 ? '' : 's'} need attention</p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {[
                        { label: 'Completed', value: metrics.completed, total: metrics.total, variant: 'emerald' as const },
                        { label: 'Running', value: metrics.running, total: metrics.total, variant: 'amber' as const },
                        { label: 'Failed', value: metrics.failed, total: metrics.total, variant: 'rose' as const },
                      ].map(item => {
                        const percentage = item.total ? (item.value / item.total) * 100 : 0;
                        return (
                          <div key={item.label} className="space-y-1.5">
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-slate-400">{item.label}</span>
                              <span className="text-slate-200">{item.value}/{item.total}</span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                              <div
                                className={cn(
                                  'h-full rounded-full',
                                  item.variant === 'emerald' && 'bg-emerald-400',
                                  item.variant === 'amber' && 'bg-amber-400',
                                  item.variant === 'rose' && 'bg-rose-400',
                                )}
                                style={{ width: `${percentage}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs uppercase tracking-[0.22em] text-slate-500">Latest public detail</p>
                          <p className="mt-2 text-sm font-medium text-slate-200">
                            {topExperiment ? topExperiment.experiment_name : 'No experiments yet'}
                          </p>
                        </div>
                        <Globe2 size={18} className="text-cyan-400" />
                      </div>
                      <p className="mt-3 text-sm leading-6 text-slate-400">
                        {topExperiment ? formatResultsPreview(topExperiment.results) : 'Add experiments to see visibility and result summaries here.'}
                      </p>
                    </div>
                  </CardBody>
                </Card>
              </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                icon={<FlaskConical size={14} />}
                label="Total runs"
                value={formatCompactNumber(metrics.total)}
                note={`${formatCompactNumber(metrics.publicRuns)} public and ${formatCompactNumber(metrics.total - metrics.publicRuns)} private runs.`}
                accent="cyan"
              />
              <StatCard
                icon={<Activity size={14} />}
                label="Active now"
                value={formatCompactNumber(metrics.running)}
                note="Anything moving right now should be visible here first."
                accent="blue"
              />
              <StatCard
                icon={<Database size={14} />}
                label="Completed payloads"
                value={formatCompactNumber(metrics.completed)}
                note="Finished experiments with persisted output or results."
                accent="emerald"
              />
              <StatCard
                icon={<Layers3 size={14} />}
                label="Pipeline breadth"
                value={formatCompactNumber(metrics.pipelines)}
                note="Unique pipelines represented across the current dataset."
                accent="violet"
              />
            </section>

            <section className="grid gap-6 xl:grid-cols-[1.35fr_0.95fr]">
              <Card className="overflow-hidden">
                <CardHeader>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Recent experiments</p>
                    <h2 className="mt-1 text-lg font-semibold text-white">What changed most recently</h2>
                  </div>
                  <Button variant="ghost" size="sm" iconRight={<ArrowRight size={14} />} onClick={() => navigate('/experiments')}>
                    See all
                  </Button>
                </CardHeader>
                <CardBody className="space-y-3">
                  {metrics.recent.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/40 p-8 text-center">
                      <p className="text-sm font-medium text-slate-300">No experiments yet.</p>
                      <p className="mt-2 text-sm text-slate-500">Run a pipeline to populate the dashboard.</p>
                    </div>
                  ) : (
                    metrics.recent.map((experiment, index) => {
                      const meta = statusMeta[normalizeStatus(experiment.status)];
                      return (
                        <button
                          key={experiment.experiment_id}
                          type="button"
                          onClick={() => navigate('/experiments')}
                          className="group w-full rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-left transition-all duration-150 hover:border-slate-700 hover:bg-slate-900/60"
                        >
                          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                            <div className="min-w-0 space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/10 text-xs font-semibold text-cyan-300">
                                  {String(index + 1).padStart(2, '0')}
                                </span>
                                <p className="truncate text-base font-semibold text-slate-100">{experiment.experiment_name}</p>
                                <Badge variant={experiment.is_public ? 'cyan' : 'muted'}>{experiment.is_public ? 'Public' : 'Private'}</Badge>
                                <Badge variant={meta.variant} dot>
                                  <span className="inline-flex items-center gap-1">
                                    {meta.icon}
                                    {meta.label}
                                  </span>
                                </Badge>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
                                <span>{experiment.pipeline_name}</span>
                                <span className="text-slate-700">•</span>
                                <span>{experiment.model_type ?? 'Unknown model'}</span>
                                <span className="text-slate-700">•</span>
                                <span>{formatResultType(experiment.results_type)}</span>
                              </div>
                              <p className="text-sm leading-6 text-slate-400">{formatResultsPreview(experiment.results)}</p>
                            </div>
                            <ArrowRight size={16} className="mt-1 text-slate-600 transition-transform group-hover:translate-x-1 group-hover:text-cyan-400" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </CardBody>
              </Card>

              <div className="space-y-6">
                <Card>
                  <CardHeader>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Status mix</p>
                      <h2 className="mt-1 text-lg font-semibold text-white">Operational balance</h2>
                    </div>
                    <Badge variant="violet">{formatCompactNumber(metrics.total)} total</Badge>
                  </CardHeader>
                  <CardBody className="space-y-4">
                    {([
                      { key: 'completed' as const, count: metrics.completed },
                      { key: 'running' as const, count: metrics.running },
                      { key: 'failed' as const, count: metrics.failed },
                      { key: 'other' as const, count: metrics.total - metrics.completed - metrics.running - metrics.failed },
                    ]).map(item => {
                      const meta = statusMeta[item.key];
                      const percent = metrics.total ? (item.count / metrics.total) * 100 : 0;
                      return (
                        <div key={item.key} className="space-y-2">
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="inline-flex items-center gap-2 text-slate-400">
                              {meta.icon}
                              {meta.label}
                            </span>
                            <span className="text-slate-200">{formatCompactNumber(item.count)}</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                item.key === 'completed' && 'bg-emerald-400',
                                item.key === 'running' && 'bg-amber-400',
                                item.key === 'failed' && 'bg-rose-400',
                                item.key === 'other' && 'bg-slate-500',
                              )}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Top models</p>
                      <h2 className="mt-1 text-lg font-semibold text-white">Most common model families</h2>
                    </div>
                    <Sparkles size={16} className="text-cyan-400" />
                  </CardHeader>
                  <CardBody className="space-y-3">
                    {metrics.topModels.length === 0 ? (
                      <p className="text-sm text-slate-500">No model metadata yet.</p>
                    ) : (
                      metrics.topModels.map(([model, count]) => {
                        const percent = metrics.total ? (count / metrics.total) * 100 : 0;
                        return (
                          <div key={model} className="space-y-2 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-sm font-medium text-slate-200 capitalize">{model}</span>
                              <span className="text-sm text-slate-500">{formatCompactNumber(count)}</span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                              <div className="h-full rounded-full bg-cyan-400" style={{ width: `${percent}%` }} />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500">Result formats</p>
                      <h2 className="mt-1 text-lg font-semibold text-white">What the runs are returning</h2>
                    </div>
                    <PlayCircle size={16} className="text-emerald-400" />
                  </CardHeader>
                  <CardBody className="space-y-3">
                    {metrics.topResultTypes.length === 0 ? (
                      <p className="text-sm text-slate-500">No result format metadata yet.</p>
                    ) : (
                      metrics.topResultTypes.map(([kind, count]) => (
                        <div key={kind} className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/40 px-4 py-3">
                          <span className="text-sm capitalize text-slate-300">{kind}</span>
                          <span className="text-sm text-slate-500">{formatCompactNumber(count)}</span>
                        </div>
                      ))
                    )}
                  </CardBody>
                </Card>
              </div>
            </section>
          </>
        )}
      </div>
    </PageLayout>
  );
}
