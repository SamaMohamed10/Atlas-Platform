import { useMemo, useState } from 'react';
import { Search, ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { DatasetColumn } from '../../services/api';

// ─── SearchableColumnSelect ────────────────────────────────────────────────────
// A styled searchable dropdown for picking a dataset column.
// Uses position:fixed overlay to escape parent overflow:hidden boundaries.

interface Props {
  value: string;
  onChange: (val: string) => void;
  columns: DatasetColumn[];
  placeholder?: string;
}

export function SearchableColumnSelect({ value, onChange, columns, placeholder = 'Select column...' }: Props) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const filtered = useMemo(
    () => columns.filter(c => c.name.toLowerCase().includes(search.toLowerCase())),
    [columns, search]
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full text-left bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-350 focus:outline-none focus:border-cyan-500/50 flex items-center justify-between cursor-pointer"
      >
        <span className="truncate mr-2">{value || placeholder}</span>
        <ChevronDown size={14} className="text-slate-500 shrink-0" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute z-50 w-full mt-1 bg-slate-950 border border-[#1e2d45] rounded-xl shadow-2xl p-2 max-h-56 overflow-y-auto">
            <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-slate-900 mb-1">
              <Search size={12} className="text-slate-500 shrink-0" />
              <input
                autoFocus
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search columns..."
                className="bg-transparent border-none text-[11px] text-slate-300 w-full focus:outline-none placeholder:text-slate-650"
              />
            </div>

            {filtered.length === 0 ? (
              <p className="text-[10px] text-slate-500 text-center py-2">No columns found</p>
            ) : (
              filtered.map(c => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => { onChange(c.name); setOpen(false); setSearch(''); }}
                  className={cn(
                    'w-full text-left px-2 py-1.5 text-[11px] rounded-lg hover:bg-slate-800/80 transition-colors flex items-center justify-between cursor-pointer',
                    value === c.name ? 'bg-cyan-500/10 text-cyan-400 font-semibold' : 'text-slate-400'
                  )}
                >
                  <span className="truncate mr-2">{c.name}</span>
                  <span className="text-[9px] text-slate-650 uppercase tracking-wider shrink-0">{c.category} - {c.type}</span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
