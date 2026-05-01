import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { getState, setState } from '../store/appStore';
import {
  ArrowRight,
  CheckCircle, Clock, AlertCircle, Pencil, Trash2, Globe
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../utils/cn';


const statusIcon = (status: string) => {
  if (status === 'completed') return <CheckCircle size={14} className="text-emerald-400" />;
  if (status === 'running') return <Clock size={14} className="text-amber-400 animate-pulse" />;
  return <AlertCircle size={14} className="text-rose-400" />;
};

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
          <Button variant="danger" size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const { experiments } = getState();
  const navigate = useNavigate();
  const [selectedExperimentId, setSelectedExperimentId] = useState(experiments[0]?.id ?? null);
  const [publishedIds, setPublishedIds] = useState<string[]>([]);
  const [pipelineNames, setPipelineNames] = useState<Record<string, string>>(
    () => Object.fromEntries(experiments.map(exp => [exp.id, exp.name]))
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const selectedExperiment = experiments.find(exp => exp.id === selectedExperimentId) ?? experiments[0];

  const handleDelete = (id: string) => {
    const next = experiments.filter(exp => exp.id !== id);
    setState({ experiments: next });
    setPipelineNames(prev => {
      const updated = { ...prev };
      delete updated[id];
      return updated;
    });
    setPublishedIds(prev => prev.filter(item => item !== id));
    if (selectedExperimentId === id) setSelectedExperimentId(next[0]?.id ?? null);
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

        {/* Past experiments */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Past Experiments</h3>
            <button onClick={() => navigate('/experiments')} className="text-xs text-cyan-500 hover:text-cyan-300 transition-colors flex items-center gap-1">
              Open MLflow <ArrowRight size={11} />
            </button>
          </div>

          <div className="space-y-3">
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
                    navigate(`/evaluation?experiment=${encodeURIComponent(exp.id)}`);
                  }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {statusIcon(exp.status)}
                        <span className="text-xs font-semibold text-slate-300 leading-tight">{pipelineNames[exp.id]}</span>
                        {publishedIds.includes(exp.id) && (
                          <Badge variant="emerald" className="text-[9px]">Public</Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-600 mt-1">{exp.id}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={<Pencil size={12} />}
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/pipeline?name=${encodeURIComponent(pipelineNames[exp.id])}`);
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
                    {exp.steps.slice(0, 3).map(step => (
                      <Badge key={step} variant="muted" className="text-[9px] px-1.5 py-0.5">{step.replace('_', ' ')}</Badge>
                    ))}
                    {exp.steps.length > 3 && (
                      <Badge variant="muted" className="text-[9px] px-1.5 py-0.5">+{exp.steps.length - 3}</Badge>
                    )}
                  </div>
                  <div className="flex items-center justify-between mt-3 text-[10px] text-slate-600">
                    <span>{new Date(exp.createdAt).toLocaleDateString()}</span>
                    <span>{exp.duration ?? 'Active run'}</span>
                  </div>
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
          handleDelete(pendingDeleteId);
          setConfirmDeleteOpen(false);
          setPendingDeleteId(null);
        }}
      />
    </PageLayout>
  );
}

