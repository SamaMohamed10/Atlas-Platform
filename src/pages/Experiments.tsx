import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  FlaskConical,
  Plus,
  Minus,
  CheckCircle,
  Clock,
  AlertCircle,
  Search,
  RefreshCw,
  Loader2,
  Maximize2,
  Bot,
  X,
} from 'lucide-react';
import { getState, loadExperiments, useAppStore } from '../store/appStore';
import { chatAboutExperiment } from '../services/api';
import type { ExperimentItem } from '../services/api';
import { cn } from '../utils/cn';

type ExperimentVisibility = 'user' | 'public';
type FilterStatus = 'all' | 'completed' | 'running' | 'failed';

type MetricTile = { label: string; value: number | null };

type ExperimentCard = {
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
  templateLabel?: string;
};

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
  const tiles: MetricTile[] = [
    { label: 'Accuracy', value: metrics.accuracy },
    { label: 'F1', value: metrics.f1_weighted },
    { label: 'ROC-AUC', value: metrics.roc_auc },
    { label: 'ARI', value: metrics.ari },
    { label: 'NMI', value: metrics.nmi },
    { label: 'Silhouette', value: metrics.silhouette },
    { label: 'Calinski', value: metrics.calinski_harabasz },
    { label: 'Davies', value: metrics.davies_bouldin },
  ];

  const meanShannon = extra['mean_shannon'];
  if (typeof meanShannon === 'number') {
    tiles.push({ label: 'Shannon', value: meanShannon });
  }

  return tiles.filter(tile => tile.value != null).slice(0, 3);
}

function StatusIcon({ status }: { status: ExperimentItem['status'] }) {
  if (status === 'completed') return <CheckCircle size={16} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={16} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={16} className="text-rose-400" />;
}

const publicExperiments: ExperimentCard[] = [
  {
    id: 'pub-001',
    name: 'IBD Cohort Preprocess v2',
    model: 'contrastive_clustering',
    steps: ['clr_ilr', 'batch_correction', 'prevalence', 'rarefaction'],
    status: 'completed',
    metrics: [
      { label: 'ARI', value: 0.76 },
      { label: 'NMI', value: 0.7 },
      { label: 'SIL', value: 0.58 },
    ],
    createdAt: '2025-05-28T10:12:00Z',
    duration: '9m 10s',
    owner: 'Dr. Chen',
    visibility: 'public',
    description: 'Optimized preprocessing flow for IBD multi-site cohorts with CLR + batch correction.',
    tags: ['ibd', 'multi-site', 'preprocess'],
    templateLabel: 'Preprocess v2',
  },
  {
    id: 'pub-002',
    name: 'CRC Time-Series Atlas',
    model: 'time_series',
    steps: ['zero_inflation', 'phylogenetic_ilr', 'prevalence'],
    status: 'completed',
    metrics: [
      { label: 'ARI', value: 0.69 },
      { label: 'NMI', value: 0.64 },
      { label: 'SIL', value: 0.51 },
    ],
    createdAt: '2025-05-22T08:44:00Z',
    duration: '13m 40s',
    owner: 'GenomeLab',
    visibility: 'public',
    description: 'Longitudinal CRC model tuned for seasonal microbiome patterns.',
    tags: ['crc', 'time-series', 'longitudinal'],
    templateLabel: 'Temporal CRC',
  },
  {
    id: 'pub-003',
    name: 'Neonatal Gut Pipeline',
    model: 'supervised_classification',
    steps: ['rarefaction', 'prevalence', 'clr_ilr'],
    status: 'completed',
    metrics: [
      { label: 'ARI', value: 0.73 },
      { label: 'NMI', value: 0.66 },
      { label: 'SIL', value: 0.55 },
    ],
    createdAt: '2025-05-18T16:05:00Z',
    duration: '7m 02s',
    owner: 'BioAtlas',
    visibility: 'public',
    description: 'Template for neonatal gut signatures with mild batch correction.',
    tags: ['neonatal', 'signature', 'template'],
    templateLabel: 'Neonatal v1',
  },
];

