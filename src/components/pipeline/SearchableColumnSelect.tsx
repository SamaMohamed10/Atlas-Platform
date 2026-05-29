import { useMemo, useState } from 'react';
import { Search, ChevronDown, Loader2, X } from 'lucide-react';
import { cn } from '../../utils/cn';
import type { DatasetColumn } from '../../services/api';

// ─── SearchableColumnSelect ────────────────────────────────────────────────────
// A styled searchable dropdown for picking a dataset column.
// Uses position:fixed with computed coords to escape any parent overflow/stacking.

interface Props {
  value: string;
  onChange: (val: string) => void;
  columns: DatasetColumn[];
  isLoading?: boolean;
  placeholder?: string;
}

export function SearchableColumnSelect({ value, onChange, columns, isLoading, placeholder = 'Select column...' }: Props) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const filtered = useMemo(
    () => columns.filter(c => c.name.toLowerCase().includes(search.toLowerCase())),
    [columns, search]
  );

  const handleOpen = () => {
    setSearch('');
    setOpen(true);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleOpen}
        className="w-full text-left bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-355 focus:outline-none focus:border-cyan-500/50 flex items-center justify-between cursor-pointer"
      >
        <span className="truncate mr-2 flex items-center gap-1.5 min-w-0 flex-1">
          {isLoading && <Loader2 size={11} className="animate-spin text-slate-500 shrink-0" />}
          {value || <span className="text-slate-500">{isLoading ? 'Loading columns…' : placeholder}</span>}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {value && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              className="p-0.5 hover:bg-slate-800 rounded-full hover:text-white transition-colors cursor-pointer"
            >
              <X size={11} className="text-slate-500" />
            </span>
          )}
          <ChevronDown size={14} className="text-slate-500 shrink-0" />
        </div>
      </button>

      {open && (
        <>
          {/* Click-outside overlay */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />

          {/* Dropdown — rendered via absolute positioning relative to parent */}
          <div className="absolute left-0 top-full mt-1.5 z-50 bg-slate-950 border border-[#1e2d45] rounded-xl shadow-2xl p-2 max-h-56 overflow-y-auto w-full">
            {/* Search input — auto-focused on open */}
            <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-slate-900 mb-1">
              <Search size={12} className="text-slate-500 shrink-0" />
              <input
                autoFocus
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search columns..."
                className="bg-transparent border-none text-[11px] text-slate-300 w-full focus:outline-none placeholder:text-slate-600"
              />
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-4 text-slate-500">
                <Loader2 size={13} className="animate-spin" />
                <span className="text-[10px]">Loading columns…</span>
              </div>
            ) : filtered.length === 0 ? (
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
                  <span className={cn(
                    'text-[9px] uppercase tracking-wider shrink-0 px-1 py-0.5 rounded',
                    c.category === 'metadata' ? 'text-indigo-400 bg-indigo-500/10' : 'text-slate-500'
                  )}>
                    {c.category}
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
