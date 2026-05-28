import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';

// ─── NameModal ─────────────────────────────────────────────────────────────────
export function NameModal({ open, title, description, value, placeholder, error, loading, onChange, onConfirm, onClose }: {
  open: boolean; title: string; description: string; value: string;
  placeholder: string; error: string; loading?: boolean;
  onChange: (v: string) => void; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      className="max-w-md"
      showCloseButton={false}
    >
      <input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60"
      />
      {error && <p className="text-[11px] text-rose-400 mt-2">{error}</p>}
      <div className="flex items-center justify-end gap-2 mt-5">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>
        <Button
          variant="primary"
          size="sm"
          onClick={onConfirm}
          disabled={Boolean(error) || value.trim().length === 0}
          loading={loading}
        >
          Run Experiment
        </Button>
      </div>
    </Modal>
  );
}
