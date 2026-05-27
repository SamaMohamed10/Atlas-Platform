import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertCircle, Eye } from 'lucide-react';
import { cn } from '../../utils/cn';
import { previewPreprocessing } from '../../services/api';
import type { PreprocessingStepInstance, PreprocessingPreviewResponse, DatasetColumn } from '../../services/api';

// ─── PreviewModal ─────────────────────────────────────────────────────────────
// Shows before/after table slices after running the current pipeline.
// Column pagination: 50 cols per page. Row pagination: 10 rows per page.
// Columns are color-coded: metadata columns vs abundance features.

const COLS_PER_PAGE = 50;
const ROWS_PER_PAGE = 10;

interface Props {
  open: boolean;
  onClose: () => void;
  dataId: number | null;
  steps: PreprocessingStepInstance[];
  columns?: DatasetColumn[];
}

export function PreviewModal({ open, onClose, dataId, steps, columns = [] }: Props) {
  const [activeTab, setActiveTab] = useState<'before' | 'after'>('before');
  const [loading, setLoading] = useState(false);
  const [previewData, setPreviewData] = useState<PreprocessingPreviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [colOffset, setColOffset] = useState(0);
  const [rowOffset, setRowOffset] = useState(0);

  useEffect(() => {
    if (!open || !dataId) return;
    setLoading(true);
    setError(null);
    previewPreprocessing({ data_id: dataId, preprocessing_steps: steps.filter(s => s.enabled) })
      .then(res => { setPreviewData(res); setColOffset(0); setRowOffset(0); })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to fetch preview'))
      .finally(() => setLoading(false));
  }, [open, dataId, steps]);

  if (!open) return null;

  const current = previewData ? previewData[activeTab] : null;
  const totalCols = current ? current.preview.columns.length : 0;
  const totalRows = current ? current.preview.rows.length : 0;
  const visibleColumns = current
    ? current.preview.columns.slice(colOffset, colOffset + COLS_PER_PAGE)
    : [];
  const visibleRows = current
    ? current.preview.rows.slice(rowOffset, rowOffset + ROWS_PER_PAGE)
    : [];

  // Build a set of known metadata column names for coloring
  const metaColNames = new Set(columns.filter(c => c.category === 'metadata').map(c => c.name));

  const handleTabChange = (tab: 'before' | 'after') => {
    setActiveTab(tab);
    setColOffset(0);
    setRowOffset(0);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-sm">
      <div className="w-full max-w-5xl rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl flex flex-col max-h-[85vh]">

        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Eye size={16} className="text-cyan-400" /> Preprocessing Table Preview
            </h3>
            <p className="text-xs text-slate-500">
              Before &amp; after view · columns color-coded by type
              <span className="inline-flex items-center gap-1 ml-2">
                <span className="w-2 h-2 rounded-sm bg-indigo-500/30 inline-block" /> metadata
                <span className="w-2 h-2 rounded-sm bg-cyan-500/15 inline-block ml-1.5" /> abundance
              </span>
            </p>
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
          <div className="flex-1 flex flex-col items-center justify-center py-20 text-rose-400 gap-2">
            <AlertCircle size={24} />
            <p className="text-xs font-semibold">{error}</p>
          </div>
        ) : previewData ? (
          <PreviewContent
            previewData={previewData}
            activeTab={activeTab}
            onTabChange={handleTabChange}
            colOffset={colOffset}
            setColOffset={setColOffset}
            rowOffset={rowOffset}
            setRowOffset={setRowOffset}
            visibleColumns={visibleColumns}
            visibleRows={visibleRows}
            totalCols={totalCols}
            totalRows={totalRows}
            metaColNames={metaColNames}
            current={current}
          />
        ) : null}
      </div>
    </div>
  );
}

// ─── PreviewContent ────────────────────────────────────────────────────────────

interface PreviewContentProps {
  previewData: PreprocessingPreviewResponse;
  activeTab: 'before' | 'after';
  onTabChange: (tab: 'before' | 'after') => void;
  colOffset: number;
  setColOffset: (fn: (prev: number) => number) => void;
  rowOffset: number;
  setRowOffset: (fn: (prev: number) => number) => void;
  visibleColumns: string[];
  visibleRows: Record<string, unknown>[];
  totalCols: number;
  totalRows: number;
  metaColNames: Set<string>;
  current: PreprocessingPreviewResponse['before'] | null;
}

