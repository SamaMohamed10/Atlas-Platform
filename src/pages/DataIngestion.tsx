import { useState, useCallback, useRef } from 'react';
import type { ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StepIndicator } from '../components/ui/StepIndicator';
import {
  FileText, Table, ChevronRight,
  CheckCircle, AlertCircle, Trash2,
  ArrowRight, CloudUpload, Layers, Clock,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { useAuthStore } from '../store/authStore';
import { uploadDataset } from '../services/api';
import type { IngestionResponse } from '../services/api';
import { setActiveDataset } from '../store/appStore';

const ingestionSteps = [
  { id: 'upload', label: 'Upload Files' },
  { id: 'columns', label: 'Column Mapping' },
  { id: 'study', label: 'Study Type' },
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

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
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
  const [savedToDatabase, setSavedToDatabase] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ingestionResult, setIngestionResult] = useState<IngestionResponse | null>(null);

  const abundanceFile = files.find(f => f.type === 'abundance');
  const metadataFile  = files.find(f => f.type === 'metadata');
  const mappingReady  = sampleIdColumn.length > 0 && patientIdColumn.length > 0 && sampleIdColumn !== patientIdColumn;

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
    setSavedToDatabase(false);
    setUploadError(null);
    setIngestionResult(null);
    setFiles(prev => prev.filter(f => f.type !== type));
    if (type === 'metadata') {
      setMetadataColumns([]);
      setSampleIdColumn('');
      setPatientIdColumn('');
      setColumnParseError(null);
    }
  };

  // ── Upload to backend ─────────────────────────────────────────────────────
  const handleUpload = useCallback(async () => {
    setUploadError(null);
    if (!accessToken) { setUploadError('Please sign in to upload datasets.'); return; }
    if (!abundanceFile?.file) { setUploadError('Please upload the abundance table.'); return; }
    if (!metadataFile?.file) { setUploadError('Please upload the metadata file.'); return; }
    if (!mappingReady) { setUploadError('Select both Sample ID and Patient ID columns.'); return; }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('data_file', abundanceFile.file);
      form.append('metadata_file', metadataFile.file);
      form.append('sample_id_header', sampleIdColumn);
      form.append('patient_id_header', patientIdColumn);
      form.append('is_time_series', String(isTimeSeries));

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
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload dataset.');
    } finally {
      setUploading(false);
    }
  }, [abundanceFile, metadataFile, accessToken, mappingReady, sampleIdColumn, patientIdColumn, isTimeSeries]);

  const canProceed = [
    files.length >= 1,   // Step 0: at least abundance file
    mappingReady,        // Step 1: column mapping
    true,                // Step 2: study type (always ok)
    savedToDatabase,     // Step 3: must have saved
  ][currentStep];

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
        <Button
          variant="primary"
          size="sm"
          icon={<ArrowRight size={14} />}
          disabled={!canProceed}
          onClick={() => {
            if (currentStep === 3 && savedToDatabase) {
              navigate('/pipeline');
            } else if (currentStep < 3) {
              setCurrentStep(s => s + 1);
            }
          }}
        >
          {currentStep === 3 ? 'Proceed to Pipeline' : 'Continue'}
        </Button>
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
              ) : (
                <DropZone type="abundance" label="Abundance Table" onDrop={addFile} />
              )}

              {/* Metadata file */}
              {metadataFile ? (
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
              ) : (
                <DropZone type="metadata" label="Sample Metadata" onDrop={addFile} />
              )}
            </div>

            <div className="flex justify-end">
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
                Study Type
              </Button>
            </div>
          </div>
        )}

        {/* ── Step 2: Study Type ──────────────────────────────────────────── */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Study Type</p>
                  <p className="text-xs text-slate-500">Choose cross-sectional or longitudinal data.</p>
                </div>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button
                    onClick={() => setIsTimeSeries(false)}
                    className={cn(
                      'text-left p-4 rounded-2xl border transition-all duration-200',
                      !isTimeSeries
                        ? 'border-cyan-500/40 bg-cyan-500/10 ring-1 ring-cyan-500/20'
                        : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                    )}
                  >
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center mb-3">
                      <Layers size={18} className="text-cyan-400" />
                    </div>
                    <p className="text-sm font-semibold text-slate-200">Cross-sectional</p>
                    <p className="text-xs text-slate-500 mt-1">Each sample is a single snapshot in time.</p>
                  </button>
                  <button
                    onClick={() => setIsTimeSeries(true)}
                    className={cn(
                      'text-left p-4 rounded-2xl border transition-all duration-200',
                      isTimeSeries
                        ? 'border-violet-500/40 bg-violet-500/10 ring-1 ring-violet-500/20'
                        : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                    )}
                  >
                    <div className="w-10 h-10 rounded-xl bg-violet-500/10 flex items-center justify-center mb-3">
                      <Clock size={18} className="text-violet-400" />
                    </div>
                    <p className="text-sm font-semibold text-slate-200">Time Series</p>
                    <p className="text-xs text-slate-500 mt-1">Multiple timepoints per subject.</p>
                  </button>
                </div>
              </CardBody>
            </Card>
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(1)}>← Back</Button>
              <Button variant="primary" size="sm" icon={<ChevronRight size={14} />} onClick={() => setCurrentStep(3)}>
                Validate Dataset
              </Button>
            </div>
          </div>
        )}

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
                </div>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'Abundance file', detail: abundanceFile?.name ?? 'Not uploaded', ok: Boolean(abundanceFile) },
                    { label: 'Metadata file', detail: metadataFile?.name ?? 'Optional — not uploaded', ok: true },
                    { label: 'Sample ID column', detail: sampleIdColumn || 'Not set', ok: Boolean(sampleIdColumn) },
                    { label: 'Subject ID column', detail: patientIdColumn || 'Not set', ok: Boolean(patientIdColumn) },
                    { label: 'Column conflict', detail: sampleIdColumn !== patientIdColumn ? 'No conflict' : 'Conflict!', ok: sampleIdColumn !== patientIdColumn },
                    { label: 'Study type', detail: isTimeSeries ? 'Time series' : 'Cross-sectional', ok: true },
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
                {!savedToDatabase && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<CloudUpload size={14} />}
                    loading={uploading}
                    disabled={uploading || !abundanceFile}
                    onClick={handleUpload}
                  >
                    Save Dataset
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="md"
                  icon={<ArrowRight size={14} />}
                  disabled={!savedToDatabase}
                  onClick={() => navigate('/pipeline')}
                >
                  Proceed to Pipeline
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageLayout>
  );
}
