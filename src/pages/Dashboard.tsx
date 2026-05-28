import { useEffect, useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import {
  ArrowRight,
  CheckCircle, Clock, AlertCircle, Pencil, Trash2, Globe
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../utils/cn';
import { useAuthStore } from '../store/authStore';
import { deleteExperiment } from '../services/api';


const statusIcon = (status: string) => {
  if (status === 'completed') return <CheckCircle size={14} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={14} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={14} className="text-rose-400" />;
};

type DashboardExperimentApi = {
  experiment_id: number;
  pipeline_id: number;
  results_type: string;
  results: string | null;
};

type DashboardExperimentsResponse = {
  experiments: DashboardExperimentApi[];
};

type DashboardExperiment = {
  id: string;
  apiId: number;
  pipelineId: number;
  name: string;
  status: 'running' | 'completed';
  steps: string[];
  resultsType: string;
  results: string | null;
  createdAt?: string;
  duration?: string;
};

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');

type ConfirmModalProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
};

function ConfirmModal({ open, title, description, confirmLabel, onConfirm, onClose }: ConfirmModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={onConfirm} loading={deleteBusy} disabled={deleteBusy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const { accessToken } = useAuthStore();
  const navigate = useNavigate();
  const [experiments, setExperiments] = useState<DashboardExperiment[]>([]);
  const [selectedExperimentId, setSelectedExperimentId] = useState<string | null>(null);
  const [publishedIds, setPublishedIds] = useState<string[]>([]);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const selectedExperiment = experiments.find(exp => exp.id === selectedExperimentId) ?? experiments[0];

  useEffect(() => {
    let isMounted = true;

    const fetchExperiments = async () => {
      if (!accessToken) {
        if (!isMounted) return;
        setLoadError('Please sign in to load experiments.');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLoadError(null);

      try {
        const response = await fetch(`${API_BASE_URL}/dashboard/experiments`, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        if (!response.ok) {
          let message = 'Unable to load dashboard experiments.';
          try {
            const payload = (await response.json()) as { detail?: string };
            if (payload?.detail) message = payload.detail;
          } catch {
            // Ignore JSON parsing errors.
          }
          throw new Error(message);
        }

        const payload = (await response.json()) as DashboardExperimentsResponse;
        const mapped = payload.experiments.map((exp) => {
          const name = `Pipeline ${exp.pipeline_id}`;
          const status = exp.results ? 'completed' : 'running';
          return {
            id: `exp-${exp.experiment_id}`,
            apiId: exp.experiment_id,
            pipelineId: exp.pipeline_id,
            name,
            status,
            steps: [],
            resultsType: exp.results_type,
            results: exp.results,
          } satisfies DashboardExperiment;
        });

        if (!isMounted) return;
        setExperiments(mapped);
        setSelectedExperimentId(mapped[0]?.id ?? null);
      } catch (error) {
        if (!isMounted) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to load dashboard experiments.');
      } finally {
        if (!isMounted) return;
        setIsLoading(false);
      }
    };

    void fetchExperiments();

    return () => {
      isMounted = false;
    };
  }, [accessToken]);

  const handleDelete = async (id: string) => {
    const exp = experiments.find(item => item.id === id);
    if (!exp) return;

    setDeleteBusy(true);
    setLoadError(null);
    try {
      await deleteExperiment(exp.apiId);
      const next = experiments.filter(item => item.id !== id);
      setExperiments(next);
      setPublishedIds(prev => prev.filter(item => item !== id));
      if (selectedExperimentId === id) setSelectedExperimentId(next[0]?.id ?? null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to delete experiment.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handlePublish = (id: string) => {
    setPublishedIds(prev => prev.includes(id)
      ? prev.filter(item => item !== id)
      : [...prev, id]
    );
  };

  const openDeleteConfirm = (id: string) => {
    setPendingDeleteId(id);
    setConfirmDeleteOpen(true);
  };

  return (
    <PageLayout
      title="Dashboard"
      subtitle="Microbiome Intelligence Platform · Atlas v1.0.0-alpha"
    >
      <div className="max-w-7xl mx-auto space-y-6">

        {loadError && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* Past experiments */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Past Experiments</h3>
            <button onClick={() => navigate('/experiments')} className="text-xs text-cyan-500 hover:text-cyan-300 transition-colors flex items-center gap-1">
              Open MLflow <ArrowRight size={11} />
            </button>
          </div>

          <div className="space-y-3">
            {isLoading && (
              <Card className="p-4 border-dashed border-slate-800 text-xs text-slate-500">
                Loading experiments...
              </Card>
            )}
            {!isLoading && experiments.length === 0 && !loadError && (
              <Card className="p-4 border-dashed border-slate-800 text-xs text-slate-500">
                No experiments found yet.
              </Card>
            )}
            {experiments.map(exp => {
              const isSelected = exp.id === selectedExperiment?.id;
              return (
                <Card
                  key={exp.id}
                  className={cn(
                    'p-4 transition-all cursor-pointer',
                    isSelected ? 'border-cyan-500/40 bg-cyan-500/5' : 'hover:border-slate-700'
                  )}
                  onClick={() => {
                    setSelectedExperimentId(exp.id);
                    navigate(`/evaluation?experiment=${encodeURIComponent(exp.apiId)}`);
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {statusIcon(exp.status)}
                        <span className="text-xs font-semibold text-slate-300 leading-tight">{exp.name}</span>
                        {publishedIds.includes(exp.id) && (
                          <Badge variant="emerald" className="text-[9px]">Public</Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-600 mt-1">Experiment #{exp.apiId}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Pencil size={12} />}
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/pipeline?name=${encodeURIComponent(exp.name)}`);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Globe size={12} />}
                        onClick={(event) => {
                          event.stopPropagation();
                          handlePublish(exp.id);
                        }}
                      >
                        {publishedIds.includes(exp.id) ? 'Unpublish' : 'Publish'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 size={12} />}
                        onClick={(event) => {
                          event.stopPropagation();
                          openDeleteConfirm(exp.id);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-3">
                    {exp.steps.length === 0 && (
                      <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">No steps reported</Badge>
                    )}
                    {exp.steps.slice(0, 3).map(step => (
                      <Badge key={step} variant="muted" className="text-[9px] px-1.5 py-0.5">{step.replace('_', ' ')}</Badge>
                    ))}
                    {exp.steps.length > 3 && (
                      <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">+{exp.steps.length - 3}</Badge>
                    )}
                  </div>
                  {(exp.createdAt || exp.duration) && (
                    <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                      <span>{exp.createdAt ? new Date(exp.createdAt).toLocaleDateString() : '—'}</span>
                      <span>{exp.duration ?? 'Active run'}</span>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete experiment"
        description="This removes the experiment from your workspace. This action cannot be undone."
        confirmLabel="Delete"
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={() => {
          if (!pendingDeleteId) return;
          void handleDelete(pendingDeleteId).finally(() => {
            setConfirmDeleteOpen(false);
            setPendingDeleteId(null);
          });
        }}
      />
    </PageLayout>
  );
}

