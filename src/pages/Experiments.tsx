import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import ConfirmDialog from '../components/ui/ConfirmDialog';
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
  Pencil,
  Trash2,
  ArrowRight,
  History,
  MessageSquare,
} from 'lucide-react';
import { getState, loadExperiments, useAppStore } from '../store/appStore';
import { chatAboutExperiment, fetchPublicExperiments, deleteExperiment as apiDeleteExperiment } from '../services/api';
import type { ExperimentItem, PublicExperimentItem } from '../services/api';
import { PublicExperimentsPanel, type ExperimentCard as PublicExperimentCard } from '../components/mlflow/PublicExperimentsPanel';
import { cn } from '../utils/cn';
import {
  loadChatHistory,
  createThread,
  appendMessage,
  deleteThread,
  setActiveThread,
  formatThreadDate,
  type ChatThread,
} from '../store/chatHistoryStore';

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
  pipelineId: number;
  dataId?: number | null;
  modelCategory: string;
  preprocessingSteps: (string | any)[];
};

type AttachableExperimentCard = UserExperimentCard | PublicExperimentCard;

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  experimentId?: number | null;
  timestamp?: number;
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
  const extra = (metrics.extra ?? {}) as Record<string, unknown>;
  const tiles: MetricTile[] = [];
  const push = (label: string, value: unknown) => {
    const n = Number(value);
    if (value != null && !Number.isNaN(n)) tiles.push({ label, value: n });
  };

  const cat = exp.model_category?.toLowerCase() ?? '';
  const mt = exp.model_type?.toLowerCase() ?? '';

  if (cat.includes('super') && !cat.includes('self') && !cat.includes('unsuper')) {
    // Supervised
    push('Accuracy', metrics.accuracy);
    push('F1', metrics.f1_weighted);
    push('ROC-AUC', metrics.roc_auc);
  } else if (cat.includes('self')) {
    // Self-supervised: show contrastive loss + silhouette from embedding
    push('Contrastive Loss', extra['final_contrastive_loss']);
    push('Silhouette', extra['silhouette_score']);
    push('Recon. MSE', extra['reconstruction_mse_masked'] ?? extra['masked_reconstruction_mse']);
  } else if (cat.includes('stat')) {
    // Statistical
    push('Diff. Taxa', extra['n_significant_proxy']);
    push('% Significant', extra['pct_significant']);
    push('Mean Shannon', extra['mean_shannon']);
    push('Mean Bray-Curtis', extra['mean_bray_curtis']);
    push('Mean Richness', extra['mean_richness']);
    push('Mean Evenness', extra['mean_evenness']);
  } else {
    // Unsupervised — per-model tiles
    if (mt === 'pca') {
      push('Variance Explained', extra['cumulative_variance_explained']);
      push('N Components', extra['n_components'] ?? extra['n_components_learned']);
    } else if (mt === 'umap') {
      push('Silhouette', metrics.silhouette);
      push('N Components', extra['n_components_learned']);
    } else if (mt === 'dbscan') {
      push('Clusters Found', extra['n_clusters_found']);
      push('Noise Points', extra['noise_points']);
      push('Silhouette', metrics.silhouette);
    } else if (mt === 'autoencoder') {
      push('Recon. MSE', extra['reconstruction_mse']);
      push('Recon. MAE', extra['reconstruction_mae']);
      push('Silhouette', metrics.silhouette);
    } else {
      // kmeans, hierarchical, and fallback
      push('Silhouette', metrics.silhouette);
      push('Calinski', metrics.calinski_harabasz);
      push('Davies-B.', metrics.davies_bouldin);
      push('Inertia', extra['inertia']);
    }
  }

  return tiles.filter(t => t.value != null).slice(0, 3);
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
  const steps = exp.preprocessing_steps.map(step => (typeof step === 'string' ? step : String((step as any).type ?? JSON.stringify(step))));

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [userQuery, setUserQuery] = useState('');
  const [publicQuery, setPublicQuery] = useState('');
  const [userStatus, setUserStatus] = useState<FilterStatus>('all');
  const [publicStatus, setPublicStatus] = useState<FilterStatus>('all');
  const [activeTab, setActiveTab] = useState<ExperimentVisibility>('user');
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
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMaximized, setChatMaximized] = useState(false);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const chatMessagesHeight = 'max-h-[250px]';
  const chatTextareaRows = 3;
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

  // Delete experiment state
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteTargetName, setDeleteTargetName] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Toast state
  const [toasts, setToasts] = useState<{ id: string; message: string; type: 'success' | 'error' | 'info' }[]>([]);
  const addToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  useEffect(() => { void loadExperiments(); }, []);

  // ─── Chat History Persistence ───────────────────────────────────────────────
  const reloadChatHistory = useCallback(() => {
    const state = loadChatHistory();
    setChatThreads(state.threads);
    return state;
  }, []);

  // Load chat history on mount
  useEffect(() => {
    const state = reloadChatHistory();
    if (state.activeThreadId) {
      setActiveThreadId(state.activeThreadId);
      const thread = state.threads.find(t => t.id === state.activeThreadId);
      if (thread) {
        setChatMessages(thread.messages.map(m => ({
          id: m.id,
          role: m.role,
          content: m.content,
          experimentId: m.experimentId,
          timestamp: m.timestamp,
        })));
      }
    }
  }, [reloadChatHistory]);

  const handleNewThread = useCallback(() => {
    const thread = createThread([]);
    setActiveThreadId(thread.id);
    setChatMessages([]);
    setChatInput('');
    setChatError(null);
    reloadChatHistory();
  }, [reloadChatHistory]);

  const handleSwitchThread = useCallback((threadId: string) => {
    setActiveThread(threadId);
    setActiveThreadId(threadId);
    const state = loadChatHistory();
    const thread = state.threads.find(t => t.id === threadId);
    if (thread) {
      setChatMessages(thread.messages.map(m => ({
        id: m.id,
        role: m.role,
        content: m.content,
        experimentId: m.experimentId,
        timestamp: m.timestamp,
      })));
    } else {
      setChatMessages([]);
    }
    setChatError(null);
  }, []);

  const handleDeleteThread = useCallback((threadId: string) => {
    deleteThread(threadId);
    const state = reloadChatHistory();
    if (activeThreadId === threadId) {
      const next = state.threads[0];
      if (next) {
        handleSwitchThread(next.id);
      } else {
        setActiveThreadId(null);
        setChatMessages([]);
      }
    }
  }, [activeThreadId, reloadChatHistory, handleSwitchThread]);

  const filteredChatThreads = useMemo(() => {
    const q = historySearchQuery.trim().toLowerCase();
    if (!q) return chatThreads;
    return chatThreads.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.messages.some(m => m.content.toLowerCase().includes(q))
    );
  }, [chatThreads, historySearchQuery]);

  // Load public experiments
  const loadPublicExperimentPage = async (page: number, reset = false) => {
    setPublicLoading(true);
    setPublicError(null);
    try {
      const data = await fetchPublicExperiments(page, publicPageSize);
      const cards = data.experiments.map(publicCardFromExperiment);
      if (reset) {
        setPublicExperiments(cards);
      } else {
        setPublicExperiments(prev => [...prev, ...cards]);
      }
      setPublicPage(data.page);
      setPublicTotal(data.total);
      setPublicHasMore(data.has_more);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Failed to load public experiments.');
    } finally {
      setPublicLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'public' && publicExperiments.length === 0 && !publicLoading) {
      void loadPublicExperimentPage(1, true);
    }
  }, [activeTab]);

  const filteredPublicExperiments = useMemo(() => {
    const q = publicQuery.trim().toLowerCase();
    return publicExperiments.filter(exp => {
      const matchesQuery = !q || [exp.name, exp.owner, exp.description, exp.model, exp.tags.join(' ')].some(v => v.toLowerCase().includes(q));
      const matchesStatus = publicStatus === 'all' ? true : exp.status === publicStatus;
      return matchesQuery && matchesStatus;
    });
  }, [publicExperiments, publicQuery, publicStatus]);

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
      pipelineId: exp.pipeline_id,
      dataId: exp.data_id,
      modelCategory: exp.model_category,
      preprocessingSteps: exp.preprocessing_steps,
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

  const handleChatSend = async () => {
    const prompt = chatInput.trim();
    if (!prompt || chatBusy) return;

    // Auto-create a thread if none is active
    let threadId = activeThreadId;
    if (!threadId) {
      const thread = createThread(attachedExperimentIds);
      threadId = thread.id;
      setActiveThreadId(threadId);
      reloadChatHistory();
    }

    setChatError(null);

    // Persist user message
    const userMsg = appendMessage(threadId, {
      role: 'user',
      content: prompt,
      experimentId: attachedExperimentIds.length > 0 ? attachedExperimentIds[0] : null,
    });
    setChatMessages(prev => ([
      ...prev,
      {
        id: userMsg.id,
        role: 'user',
        content: prompt,
        experimentId: attachedExperimentIds.length > 0 ? attachedExperimentIds[0] : null,
        timestamp: userMsg.timestamp,
      },
    ]));
    setChatInput('');
    setChatBusy(true);
    reloadChatHistory();

    try {
      const response = await chatAboutExperiment({
        experiment_ids: attachedExperimentIds,
        prompt,
      });

      // Persist assistant message
      const assistantMsg = appendMessage(threadId, {
        role: 'assistant',
        content: response.answer,
        experimentId: response.experiment_id,
      });
      setChatMessages(prev => ([
        ...prev,
        {
          id: assistantMsg.id,
          role: 'assistant',
          content: response.answer,
          experimentId: response.experiment_id,
          timestamp: assistantMsg.timestamp,
        },
      ]));
      reloadChatHistory();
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

  const handleDeleteExperiment = async () => {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    try {
      await apiDeleteExperiment(Number(deleteTargetId));
      setDeleteConfirmOpen(false);
      setDeleteTargetId(null);
      addToast(`Experiment "${deleteTargetName}" deleted successfully.`, 'success');
      void loadExperiments();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Failed to delete experiment.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleEditExperiment = (expId: string) => {
    navigate(`/pipeline?edit=${expId}`);
  };

  const handleApplyPipeline = (exp: PublicExperimentCard) => {
    // Extract step types from the public experiment
    const stepTypes = exp.steps.map(s => typeof s === 'string' ? s : String(s));
    const params = new URLSearchParams();
    params.set('fromPublic', '1');
    params.set('steps', encodeURIComponent(JSON.stringify(stepTypes)));
    if (exp.templateLabel) params.set('modelCategory', exp.templateLabel.replace(/ /g, '_'));
    if (exp.model) params.set('modelType', exp.model);
    navigate(`/pipeline?${params.toString()}`);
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
                          <div className="flex items-center gap-1.5 shrink-0">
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
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Pencil size={13} />}
                              onClick={event => {
                                event.stopPropagation();
                                handleEditExperiment(exp.id);
                              }}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Trash2 size={13} />}
                              onClick={event => {
                                event.stopPropagation();
                                setDeleteTargetId(exp.id);
                                setDeleteTargetName(exp.name);
                                setDeleteConfirmOpen(true);
                              }}
                              className="text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                            >
                              Delete
                            </Button>
                          </div>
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

                {publicLoading && publicExperiments.length === 0 && (
                  <div className="flex items-center gap-2 text-slate-500 text-xs py-6 justify-center">
                    <Loader2 size={14} className="animate-spin" />
                    Loading public experiments...
                  </div>
                )}

                {publicError && !publicLoading && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
                    <AlertCircle size={14} className="shrink-0" />
                    {publicError}
                    <button className="ml-auto text-rose-200/80 hover:text-rose-100 underline" onClick={() => loadPublicExperimentPage(1, true)}>
                      Retry
                    </button>
                  </div>
                )}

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
                            variant="outline"
                            size="sm"
                            icon={<ArrowRight size={13} />}
                            onClick={() => handleApplyPipeline(exp)}
                          >
                            Apply Pipeline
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
                      {exp.metrics ? (() => {
                        const metricEntries = Object.entries(exp.metrics).filter(([k, v]) => k !== 'extra' && v != null && !isNaN(Number(v)));
                        if (metricEntries.length === 0) return <p className="text-[10px] text-slate-600 mt-3">No metrics yet</p>;
                        return (
                          <div className="grid grid-cols-3 gap-2 mt-3">
                            {metricEntries.slice(0, 3).map(([key, value]) => (
                              <div key={key} className="bg-slate-900/60 rounded-lg px-2 py-1.5 text-center">
                                <p className="text-[9px] text-slate-600">{key.replace(/_/g, ' ')}</p>
                                <p className="text-xs font-bold text-blue-400">{Number(value).toFixed(4)}</p>
                              </div>
                            ))}
                          </div>
                        );
                      })() : <p className="text-[10px] text-slate-600 mt-3">No metrics yet</p>}
                      <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                        <span>{fmtDateShort(exp.createdAt)}</span>
                        <span>{exp.duration ?? 'Active run'}</span>
                      </div>
                    </Card>
                  ))}

                  {filteredPublicExperiments.length === 0 && !publicLoading && (
                    <div className="text-center py-10 text-slate-600">
                      <FlaskConical size={36} className="mx-auto mb-3 opacity-30" />
                      <p className="text-sm">No public experiments match your search</p>
                    </div>
                  )}

                  {publicHasMore && filteredPublicExperiments.length > 0 && (
                    <div className="pt-1 flex justify-center">
                      <Button variant="outline" size="sm" onClick={() => loadPublicExperimentPage(publicPage + 1)} disabled={publicLoading}
                        icon={publicLoading ? <Loader2 size={12} className="animate-spin" /> : undefined}>
                        {publicLoading ? 'Loading more' : `Load more page ${publicPage + 1}`}
                      </Button>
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
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setChatHistoryOpen(prev => !prev)}
                      className={cn(
                        'w-7 h-7 rounded-lg flex items-center justify-center transition-colors',
                        chatHistoryOpen
                          ? 'text-cyan-300 bg-cyan-500/15 hover:bg-cyan-500/25'
                          : 'text-slate-500 hover:text-slate-200 hover:bg-slate-800/70'
                      )}
                      aria-label="Toggle chat history"
                      title="Chat history"
                    >
                      <History size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatMaximized(true)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Open full assistant view"
                    >
                      <Maximize2 size={14} />
                    </button>
                    <Badge variant="muted">Beta</Badge>
                  </div>
                </div>
                {/* Chat History Drawer (inline, in side panel) */}
                {chatHistoryOpen && (
                  <div className="space-y-3 border border-slate-800 rounded-xl bg-slate-950/60 p-3 animate-in fade-in-0 slide-in-from-top-2 duration-200">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 uppercase tracking-widest">
                        <MessageSquare size={12} />
                        Chat History
                      </div>
                      <button
                        type="button"
                        onClick={handleNewThread}
                        className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 transition-colors"
                      >
                        <Plus size={11} />
                        New Chat
                      </button>
                    </div>
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-2 text-slate-600" />
                      <input
                        value={historySearchQuery}
                        onChange={e => setHistorySearchQuery(e.target.value)}
                        placeholder="Search chats..."
                        className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                      />
                    </div>
                    <div className="space-y-1.5 max-h-[200px] overflow-auto pr-0.5">
                      {filteredChatThreads.length === 0 ? (
                        <p className="text-[11px] text-slate-600 text-center py-3">No chat history yet</p>
                      ) : (
                        filteredChatThreads.map(thread => (
                          <div
                            key={thread.id}
                            className={cn(
                              'group flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer transition-colors',
                              thread.id === activeThreadId
                                ? 'border-cyan-500/30 bg-cyan-500/8'
                                : 'border-slate-800/60 hover:border-slate-700 hover:bg-slate-900/50'
                            )}
                            onClick={() => handleSwitchThread(thread.id)}
                          >
                            <MessageSquare size={11} className={thread.id === activeThreadId ? 'text-cyan-400 shrink-0' : 'text-slate-600 shrink-0'} />
                            <div className="flex-1 min-w-0">
                              <p className="text-[11px] font-semibold text-slate-200 truncate">{thread.title}</p>
                              <p className="text-[9px] text-slate-600">
                                {thread.messages.length} messages · {formatThreadDate(thread.updatedAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleDeleteThread(thread.id); }}
                              className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:text-rose-400 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all shrink-0"
                              title="Delete chat"
                            >
                              <Trash2 size={10} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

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
              <Card className="w-full max-w-5xl p-0 border-slate-800/80 shadow-xl shadow-slate-950/50 flex overflow-hidden" style={{ maxHeight: 'calc(100vh - 2rem)' }}>
                {/* History Sidebar in Maximized View */}
                <div className="w-72 border-r border-slate-800 bg-slate-950/60 flex flex-col shrink-0">
                  <div className="p-4 border-b border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 uppercase tracking-widest">
                        <MessageSquare size={12} className="text-slate-400" />
                        History
                      </div>
                      <button
                        type="button"
                        onClick={handleNewThread}
                        className="flex items-center gap-1 text-[10px] font-semibold text-cyan-400 hover:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/15 rounded-lg px-2 py-1 transition-colors"
                      >
                        <Plus size={11} />
                        New Chat
                      </button>
                    </div>
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-2 text-slate-600" />
                      <input
                        value={historySearchQuery}
                        onChange={e => setHistorySearchQuery(e.target.value)}
                        placeholder="Search chats..."
                        className="w-full bg-slate-900/60 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-[11px] text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-auto p-3 space-y-1.5">
                    {filteredChatThreads.length === 0 ? (
                      <div className="text-center py-8">
                        <MessageSquare size={24} className="mx-auto mb-2 text-slate-700" />
                        <p className="text-[11px] text-slate-600">No chat history yet</p>
                        <p className="text-[10px] text-slate-700 mt-1">Start chatting to build your history</p>
                      </div>
                    ) : (
                      filteredChatThreads.map(thread => (
                        <div
                          key={thread.id}
                          className={cn(
                            'group flex items-center gap-2 rounded-lg border px-3 py-2.5 cursor-pointer transition-all',
                            thread.id === activeThreadId
                              ? 'border-cyan-500/30 bg-cyan-500/8'
                              : 'border-transparent hover:border-slate-800 hover:bg-slate-900/50'
                          )}
                          onClick={() => handleSwitchThread(thread.id)}
                        >
                          <MessageSquare size={12} className={thread.id === activeThreadId ? 'text-cyan-400 shrink-0' : 'text-slate-600 shrink-0'} />
                          <div className="flex-1 min-w-0">
                            <p className="text-[11px] font-semibold text-slate-200 truncate">{thread.title}</p>
                            <p className="text-[9px] text-slate-600 mt-0.5">
                              {thread.messages.length} messages · {formatThreadDate(thread.updatedAt)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); handleDeleteThread(thread.id); }}
                            className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:text-rose-400 hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-all shrink-0"
                            title="Delete chat"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Main Chat Area in Maximized View */}
                <div className="flex-1 flex flex-col p-6 min-w-0">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-200">Atlas Copilot</h4>
                      <p className="text-xs text-slate-600">Ask questions about attached experiments or general trends.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChatMaximized(false)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-200 hover:bg-slate-800/70 transition-colors"
                      aria-label="Close assistant panel"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mb-4">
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

                  <div className="flex-1 min-h-60 space-y-2 overflow-auto pr-1 mb-4">
                    {chatMessages.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-center py-12">
                        <Bot size={32} className="text-slate-700 mb-3" />
                        <p className="text-xs text-slate-500">Start a conversation with Atlas AI</p>
                        <p className="text-[10px] text-slate-700 mt-1">Attach experiments and ask questions about your data</p>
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
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2 mb-3">
                      <AlertCircle size={12} className="shrink-0" />
                      {chatError}
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <textarea
                      rows={3}
                      value={chatInput}
                      onChange={event => setChatInput(event.target.value)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' && !event.shiftKey) {
                          event.preventDefault();
                          void handleChatSend();
                        }
                      }}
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
                </div>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation dialog */}
      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete Experiment"
        description={`Are you sure you want to permanently delete "${deleteTargetName}"? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
        onClose={() => { setDeleteConfirmOpen(false); setDeleteTargetId(null); }}
        onConfirm={handleDeleteExperiment}
      />

      {/* Floating assistant button */}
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

      {/* Toast container */}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none">
        {toasts.map(toast => (
          <div key={toast.id} className={cn(
            'px-4 py-3 rounded-xl border text-xs font-semibold shadow-2xl flex items-center gap-2.5 pointer-events-auto transition-all',
            toast.type === 'error' ? 'bg-rose-950/90 border-rose-500/30 text-rose-200' :
            toast.type === 'success' ? 'bg-emerald-950/90 border-emerald-500/30 text-emerald-200' :
            'bg-slate-950/90 border-slate-800 text-slate-200'
          )}>
            {toast.type === 'error' && <AlertCircle size={14} className="text-rose-400 shrink-0" />}
            {toast.type === 'success' && <CheckCircle size={14} className="text-emerald-400 shrink-0" />}
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
              className="text-slate-500 hover:text-slate-300 p-0.5 rounded cursor-pointer shrink-0">&times;</button>
          </div>
        ))}
      </div>
    </PageLayout>
  );
}
