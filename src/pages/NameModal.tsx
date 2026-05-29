import { Button } from '../components/ui/Button';
import type { DatasetItem } from '@/services/api';
import { Modal } from '../components/ui/Modal';

// ─── NameModal ─────────────────────────────────────────────────────────────────
export function NameModal({
  open, title, description,
  pipelineName, pipelinePlaceholder,
  experimentName, experimentPlaceholder,
  showExperimentName, error, loading,
  datasets, selectedDatasetId, onDatasetChange,
  isPublic, onIsPublicChange,
  onPipelineNameChange, onExperimentNameChange,
  onConfirm, onClose,
}: {
  open: boolean;
  title: string;
  description: string;
  pipelineName: string;
  pipelinePlaceholder: string;
  experimentName: string;
  experimentPlaceholder: string;
  showExperimentName: boolean;
  error: string;
  loading?: boolean;
  datasets?: DatasetItem[];
  selectedDatasetId?: number | null;
  onDatasetChange?: (id: number) => void;
  isPublic?: boolean;
  onIsPublicChange?: (v: boolean) => void;
  onPipelineNameChange: (v: string) => void;
  onExperimentNameChange: (v: string) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <label htmlFor="pipeline-name" className="text-xs text-slate-400 mb-1 block">Pipeline name</label>
        <input
          id="pipeline-name"
          value={pipelineName}
          onChange={e => onPipelineNameChange(e.target.value)}
          placeholder={pipelinePlaceholder}
          className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
        {showExperimentName && (
          <>
            {/* Dataset picker inside modal */}
            {datasets && onDatasetChange && (
              <div className="mt-3">
                <label htmlFor="dataset-select" className="text-xs text-slate-400 mb-1 block">Dataset</label>
                <select id="dataset-select" value={selectedDatasetId ?? ''} onChange={e => onDatasetChange(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60">
                  <option value="">Select dataset…</option>
                  {datasets.map(d => (
                    <option key={d.data_id} value={d.data_id}>{d.file_name ?? `Dataset #${d.data_id}`}{d.row_count ? ` (${d.row_count} samples)` : ''}</option>
                  ))}
                </select>
              </div>
            )}

            <label htmlFor="experiment-name" className="text-xs text-slate-400 mb-1 block mt-3">Experiment name</label>
            <input
              id="experiment-name"
              value={experimentName}
              onChange={e => onExperimentNameChange(e.target.value)}
              placeholder={experimentPlaceholder}
              className="mt-1 w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
            <div className="mt-3 flex items-center gap-2">
              <input id="is-public" type="checkbox" checked={Boolean(isPublic)} onChange={e => onIsPublicChange?.(e.target.checked)} className="w-4 h-4" />
              <label htmlFor="is-public" className="text-xs text-slate-400">Make experiment public</label>
            </div>
          </>
        )}
        {error && <p className="text-[11px] text-rose-400 mt-2">{error}</p>}
        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={onConfirm}
            disabled={Boolean(error) || pipelineName.trim().length === 0 || (showExperimentName && experimentName.trim().length === 0)} loading={loading}>
            {showExperimentName ? 'Run Experiment' : 'Save Pipeline'}
          </Button>
        </div>
      </div>
    </div>
  );
}
