import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { AlertCircle, Eye } from 'lucide-react';
import { cn } from '../../utils/cn';
import { previewPreprocessing } from '../../services/api';
import type { PreprocessingStepInstance, PreprocessingPreviewResponse, DatasetColumn } from '../../services/api';

// ─── PreviewModal ─────────────────────────────────────────────────────────────
// Shows before/after table slices after running the current pipeline.
// Column pagination: 50 cols per page. Row pagination: 10 rows per page.
// Columns are color-coded: metadata columns vs abundance features.

const COLS_PER_PAGE = 50;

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

  const lastFetchedKeyRef = useRef<string>('');

  useEffect(() => {
    if (!open || !dataId) return;

    const enabledSteps = steps.filter(s => s.enabled);
    const currentKey = `${dataId}-${JSON.stringify(enabledSteps)}`;

    if (currentKey === lastFetchedKeyRef.current && previewData) {
      return;
    }

    setLoading(true);
    setError(null);
    previewPreprocessing({ data_id: dataId, preprocessing_steps: enabledSteps })
      .then(res => {
        setPreviewData(res);
        setColOffset(0);
        lastFetchedKeyRef.current = currentKey;
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to fetch preview'))
      .finally(() => setLoading(false));
  }, [open, dataId, steps, previewData]);

  const current = previewData ? previewData[activeTab] : null;
  const totalCols = current ? current.preview.columns.length : 0;
  const visibleColumns = current
    ? current.preview.columns.slice(colOffset, colOffset + COLS_PER_PAGE)
    : [];

  // Build a set of known metadata column names for coloring
  const metaColNames = new Set(columns.filter(c => c.category === 'metadata').map(c => c.name));

  const handleTabChange = (tab: 'before' | 'after') => {
    setActiveTab(tab);
    setColOffset(0);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="max-w-7xl w-full max-h-[90vh] flex flex-col"
      showCloseButton={false}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4 shrink-0">
        <div>
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Eye size={16} className="text-cyan-400" /> Preprocessing Table Preview
          </h3>
          <p className="text-xs text-slate-500">
            Before &amp; after view of your dataset. Click section legends below to jump directly to those columns.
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
          visibleColumns={visibleColumns}
          totalCols={totalCols}
          metaColNames={metaColNames}
          current={current}
        />
      ) : null}
    </Modal>
  );
}

// ─── PreviewContent ────────────────────────────────────────────────────────────

interface PreviewContentProps {
  previewData: PreprocessingPreviewResponse;
  activeTab: 'before' | 'after';
  onTabChange: (tab: 'before' | 'after') => void;
  colOffset: number;
  setColOffset: (offset: number) => void;
  visibleColumns: string[];
  totalCols: number;
  metaColNames: Set<string>;
  current: PreprocessingPreviewResponse['before'] | null;
}

