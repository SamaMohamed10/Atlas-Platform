import { Button } from '../components/ui/Button';
import type { DatasetItem } from '@/services/api';

// ─── NameModal ─────────────────────────────────────────────────────────────────
export function NameModal({
  open, title, description,
  experimentName, experimentPlaceholder,
  error, loading,
  datasets, selectedDatasetId, onDatasetChange,
  isPublic, onIsPublicChange,
  onExperimentNameChange,
  onConfirm, onClose,
  /** Edit-mode: show Save vs Save-as-Copy options */
  editMode,
  onSaveOverwrite,
  onSaveAsCopy,
  copyName,
  onCopyNameChange,
  showCopyNameInput,
}: {
  open: boolean;
  title: string;
  description: string;
  experimentName: string;
  experimentPlaceholder: string;
  error: string;
  loading?: boolean;
  datasets?: DatasetItem[];
  selectedDatasetId?: number | null;
  onDatasetChange?: (id: number) => void;
  isPublic?: boolean;
  onIsPublicChange?: (v: boolean) => void;
  onExperimentNameChange: (v: string) => void;
  onConfirm: () => void;
  onClose: () => void;
  /** If true, show Save / Save as Copy buttons instead of Run */
  editMode?: boolean;
  onSaveOverwrite?: () => void;
  onSaveAsCopy?: () => void;
  copyName?: string;
  onCopyNameChange?: (v: string) => void;
  showCopyNameInput?: boolean;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>



        {!showCopyNameInput && (
          <>
            <label htmlFor="experiment-name" className="text-xs text-slate-400 mb-1 block">Experiment name</label>
            <input
              id="experiment-name"
              value={experimentName}
              onChange={e => onExperimentNameChange(e.target.value)}
              placeholder={experimentPlaceholder}
              className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
          </>
        )}

        {showCopyNameInput && onCopyNameChange && (
          <>
            <label htmlFor="copy-name" className="text-xs text-slate-400 mb-1 block">New experiment name</label>
            <input
              id="copy-name"
              value={copyName ?? ''}
              onChange={e => onCopyNameChange(e.target.value)}
              placeholder="e.g., My-Experiment-v2"
              className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
          </>
        )}

        <div className="mt-3 flex items-center gap-2">
          <input id="is-public" type="checkbox" checked={Boolean(isPublic)} onChange={e => onIsPublicChange?.(e.target.checked)} className="w-4 h-4" />
          <label htmlFor="is-public" className="text-xs text-slate-400">Make experiment public</label>
        </div>

        {error && <p className="text-[11px] text-rose-400 mt-2">{error}</p>}

        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>

          {editMode && !showCopyNameInput ? (
            <>
              <Button variant="outline" size="sm" onClick={onSaveAsCopy} disabled={loading}>
                Save as Copy
              </Button>
              <Button variant="primary" size="sm" onClick={onSaveOverwrite}
                disabled={Boolean(error) || experimentName.trim().length === 0} loading={loading}>
                Save &amp; Run
              </Button>
            </>
          ) : showCopyNameInput ? (
            <>
              <Button variant="ghost" size="sm" onClick={onSaveAsCopy} disabled={loading}>Back</Button>
              <Button variant="primary" size="sm" onClick={onConfirm}
                disabled={Boolean(error) || !(copyName ?? '').trim()} loading={loading}>
                Run as Copy
              </Button>
            </>
          ) : (
            <Button variant="primary" size="sm" onClick={onConfirm}
              disabled={Boolean(error) || experimentName.trim().length === 0} loading={loading}>
              Run Experiment
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
