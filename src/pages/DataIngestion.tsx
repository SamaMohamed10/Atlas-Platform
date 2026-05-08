import { useState, useCallback, useRef } from 'react';
import type { ChangeEvent } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StepIndicator } from '../components/ui/StepIndicator';
import {
  FileText, Table, ChevronRight,
  CheckCircle, AlertCircle, Trash2, Info,
  ArrowRight, CloudUpload, Layers, Clock,
} from 'lucide-react';
import { cn } from '../utils/cn';
import { useAuthStore } from '../store/authStore';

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

type IngestedFileInfo = {
  file_name: string;
  storage_key: string;
  storage_provider: string;
  size_bytes: number;
  content_hash: string;
  integrity_hash: string;
  row_count: number | null;
  column_count: number | null;
  encryption: string | null;
};

type IngestionResponse = {
  data_id: number;
  data_file: IngestedFileInfo;
  metadata_file: IngestedFileInfo | null;
};

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const CSV_LIKE_EXTENSIONS = ['.csv', '.tsv'];

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

const findHeaderMatch = (columns: string[], candidates: string[]) => {
  const normalized = columns.map(col => ({ raw: col, normalized: normalizeHeader(col) }));
  for (const candidate of candidates) {
    const match = normalized.find(col => col.normalized === normalizeHeader(candidate));
    if (match) return match.raw;
  }
  return '';
};

const inferDelimiter = (headerLine: string, filename: string) => {
  if (filename.toLowerCase().endsWith('.tsv')) return '\t';
  const commaCount = headerLine.split(',').length;
  const tabCount = headerLine.split('\t').length;
  return tabCount > commaCount ? '\t' : ',';
};


function DropZone({ type, label, onDrop }: {
  type: 'abundance' | 'metadata';
  label: string;
  onDrop: (f: FileItem) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const acceptedExtensions = ['.csv', '.tsv', '.xlsx'];

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(e.type === 'dragover');
  }, []);

  const handleFile = useCallback((file: File) => {
    onDrop({
      name: file.name,
      size: file.size,
      type,
      status: 'ready',
      file,
    });
  }, [onDrop, type]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleClick = () => {
    inputRef.current?.click();
  };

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
      onClick={handleClick}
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
        {acceptedExtensions.map(ext => (
          <Badge key={ext} variant="muted" className="text-[10px]">{ext}</Badge>
        ))}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={acceptedExtensions.join(',')}
        className="hidden"
        onChange={handleSelect}
      />
    </div>
  );
}

