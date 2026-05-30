import { useState, useCallback, useRef, useEffect } from 'react';
import type { ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StepIndicator } from '../components/ui/StepIndicator';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import {
  FileText, Table, ChevronRight,
  CheckCircle, AlertCircle, Trash2,
  ArrowRight, Layers, Clock, Trash,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { useAuthStore } from '../store/authStore';
import { uploadDataset, fetchDatasets, deleteDataset } from '../services/api';
import type { IngestionResponse, DatasetItem } from '../services/api';
import { setActiveDataset, setState, getState } from '../store/appStore';
import { PreviewModal, TransposeToggle } from '../components/pipeline/PreviewModal';

const ingestionSteps = [
  { id: 'upload', label: 'Upload Files' },
  { id: 'columns', label: 'Column Mapping' },
  { id: 'study', label: 'Dataset Options' },
  { id: 'validate', label: 'Validate & Save' },
];

type FileItem = {
  name: string;
  size: number;
  type: 'abundance' | 'metadata';
  status: 'ready' | 'error';
  rows?: number;
  cols?: number;
  file?: File;
};


// Accepted: csv, tsv, xlsx, AND txt (your gut_16s_abundance.txt is TSV)
const ABUNDANCE_EXTS = ['.csv', '.tsv', '.xlsx', '.txt'];
const METADATA_EXTS  = ['.csv', '.tsv', '.xlsx'];
const CSV_LIKE_EXTS  = ['.csv', '.tsv', '.txt'];

const normalizeHeader = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');

const findHeaderMatch = (columns: string[], candidates: string[]) => {
  const normalized = columns.map(col => ({ raw: col, normalized: normalizeHeader(col) }));
  for (const c of candidates) {
    const m = normalized.find(col => col.normalized === normalizeHeader(c));
    if (m) return m.raw;
  }
  return '';
};

const inferDelimiter = (header: string, filename: string) => {
  if (filename.toLowerCase().endsWith('.tsv') || filename.toLowerCase().endsWith('.txt')) return '\t';
  const tabCount = header.split('\t').length;
  const commaCount = header.split(',').length;
  return tabCount > commaCount ? '\t' : ',';
};

function DropZone({ type, label, onDrop }: {
  type: 'abundance' | 'metadata';
  label: string;
  onDrop: (f: FileItem) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const exts = type === 'abundance' ? ABUNDANCE_EXTS : METADATA_EXTS;

  const handleFile = useCallback((file: File) => {
    onDrop({ name: file.name, size: file.size, type, status: 'ready', file });
  }, [onDrop, type]);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(e.type === 'dragover');
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  return (
    <div
      onDragOver={handleDrag}
      onDragLeave={handleDrag}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={cn(
        'relative border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-200 group',
        dragging
          ? 'border-cyan-400 bg-cyan-500/5'
          : 'border-slate-800 hover:border-slate-700 hover:bg-slate-900/30'
      )}
    >
      <div className={cn(
        'w-14 h-14 rounded-2xl mx-auto mb-4 flex items-center justify-center transition-all',
        dragging ? 'bg-cyan-500/15' : 'bg-slate-900 group-hover:bg-slate-800'
      )}>
        {type === 'abundance'
          ? <Table size={24} className="text-cyan-400" />
          : <FileText size={24} className="text-blue-400" />}
      </div>
      <p className="text-sm font-semibold text-slate-300 mb-1">{label}</p>
      <p className="text-xs text-slate-600 mb-3">Drop file here or click to browse</p>
      <div className="flex items-center justify-center gap-2 flex-wrap">
        {exts.map(ext => (
          <Badge key={ext} variant="muted" className="text-[10px]">{ext}</Badge>
        ))}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={exts.join(',')}
        className="hidden"
        onChange={handleSelect}
      />
    </div>
  );
}

export function DataIngestion() {
  const navigate = useNavigate();
  const { accessToken } = useAuthStore();
  const [currentStep, setCurrentStep] = useState(0);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [metadataColumns, setMetadataColumns] = useState<string[]>([]);
  const [sampleIdColumn, setSampleIdColumn] = useState('');
  const [patientIdColumn, setPatientIdColumn] = useState('');
  const [isParsingColumns, setIsParsingColumns] = useState(false);
  const [columnParseError, setColumnParseError] = useState<string | null>(null);
  const [isTimeSeries, setIsTimeSeries] = useState(false);
  const [abundanceType, setAbundanceType] = useState<'relative' | 'absolute'>('relative');
  const [isTransposed, setIsTransposed] = useState(false);
  const [isMetadataTransposed, setIsMetadataTransposed] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [savedToDatabase, setSavedToDatabase] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ingestionResult, setIngestionResult] = useState<IngestionResponse | null>(null);
  const [savedDatasets, setSavedDatasets] = useState<DatasetItem[]>([]);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteSelectedId, setDeleteSelectedId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState('');
  const [confirmDesc, setConfirmDesc] = useState('');
  const [confirmAction, setConfirmAction] = useState<(() => void | Promise<void>) | null>(null);
  const [confirmDanger, setConfirmDanger] = useState(false);
  const [confirmLabel, setConfirmLabel] = useState('Confirm');

  const [previewOpen, setPreviewOpen] = useState(false);

  const showConfirm = (title: string, desc: string, action: () => void | Promise<void>, danger = false, label = 'Confirm') => {
    setConfirmTitle(title);
    setConfirmDesc(desc);
    setConfirmAction(() => action);
    setConfirmDanger(danger);
    setConfirmLabel(label);
    setConfirmOpen(true);
  };

  useEffect(() => {
    fetchDatasets()
      .then(setSavedDatasets)
      .catch(() => setSavedDatasets([]));
  }, []);

  const abundanceFile = files.find(f => f.type === 'abundance');
  const metadataFile  = files.find(f => f.type === 'metadata');
  const mappingReady  = !metadataFile || (sampleIdColumn.length > 0 && patientIdColumn.length > 0 && sampleIdColumn !== patientIdColumn);

  // ── Parse metadata columns client-side ────────────────────────────────────
  const loadMetadataColumns = useCallback(async (file: File) => {
    setIsParsingColumns(true);
    setColumnParseError(null);
    setMetadataColumns([]);
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!CSV_LIKE_EXTS.includes(ext)) {
      setIsParsingColumns(false);
      setColumnParseError('Column mapping only available for CSV/TSV metadata files.');
      return;
    }
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter(Boolean);
      const headerLine = lines[0];
      if (!headerLine) { setColumnParseError('Metadata file appears to be empty.'); return; }
      const delim = inferDelimiter(headerLine, file.name);
      const columns = headerLine.split(delim).map(c => c.trim()).filter(Boolean);
      if (!columns.length) { setColumnParseError('Unable to detect metadata columns.'); return; }
      setMetadataColumns(columns);
      setSampleIdColumn(
        findHeaderMatch(columns, ['sample_id', 'sampleid', 'sample', 'SampleID']) || columns[0]
      );
      setPatientIdColumn(
        findHeaderMatch(columns, ['patient_id', 'subject_id', 'subjectid', 'SubjectID', 'subject']) ||
        columns[1] || columns[0]
      );
    } catch {
      setColumnParseError('Unable to read metadata columns.');
    } finally {
      setIsParsingColumns(false);
    }
  }, []);

  const addFile = (f: FileItem) => {
    setSavedToDatabase(false);
    setUploadError(null);
    setIngestionResult(null);
    setFiles(prev => [...prev.filter(p => p.type !== f.type), f]);
    if (f.type === 'metadata' && f.file) void loadMetadataColumns(f.file);
    if (f.type === 'metadata' && !f.file) {
      setMetadataColumns([]);
      setSampleIdColumn('');
      setPatientIdColumn('');
    }
  };

  const removeFile = (type: string) => {
    showConfirm('Remove file', 'Permanently remove this file from the current upload?', () => {
      setSavedToDatabase(false);
      setUploadError(null);
      setIngestionResult(null);
      setFiles(prev => prev.filter(f => f.type !== type));
      if (type === 'metadata') {
        setMetadataColumns([]);
        setSampleIdColumn('');
        setPatientIdColumn('');
        setColumnParseError(null);
        setIsMetadataTransposed(false);
      }
      if (type === 'abundance') {
        setIsTransposed(false);
      }
    }, false, 'Remove');
  };

  // ── Upload to backend ─────────────────────────────────────────────────────
  const handleUpload = useCallback(async (): Promise<boolean> => {
    setUploadError(null);
    if (!accessToken) { setUploadError('Please sign in to upload datasets.'); return false; }
    if (!abundanceFile?.file) { setUploadError('Please upload the abundance table.'); return false; }
    if (!mappingReady) { setUploadError('Select both Sample ID and Patient ID columns.'); return false; }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('data_file', abundanceFile.file);
      if (metadataFile?.file) {
        form.append('metadata_file', metadataFile.file);
      }
      form.append('sample_id_header', sampleIdColumn);
      form.append('patient_id_header', patientIdColumn);
      form.append('is_time_series', String(isTimeSeries));
      form.append('abundance_type', abundanceType);
      form.append('is_transposed', String(isTransposed));
      form.append('is_metadata_transposed', String(isMetadataTransposed));
      form.append('is_public', String(isPublic));

      const result = await uploadDataset(form);
      setIngestionResult(result);
      setSavedToDatabase(true);

      // Push into global store so Pipeline page can read it
      setActiveDataset(result.data_id, abundanceFile.name);

      // Update row/col counts from server response
      setFiles(prev => prev.map(file => {
        if (file.type === 'abundance') {
          return { ...file, rows: result.data_file.row_count ?? file.rows, cols: result.data_file.column_count ?? file.cols };
        }
        if (file.type === 'metadata' && result.metadata_file) {
          return { ...file, rows: result.metadata_file.row_count ?? file.rows, cols: result.metadata_file.column_count ?? file.cols };
        }
        return file;
      }));
      void fetchDatasets().then(setSavedDatasets).catch(() => {});
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload dataset.');
      return false;
    } finally {
      setUploading(false);
    }
    return true;
  }, [abundanceFile, metadataFile, accessToken, mappingReady, sampleIdColumn, patientIdColumn, isTimeSeries, abundanceType, isTransposed, isPublic]);

  const canProceed = [
    files.length >= 1,   // Step 0: at least abundance file
    mappingReady,        // Step 1: column mapping
    true,                // Step 2: Dataset Options (always ok)
    savedToDatabase,     // Step 3: must have saved
  ][currentStep];

  const currentActiveDataset = getState().activeDatasetId;

  const dataStats = ingestionResult
    ? {
        taxa: ingestionResult.data_file.column_count != null ? (ingestionResult.data_file.column_count - 1).toLocaleString() : '—',
        samples: ingestionResult.data_file.row_count?.toLocaleString() ?? '—',
        study: isTimeSeries ? 'Longitudinal' : 'Cross-sec',
        subjects: ingestionResult.metadata_file?.row_count?.toLocaleString() ?? '—',
      }
    : { taxa: '—', samples: '—', study: isTimeSeries ? 'Longitudinal' : 'Cross-sec', subjects: '—' };

  return (
    <PageLayout
      title="Data Ingestion"
      subtitle="Upload & configure your microbiome dataset"
      actions={
        <div className="flex items-center gap-2">
          <button
            onClick={() => setDeleteModalOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rose-600 text-rose-400 text-sm font-semibold hover:bg-rose-600/10"
          >
            <Trash size={14} />
            Delete Dataset
          </button>
          <Button
            variant="primary"
            size="sm"
            icon={<ArrowRight size={14} />}
            disabled={currentStep < 3 ? !canProceed : uploading || !abundanceFile}
            onClick={async () => {
              if (currentStep === 3) {
                const ok = savedToDatabase || await handleUpload();
                if (ok) navigate('/pipeline');
              } else {
                setCurrentStep(s => s + 1);
              }
            }}
          >
            {currentStep === 3 ? 'Proceed to Pipeline' : 'Continue'}
          </Button>
        </div>
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">

        <div className="flex justify-center">
          <StepIndicator steps={ingestionSteps} currentStep={currentStep} />
        </div>

        {/* ── Step 0: Upload ──────────────────────────────────────────────── */}
        {currentStep === 0 && (
          <div className="space-y-6">
            {/* Format hint */}
            <Card className="p-4">
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Expected Format</p>
                  <p className="text-xs text-slate-500">SampleID in column A, taxa abundances across columns (CSV/TSV/TXT/XLSX).</p>
                </div>
                <Badge variant="muted">SampleID × Taxa</Badge>
              </CardHeader>
              <CardBody className="pt-0">
                <div className="rounded-xl border border-slate-800 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-slate-400">
                      <thead className="bg-slate-900/70 text-slate-500">
                        <tr>
                          {['SampleID', 'phylum_Bacteroidetes', 'phylum_Firmicutes', 'genus_Akkermansia', '…'].map(h => (
                            <th key={h} className="px-3 py-2 text-left font-semibold">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/80">
                        {[
                          ['ZOZOW1T-1010', '0.6509', '0.2251', '0.0158', '…'],
                          ['ZOZOW1T-1011', '0.7305', '0.1848', '0.0082', '…'],
                          ['ZOZOW1T-1012', '0.1784', '0.7969', '0.0028', '…'],
                        ].map(row => (
                          <tr key={row[0]} className="hover:bg-slate-900/40">
                            {row.map((cell, i) => (
                              <td key={i} className={cn('px-3 py-2', i === 0 && 'text-slate-200 font-semibold')}>{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardBody>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Abundance file */}
              {abundanceFile ? (
                <div className="space-y-2">
                  <Card className="p-5 border-emerald-500/20">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center">
                          <CheckCircle size={20} className="text-emerald-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200 truncate max-w-[160px]">{abundanceFile.name}</p>
                          <p className="text-xs text-slate-500">{(abundanceFile.size / 1024).toFixed(1)} KB</p>
                        </div>
                      </div>
                      <button onClick={() => removeFile('abundance')} className="text-slate-600 hover:text-rose-400 transition-colors">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <Badge variant="emerald">Abundance Table</Badge>
                  </Card>
                  <div className="flex items-center justify-between px-3 bg-slate-900/30 py-2.5 rounded-xl border border-slate-800/60">
                    <TransposeToggle value={isTransposed} onChange={setIsTransposed} className="w-full justify-between" />
                  </div>
                </div>
              ) : (
                <DropZone type="abundance" label="Abundance Table" onDrop={addFile} />
              )}

              {deleteModalOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4">
                  <div className="w-full max-w-md rounded-2xl border border-[#1e2d45] bg-[#0d1220] p-6 shadow-2xl">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-base font-semibold text-slate-100">Delete a saved dataset</h3>
                      <Button variant="ghost" size="sm" onClick={() => setDeleteModalOpen(false)}>Close</Button>
                    </div>
                    <p className="text-sm text-slate-400 mb-3">Choose a dataset to permanently delete. This will also remove experiments that depend on it.</p>
                    <div>
                      <label className="text-xs text-slate-400 mb-1 block">Dataset</label>
                      <select
                        value={deleteSelectedId ?? ''}
                        onChange={e => setDeleteSelectedId(e.target.value ? Number(e.target.value) : null)}
                        className="w-full rounded-xl border border-[#1e2d45] bg-slate-900 px-3 py-2 text-sm text-slate-200"
                      >
                        <option value="">Select dataset…</option>
                        {savedDatasets.map(d => (
                          <option key={d.data_id} value={d.data_id}>{d.file_name ?? `Dataset ${d.data_id}`}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-end gap-2 mt-5">
                      <Button variant="ghost" size="sm" onClick={() => setDeleteModalOpen(false)} disabled={deleteBusy}>Cancel</Button>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={deleteBusy}
                        className="bg-rose-600 hover:bg-rose-700"
                        onClick={() => {
                          if (!deleteSelectedId) return;
                          showConfirm('Delete dataset', 'Permanently delete the selected dataset and its experiments?', async () => {
                            setDeleteBusy(true);
                            try {
                              await deleteDataset(deleteSelectedId);
                              setSavedDatasets(prev => prev.filter(d => d.data_id !== deleteSelectedId));
                              if (currentActiveDataset === deleteSelectedId) {
                                setState({ activeDatasetId: null, activeDatasetName: null });
                              }
                              setDeleteModalOpen(false);
                              setDeleteSelectedId(null);
                              window.alert('Dataset deleted.');
                            } catch (err) {
                              window.alert(err instanceof Error ? err.message : 'Failed to delete dataset');
                            } finally {
                              setDeleteBusy(false);
                            }
                          }, true, 'Delete');
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {/* Metadata file */}
              {metadataFile ? (
                <div className="space-y-2">
                  <Card className="p-5 border-blue-500/20">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
                          <CheckCircle size={20} className="text-blue-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200 truncate max-w-[160px]">{metadataFile.name}</p>
                          <p className="text-xs text-slate-500">{(metadataFile.size / 1024).toFixed(1)} KB</p>
                        </div>
                      </div>
                      <button onClick={() => removeFile('metadata')} className="text-slate-600 hover:text-rose-400 transition-colors">
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <Badge variant="blue">Metadata File</Badge>
                  </Card>
                  <div className="flex items-center justify-between px-3 bg-slate-900/30 py-2.5 rounded-xl border border-slate-800/60">
                    <TransposeToggle value={isMetadataTransposed} onChange={setIsMetadataTransposed} className="w-full justify-between" />
                  </div>
                </div>
              ) : (
                <DropZone type="metadata" label="Sample Metadata (Optional)" onDrop={addFile} />
              )}
            </div>

            <div className="flex justify-end gap-3">
              {abundanceFile && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewOpen(true)}
                >
                  Preview Data
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                icon={<ChevronRight size={14} />}
                disabled={!abundanceFile}
                onClick={() => setCurrentStep(1)}
              >
                Column Mapping
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 1: Column Mapping ──────────────────────────────────────── */}
        {currentStep === 1 && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Column Mapping</p>
                  <p className="text-xs text-slate-500">Map metadata columns to their roles.</p>
                </div>
              </CardHeader>
              <CardBody className="space-y-5">
                {isParsingColumns && (
                  <p className="text-xs text-slate-500 animate-pulse">Parsing metadata columns…</p>
                )}
                {columnParseError && (
                  <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-500/5 border border-amber-500/20 rounded-xl p-3">
                    <AlertCircle size={14} />
                    <span>{columnParseError}</span>
                  </div>
                )}

                {/* Sample ID */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Sample ID Column</label>
                  <p className="text-[11px] text-slate-600">Column that uniquely identifies each sample row in the abundance table.</p>
                  {metadataColumns.length > 0 ? (
                    <select
                      value={sampleIdColumn}
                      onChange={e => setSampleIdColumn(e.target.value)}
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                    >
                      <option value="" disabled>Select column</option>
                      {metadataColumns.map(col => <option key={col} value={col}>{col}</option>)}
                    </select>
                  ) : (
                    <input
                      value={sampleIdColumn}
                      onChange={e => setSampleIdColumn(e.target.value)}
                      placeholder="e.g. SampleID"
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                    />
                  )}
                </div>

                {/* Patient/Subject ID */}
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Subject ID Column</label>
                  <p className="text-[11px] text-slate-600">Column that identifies the subject (patient/participant).</p>
                  {metadataColumns.length > 0 ? (
                    <select
                      value={patientIdColumn}
                      onChange={e => setPatientIdColumn(e.target.value)}
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                    >
                      <option value="" disabled>Select column</option>
                      {metadataColumns.map(col => <option key={col} value={col}>{col}</option>)}
                    </select>
                  ) : (
                    <input
                      value={patientIdColumn}
                      onChange={e => setPatientIdColumn(e.target.value)}
                      placeholder="e.g. SubjectID"
                      className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                    />
                  )}
                </div>

                {sampleIdColumn && patientIdColumn && sampleIdColumn === patientIdColumn && (
                  <p className="text-xs text-rose-400 bg-rose-500/5 border border-rose-500/20 rounded-xl p-3">
                    Sample ID and Subject ID must be different columns.
                  </p>
                )}
              </CardBody>
            </Card>
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(0)}>← Back</Button>
              <Button variant="primary" size="sm" icon={<ChevronRight size={14} />} disabled={!mappingReady} onClick={() => setCurrentStep(2)}>
                Dataset Options
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 2: Dataset Options ──────────────────────────────────────────── */}
        {currentStep === 2 && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Dataset Options</p>
                  <p className="text-xs text-slate-500">Choose the dataset format and visibility settings.</p>
                </div>
              </CardHeader>
              <CardBody>
                <div className="space-y-3">
                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Sample Layout</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button
                        onClick={() => setIsTimeSeries(false)}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          !isTimeSeries
                            ? 'border-cyan-500/40 bg-cyan-500/10 ring-1 ring-cyan-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center mb-2">
                          <Layers size={18} className="text-cyan-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Cross-sectional</p>
                          <p className="text-xs text-slate-500 mt-0.5">Each sample is a single snapshot in time.</p>
                        </div>
                      </button>
                      <button
                        onClick={() => setIsTimeSeries(true)}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          isTimeSeries
                            ? 'border-violet-500/40 bg-violet-500/10 ring-1 ring-violet-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center mb-2">
                          <Clock size={18} className="text-violet-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Time Series</p>
                          <p className="text-xs text-slate-500 mt-0.5">Multiple timepoints per subject.</p>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Counting Mode</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button
                        onClick={() => setAbundanceType('relative')}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          abundanceType === 'relative'
                            ? 'border-cyan-500/40 bg-cyan-500/10 ring-1 ring-cyan-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center mb-2">
                          <Table size={18} className="text-cyan-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Relative abundances</p>
                          <p className="text-xs text-slate-500 mt-0.5">Normalize counts to proportions per sample.</p>
                        </div>
                      </button>
                      <button
                        onClick={() => setAbundanceType('absolute')}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          abundanceType === 'absolute'
                            ? 'border-violet-500/40 bg-violet-500/10 ring-1 ring-violet-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center mb-2">
                          <Table size={18} className="text-violet-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Absolute abundances</p>
                          <p className="text-xs text-slate-500 mt-0.5">Keep the raw counts as uploaded.</p>
                        </div>
                      </button>
                    </div>
                  </div>
                  <div className="mt-4">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Access</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button
                        onClick={() => setIsPublic(false)}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          !isPublic
                            ? 'border-rose-500/40 bg-rose-500/10 ring-1 ring-rose-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-rose-500/10 flex items-center justify-center mb-2">
                          <AlertCircle size={18} className="text-rose-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Private</p>
                          <p className="text-xs text-slate-500 mt-0.5">Only you can see this dataset.</p>
                        </div>
                      </button>
                      <button
                        onClick={() => setIsPublic(true)}
                        className={cn(
                          'text-left p-3 rounded-2xl border transition-all duration-200 min-h-[118px] flex flex-col justify-between',
                          isPublic
                            ? 'border-cyan-500/40 bg-cyan-500/10 ring-1 ring-cyan-500/20'
                            : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                        )}
                      >
                        <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center mb-2">
                          <CheckCircle size={18} className="text-cyan-400" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-slate-200">Public</p>
                          <p className="text-xs text-slate-500 mt-0.5">Make the dataset visible to others.</p>
                        </div>
                      </button>
                    </div>

                    {/* Sample metadata block removed per user request */}
                  </div>
                </div>
              </CardBody>
            </Card>
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(1)}>← Back</Button>
              <Button variant="primary" size="sm" icon={<ChevronRight size={14} />} disabled={!mappingReady} onClick={() => setCurrentStep(3)}>
                Validate Dataset
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 3: Validate & Save ─────────────────────────────────────── */}

        {/* ── Step 3: Validate & Save ─────────────────────────────────────── */}
        {currentStep === 3 && (
          <div className="space-y-5">
            {uploadError && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                {uploadError}
              </div>
            )}
            {savedToDatabase && ingestionResult && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle size={14} />
                Dataset saved (ID: {ingestionResult.data_id}). Ready to proceed to Pipeline.
              </div>
            )}

            <Card className={savedToDatabase ? 'border-emerald-500/20' : ''}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle size={18} className="text-emerald-400" />
                  <p className="text-sm font-semibold text-emerald-300">Pre-upload Checks</p>

                        {/* Metadata file display removed from Validate & Save per user request */}

                </div>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'Abundance file', detail: abundanceFile?.name ?? 'Not uploaded', ok: Boolean(abundanceFile) },
                    { label: 'Sample ID column', detail: sampleIdColumn || 'Not set', ok: Boolean(sampleIdColumn) },
                    { label: 'Subject ID column', detail: patientIdColumn || 'Not set', ok: Boolean(patientIdColumn) },
                    { label: 'Column conflict', detail: sampleIdColumn !== patientIdColumn ? 'No conflict' : 'Conflict!', ok: sampleIdColumn !== patientIdColumn },
                    { label: 'Dataset Options', detail: isTimeSeries ? 'Time series' : 'Cross-sectional', ok: true },
                    { label: 'Abundance type', detail: abundanceType === 'relative' ? 'Relative abundances' : 'Absolute abundances', ok: true },
                    { label: 'Abundance Transpose', detail: isTransposed ? 'Transpose' : 'No transpose', ok: true },
                    { label: 'Metadata Transpose', detail: isMetadataTransposed ? 'Transpose' : 'No transpose', ok: true },
                    { label: 'Visibility', detail: isPublic ? 'Public' : 'Private', ok: true },
                  ].map(check => (
                    <div key={check.label} className="flex items-start gap-3 p-3 bg-slate-900/40 rounded-xl">
                      {check.ok
                        ? <CheckCircle size={15} className="text-emerald-400 mt-0.5 shrink-0" />
                        : <AlertCircle size={15} className="text-rose-400 mt-0.5 shrink-0" />}
                      <div>
                        <p className="text-xs font-semibold text-slate-300">{check.label}</p>
                        <p className="text-xs text-slate-500 mt-0.5">{check.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            {/* Stats from server */}
            <div className="grid grid-cols-4 gap-4">
              {[
                { label: 'Taxa', value: dataStats.taxa, color: 'text-cyan-400' },
                { label: 'Samples', value: dataStats.samples, color: 'text-blue-400' },
                { label: 'Study', value: dataStats.study, color: 'text-violet-400' },
                { label: 'Subjects', value: dataStats.subjects, color: 'text-emerald-400' },
              ].map(s => (
                <Card key={s.label} className="p-4 text-center">
                  <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                  <p className="text-xs text-slate-500 mt-1">{s.label}</p>
                </Card>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(2)}>← Back</Button>
              <div className="flex items-center gap-3">
                {abundanceFile && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewOpen(true)}
                  >
                    Preview Data
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="md"
                  icon={<ArrowRight size={14} />}
                  loading={uploading}
                  disabled={uploading || !abundanceFile}
                  onClick={async () => {
                    const ok = savedToDatabase || await handleUpload();
                    if (ok) navigate('/pipeline');
                  }}
                >
                  Proceed to Pipeline
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        title={confirmTitle}
        description={confirmDesc}
        confirmLabel={confirmLabel}
        danger={confirmDanger}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          if (!confirmAction) { setConfirmOpen(false); return; }
          const res = confirmAction();
          Promise.resolve(res).finally(() => setConfirmOpen(false));
        }}
      />
      <PreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        abundanceFile={abundanceFile?.file}
        metadataFile={metadataFile?.file}
        isAbundanceTransposed={isTransposed}
        isMetadataTransposed={isMetadataTransposed}
        onChangeAbundanceTransposed={setIsTransposed}
        onChangeMetadataTransposed={setIsMetadataTransposed}
      />
    </PageLayout>
  );
}
