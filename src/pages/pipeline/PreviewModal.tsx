import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertCircle, Eye } from 'lucide-react';
import { cn } from '../../utils/cn';
import { previewPreprocessing } from '../../services/api';
import type { PreprocessingStepInstance, PreprocessingPreviewResponse } from '../../services/api';

// ─── PreviewModal ─────────────────────────────────────────────────────────────
// Shows before/after table slices after running the current pipeline.
// Column pagination: 50 cols per page. Row limit: first 10 rows (backend-enforced).

interface Props {
  open: boolean;
  onClose: () => void;
  dataId: number | null;
  steps: PreprocessingStepInstance[];
}

export function PreviewModal({ open, onClose, dataId, steps }: Props) {
  const [activeTab, setActiveTab] = useState<'before' | 'after'>('before');
  const [loading, setLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PreprocessingPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [colOffset, setColOffset] = useState(0);
  const COLS_PER_PAGE = 50;

  useEffect(() => {
    if (!open || !dataId) return;
    setLoading(true);
    setError(null);
    previewPreprocessing({ data_id: dataId, preprocessing_steps: steps.filter(s => s.enabled) })
      .then(res => { setPreviewData(res); setColOffset(0); })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to fetch preview'))
      .finally(() => setLoading(false));
  }, [open, dataId, steps]);

  if (!open) return null;

  const current = previewData ? previewData[activeTab] : null;
  const totalCols = current ? current.preview.columns.length : 0;
  const visibleColumns = current ? current.preview.columns.slice(colOffset, colOffset + COLS_PER_PAGE) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-sm">
      <div className="w-full max-w-5xl rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl flex flex-col max-h-[85vh]">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Eye size={16} className="text-cyan-400" /> Preprocessing Table Preview
            </h3>
            <p className="text-xs text-slate-500">Preview all columns (first 10 rows) before and after preprocessing</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} className="cursor-pointer">Close</Button>
        </div>

        {/* Body */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-t-cyan-500 border-r-transparent border-b-cyan-500 border-l-transparent animate-spin" />
            <p className="text-xs text-slate-400">Processing table slice...</p>
          </div>
        ) : error ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 text-rose-450 gap-2">
            <AlertCircle size={24} />
            <p className="text-xs font-semibold">{error}</p>
          </div>
        ) : previewData ? (
          <PreviewContent
            previewData={previewData}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            colOffset={colOffset}
            setColOffset={setColOffset}
            visibleColumns={visibleColumns}
            totalCols={totalCols}
            COLS_PER_PAGE={COLS_PER_PAGE}
            current={current}
          />
        ) : null}
      </div>
    </div>
  );
}

// ─── PreviewContent ────────────────────────────────────────────────────────────
// Isolated sub-component so PreviewModal body stays concise.

interface PreviewContentProps {
  previewData: PreprocessingPreviewResponse;
  activeTab: 'before' | 'after';
  setActiveTab: (tab: 'before' | 'after') => void;
  colOffset: number;
  setColOffset: (fn: (prev: number) => number) => void;
  visibleColumns: string[];
  totalCols: number;
  COLS_PER_PAGE: number;
  current: PreprocessingPreviewResponse['before'] | null;
}

function PreviewContent({
  previewData, activeTab, setActiveTab,
  colOffset, setColOffset, visibleColumns,
  totalCols, COLS_PER_PAGE, current
}: PreviewContentProps) {
  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Tabs & Column Pagination */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 mb-4 pb-2 gap-3">
        <div className="flex items-center gap-1">
          {(['before', 'after'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setColOffset(() => 0); }}
              className={cn(
                'px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer',
                activeTab === tab ? 'border-cyan-500 text-cyan-400' : 'border-transparent text-slate-500 hover:text-slate-300'
              )}
            >
              {tab === 'before'
                ? `Original Data (${previewData.before.shape.rows} × ${previewData.before.shape.cols})`
                : `Preprocessed Data (${previewData.after.shape.rows} × ${previewData.after.shape.cols})`}
            </button>
          ))}
        </div>

        {totalCols > COLS_PER_PAGE && (
          <div className="flex items-center gap-3 bg-slate-900/60 px-3 py-1 rounded-xl border border-slate-800">
            <span className="text-[10px] text-slate-400 font-medium">
              Cols {colOffset + 1}–{Math.min(colOffset + COLS_PER_PAGE, totalCols)} of {totalCols}
            </span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setColOffset(p => Math.max(0, p - COLS_PER_PAGE))}
                disabled={colOffset === 0}
                className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer"
              >&larr;</button>
              <button
                onClick={() => setColOffset(p => Math.min(totalCols - COLS_PER_PAGE, p + COLS_PER_PAGE))}
                disabled={colOffset + COLS_PER_PAGE >= totalCols}
                className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer"
              >&rarr;</button>
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-slate-850 bg-slate-950/40">
        {current && (
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-900 border-b border-slate-800">
                <th className="p-3 text-slate-500 font-semibold border-r border-slate-800 sticky top-0 bg-slate-900">#</th>
                {visibleColumns.map(col => (
                  <th key={col} className="p-3 text-slate-305 font-semibold sticky top-0 bg-slate-900 truncate max-w-[150px]" title={col}>
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {current.preview.rows.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-850 hover:bg-slate-800/20">
                  <td className="p-3 text-slate-650 font-semibold border-r border-slate-800 bg-slate-900/10">{idx + 1}</td>
                  {visibleColumns.map(col => {
                    const val = row[col];
                    return (
                      <td key={col} className="p-3 text-slate-400 truncate max-w-[150px]" title={val !== null ? String(val) : 'NaN'}>
                        {val === null || val === undefined ? (
                          <span className="text-slate-600 italic font-mono">NaN</span>
                        ) : typeof val === 'number' ? (
                          val.toFixed(4).replace(/\.?0+$/, '')
                        ) : (
                          String(val)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