function PreviewContent({
  previewData, activeTab, onTabChange,
  colOffset, setColOffset,
  visibleColumns,
  totalCols, metaColNames, current
}: PreviewContentProps) {
  const [renderedRowsCount, setRenderedRowsCount] = useState(10);
  const tableContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRenderedRowsCount(10);
  }, [current, activeTab]);

  useEffect(() => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollLeft = 0;
    }
  }, [colOffset, activeTab]);

  const visibleRows = current ? current.preview.rows.slice(0, renderedRowsCount) : [];

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const isNearBottom = target.scrollHeight - target.scrollTop <= target.clientHeight + 50;
    if (isNearBottom && current && renderedRowsCount < current.preview.rows.length) {
      setRenderedRowsCount(prev => Math.min(prev + 10, current.preview.rows.length));
    }
  };

  // Find where the first abundance column appears in visible columns
  const firstAbundIdx = visibleColumns.findIndex(c => !metaColNames.has(c));

  // Counts of each type
  const allColumns = current ? current.preview.columns : [];
  const metadataCount = allColumns.filter(c => metaColNames.has(c)).length;
  const abundanceCount = allColumns.filter(c => !metaColNames.has(c)).length;

  // Jump handlers
  const jumpToMetadata = () => {
    const idx = allColumns.findIndex(c => metaColNames.has(c));
    if (idx !== -1) {
      setColOffset(idx);
    }
  };

  const jumpToAbundance = () => {
    const idx = allColumns.findIndex(c => !metaColNames.has(c));
    if (idx !== -1) {
      setColOffset(idx);
    }
  };

  // Determine what is currently visible in the viewport
  const showingMeta = visibleColumns.some(c => metaColNames.has(c));
  const showingAbund = visibleColumns.some(c => !metaColNames.has(c));

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Tabs & Legend & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 mb-3 pb-2 gap-3 shrink-0">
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

        {/* Legend buttons to jump directly to metadata/abundance columns */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mr-1">Jump to:</span>
          
          {/* Metadata Legend */}
          <button
            onClick={jumpToMetadata}
            disabled={metadataCount === 0}
            className={cn(
              'px-3 py-1 rounded-lg text-xs font-semibold border flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
              showingMeta
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40 shadow-sm shadow-indigo-500/10'
                : 'bg-slate-900 border-slate-800 text-indigo-400/80 hover:bg-slate-800/80'
            )}
          >
            <span className={cn('w-1.5 h-1.5 rounded-full', showingMeta ? 'bg-indigo-400 animate-pulse' : 'bg-indigo-600')} />
            Metadata ({metadataCount})
          </button>

          {/* Abundance Legend */}
          <button
            onClick={jumpToAbundance}
            disabled={abundanceCount === 0}
            className={cn(
              'px-3 py-1 rounded-lg text-xs font-semibold border flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
              showingAbund
                ? 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30 shadow-sm shadow-cyan-500/10'
                : 'bg-slate-900 border-slate-800 text-cyan-400/80 hover:bg-slate-800/80'
            )}
          >
            <span className={cn('w-1.5 h-1.5 rounded-full', showingAbund ? 'bg-cyan-400 animate-pulse' : 'bg-cyan-600')} />
            Abundance ({abundanceCount})
          </button>
        </div>

        {/* Column pagination */}
        {totalCols > COLS_PER_PAGE && (
          <PaginationControl
            label="Cols"
            offset={colOffset}
            total={totalCols}
            perPage={COLS_PER_PAGE}
            onChangeOffset={setColOffset}
          />
        )}
      </div>

      {/* Table */}
      <div ref={tableContainerRef} onScroll={handleScroll} className="flex-1 overflow-auto rounded-xl border border-slate-800 bg-slate-950/40">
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
                    {idx + 1}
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
    </div>
  );
}

// ─── PaginationControl ─────────────────────────────────────────────────────────

function PaginationControl({ label, offset, total, perPage, onChangeOffset }: {
  label: string;
  offset: number;
  total: number;
  perPage: number;
  onChangeOffset: (offset: number) => void;
}) {
  const currentPage = Math.floor(offset / perPage) + 1;
  const totalPages = Math.ceil(total / perPage);

  return (
    <div className="flex items-center gap-3 bg-slate-900/60 px-3 py-1 rounded-xl border border-slate-800">
      <span className="text-[10px] text-slate-400 font-medium">
        {label} {offset + 1}–{Math.min(offset + perPage, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChangeOffset(Math.max(0, offset - perPage))}
          disabled={offset === 0}
          className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer text-xs"
        >
          &larr;
        </button>

        {totalPages > 1 && (
          <select
            value={currentPage}
            onChange={(e) => {
              const pageNum = parseInt(e.target.value, 10);
              onChangeOffset((pageNum - 1) * perPage);
            }}
            className="bg-slate-950 border border-slate-800 rounded text-[10px] text-slate-300 px-1 py-0.5 outline-none cursor-pointer focus:border-cyan-500"
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <option key={p} value={p}>
                Page {p}
              </option>
            ))}
          </select>
        )}

        <button
          onClick={() => onChangeOffset(Math.min(total - perPage, offset + perPage))}
          disabled={offset + perPage >= total}
          className="p-1 rounded bg-slate-950 border border-slate-800 disabled:opacity-40 text-slate-300 disabled:cursor-not-allowed hover:bg-slate-900 cursor-pointer text-xs"
        >
          &rarr;
        </button>
      </div>
    </div>
  );
}
