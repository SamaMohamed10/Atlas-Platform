import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  FlaskConical, Plus, Minus, CheckCircle, Clock, AlertCircle, Search, RefreshCw, Loader2, Maximize2, Minimize2,
} from 'lucide-react';
import { getState, loadExperiments, useAppStore } from '../store/appStore';
import { chatAboutExperiment, fetchPublicExperiments } from '../services/api';
import type { ExperimentItem, PublicExperimentItem } from '../services/api';
import { PublicExperimentsPanel, type ExperimentCard as PublicExperimentCard } from '../components/mlflow/PublicExperimentsPanel';

type FilterStatus = 'all' | 'completed' | 'running' | 'failed';
type ExperimentVisibility = 'user' | 'public';

type MetricTile = { label: string; value: number | null };

type UserExperimentCard = {
  id: string;
  name: string;
  model: string;
  steps: string[];
  status: ExperimentItem['status'];
  metrics: MetricTile[];
  createdAt: string;
  duration: string | null;
  owner: string;
  visibility: ExperimentVisibility;
  description: string;
  tags: string[];
};

type AttachableExperimentCard = UserExperimentCard | PublicExperimentCard;

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  experimentId?: number | null;
};

function fmtDateShort(iso: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

function fmtDuration(secs: number | null) {
  if (secs == null) return null;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  return `${Math.floor(secs / 60)}m ${Math.round(secs % 60)}s`;
}

function metricTilesFromExperiment(exp: ExperimentItem): MetricTile[] {
  const metrics = exp.metrics;
  const extra = metrics.extra ?? {};
  const tiles: MetricTile[] = [];
  const push = (label: string, value: number | null) => {
    if (value != null && !Number.isNaN(Number(value))) {
      tiles.push({ label, value });
    }
  };

  const modelCategory = exp.model_category.toLowerCase();

  const statisticalMetrics = [
    ['Diff. Abundant Taxa', extra['n_significant_proxy']],
    ['% Taxa Significant', extra['pct_significant']],
    ['Total Taxa Tested', extra['n_taxa_tested']],
    ['Mean Shannon', extra['mean_shannon']],
    ['Mean Richness', extra['mean_richness']],
    ['Mean Evenness', extra['mean_evenness']],
  ] as const;

  const clusteringMetrics = [
    ['Silhouette', metrics.silhouette],
    ['ARI', metrics.ari],
    ['NMI', metrics.nmi],
    ['Calinski', metrics.calinski_harabasz],
    ['Davies', metrics.davies_bouldin],
    ['Inertia', extra['inertia']],
  ] as const;

  const supervisedMetrics = [
    ['Accuracy', metrics.accuracy],
    ['F1', metrics.f1_weighted],
    ['ROC-AUC', metrics.roc_auc],
  ] as const;

  const defaultMetrics = [
    ...supervisedMetrics,
    ...clusteringMetrics,
    ...statisticalMetrics,
  ] as const;

  const source = modelCategory.includes('stat')
    ? statisticalMetrics
    : modelCategory.includes('cluster') || modelCategory.includes('unsuper')
      ? clusteringMetrics
      : supervisedMetrics.length > 0
        ? supervisedMetrics
        : defaultMetrics;

  source.forEach(([label, value]) => push(label, value as number | null));
  return tiles.slice(0, 3);
}

function StatusIcon({ status }: { status: ExperimentItem['status'] }) {
  if (status === 'completed') return <CheckCircle size={16} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={16} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={16} className="text-rose-400" />;
}

function publicCardFromExperiment(exp: PublicExperimentItem): PublicExperimentCard {
  const tags = [exp.owner_name, exp.pipeline_name, exp.model_type, exp.model_category, ...exp.preprocessing_steps]
    .filter(Boolean)
    .map(tag => String(tag).replace(/_/g, ' '));
  const steps = exp.preprocessing_steps.map(step => (typeof step === 'string' ? step : String(step.type ?? JSON.stringify(step))));

  return {
    id: String(exp.experiment_id),
    name: exp.experiment_name,
    model: exp.model_type ?? exp.model_category,
    steps,
    status: exp.status,
    metrics: exp.metrics,
    createdAt: exp.created_at,
    duration: fmtDuration(exp.duration_seconds),
    owner: exp.owner_name,
    visibility: 'public',
    description: `${exp.pipeline_name} · ${exp.model_type ?? 'Unknown model'}`,
    tags,
    templateLabel: exp.model_category ? exp.model_category.replace(/_/g, ' ') : undefined,
  };
}

export function Experiments() {
  const navigate = useNavigate();
  useAppStore();
  const { experiments, experimentsLoading, experimentsError } = getState();
  const [userQuery, setUserQuery] = useState('');
  const [publicQuery, setPublicQuery] = useState('');
  const [userStatus, setUserStatus] = useState<FilterStatus>('all');
  const [publicStatus, setPublicStatus] = useState<FilterStatus>('all');
  const [attachedIds, setAttachedIds] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [publicExperiments, setPublicExperiments] = useState<PublicExperimentCard[]>([]);
  const [publicPage, setPublicPage] = useState(1);
  const [publicPageSize] = useState(6);
  const [publicTotal, setPublicTotal] = useState(0);
  const [publicHasMore, setPublicHasMore] = useState(false);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatMaximized, setChatMaximized] = useState(false);

  const loadPublicExperimentPage = async (page: number, replace: boolean) => {
    setPublicLoading(true);
    setPublicError(null);

    try {
      const response = await fetchPublicExperiments(page, publicPageSize);
      const nextItems = response.experiments.map(publicCardFromExperiment);
      setPublicExperiments(prev => (replace ? nextItems : [...prev, ...nextItems]));
      setPublicPage(response.page);
      setPublicTotal(response.total);
      setPublicHasMore(response.has_more);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Failed to load public experiments.');
    } finally {
      setPublicLoading(false);
    }
  };

  useEffect(() => {
    void loadExperiments();
    void loadPublicExperimentPage(1, true);
  }, []);

  const userExperiments = useMemo<UserExperimentCard[]>(() => (
    experiments.map(exp => ({
      id: String(exp.experiment_id),
      name: exp.experiment_name,
      model: exp.model_type,
      steps: exp.preprocessing_steps.map(s => typeof s === 'string' ? s : s.type),
      status: exp.status,
      metrics: metricTilesFromExperiment(exp),
      createdAt: exp.created_at,
      duration: fmtDuration(exp.duration_seconds),
      owner: 'You',
      visibility: 'user',
      description: 'Private run from your workspace timeline.',
      tags: [exp.model_category, exp.model_type, ...exp.preprocessing_steps.map(s => typeof s === 'string' ? s : s.type)]
        .map(tag => tag.replace(/_/g, ' ')),
    }))
  ), [experiments]);

  const filteredUserExperiments = useMemo(
    () => userExperiments.filter(exp => {
      const q = userQuery.trim().toLowerCase();
      const matchesQuery = !q || [
        exp.name,
        exp.owner,
        exp.description,
        exp.model,
        exp.tags.join(' '),
      ].some(value => value.toLowerCase().includes(q));
      const matchesStatus = userStatus === 'all' ? true : exp.status === userStatus;
      return matchesQuery && matchesStatus;
    }),
    [userExperiments, userQuery, userStatus]
  );

  const attachedExperiments = useMemo<AttachableExperimentCard[]>(() => {
    const all = [...userExperiments, ...publicExperiments];
    const map = new Map(all.map(exp => [exp.id, exp]));
    return attachedIds.map(id => map.get(id)).filter(Boolean) as AttachableExperimentCard[];
  }, [attachedIds, publicExperiments, userExperiments]);

  const attachedExperimentIds = useMemo(
    () => attachedExperiments
      .map(exp => Number(exp.id))
      .filter(id => Number.isFinite(id) && id > 0),
    [attachedExperiments]
  );

  const toggleAttach = (id: string) => {
    setAttachedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const makeMessageId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const handleChatSend = async () => {
    const prompt = chatInput.trim();
    if (!prompt || chatBusy) return;

    setChatError(null);
    setChatMessages(prev => ([
      ...prev,
      {
        id: makeMessageId(),
        role: 'user',
        content: prompt,
        experimentId: attachedExperimentIds.length > 0 ? attachedExperimentIds[0] : null,
      },
    ]));
    setChatInput('');
    setChatBusy(true);

    try {
      const response = await chatAboutExperiment({
        experiment_ids: attachedExperimentIds,
        prompt,
      });
      setChatMessages(prev => ([
        ...prev,
        {
          id: makeMessageId(),
          role: 'assistant',
          content: response.answer,
          experimentId: response.experiment_id,
        },
      ]));
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Chat request failed.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      loadExperiments(),
      loadPublicExperimentPage(1, true),
    ]);
    setRefreshing(false);
  };

  const showUserEmpty = !experimentsLoading && !experimentsError && userExperiments.length === 0;
  const showUserNoResults = !experimentsLoading && !experimentsError && userExperiments.length > 0 && filteredUserExperiments.length === 0;
  const chatMessagesHeight = chatMaximized ? 'max-h-[60vh]' : 'max-h-56';
  const chatTextareaRows = chatMaximized ? 5 : 3;

  return (
    <PageLayout
      title="MLflow Experiments"
      subtitle={`${experiments.length} runs tracked · ${experiments.filter(e => e.status === 'completed').length} completed`}
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />}
            onClick={handleRefresh}
            disabled={refreshing}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={13} />}
            onClick={() => navigate('/pipeline')}
          >
            New Experiment
          </Button>
        </div>
      }
    >
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">MLflow Runs</h3>
            <p className="text-xs text-slate-600">Private experiments and public templates from the Atlas community.</p>
          </div>
          <Badge variant="muted">MLflow Sync</Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">Your Experiments</h4>
                <Badge variant="cyan">{filteredUserExperiments.length} runs</Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
                <div className="relative">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
                  <input
                    value={userQuery}
                    onChange={event => setUserQuery(event.target.value)}
                    placeholder="Search your runs, models, tags..."
                    className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                </div>
                <select
                  value={userStatus}
                  onChange={event => setUserStatus(event.target.value as FilterStatus)}
                  className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50"
                >
                  <option value="all">All statuses</option>
                  <option value="running">Running</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                </select>
              </div>

              {experimentsLoading && (
                <div className="flex items-center gap-2 text-slate-500 text-xs py-6 justify-center">
                  <Loader2 size={14} className="animate-spin" />
                  Loading experiments...
                </div>
              )}

              {experimentsError && !experimentsLoading && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  {experimentsError}
                  <button className="ml-auto text-rose-200/80 hover:text-rose-100 underline" onClick={handleRefresh}>
                    Retry
                  </button>
                </div>
              )}

              {!experimentsLoading && !experimentsError && (
                <div className="space-y-3">
                  {filteredUserExperiments.map(exp => (
                    <Card
                      key={exp.id}
                      className="p-4 border-slate-800/80"
                      onClick={() => navigate(`/evaluation?experiment=${exp.id}`)}
                      hover
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusIcon status={exp.status} />
                            <p className="text-sm font-semibold text-slate-200">{exp.name}</p>
                            <Badge variant="muted" className="text-[10px]">Private</Badge>
                            {exp.status && exp.status !== 'completed' && exp.status !== 'running' && exp.status !== 'failed' && (
                              <Badge variant="muted" className="text-[10px]">{exp.status}</Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1">{exp.description}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={attachedIds.includes(exp.id) ? <Minus size={14} /> : <Plus size={14} />}
                          onClick={event => {
                            event.stopPropagation();
                            toggleAttach(exp.id);
                          }}
                        >
                          {attachedIds.includes(exp.id) ? 'Detach' : 'Attach'}
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-3">
                        {exp.tags.map(tag => (
                          <Badge key={tag} variant="muted" className="text-[9px] px-1.5 py-0.5">{tag}</Badge>
                        ))}
                      </div>
                      {exp.metrics.length > 0 ? (
                        <div className="grid grid-cols-3 gap-2 mt-3">
                          {exp.metrics.map(metric => (
                            <div key={metric.label} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                              <p className="text-[9px] text-slate-600">{metric.label}</p>
                              <p className="text-xs font-bold text-cyan-400">{metric.value == null ? '--' : metric.value.toFixed(2)}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[10px] text-slate-600 mt-3">No metrics yet</p>
                      )}
                      <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                        <span>{fmtDateShort(exp.createdAt)}</span>
                        <span>{exp.duration ?? 'Active run'}</span>
                      </div>
                    </Card>
                  ))}

                  {showUserEmpty && (
                    <div className="text-center py-10 text-slate-600">
                      <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                      <p className="text-sm">No experiments yet</p>
                      <p className="text-[11px] text-slate-600 mt-1">Run a pipeline to start tracking your models.</p>
                    </div>
                  )}

                  {showUserNoResults && (
                    <div className="text-center py-10 text-slate-600">
                      <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                      <p className="text-sm">No experiments match your search</p>
                    </div>
                  )}
                </div>
              )}
            </Card>

            <PublicExperimentsPanel
              experiments={publicExperiments}
              query={publicQuery}
              onQueryChange={setPublicQuery}
              status={publicStatus}
              onStatusChange={setPublicStatus}
              attachedIds={attachedIds}
              onToggleAttach={toggleAttach}
              loading={publicLoading}
              error={publicError}
              total={publicTotal}
              page={publicPage}
              hasMore={publicHasMore}
              onLoadMore={() => void loadPublicExperimentPage(publicPage + 1, false)}
              onRetry={() => void loadPublicExperimentPage(1, true)}
            />
          </div>

          {!chatMaximized && (
            <div className="space-y-4">
              <Card className="p-5 space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-200">Atlas Copilot</h4>
                    <p className="text-xs text-slate-600">Ask questions about attached experiments or general trends.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setChatMaximized(true)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Maximize chat"
                    >
                      <Maximize2 size={14} />
                    </button>
                    <Badge variant="muted">Beta</Badge>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Attached experiments</p>
                  {attachedExperiments.length === 0 && (
                    <p className="text-xs text-slate-600">No experiments attached yet.</p>
                  )}
                  {attachedExperiments.map(exp => (
                    <div key={exp.id} className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                      <div>
                        <p className="text-xs text-slate-200 font-semibold">{exp.name}</p>
                        <p className="text-[10px] text-slate-600">{exp.visibility === 'public' ? 'Public' : 'Private'} · {exp.owner}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Minus size={12} />}
                        onClick={() => toggleAttach(exp.id)}
                      >
                        Detach
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Atlas Copilot</span>
                    <span className="text-[10px] text-slate-600">
                      {attachedExperiments.length === 0
                        ? 'General context'
                        : attachedExperiments.length === 1
                          ? `Context: ${attachedExperiments[0].name}`
                          : `Context: ${attachedExperiments.length} experiments`}
                    </span>
                  </div>
                  {chatMessages.length === 0 ? (
                    <>
                      <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
                        I can summarize attached experiments, compare runs, or draft a pipeline preset.
                      </div>
                      <div className="text-xs text-slate-600">Try: “Compare ARI across attached experiments.”</div>
                    </>
                  ) : (
                    <div className={`space-y-2 ${chatMessagesHeight} overflow-auto pr-1`}>
                      {chatMessages.map(message => (
                        <div
                          key={message.id}
                          className={
                            message.role === 'user'
                              ? 'text-xs text-cyan-100 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2'
                              : 'text-xs text-slate-200 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2'
                          }
                        >
                          {message.content}
                        </div>
                      ))}
                      {chatBusy && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Loader2 size={12} className="animate-spin" />
                          Thinking...
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {chatError && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2">
                      <AlertCircle size={12} className="shrink-0" />
                      {chatError}
                    </div>
                  )}
                  <textarea
                    rows={chatTextareaRows}
                    value={chatInput}
                    onChange={event => setChatInput(event.target.value)}
                    placeholder="Ask Atlas Copilot about the attached experiments..."
                    className="w-full resize-none bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleChatSend}
                    disabled={chatBusy || chatInput.trim().length === 0}
                    icon={chatBusy ? <Loader2 size={12} className="animate-spin" /> : undefined}
                  >
                    {chatBusy ? 'Sending' : 'Send'}
                  </Button>
                </div>
              </Card>
            </div>
          )}
          {chatMaximized && (
            <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
              <Card className="w-full max-w-4xl p-6 space-y-4 border-slate-800/80 shadow-xl shadow-slate-950/50">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-200">Atlas Copilot</h4>
                    <p className="text-xs text-slate-600">Ask questions about attached experiments or general trends.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setChatMaximized(false)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Minimize chat"
                    >
                      <Minimize2 size={14} />
                    </button>
                    <Badge variant="muted">Beta</Badge>
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Attached experiments</p>
                  {attachedExperiments.length === 0 && (
                    <p className="text-xs text-slate-600">No experiments attached yet.</p>
                  )}
                  {attachedExperiments.map(exp => (
                    <div key={exp.id} className="flex items-center justify-between bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
                      <div>
                        <p className="text-xs text-slate-200 font-semibold">{exp.name}</p>
                        <p className="text-[10px] text-slate-600">{exp.visibility === 'public' ? 'Public' : 'Private'} · {exp.owner}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Minus size={12} />}
                        onClick={() => toggleAttach(exp.id)}
                      >
                        Detach
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Atlas Copilot</span>
                    <span className="text-[10px] text-slate-600">
                      {attachedExperiments.length === 0
                        ? 'General context'
                        : attachedExperiments.length === 1
                          ? `Context: ${attachedExperiments[0].name}`
                          : `Context: ${attachedExperiments.length} experiments`}
                    </span>
                  </div>
                  {chatMessages.length === 0 ? (
                    <>
                      <div className="text-xs text-slate-300 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2">
                        I can summarize attached experiments, compare runs, or draft a pipeline preset.
                      </div>
                      <div className="text-xs text-slate-600">Try: “Compare ARI across attached experiments.”</div>
                    </>
                  ) : (
                    <div className={`space-y-2 ${chatMessagesHeight} overflow-auto pr-1`}>
                      {chatMessages.map(message => (
                        <div
                          key={message.id}
                          className={
                            message.role === 'user'
                              ? 'text-xs text-cyan-100 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2'
                              : 'text-xs text-slate-200 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2'
                          }
                        >
                          {message.content}
                        </div>
                      ))}
                      {chatBusy && (
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <Loader2 size={12} className="animate-spin" />
                          Thinking...
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {chatError && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2">
                      <AlertCircle size={12} className="shrink-0" />
                      {chatError}
                    </div>
                  )}
                  <textarea
                    rows={chatTextareaRows}
                    value={chatInput}
                    onChange={event => setChatInput(event.target.value)}
                    placeholder="Ask Atlas Copilot about the attached experiments..."
                    className="w-full resize-none bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                  />
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleChatSend}
                    disabled={chatBusy || chatInput.trim().length === 0}
                    icon={chatBusy ? <Loader2 size={12} className="animate-spin" /> : undefined}
                  >
                    {chatBusy ? 'Sending' : 'Send'}
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  );
}
