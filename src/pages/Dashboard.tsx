import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, AlertCircle, CheckCircle, Clock, Globe, Pencil, Trash2 } from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { cn } from '../utils/cn';
import { useAuthStore } from '../store/authStore';
import { deleteExperiment, fetchDashboardExperiments, updateExperiment } from '../services/api';
import type { DashboardExperimentItem } from '../services/api';

const statusIcon = (status: string) => {
  if (status === 'completed') return <CheckCircle size={14} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={14} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={14} className="text-rose-400" />;
};

export function Dashboard() {
  const navigate = useNavigate();
  const { accessToken } = useAuthStore();

  const [experiments, setExperiments] = useState<DashboardExperimentItem[]>([]);
  const [selectedExperimentId, setSelectedExperimentId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editingExperimentId, setEditingExperimentId] = useState<number | null>(null);
  const [editExperimentName, setEditExperimentName] = useState('');
  const [editExperimentPublic, setEditExperimentPublic] = useState(false);

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<number | null>(null);
  const [publishBusyId, setPublishBusyId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadExperiments = async () => {
      if (!accessToken) {
        setExperiments([]);
        setSelectedExperimentId(null);
        setLoadError('Please sign in to view dashboard experiments.');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setLoadError(null);

      try {
        const items = await fetchDashboardExperiments();
        if (cancelled) return;
        setExperiments(items);
        setSelectedExperimentId(prev => prev ?? items[0]?.experiment_id ?? null);
      } catch (error) {
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to load dashboard experiments.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadExperiments();

    return () => {
      cancelled = true;
    };
  }, [accessToken]);

  const openEditModal = (experiment: DashboardExperimentItem) => {
    setEditingExperimentId(experiment.experiment_id);
    setEditExperimentName(experiment.experiment_name);
    setEditExperimentPublic(experiment.is_public);
    setEditOpen(true);
  };

  const handlePublish = async (experiment: DashboardExperimentItem) => {
    const nextPublicState = !experiment.is_public;

    setPublishBusyId(experiment.experiment_id);
    setLoadError(null);

    try {
      const response = await updateExperiment(experiment.experiment_id, { is_public: nextPublicState });
      setExperiments(prev => prev.map(item => (
        item.experiment_id === experiment.experiment_id
          ? {
              ...item,
              is_public: response.experiment.is_public,
              experiment_name: response.experiment.experiment_name,
            }
          : item
      )));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to publish experiment.');
    } finally {
      setPublishBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTargetId) return;

    setDeleteBusyId(deleteTargetId);
    setLoadError(null);

    try {
      await deleteExperiment(deleteTargetId);
      setExperiments(prev => {
        const next = prev.filter(item => item.experiment_id !== deleteTargetId);
        if (selectedExperimentId === deleteTargetId) {
          setSelectedExperimentId(next[0]?.experiment_id ?? null);
        }
        return next;
      });
      setDeleteConfirmOpen(false);
      setDeleteTargetId(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Unable to delete experiment.');
    } finally {
      setDeleteBusyId(null);
    }
  };

  const selectedExperiment = experiments.find(item => item.experiment_id === selectedExperimentId) ?? null;

  return (
    <PageLayout
      title="Dashboard"
      subtitle="Microbiome Intelligence Platform • Atlas v1.0.0-alpha"
      actions={
        <Button
          variant="primary"
          size="sm"
          icon={<ArrowRight size={14} />}
          onClick={() => navigate('/pipeline')}
        >
          Run Pipeline
        </Button>
      }
    >
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Past Experiments</p>
            <p className="text-[11px] text-slate-600 mt-1">
              {selectedExperiment ? `Selected: Experiment #${selectedExperiment.experiment_id}` : 'Select an experiment to edit, publish, or delete it.'}
            </p>
          </div>
          <a
            href="https://mlflow.org"
            target="_blank"
            rel="noreferrer"
            className="text-sm text-cyan-400 hover:text-cyan-300 transition-colors"
          >
            Open MLflow →
          </a>
        </div>

        {loadError && (
          <Card className="p-4 border-rose-500/20 bg-rose-500/5 text-rose-200 text-sm">
            {loadError}
          </Card>
        )}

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

          {experiments.map(experiment => {
            const isSelected = experiment.experiment_id === selectedExperimentId;
            const isDeleteLoading = deleteBusyId === experiment.experiment_id;
            const isPublishLoading = publishBusyId === experiment.experiment_id;

            return (
              <Card
                key={experiment.experiment_id}
                className={cn(
                  'p-4 transition-all cursor-pointer',
                  isSelected ? 'border-cyan-500/40 bg-cyan-500/5' : 'hover:border-slate-700'
                )}
                onClick={() => {
                  setSelectedExperimentId(experiment.experiment_id);
                  navigate(`/evaluation?experiment=${encodeURIComponent(String(experiment.experiment_id))}`);
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {statusIcon(experiment.status)}
                      <span className="text-xs font-semibold text-slate-300 leading-tight truncate">
                        {experiment.pipeline_name}
                      </span>
                      {experiment.is_public && (
                        <Badge variant="emerald" className="text-[9px]">
                          Public
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1 truncate">
                      {experiment.experiment_name}
                    </p>
                    <p className="text-[10px] text-slate-600 mt-0.5">Experiment #{experiment.experiment_id}</p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Pencil size={12} />}
                      onClick={event => {
                        event.stopPropagation();
                        openEditModal(experiment);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Globe size={12} />}
                      onClick={event => {
                        event.stopPropagation();
                        void handlePublish(experiment);
                      }}
                      disabled={isPublishLoading || isDeleteLoading}
                      loading={isPublishLoading}
                    >
                      {experiment.is_public ? 'Unpublish' : 'Publish'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 size={12} />}
                      onClick={event => {
                        event.stopPropagation();
                        setDeleteTargetId(experiment.experiment_id);
                        setDeleteConfirmOpen(true);
                      }}
                      loading={isDeleteLoading}
                      disabled={isDeleteLoading || isPublishLoading}
                    >
                      Delete
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 mt-3">
                  <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">
                    Model: {experiment.model_type ?? '—'}
                  </Badge>
                  <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">
                    {experiment.status}
                  </Badge>
                  <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">
                    {experiment.results_type}
                  </Badge>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      <Modal
        open={editOpen}
        onClose={() => {
          setEditOpen(false);
          setEditingExperimentId(null);
        }}
        title="Edit experiment"
        description="Rename the experiment and choose whether it should be public."
        className="w-full max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Experiment name</label>
            <input
              value={editExperimentName}
              onChange={e => setEditExperimentName(e.target.value)}
              className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
              placeholder="Enter a new experiment name"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={editExperimentPublic}
              onChange={e => setEditExperimentPublic(e.target.checked)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-900"
            />
            Public experiment
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setEditOpen(false)} disabled={editBusy}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={editBusy}
              onClick={async () => {
                if (!editingExperimentId) return;

                const nextName = editExperimentName.trim();
                if (!nextName) {
                  setLoadError('Experiment name is required.');
                  return;
                }

                setEditBusy(true);
                setLoadError(null);

                try {
                  const response = await updateExperiment(editingExperimentId, {
                    experiment_name: nextName,
                    is_public: editExperimentPublic,
                  });

                  setExperiments(prev => prev.map(item => (
                    item.experiment_id === editingExperimentId
                      ? {
                          ...item,
                          experiment_name: response.experiment.experiment_name,
                          is_public: response.experiment.is_public,
                        }
                      : item
                  )));
                  setEditOpen(false);
                  setEditingExperimentId(null);
                } catch (error) {
                  setLoadError(error instanceof Error ? error.message : 'Unable to update experiment.');
                } finally {
                  setEditBusy(false);
                }
              }}
            >
              Save
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title="Delete experiment"
        description={
          deleteTargetId
            ? `Are you sure you want to permanently delete experiment #${deleteTargetId}? This cannot be undone.`
            : 'Are you sure you want to permanently delete this experiment? This cannot be undone.'
        }
        confirmLabel="Delete"
        danger
        onClose={() => {
          setDeleteConfirmOpen(false);
          setDeleteTargetId(null);
        }}
        onConfirm={async () => {
          await handleDelete();
        }}
      />
    </PageLayout>
  );
}