export function Experiments() {
  const navigate = useNavigate();
  useAppStore();
  const { experiments, experimentsLoading, experimentsError } = getState();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [userQuery, setUserQuery] = useState('');
  const [publicQuery, setPublicQuery] = useState('');
  const [userStatus, setUserStatus] = useState<FilterStatus>('all');
  const [publicStatus, setPublicStatus] = useState<FilterStatus>('all');
  const [activeTab, setActiveTab] = useState<ExperimentVisibility>('user');
  const [attachedIds, setAttachedIds] = useState<string[]>([]);
  const [savedTemplates, setSavedTemplates] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatWidth, setChatWidth] = useState(380);
  const [resizingChat, setResizingChat] = useState(false);
  const [assistantPos, setAssistantPos] = useState(() => {
    if (typeof window === 'undefined') return { x: 24, y: 140 };
    return {
      x: Math.max(24, window.innerWidth - 96),
      y: Math.max(120, Math.round(window.innerHeight * 0.45)),
    };
  });
  const [draggingAssistant, setDraggingAssistant] = useState(false);
  const assistantDrag = useRef({ offsetX: 0, offsetY: 0, moved: false });

  useEffect(() => { void loadExperiments(); }, []);

  useEffect(() => {
    if (!resizingChat) return;

    const handleMove = (event: MouseEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const next = Math.round(rect.right - event.clientX);
      const clamped = Math.min(Math.max(next, 320), 560);
      setChatWidth(clamped);
    };

    const handleUp = () => setResizingChat(false);

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [resizingChat]);

  useEffect(() => {
    if (!draggingAssistant) return;

    const handleMove = (event: MouseEvent) => {
      const buttonSize = 52;
      const padding = 16;
      const maxX = window.innerWidth - buttonSize - padding;
      const maxY = window.innerHeight - buttonSize - padding;
      const nextX = Math.min(Math.max(event.clientX - assistantDrag.current.offsetX, padding), maxX);
      const nextY = Math.min(Math.max(event.clientY - assistantDrag.current.offsetY, padding), maxY);
      if (Math.abs(event.movementX) > 1 || Math.abs(event.movementY) > 1) {
        assistantDrag.current.moved = true;
      }
      setAssistantPos({ x: nextX, y: nextY });
    };

    const handleUp = () => setDraggingAssistant(false);

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingAssistant]);

  const userExperiments = useMemo<ExperimentCard[]>(() => (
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

  const matchesFilters = (exp: ExperimentCard, query: string, status: FilterStatus) => {
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || [
      exp.name,
      exp.owner,
      exp.description,
      exp.model,
      exp.tags.join(' '),
    ].some(value => value.toLowerCase().includes(q));
    const matchesStatus = status === 'all' ? true : exp.status === status;
    return matchesQuery && matchesStatus;
  };

  const filteredUserExperiments = useMemo(
    () => userExperiments.filter(exp => matchesFilters(exp, userQuery, userStatus)),
    [userExperiments, userQuery, userStatus]
  );

  const filteredPublicExperiments = useMemo(
    () => publicExperiments.filter(exp => matchesFilters(exp, publicQuery, publicStatus)),
    [publicExperiments, publicQuery, publicStatus]
  );

  const attachedExperiments = useMemo(() => {
    const all = [...userExperiments, ...publicExperiments];
    const map = new Map(all.map(exp => [exp.id, exp]));
    return attachedIds.map(id => map.get(id)).filter(Boolean) as ExperimentCard[];
  }, [attachedIds, publicExperiments, userExperiments]);

  const attachedUserExperiments = useMemo(
    () => attachedExperiments.filter(exp => exp.visibility === 'user' && /^\d+$/.test(exp.id)),
    [attachedExperiments]
  );

  const attachedUserIds = useMemo(
    () => attachedUserExperiments
      .map(exp => Number(exp.id))
      .filter(id => Number.isFinite(id) && id > 0),
    [attachedUserExperiments]
  );

  const toggleAttach = (id: string) => {
    setAttachedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const toggleSave = (id: string) => {
    setSavedTemplates(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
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
        experimentId: attachedUserIds.length > 0 ? attachedUserIds[0] : null,
      },
    ]));
    setChatInput('');
    setChatBusy(true);

    try {
      const response = await chatAboutExperiment({
        experiment_ids: attachedUserIds,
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
    await loadExperiments();
    setRefreshing(false);
  };

  const showUserEmpty = !experimentsLoading && !experimentsError && userExperiments.length === 0;
  const showUserNoResults = !experimentsLoading && !experimentsError && userExperiments.length > 0 && filteredUserExperiments.length === 0;

  return (
    <PageLayout
      title="Experiments"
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Experiments</h3>
            <p className="text-xs text-slate-600">Private experiments and public templates from the Atlas community.</p>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('user')}
              className={cn(
                'px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors',
                activeTab === 'user'
                  ? 'bg-cyan-500/15 text-cyan-200'
                  : 'text-slate-500 hover:text-slate-200'
              )}
            >
              My Experiments
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('public')}
              className={cn(
                'px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors',
                activeTab === 'public'
                  ? 'bg-blue-500/15 text-blue-200'
                  : 'text-slate-500 hover:text-slate-200'
              )}
            >
              Public Experiments
            </button>
          </div>
        </div>
        <div
          ref={containerRef}
          className={cn(
            'flex flex-col xl:flex-row gap-6',
            (resizingChat || draggingAssistant) && 'select-none'
          )}
        >
          <div className="flex-1 space-y-6 min-w-0">
            {activeTab === 'user' ? (
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-200">My Experiments</h4>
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
            ) : (
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-200">Public Experiments</h4>
                  <Badge variant="blue">{filteredPublicExperiments.length} templates</Badge>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-600" />
                    <input
                      value={publicQuery}
                      onChange={event => setPublicQuery(event.target.value)}
                      placeholder="Search public experiments..."
                      className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-blue-500/50"
                    />
                  </div>
                  <select
                    value={publicStatus}
                    onChange={event => setPublicStatus(event.target.value as FilterStatus)}
                    className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500/50"
                  >
                    <option value="all">All statuses</option>
                    <option value="running">Running</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
                <div className="space-y-3">
                  {filteredPublicExperiments.map(exp => (
                    <Card key={exp.id} className="p-4 border-slate-800/80">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <StatusIcon status={exp.status} />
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
                            onClick={() => toggleAttach(exp.id)}
                          >
                            {attachedIds.includes(exp.id) ? 'Detach' : 'Attach'}
                          </Button>
                          <Button
                            variant={savedTemplates.includes(exp.id) ? 'primary' : 'outline'}
                            size="sm"
                            onClick={() => toggleSave(exp.id)}
                          >
                            {savedTemplates.includes(exp.id) ? 'Saved' : 'Save for me'}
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
                      {exp.metrics.length > 0 ? (
                        <div className="grid grid-cols-3 gap-2 mt-3">
                          {exp.metrics.map(metric => (
                            <div key={metric.label} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                              <p className="text-[9px] text-slate-600">{metric.label}</p>
                              <p className="text-xs font-bold text-blue-400">{metric.value == null ? '--' : metric.value.toFixed(2)}</p>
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

                  {filteredPublicExperiments.length === 0 && (
                    <div className="text-center py-10 text-slate-600">
                      <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                      <p className="text-sm">No public experiments match your search</p>
                    </div>
                  )}
                </div>
              </Card>
            )}
          </div>

          {chatOpen && (
            <div
              className="relative w-full xl:shrink-0"
              style={{ width: chatWidth, maxWidth: '100%' }}
            >
              <div
                role="separator"
                aria-label="Resize assistant panel"
                onMouseDown={event => {
                  event.preventDefault();
                  setResizingChat(true);
                }}
                className="absolute -left-3 top-3 bottom-3 w-3 cursor-col-resize"
              />
              <Card className="p-4 flex flex-col gap-4 min-h-[420px]">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Atlas AI Assistant</p>
                    <p className="text-[11px] text-slate-600">Ask about experiments, public templates, or trends.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/copilot')}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Open full assistant view"
                    >
                      <Maximize2 size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatOpen(false)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Close assistant panel"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  <span className="uppercase tracking-widest text-[10px] text-slate-600">Context</span>
                  {attachedExperiments.length === 0 ? (
                    <span className="text-slate-600">No experiments attached. Use Attach on a run.</span>
                  ) : (
                    attachedExperiments.map(exp => (
                      <span
                        key={exp.id}
                        className="px-2 py-0.5 rounded-full border border-slate-800 bg-slate-900/60 text-slate-300"
                      >
                        {exp.name}
                      </span>
                    ))
                  )}
                </div>

                <div className="flex-1 min-h-60 space-y-2 overflow-auto pr-1">
                  {chatMessages.length === 0 ? (
                    <div className="text-xs text-slate-500">
                      Try: “Compare ARI across attached experiments.”
                    </div>
                  ) : (
                    chatMessages.map(message => (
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
                    ))
                  )}
                  {chatBusy && (
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Loader2 size={12} className="animate-spin" />
                      Thinking...
                    </div>
                  )}
                </div>

                {chatError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2">
                    <AlertCircle size={12} className="shrink-0" />
                    {chatError}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <textarea
                    rows={3}
                    value={chatInput}
                    onChange={event => setChatInput(event.target.value)}
                    placeholder="Ask Atlas AI Assistant about your experiments..."
                    className="flex-1 resize-none bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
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

      <button
        type="button"
        onMouseDown={event => {
          event.preventDefault();
          assistantDrag.current.offsetX = event.clientX - assistantPos.x;
          assistantDrag.current.offsetY = event.clientY - assistantPos.y;
          assistantDrag.current.moved = false;
          setDraggingAssistant(true);
        }}
        onClick={() => {
          if (assistantDrag.current.moved) return;
          setChatOpen(prev => !prev);
        }}
        className={cn(
          'fixed z-40 w-12 h-12 rounded-full border flex items-center justify-center shadow-lg transition-colors',
          chatOpen
            ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-200 shadow-cyan-500/30'
            : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:text-slate-100 hover:bg-slate-800/80',
          draggingAssistant ? 'cursor-grabbing' : 'cursor-grab'
        )}
        style={{ left: assistantPos.x, top: assistantPos.y }}
        aria-label={chatOpen ? 'Hide Atlas AI Assistant panel' : 'Show Atlas AI Assistant panel'}
        title="Atlas AI Assistant"
      >
        <Bot size={18} />
      </button>
    </PageLayout>
  );
}
