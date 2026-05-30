import { useEffect, useRef, useState, useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { AlertCircle, Eye, AlertTriangle } from 'lucide-react';
import { cn } from '../../utils/cn';
import { previewPreprocessing, previewIngestion, fetchDatasetPreview } from '../../services/api';
import type { PreprocessingStepInstance, PreprocessingPreviewResponse, DatasetColumn, IngestionPreviewResponse } from '../../services/api';

// ─── TransposeToggle ───────────────────────────────────────────────────────────
interface TransposeToggleProps {
  value: boolean;
  onChange: (val: boolean) => void;
  className?: string;
}

export function TransposeToggle({ value, onChange, className }: TransposeToggleProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="text-xs font-semibold text-slate-300">Transpose</span>
      <button
        type="button"
        onClick={() => onChange(!value)}
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none",
          value ? "bg-cyan-500" : "bg-slate-800"
        )}
      >
        <span
          className={cn(
            "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out mt-0.5 ml-0.5",
            value ? "translate-x-4" : "translate-x-0"
          )}
        />
      </button>
    </div>
  );
}

// ─── PreviewModal ─────────────────────────────────────────────────────────────
// Shows table slices of your dataset. Supports:
//   1. Preprocessing mode (dataId & steps provided)
//   2. Ingestion mode (abundanceFile/metadataFile provided)
// Column pagination: 50 cols per page. Row pagination: 10 rows per page.
// Columns are color-coded: metadata columns vs abundance features.

const COLS_PER_PAGE = 50;

interface Props {
  open: boolean;
  onClose: () => void;
  
  // Pipeline Preprocessing mode props
  dataId?: number | null;
  steps?: PreprocessingStepInstance[];
  columns?: DatasetColumn[];

  // Ingestion mode props
  abundanceFile?: File | null;
  metadataFile?: File | null;
  abundanceJoinCol?: string;
  metadataJoinCol?: string;
  abundancePrefixAdd?: string;
  abundancePrefixDel?: string;
  abundanceSuffixAdd?: string;
  abundanceSuffixDel?: string;
  isTransposed?: boolean;
  isMetadataTransposed?: boolean;
  onChangeAbundanceTransposed?: (val: boolean) => void;
  onChangeMetadataTransposed?: (val: boolean) => void;

  // Stored Raw Preview mode props
  rawDatasetId?: number | null;
  showCombinedTab?: boolean;
}

