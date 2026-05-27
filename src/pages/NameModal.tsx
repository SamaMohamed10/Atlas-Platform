import { Button } from '@/components/ui/Button';

// ─── NameModal ─────────────────────────────────────────────────────────────────
export function NameModal({ open, title, description, value, placeholder, error, loading, onChange, onConfirm, onClose }: {
  open: boolean; title: string; description: string; value: string;
  placeholder: string; error: string; loading?: boolean;
  onChange: (v: string) => void; onConfirm: () => void; onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
        <h3 className="text-base font-semibold text-slate-100 mb-1">{title}</h3>
        <p className="text-xs text-slate-500 mb-4">{description}</p>
        <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
          className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2.5 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/60" />
        {error && <p className="text-[11px] text-rose-400 mt-2">{error}</p>}
        <div className="flex items-center justify-end gap-2 mt-5">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={onConfirm}
            disabled={Boolean(error) || value.trim().length === 0} loading={loading}>
            Run Experiment
          </Button>
        </div>
      </div>
    </div>
  );
}