function PreviewContent({
  previewData, activeTab, onTabChange,
  colOffset, setColOffset, rowOffset, setRowOffset,
  visibleColumns, visibleRows,
  totalCols, totalRows, metaColNames, current
}: PreviewContentProps) {

  // Find where the first abundance column appears in visible columns
  const firstAbundIdx = visibleColumns.findIndex(c => !metaColNames.has(c));

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Tabs & Pagination Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 mb-3 pb-2 gap-3">
        {/* Before / After tabs */}
        <div className="flex items-center gap-1">
          {(['before', 'after'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => onTabChange(tab)}
              className={cn(
                'px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer',
                activeTab === tab
                  ? 'border-cyan-500 text-cyan-400'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              )}
            >
              {tab === 'before'
                ? `Original (${previewData.before.shape.rows} × ${previewData.before.shape.cols})`
                : `Preprocessed (${previewData.after.shape.rows} × ${previewData.after.shape.cols})`}
            </button>
          ))}
        </div>

        {/* Column pagination */}
        {totalCols > COLS_PER_PAGE && (
          <PaginationControl
            label="Cols"
            offset={colOffset}
            total={totalCols}
            perPage={COLS_PER_PAGE}
            onPrev={() => setColOffset(p => Math.max(0, p - COLS_PER_PAGE))}
            onNext={() => setColOffset(p => Math.min(totalCols - COLS_PER_PAGE, p + COLS_PER_PAGE))}
          />
        )}
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-slate-800 bg-slate-950/40">
        {current && (
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-slate-900 border-b border-slate-800">
                <th className="p-3 text-slate-500 font-semibold border-r border-slate-800 sticky top-0 bg-slate-900 z-10">#</th>
                {visibleColumns.map((col, ci) => {
                  const isMeta = metaColNames.has(col);
                  const isFirstAbund = ci === firstAbundIdx && firstAbundIdx > 0;
                  return (
                    <th
                      key={col}
                      title={col}
                      className={cn(
                        'p-3 font-semibold sticky top-0 truncate max-w-[150px] z-10',
                        isMeta
                          ? 'bg-indigo-950/60 text-indigo-300 border-l border-indigo-900/40'
                          : 'bg-slate-900 text-cyan-400/80',
                        isFirstAbund && 'border-l-2 border-l-cyan-600/40'
                      )}
                    >
                      {col}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-800/60 hover:bg-slate-800/20">
                  <td className="p-3 text-slate-500 font-semibold border-r border-slate-800 bg-slate-900/10">
                    {rowOffset + idx + 1}
                  </td>
                  {visibleColumns.map((col, ci) => {
                    const val = row[col];
                    const isMeta = metaColNames.has(col);
                    const isFirstAbund = ci === firstAbundIdx && firstAbundIdx > 0;
                    return (
                      <td
                        key={col}
                        title={val !== null ? String(val) : 'NaN'}
                        className={cn(
                          'p-3 truncate max-w-[150px]',
                          isMeta ? 'text-indigo-200/80 bg-indigo-950/20' : 'text-slate-400',
                          isFirstAbund && 'border-l-2 border-l-cyan-600/30'
                        )}
                      >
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

      {/* Row pagination */}
      {totalRows > ROWS_PER_PAGE && (
        <div className="mt-2 flex justify-end">
          <PaginationControl
            label="Rows"
            offset={rowOffset}
            total={totalRows}
            perPage={ROWS_PER_PAGE}
            onPrev={() => setRowOffset(p => Math.max(0, p - ROWS_PER_PAGE))}
            onNext={() => setRowOffset(p => Math.min(totalRows - ROWS_PER_PAGE, p + ROWS_PER_PAGE))}
          />
        </div>
      )}
    </div>
  );
}

// ─── PaginationControl ─────────────────────────────────────────────────────────

function PaginationControl({ label, offset, total, perPage, onPrev, onNext }: {
  label: string;
  offset: number;
  total: number;
  perPage: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex items-center gap-3 bg-slate-900/60 px-3 py-1 rounded-xl border border-slate-800">
      <span className="text-[10px] text-slate-400 font-medium">
        {label} {offset + 1}–{Math.min(offset + perPage, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={onPrev}
          disabled={offset === 0}
          className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer"
        >&larr;</button>
        <button
          onClick={onNext}
          disabled={offset + perPage >= total}
          className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer"
        >&rarr;</button>
      </div>
    </div>
  );
}