export function PreviewModal({
  open,
  onClose,
  dataId,
  steps,
  columns = [],
  abundanceFile,
  metadataFile,
  abundanceJoinCol,
  metadataJoinCol,
  abundancePrefixAdd,
  abundancePrefixDel,
  abundanceSuffixAdd,
  abundanceSuffixDel,
  isTransposed,
  isMetadataTransposed,
  onChangeAbundanceTransposed,
  onChangeMetadataTransposed,
  rawDatasetId,
  showCombinedTab,
}: Props) {
  const isIngestion = !!abundanceFile || !!rawDatasetId;
  const [activeTab, setActiveTab] = useState<'before' | 'after' | 'abundance' | 'metadata' | 'combined'>('before');
  const [internalLoading, setInternalLoading] = useState(false);
  const [preprocessingData, setPreprocessingData] = useState<PreprocessingPreviewResponse | null>(null);
  const [ingestionPreviewData, setIngestionPreviewData] = useState<IngestionPreviewResponse | null>(null);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [colOffset, setColOffset] = useState(0);

  const lastFetchedKeyRef = useRef<string>('');

  useEffect(() => {
    if (open) {
      if (isIngestion) {
        setActiveTab('abundance');
      } else {
        setActiveTab('before');
      }
      setColOffset(0);
    }
  }, [open, isIngestion]);

  // Raw dataset preview effect
  useEffect(() => {
    if (!open || !rawDatasetId) return;

    setInternalLoading(true);
    setInternalError(null);

    fetchDatasetPreview(rawDatasetId)
      .then(res => {
        setIngestionPreviewData(res);
        setColOffset(0);
      })
      .catch(err => setInternalError(err instanceof Error ? err.message : 'Failed to load dataset preview'))
      .finally(() => setInternalLoading(false));
  }, [open, rawDatasetId]);

  // Preprocessing preview effect
  useEffect(() => {
    if (!open || isIngestion || !dataId || !steps) return;

    const enabledSteps = steps.filter(s => s.enabled);
    const currentKey = `${dataId}-${JSON.stringify(enabledSteps)}`;

    if (currentKey === lastFetchedKeyRef.current && preprocessingData) {
      return;
    }

    setInternalLoading(true);
    setInternalError(null);
    previewPreprocessing({ data_id: dataId, preprocessing_steps: enabledSteps })
      .then(res => {
        setPreprocessingData(res);
        setColOffset(0);
        lastFetchedKeyRef.current = currentKey;
      })
      .catch(err => setInternalError(err instanceof Error ? err.message : 'Failed to fetch preview'))
      .finally(() => setInternalLoading(false));
  }, [open, isIngestion, dataId, steps, preprocessingData]);

  // Ingestion preview effect
  useEffect(() => {
    if (!open || !isIngestion || !abundanceFile) return;

    setInternalLoading(true);
    setInternalError(null);

    const form = new FormData();
    form.append('data_file', abundanceFile);
    if (metadataFile) {
      form.append('metadata_file', metadataFile);
    }
    if (abundanceJoinCol) form.append('abundance_join_col', abundanceJoinCol);
    if (metadataJoinCol) form.append('metadata_join_col', metadataJoinCol);
    if (abundancePrefixAdd) form.append('abundance_prefix_add', abundancePrefixAdd);
    if (abundancePrefixDel) form.append('abundance_prefix_del', abundancePrefixDel);
    if (abundanceSuffixAdd) form.append('abundance_suffix_add', abundanceSuffixAdd);
    if (abundanceSuffixDel) form.append('abundance_suffix_del', abundanceSuffixDel);
    if (isTransposed) form.append('is_transposed', String(isTransposed));
    if (isMetadataTransposed) form.append('is_metadata_transposed', String(isMetadataTransposed));

    previewIngestion(form)
      .then(res => {
        setIngestionPreviewData(res);
        setColOffset(0);
      })
      .catch(err => setInternalError(err instanceof Error ? err.message : 'Failed to generate preview'))
      .finally(() => setInternalLoading(false));
  }, [
    open,
    isIngestion,
    abundanceFile,
    metadataFile,
    abundanceJoinCol,
    metadataJoinCol,
    abundancePrefixAdd,
    abundancePrefixDel,
    abundanceSuffixAdd,
    abundanceSuffixDel,
    isTransposed,
    isMetadataTransposed,
  ]);

  const current = isIngestion
    ? (ingestionPreviewData ? ingestionPreviewData[activeTab as 'abundance' | 'metadata' | 'combined'] ?? null : null)
    : (preprocessingData ? preprocessingData[activeTab as 'before' | 'after'] : null);

  const totalCols = current ? current.preview.columns.length : 0;
  const visibleColumns = current
    ? current.preview.columns.slice(colOffset, colOffset + COLS_PER_PAGE)
    : [];

  // Build a set of known metadata column names for coloring
  const metaColNames = useMemo(() => {
    if (isIngestion) {
      if (!current) return new Set<string>();
      if (activeTab === 'abundance') {
        const firstCol = current.preview.columns[0];
        return firstCol ? new Set<string>([firstCol]) : new Set<string>();
      } else if (activeTab === 'combined') {
        // In combined view, treat all columns from the metadata table as meta-colored, plus Sample_ID
        const metaCols = ingestionPreviewData?.metadata?.preview.columns ?? [];
        return new Set<string>(['Sample_ID', ...metaCols]);
      } else {
        return new Set<string>(current.preview.columns);
      }
    } else {
      return new Set<string>(columns.filter(c => c.category === 'metadata').map(c => c.name));
    }
  }, [isIngestion, current, activeTab, columns, ingestionPreviewData]);

  const handleTabChange = (tab: 'before' | 'after' | 'abundance' | 'metadata' | 'combined') => {
    setActiveTab(tab);
    setColOffset(0);
  };

  const isLoading = internalLoading;
  const isError = internalError;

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
            <Eye size={16} className="text-cyan-400" /> {isIngestion ? 'Data Ingestion Preview' : 'Preprocessing Table Preview'}
          </h3>
          <p className="text-xs text-slate-500">
            {isIngestion
              ? 'Preview your uploaded abundance and metadata tables.'
              : 'Before & after view of your dataset. Click section legends below to jump directly to those columns.'}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose} className="cursor-pointer">Close</Button>
      </div>

      {/* Body */}
      {isLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-t-cyan-500 border-r-transparent border-b-cyan-500 border-l-transparent animate-spin" />
          <p className="text-xs text-slate-400">Processing table slice...</p>
        </div>
      ) : isError ? (
        <div className="flex-1 flex flex-col items-center justify-center py-20 text-rose-400 gap-2">
          <AlertCircle size={24} />
          <p className="text-xs font-semibold">{isError}</p>
        </div>
      ) : current ? (
        <PreviewContent
          isIngestion={isIngestion}
          previewDataPreprocessing={preprocessingData}
          previewDataIngestion={ingestionPreviewData ?? null}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          colOffset={colOffset}
          setColOffset={setColOffset}
          visibleColumns={visibleColumns}
          totalCols={totalCols}
          metaColNames={metaColNames}
          current={current}
          isAbundanceTransposed={isTransposed}
          isMetadataTransposed={isMetadataTransposed}
          onChangeAbundanceTransposed={onChangeAbundanceTransposed}
          onChangeMetadataTransposed={onChangeMetadataTransposed}
          abundanceFile={abundanceFile}
          showCombinedTab={showCombinedTab}
        />
      ) : null}
    </Modal>
  );
}