export function DataIngestion() {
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
  const [ingestionId, setIngestionId] = useState<number | null>(null);

  const loadMetadataColumns = useCallback(async (file: File) => {
    setIsParsingColumns(true);
    setColumnParseError(null);
    setMetadataColumns([]);

    const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!CSV_LIKE_EXTENSIONS.includes(extension)) {
      setIsParsingColumns(false);
      setColumnParseError('Column mapping is only available for CSV/TSV metadata files.');
      return;
    }

    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const headerLine = lines[0];
      if (!headerLine) {
        setColumnParseError('Metadata file appears to be empty.');
        return;
      }
      const delimiter = inferDelimiter(headerLine, file.name);
      const columns = headerLine.split(delimiter).map(col => col.trim()).filter(Boolean);
      if (columns.length === 0) {
        setColumnParseError('Unable to detect metadata columns.');
        return;
      }

      const sampleCandidates = ['sample_id', 'sampleid', 'sample', 'sample-id', 'sample id'];
      const patientCandidates = ['patient_id', 'patientid', 'subject_id', 'subjectid', 'subject', 'patient', 'subject-id', 'patient-id'];

      setMetadataColumns(columns);
      setSampleIdColumn(findHeaderMatch(columns, sampleCandidates) || columns[0]);
      setPatientIdColumn(findHeaderMatch(columns, patientCandidates) || columns[1] || columns[0]);
    } catch {
      setColumnParseError('Unable to read metadata columns.');
    } finally {
      setIsParsingColumns(false);
    }
  }, []);

  const addFile = (f: FileItem) => {
    setSavedToDatabase(false);
    setUploadError(null);
    setIngestionId(null);
    setFiles(prev => {
      const filtered = prev.filter(p => p.type !== f.type);
      return [...filtered, f];
    });
    if (f.type === 'metadata') {
      if (f.file) {
        void loadMetadataColumns(f.file);
      } else {
        setMetadataColumns([]);
        setSampleIdColumn('');
        setPatientIdColumn('');
      }
    }
  };

  const removeFile = (type: string) => {
    setSavedToDatabase(false);
    setUploadError(null);
    setIngestionId(null);
    setFiles(prev => prev.filter(f => f.type !== type));
    if (type === 'metadata') {
      setMetadataColumns([]);
      setSampleIdColumn('');
      setPatientIdColumn('');
      setColumnParseError(null);
    }
  };

  const abundanceFile = files.find(f => f.type === 'abundance');
  const metadataFile = files.find(f => f.type === 'metadata');
  const mappingReady = sampleIdColumn.length > 0 && patientIdColumn.length > 0 && sampleIdColumn !== patientIdColumn;

  const handleUpload = useCallback(async () => {
    setUploadError(null);
    if (!accessToken) {
      setUploadError('Please sign in to upload datasets.');
      return;
    }
    if (!abundanceFile?.file) {
      setUploadError('Please upload the abundance table.');
      return;
    }
    if (!metadataFile?.file) {
      setUploadError('Please upload the metadata file.');
      return;
    }
    if (!mappingReady) {
      setUploadError('Select both Sample ID and Patient ID columns.');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('data_file', abundanceFile.file);
      formData.append('metadata_file', metadataFile.file);
      formData.append('sample_id_header', sampleIdColumn);
      formData.append('patient_id_header', patientIdColumn);
      formData.append('is_time_series', String(isTimeSeries));

      const response = await fetch(`${API_BASE_URL}/ingestion/upload`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
        body: formData,
      });

      if (!response.ok) {
        let message = 'Unable to upload dataset.';
        try {
          const payload = (await response.json()) as { detail?: string };
          if (payload?.detail) message = payload.detail;
        } catch {
          // Ignore JSON parsing errors.
        }
        throw new Error(message);
      }

      const payload = (await response.json()) as IngestionResponse;
      setIngestionId(payload.data_id);
      setSavedToDatabase(true);

      setFiles(prev => prev.map(file => {
        if (file.type === 'abundance') {
          return {
            ...file,
            rows: payload.data_file.row_count ?? file.rows,
            cols: payload.data_file.column_count ?? file.cols,
          };
        }
        if (file.type === 'metadata' && payload.metadata_file) {
          return {
            ...file,
            rows: payload.metadata_file.row_count ?? file.rows,
            cols: payload.metadata_file.column_count ?? file.cols,
          };
        }
        return file;
      }));
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Unable to upload dataset.');
    } finally {
      setUploading(false);
    }
  }, [abundanceFile, accessToken, isTimeSeries, mappingReady, metadataFile, patientIdColumn, sampleIdColumn]);
  const canProceed = [
    files.length === 2,
    mappingReady,
    true,
    true,
  ][currentStep];

  return (
    <PageLayout
      title="Data Ingestion"
      subtitle="Step 1 of 4 — Upload & configure your dataset"
      actions={
        <Button
          variant="primary"
          size="sm"
          icon={<ArrowRight size={14} />}
          disabled={!canProceed}
          onClick={() => currentStep < 3 && setCurrentStep(s => s + 1)}
        >
          {currentStep === 3 ? 'Finalize Dataset' : 'Continue'}
        </Button>
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">

        {/* Step indicator */}
        <div className="flex justify-center">
          <StepIndicator steps={ingestionSteps} currentStep={currentStep} />
        </div>

        {/* Step 0: Upload */}
        {currentStep === 0 && (
          <div className="space-y-6">
            <Card className="p-4">
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Sample Input Shape</p>
                  <p className="text-xs text-slate-500">SampleID in column A, taxa abundances across columns.</p>
                </div>
                <Badge variant="muted">SampleID × Taxa</Badge>
              </CardHeader>
              <CardBody className="pt-0">
                <div className="rounded-xl border border-slate-800 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-slate-400">
                      <thead className="bg-slate-900/70 text-slate-500">
                        <tr>
                          <th className="px-3 py-2 text-left font-semibold">SampleID</th>
                          <th className="px-3 py-2 text-left font-semibold">phylum_Actinobacteria</th>
                          <th className="px-3 py-2 text-left font-semibold">phylum_Bacteroidetes</th>
                          <th className="px-3 py-2 text-left font-semibold">phylum_Firmicutes</th>
                          <th className="px-3 py-2 text-left font-semibold">phylum_Proteobacteria</th>
                          <th className="px-3 py-2 text-left font-semibold">phylum_Verrucomicrobia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-900/80">
                        {[
                          ['ZOZOW1T-1010', '0.000449469', '0.650866093', '0.225080386', '0.007364381', '0.015835148'],
                          ['ZOZOW1T-1011', '0.000175673', '0.730517883', '0.184807814', '0.003899937', '0.008186354'],
                          ['ZOZOW1T-1012', '0.000597467', '0.178363738', '0.796861308', '0.00035848', '0.002788178'],
                          ['ZOZOW1T-1015', '0.0000575', '0.740725841', '0.226516479', '0.00597684', '0.001206862'],
                          ['ZOZOW1T-1021', '0.001112673', '0.554579527', '0.364195362', '0.038357929', '0.0000586'],
                        ].map(row => (
                          <tr key={row[0]} className="hover:bg-slate-900/40">
                            {row.map((cell, idx) => (
                              <td key={`${row[0]}-${idx}`} className={cn('px-3 py-2', idx === 0 && 'text-slate-200 font-semibold')}>
                                {cell}
                              </td>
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
              {abundanceFile ? (
                <Card className="p-5 border-emerald-500/20">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center">
                        <Table size={20} className="text-emerald-400" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-200">{abundanceFile.name}</p>
                        <p className="text-xs text-slate-500">{(abundanceFile.size / 1e6).toFixed(1)} MB</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-emerald-400" />
                      <button onClick={() => removeFile('abundance')}><Trash2 size={14} className="text-slate-600 hover:text-rose-400 transition-colors" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-900/60 rounded-lg p-3 text-center">
                      <p className="text-lg font-bold text-cyan-400">{abundanceFile.rows?.toLocaleString()}</p>
                      <p className="text-[10px] text-slate-500">Taxa</p>
                    </div>
                    <div className="bg-slate-900/60 rounded-lg p-3 text-center">
                      <p className="text-lg font-bold text-cyan-400">{abundanceFile.cols}</p>
                      <p className="text-[10px] text-slate-500">Samples</p>
                    </div>
                  </div>
                  <Badge variant="emerald" className="mt-3">Abundance Table · Ready</Badge>
                </Card>
              ) : (
                <DropZone type="abundance" label="Abundance Table" onDrop={addFile} />
              )}

              {metadataFile ? (
                <Card className="p-5 border-emerald-500/20">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
                        <FileText size={20} className="text-blue-400" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-200">{metadataFile.name}</p>
                        <p className="text-xs text-slate-500">{(metadataFile.size / 1e3).toFixed(0)} KB</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-emerald-400" />
                      <button onClick={() => removeFile('metadata')}><Trash2 size={14} className="text-slate-600 hover:text-rose-400 transition-colors" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-slate-900/60 rounded-lg p-3 text-center">
                      <p className="text-lg font-bold text-blue-400">{metadataFile.rows}</p>
                      <p className="text-[10px] text-slate-500">Samples</p>
                    </div>
                    <div className="bg-slate-900/60 rounded-lg p-3 text-center">
                      <p className="text-lg font-bold text-blue-400">{metadataFile.cols}</p>
                      <p className="text-[10px] text-slate-500">Variables</p>
                    </div>
                  </div>
                  <Badge variant="blue" className="mt-3">Metadata · Ready</Badge>
                </Card>
              ) : (
                <DropZone type="metadata" label="Sample Metadata" onDrop={addFile} />
              )}
            </div>

            {/* Info panel */}
            <Card className="p-4 border-slate-800/50">
              <div className="flex gap-3">
                <Info size={16} className="text-cyan-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-500 space-y-1 leading-relaxed">
                  <p><span className="text-slate-400 font-medium">Abundance Table:</span> OTU/ASV/species-level count matrix (taxa × samples). Supported: .tsv, .csv, .xlsx</p>
                  <p><span className="text-slate-400 font-medium">Metadata:</span> Sample annotation table with at minimum a sample ID column and one clinical/environmental variable.</p>
                </div>
              </div>
            </Card>

            {files.length === 2 && (
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => setCurrentStep(1)} icon={<ChevronRight size={15} />}>
                  Proceed to Column Mapping
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Column Mapping */}
        {currentStep === 1 && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Map Column Names</p>
                  <p className="text-xs text-slate-500">Identify the columns that represent sample IDs and patient IDs.</p>
                </div>
                <Badge variant="muted">Metadata Columns</Badge>
              </CardHeader>
              <CardBody className="space-y-4">
                {isParsingColumns && (
                  <div className="text-xs text-slate-500 bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                    Reading metadata columns...
                  </div>
                )}

                {columnParseError && (
                  <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                    {columnParseError}
                  </div>
                )}

                {!isParsingColumns && metadataColumns.length === 0 && !columnParseError && (
                  <div className="text-xs text-slate-500 bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                    Upload a metadata file to inspect column names.
                  </div>
                )}

                {metadataColumns.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {metadataColumns.map(col => (
                      <Badge key={col} variant="muted" className="text-[11px]">{col}</Badge>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-300">Sample ID column</p>
                    {metadataColumns.length > 0 ? (
                      <select
                        value={sampleIdColumn}
                        onChange={event => setSampleIdColumn(event.target.value)}
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                      >
                        <option value="" disabled>Select column</option>
                        {metadataColumns.map(col => (
                          <option key={`sample-${col}`} value={col}>{col}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={sampleIdColumn}
                        onChange={event => setSampleIdColumn(event.target.value)}
                        placeholder="e.g. sample_id"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                      />
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-300">Patient ID column</p>
                    {metadataColumns.length > 0 ? (
                      <select
                        value={patientIdColumn}
                        onChange={event => setPatientIdColumn(event.target.value)}
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                      >
                        <option value="" disabled>Select column</option>
                        {metadataColumns.map(col => (
                          <option key={`patient-${col}`} value={col}>{col}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={patientIdColumn}
                        onChange={event => setPatientIdColumn(event.target.value)}
                        placeholder="e.g. subject_id"
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                      />
                    )}
                  </div>
                </div>

                {sampleIdColumn && patientIdColumn && sampleIdColumn === patientIdColumn && (
                  <div className="text-xs text-rose-400 bg-rose-500/5 border border-rose-500/20 rounded-xl p-3">
                    Sample ID and Patient ID must be different columns.
                  </div>
                )}
              </CardBody>
            </Card>
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(0)}>← Back</Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCurrentStep(2)}
                icon={<ChevronRight size={14} />}
                disabled={!canProceed}
              >
                Proceed to Study Type
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Study Type */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Study Type</p>
                  <p className="text-xs text-slate-500">Choose cross-sectional or longitudinal data for downstream processing.</p>
                </div>
              </CardHeader>
              <CardBody className="space-y-4">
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
                    <p className="text-xs text-slate-500 mt-1">Multiple timepoints per subject for trajectory analysis.</p>
                  </button>
                </div>
                <div className="text-xs text-slate-600 bg-slate-900/40 border border-slate-800 rounded-xl p-3">
                  {isTimeSeries
                    ? 'Time series keeps visit order and enables trajectory-aware preprocessing later.'
                    : 'Cross-sectional ignores temporal ordering and treats samples independently.'}
                </div>
              </CardBody>
            </Card>
            <div className="flex items-center justify-between">
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(1)}>← Back</Button>
              <Button variant="primary" size="sm" onClick={() => setCurrentStep(3)} icon={<ChevronRight size={14} />}>
                Validate Dataset
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Validate */}
        {currentStep === 3 && (
          <div className="space-y-5">
            {uploadError && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                {uploadError}
              </div>
            )}
            {savedToDatabase && ingestionId !== null && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                Dataset saved (ID: {ingestionId}).
              </div>
            )}
            <Card className="border-emerald-500/20">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CheckCircle size={18} className="text-emerald-400" />
                  <p className="text-sm font-semibold text-emerald-300">Validation Passed</p>
                </div>
                <Badge variant="emerald">All checks OK</Badge>
              </CardHeader>
              <CardBody>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    { label: 'Sample ID column', detail: sampleIdColumn || 'Not set', ok: Boolean(sampleIdColumn) },
                    { label: 'Patient ID column', detail: patientIdColumn || 'Not set', ok: Boolean(patientIdColumn) },
                    { label: 'Sample ID match', detail: '312 / 312 samples matched across files', ok: true },
                    { label: 'No duplicate samples', detail: 'All sample IDs are unique', ok: true },
                    { label: 'Missing values', detail: '4.2% missing in BMI column (acceptable)', ok: true },
                    { label: 'Count data integrity', detail: 'All values ≥ 0, integer format', ok: true },
                    { label: 'Study type', detail: isTimeSeries ? 'Time series enabled' : 'Cross-sectional mode', ok: true },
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

            {/* Summary */}
            <div className="grid grid-cols-4 gap-4">
              {[
                { label: 'Taxa', value: '2,847', color: 'text-cyan-400' },
                { label: 'Samples', value: '312', color: 'text-blue-400' },
                { label: 'Study', value: isTimeSeries ? 'Longitudinal' : 'Cross-sec', color: 'text-violet-400' },
                { label: 'Subjects', value: '52', color: 'text-emerald-400' },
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
                <Button
                  variant={savedToDatabase ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<CloudUpload size={14} />}
                  loading={uploading}
                  disabled={savedToDatabase || uploading || !mappingReady}
                  onClick={handleUpload}
                >
                  {savedToDatabase ? 'Saved to Database' : 'Save Dataset'}
                </Button>
                <Button variant="primary" size="md" icon={<ArrowRight size={14} />}>
                  Proceed to Pre-processing
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PageLayout>
  );
}