interface PreviewContentProps {
  isIngestion: boolean;
  previewDataPreprocessing: PreprocessingPreviewResponse | null;
  previewDataIngestion: IngestionPreviewResponse | null;
  activeTab: 'before' | 'after' | 'abundance' | 'metadata' | 'combined';
  onTabChange: (tab: 'before' | 'after' | 'abundance' | 'metadata' | 'combined') => void;
  colOffset: number;
  setColOffset: (offset: number) => void;
  visibleColumns: string[];
  totalCols: number;
  metaColNames: Set<string>;
  current: any;
  isAbundanceTransposed?: boolean;
  isMetadataTransposed?: boolean;
  onChangeAbundanceTransposed?: (val: boolean) => void;
  onChangeMetadataTransposed?: (val: boolean) => void;
  abundanceFile?: File | null;
  showCombinedTab?: boolean;
}

function PreviewContent({
  isIngestion,
  previewDataPreprocessing,
  previewDataIngestion,
  activeTab,
  onTabChange,
  colOffset,
  setColOffset,
  visibleColumns,
  totalCols,
  metaColNames,
  current,
  isAbundanceTransposed,
  isMetadataTransposed,
  onChangeAbundanceTransposed,
  onChangeMetadataTransposed,
  abundanceFile,
  showCombinedTab,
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
  const firstAbundIdx = visibleColumns.findIndex((c: string) => !metaColNames.has(c));

  // Counts of each type
  const allColumns = current ? (current.preview.columns as string[]) : [];
  const metadataCount = allColumns.filter((c: string) => metaColNames.has(c)).length;
  const abundanceCount = allColumns.filter((c: string) => !metaColNames.has(c)).length;

  // Jump handlers
  const jumpToMetadata = () => {
    const idx = allColumns.findIndex((c: string) => metaColNames.has(c));
    if (idx !== -1) {
      setColOffset(idx);
    }
  };

  const jumpToAbundance = () => {
    const idx = allColumns.findIndex((c: string) => !metaColNames.has(c));
    if (idx !== -1) {
      setColOffset(idx);
    }
  };

  // Determine what is currently visible in the viewport
  const showingMeta = visibleColumns.some((c: string) => metaColNames.has(c));
  const showingAbund = visibleColumns.some((c: string) => !metaColNames.has(c));

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Tabs & Legend & Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-slate-800 mb-3 pb-2 gap-3 shrink-0">
        {/* Tab buttons */}
        <div className="flex items-center gap-1">
          {isIngestion ? (
            <>
              <button
                onClick={() => onTabChange('abundance')}
                className={cn(
                  'px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer',
                  activeTab === 'abundance'
                    ? 'border-cyan-500 text-cyan-400'
                    : 'border-transparent text-slate-500 hover:text-slate-300'
                )}
              >
                Abundance Table {previewDataIngestion?.abundance ? `(${previewDataIngestion.abundance.shape.rows} × ${previewDataIngestion.abundance.shape.cols})` : ''}
              </button>
              {previewDataIngestion?.metadata && (
                <button
                  onClick={() => onTabChange('metadata')}
                  className={cn(
                    'px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer',
                    activeTab === 'metadata'
                      ? 'border-cyan-500 text-cyan-400'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  )}
                >
                  Metadata Table {`(${previewDataIngestion.metadata.shape.rows} × ${previewDataIngestion.metadata.shape.cols})`}
                </button>
              )}
              {previewDataIngestion?.combined && (showCombinedTab || !abundanceFile) && (
                <button
                  onClick={() => onTabChange('combined')}
                  className={cn(
                    'px-4 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer',
                    activeTab === 'combined'
                      ? 'border-violet-500 text-violet-400'
                      : 'border-transparent text-slate-500 hover:text-slate-300'
                  )}
                >
                  Combined {`(${previewDataIngestion.combined.shape.rows} × ${previewDataIngestion.combined.shape.cols})`}
                </button>
              )}
            </>
          ) : (
            (['before', 'after'] as const).map(tab => (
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
                  ? `Original (${previewDataPreprocessing?.before.shape.rows} × ${previewDataPreprocessing?.before.shape.cols})`
                  : `Preprocessed (${previewDataPreprocessing?.after.shape.rows} × ${previewDataPreprocessing?.after.shape.cols})`}
              </button>
            ))
          )}

          {/* Transpose Toggle Switch if Ingestion */}
          {isIngestion && (
            <div className="ml-4 flex items-center">
              {activeTab === 'abundance' && onChangeAbundanceTransposed && (
                <TransposeToggle
                  value={!!isAbundanceTransposed}
                  onChange={onChangeAbundanceTransposed}
                />
              )}
              {activeTab === 'metadata' && onChangeMetadataTransposed && (
                <TransposeToggle
                  value={!!isMetadataTransposed}
                  onChange={onChangeMetadataTransposed}
                />
              )}
            </div>
          )}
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
              {visibleRows.map((row: any, idx: number) => (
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

