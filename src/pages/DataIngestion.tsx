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
  FileText, Table, ChevronRight, ChevronDown,
  CheckCircle, AlertCircle, Trash2,
  ArrowRight, Layers, Clock, Trash, MinusCircle,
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


const cleanValue = (v: string): string => {
  if (!v) return '';
  let val = v.trim();
  val = val.replace(/^\ufeff/, '');
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.substring(1, val.length - 1).trim();
  }
  val = val.replace(/^\ufeff/, '');
  return val;
};

const parseCsvLine = (line: string, delim: string): string[] => {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === delim && !inQuotes) {
      cells.push(cleanValue(current));
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(cleanValue(current));
  return cells;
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

const findBestMatchingRow = (target: string, lines: string[], joinColIdx: number, delim: string): { value: string; rowNum: number } => {
  console.log('[findBestMatchingRow] Called with:', { target, joinColIdx, linesCount: lines.length });
  if (!target || lines.length <= 1) {
    const val = lines[1] ? parseCsvLine(lines[1], delim)[joinColIdx] || '' : '';
    console.log('[findBestMatchingRow] Empty target or no lines, fallback to Row 1:', { val });
    return { value: val, rowNum: 1 };
  }
  
  const lowerTarget = target.toLowerCase();
  const normTarget = normalizeHeader(target);
  
  let bestMatchIdx = 1;
  let bestScore = -1; // Higher is better
  let bestLen = 0; // Length of the matched value (longer is better for partials)
  
  for (let i = 1; i < lines.length; i++) {
    const parts = parseCsvLine(lines[i], delim);
    const val = parts[joinColIdx];
    if (!val) continue;
    
    const lowerVal = val.toLowerCase();
    const normVal = normalizeHeader(val);
    
    let currentScore = -1;
    const matchLen = lowerVal.length;
    
    if (lowerVal === lowerTarget) {
      currentScore = 3; // Perfect case-insensitive raw match
    } else if (normVal === normTarget) {
      currentScore = 2; // Perfect normalized match
    } else if (lowerTarget.includes(lowerVal) || lowerVal.includes(lowerTarget)) {
      currentScore = 1.5; // Raw substring match (retains special characters)
    } else if (normTarget.includes(normVal) || normVal.includes(normTarget)) {
      currentScore = 1; // Normalized substring match (stripped special characters)
    }
    
    if (currentScore > bestScore) {
      bestScore = currentScore;
      bestMatchIdx = i;
      bestLen = matchLen;
    } else if (currentScore === bestScore && currentScore > 0) {
      // Tie breaker: choose the one with the longer matched string (closer match)
      if (matchLen > bestLen) {
        bestMatchIdx = i;
        bestLen = matchLen;
      }
    }
  }
  
  const firstParts = parseCsvLine(lines[bestMatchIdx], delim);
  const finalVal = firstParts[joinColIdx] || '';
  console.log('[findBestMatchingRow] Search finished. Using best match:', { finalVal, bestMatchIdx, bestScore, bestLen });
  return { value: finalVal, rowNum: bestMatchIdx };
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
  const abundanceFile = files.find(f => f.type === 'abundance');
  const metadataFile  = files.find(f => f.type === 'metadata');
  const [abundanceColumns, setAbundanceColumns] = useState<string[]>([]);
  const [metadataColumns, setMetadataColumns] = useState<string[]>([]);
  const [abundanceJoinCol, setAbundanceJoinCol] = useState('');
  const [metadataJoinCol, setMetadataJoinCol] = useState('');
  const [abundancePrefixAdd, setAbundancePrefixAdd] = useState('');
  const [abundancePrefixDel, setAbundancePrefixDel] = useState('');
  const [abundanceSuffixAdd, setAbundanceSuffixAdd] = useState('');
  const [abundanceSuffixDel, setAbundanceSuffixDel] = useState('');
  const [isTransposed, setIsTransposed] = useState(false);
  const [isMetadataTransposed, setIsMetadataTransposed] = useState(false);
  const [sampleIdExamples, setSampleIdExamples] = useState<string[]>([]);
  const [metadataIdExamples, setMetadataIdExamples] = useState<Array<{ value: string; rowNum: number }>>([]);


  const getTransformedKey = (key: string) => {
    let k = key;
    if (abundancePrefixDel) {
      const hasRegex = /[\^$.|?*+()\\/]|\\d|\\w|\\s/.test(abundancePrefixDel);
      if (hasRegex) {
        try {
          const rx = new RegExp('^' + abundancePrefixDel);
          let prev = '';
          while (k !== prev) {
            prev = k;
            k = k.replace(rx, '');
          }
        } catch {
          while (k.startsWith(abundancePrefixDel)) {
            k = k.substring(abundancePrefixDel.length);
          }
        }
      } else {
        while (k.startsWith(abundancePrefixDel)) {
          k = k.substring(abundancePrefixDel.length);
        }
      }
    }
    if (abundancePrefixAdd) {
      k = abundancePrefixAdd + k;
    }
    if (abundanceSuffixDel) {
      const hasRegex = /[\^$.|?*+()\\/]|\\d|\\w|\\s/.test(abundanceSuffixDel);
      if (hasRegex) {
        try {
          const rx = new RegExp(abundanceSuffixDel + '$');
          let prev = '';
          while (k !== prev) {
            prev = k;
            k = k.replace(rx, '');
          }
        } catch {
          while (k.endsWith(abundanceSuffixDel)) {
            k = k.substring(0, k.length - abundanceSuffixDel.length);
          }
        }
      } else {
        while (k.endsWith(abundanceSuffixDel)) {
          k = k.substring(0, k.length - abundanceSuffixDel.length);
        }
      }
    }
    if (abundanceSuffixAdd) {
      k = k + abundanceSuffixAdd;
    }
    return k;
  };

  useEffect(() => {
    const fileObj = abundanceFile?.file;
    if (!fileObj) {
      setSampleIdExamples([]);
      return;
    }
    const loadExamples = async () => {
      try {
        const file = fileObj;
        const text = await file.slice(0, 262144).text();
        const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) return;
        const delim = inferDelimiter(lines[0], file.name);
        
        if (isTransposed) {
          const headers = parseCsvLine(lines[0], delim);
          setSampleIdExamples(headers.slice(1, 11));
        } else {
          const headers = parseCsvLine(lines[0], delim);
          let joinColIdx = headers.findIndex(h => normalizeHeader(h) === normalizeHeader(abundanceJoinCol));
          if (joinColIdx === -1) joinColIdx = 0;
          
          const examples: string[] = [];
          for (let i = 1; i < Math.min(lines.length, 15); i++) {
            const parts = parseCsvLine(lines[i], delim);
            if (parts[joinColIdx]) {
              examples.push(parts[joinColIdx]);
            }
          }
          setSampleIdExamples(examples.slice(0, 10));
        }
      } catch (e) {
        console.error('Error loading sample ID examples:', e);
      }
    };
    void loadExamples();
  }, [abundanceFile, abundanceJoinCol, isTransposed]);

  useEffect(() => {
    const fileObj = metadataFile?.file;
    if (!fileObj) {
      setMetadataIdExamples([]);
      return;
    }
    const loadMetaExamples = async () => {
      try {
        const file = fileObj;
        const text = await file.text();
        const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) return;
        const delim = inferDelimiter(lines[0], file.name);
        
        if (isMetadataTransposed) {
          const headers = parseCsvLine(lines[0], delim);
          setMetadataIdExamples(sampleIdExamples.map(item => {
            const targetKey = getTransformedKey(item);
            const idx = headers.findIndex(h => normalizeHeader(h) === normalizeHeader(targetKey));
            return { value: idx !== -1 ? headers[idx] : '', rowNum: idx !== -1 ? idx + 1 : -1 };
          }));
        } else {
          const headers = parseCsvLine(lines[0], delim);
          let joinColIdx = headers.findIndex(h => normalizeHeader(h) === normalizeHeader(metadataJoinCol));
          if (joinColIdx === -1) joinColIdx = 0;
          
          const matches = sampleIdExamples.map(item => {
            const targetKey = getTransformedKey(item);
            return findBestMatchingRow(targetKey, lines, joinColIdx, delim);
          });
          setMetadataIdExamples(matches);
        }
      } catch (e) {
        console.error('Error loading metadata examples:', e);
      }
    };
    void loadMetaExamples();
  }, [
    metadataFile,
    metadataJoinCol,
    isMetadataTransposed,
    sampleIdExamples,
    abundancePrefixAdd,
    abundancePrefixDel,
    abundanceSuffixAdd,
    abundanceSuffixDel
  ]);
  const [sampleIdColumn, setSampleIdColumn] = useState('');
  const [patientIdColumn, setPatientIdColumn] = useState('');
  const [isParsingColumns, setIsParsingColumns] = useState(false);
  const [columnParseError, setColumnParseError] = useState<string | null>(null);
  const [isTimeSeries, setIsTimeSeries] = useState(false);
  const [abundanceType, setAbundanceType] = useState<'relative' | 'absolute'>('relative');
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
  const [showAdvancedTransformations, setShowAdvancedTransformations] = useState(false);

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

  const mappingReady  = !metadataFile || (metadataJoinCol.length > 0 && patientIdColumn.length > 0 && metadataJoinCol !== patientIdColumn);

  // ── Parse abundance columns client-side ───────────────────────────────────
  const loadAbundanceColumns = useCallback(async (file: File, transposed: boolean) => {
    setAbundanceColumns([]);
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!CSV_LIKE_EXTS.includes(ext)) return;
    try {
      const text = await file.slice(0, 262144).text();
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) return;
      const delim = inferDelimiter(lines[0], file.name);
      const firstLineCols = parseCsvLine(lines[0], delim);
      
      if (transposed) {
        const firstColValues: string[] = [];
        for (let i = 1; i < Math.min(lines.length, 100); i++) {
          const parts = parseCsvLine(lines[i], delim);
          if (parts[0]) {
            firstColValues.push(parts[0]);
          }
        }
        const cols = [firstLineCols[0] || 'SampleID', ...firstColValues];
        setAbundanceColumns(cols);
        setAbundanceJoinCol(firstLineCols[0] || 'SampleID');
      } else {
        setAbundanceColumns(firstLineCols);
        setAbundanceJoinCol(firstLineCols[0] || '');
      }
    } catch (e) {
      console.error('Failed to parse abundance columns:', e);
    }
  }, []);

  // ── Parse metadata columns client-side ────────────────────────────────────
  const loadMetadataColumns = useCallback(async (file: File, transposed: boolean) => {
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
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) { setColumnParseError('Metadata file appears to be empty.'); return; }
      const delim = inferDelimiter(lines[0], file.name);
      
      const firstLineCols = parseCsvLine(lines[0], delim);
      if (!firstLineCols.length) { setColumnParseError('Unable to detect metadata columns.'); return; }

      let cols: string[] = [];
      if (transposed) {
        const firstColValues: string[] = [];
        for (let i = 1; i < Math.min(lines.length, 100); i++) {
          const parts = parseCsvLine(lines[i], delim);
          if (parts[0]) {
            firstColValues.push(parts[0]);
          }
        }
        cols = [firstLineCols[0] || 'SampleID', ...firstColValues];
      } else {
        cols = firstLineCols;
      }
      
      setMetadataColumns(cols);
      
      const matchedSample = findHeaderMatch(cols, ['sample_id', 'sampleid', 'sample', 'SampleID', 'External_ID']) || cols[0];
      setMetadataJoinCol(matchedSample);
      setSampleIdColumn(matchedSample);
      
      setPatientIdColumn(
        findHeaderMatch(cols, ['patient_id', 'subject_id', 'subjectid', 'SubjectID', 'subject', 'Participant_ID']) ||
        cols[1] || cols[0]
      );
    } catch {
      setColumnParseError('Unable to read metadata columns.');
    } finally {
      setIsParsingColumns(false);
    }
  }, []);

  // ── Trigger column parsing reactively when files or transposition states change ──
  useEffect(() => {
    const fileObj = abundanceFile?.file;
    if (fileObj) {
      void loadAbundanceColumns(fileObj, isTransposed);
    }
  }, [abundanceFile?.file, isTransposed, loadAbundanceColumns]);

  useEffect(() => {
    const fileObj = metadataFile?.file;
    if (fileObj) {
      void loadMetadataColumns(fileObj, isMetadataTransposed);
    }
  }, [metadataFile?.file, isMetadataTransposed, loadMetadataColumns]);

  const autoDetectMapping = useCallback(() => {
    if (!sampleIdExamples.length || !metadataIdExamples.length) return;

    if (!abundancePrefixDel && !abundancePrefixAdd && !abundanceSuffixDel && !abundanceSuffixAdd) {
      // Find the first example that has a mismatch and can be aligned
      let pair: { abund: string; meta: string } | null = null;
      for (let i = 0; i < sampleIdExamples.length; i++) {
        const abund = sampleIdExamples[i];
        const meta = metadataIdExamples[i]?.value;
        if (abund && meta && abund !== meta && (abund.includes(meta) || meta.includes(abund))) {
          pair = { abund, meta };
          break;
        }
      }

      // Fallback to the first pair if no mismatch was found (or if they are identical)
      if (!pair && sampleIdExamples[0] && metadataIdExamples[0]?.value) {
        pair = { abund: sampleIdExamples[0], meta: metadataIdExamples[0].value };
      }

      if (pair) {
        const { abund, meta } = pair;
        let detectedPrefixDel = '';
        let detectedSuffixDel = '';
        let detectedPrefixAdd = '';
        let detectedSuffixAdd = '';

        if (abund.length > meta.length) {
          if (abund.startsWith(meta)) {
            const diff = abund.substring(meta.length);
            if (diff.startsWith('-')) {
              detectedSuffixDel = '-\\w+';
            } else if (diff.startsWith('_')) {
              detectedSuffixDel = '_\\w+';
            } else {
              detectedSuffixDel = diff;
            }
          } else if (abund.endsWith(meta)) {
            detectedPrefixDel = abund.substring(0, abund.length - meta.length);
          }
        } else if (meta.length > abund.length) {
          if (meta.startsWith(abund)) {
            detectedSuffixAdd = meta.substring(abund.length);
          } else if (meta.endsWith(abund)) {
            detectedPrefixAdd = meta.substring(0, meta.length - abund.length);
          }
        }

        if (detectedPrefixDel) setAbundancePrefixDel(detectedPrefixDel);
        if (detectedPrefixAdd) setAbundancePrefixAdd(detectedPrefixAdd);
        if (detectedSuffixDel) setAbundanceSuffixDel(detectedSuffixDel);
        if (detectedSuffixAdd) setAbundanceSuffixAdd(detectedSuffixAdd);
      }
    }
  }, [
    sampleIdExamples,
    metadataIdExamples,
    abundancePrefixDel,
    abundancePrefixAdd,
    abundanceSuffixDel,
    abundanceSuffixAdd
  ]);

  useEffect(() => {
    if (currentStep === 1) {
      autoDetectMapping();
    }
  }, [currentStep, autoDetectMapping]);

  const addFile = (f: FileItem) => {
    setSavedToDatabase(false);
    setUploadError(null);
    setIngestionResult(null);
    setFiles(prev => [...prev.filter(p => p.type !== f.type), f]);
    setAbundancePrefixDel('');
    setAbundancePrefixAdd('');
    setAbundanceSuffixDel('');
    setAbundanceSuffixAdd('');
    if (f.type === 'abundance') {
      setIsTransposed(false);
    }
    if (f.type === 'metadata') {
      setIsMetadataTransposed(false);
    }
    if (f.type === 'metadata' && !f.file) {
      setMetadataColumns([]);
      setMetadataJoinCol('');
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
      setAbundancePrefixDel('');
      setAbundancePrefixAdd('');
      setAbundanceSuffixDel('');
      setAbundanceSuffixAdd('');
      if (type === 'metadata') {
        setIsMetadataTransposed(false);
        setMetadataColumns([]);
        setMetadataJoinCol('');
        setSampleIdColumn('');
        setPatientIdColumn('');
        setColumnParseError(null);
      }
      if (type === 'abundance') {
        setIsTransposed(false);
        setAbundanceColumns([]);
        setAbundanceJoinCol('');
      }
    }, false, 'Remove');
  };

  // ── Upload to backend ─────────────────────────────────────────────────────
  const handleUpload = useCallback(async (): Promise<boolean> => {
    setUploadError(null);
    if (!accessToken) { setUploadError('Please sign in to upload datasets.'); return false; }
    if (!abundanceFile?.file) { setUploadError('Please upload the abundance table.'); return false; }
    if (!mappingReady) { setUploadError('Map join columns correctly.'); return false; }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('data_file', abundanceFile.file);
      if (metadataFile?.file) {
        form.append('metadata_file', metadataFile.file);
      }
      form.append('sample_id_header', metadataJoinCol || sampleIdColumn);
      form.append('patient_id_header', patientIdColumn);
      form.append('is_time_series', String(isTimeSeries));
      form.append('abundance_type', abundanceType);
      form.append('is_public', String(isPublic));
      
      if (abundanceJoinCol) form.append('abundance_join_col', abundanceJoinCol);
      if (metadataJoinCol) form.append('metadata_join_col', metadataJoinCol);
      if (abundancePrefixAdd) form.append('abundance_prefix_add', abundancePrefixAdd);
      if (abundancePrefixDel) form.append('abundance_prefix_del', abundancePrefixDel);
      if (abundanceSuffixAdd) form.append('abundance_suffix_add', abundanceSuffixAdd);
      if (abundanceSuffixDel) form.append('abundance_suffix_del', abundanceSuffixDel);
      form.append('is_transposed', String(isTransposed));
      form.append('is_metadata_transposed', String(isMetadataTransposed));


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
  }, [
    abundanceFile,
    metadataFile,
    accessToken,
    mappingReady,
    sampleIdColumn,
    patientIdColumn,
    isTimeSeries,
    abundanceType,
    isPublic,
    abundanceJoinCol,
    metadataJoinCol,
    abundancePrefixAdd,
    abundancePrefixDel,
    abundanceSuffixAdd,
    abundanceSuffixDel,
    isTransposed,
    isMetadataTransposed,
  ]);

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
                if (currentStep === 0 && !metadataFile) {
                  setCurrentStep(2);
                } else {
                  setCurrentStep(s => s + 1);
                }
              }
            }}
          >
            {currentStep === 3
              ? 'Proceed to Pipeline'
              : (currentStep === 0 && !metadataFile)
                ? 'Dataset Options'
                : 'Continue'}
          </Button>
        </div>
      }
    >
      <div className="max-w-5xl mx-auto space-y-6">

        <div className="flex justify-center">
          <StepIndicator
            steps={ingestionSteps}
            currentStep={currentStep}
            skippedSteps={!metadataFile ? ['columns'] : []}
          />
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
                <Card className="p-5 border-emerald-500/20 bg-slate-950/40">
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
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-900/60">
                    <Badge variant="emerald">Abundance Table</Badge>
                    <div className="flex items-center justify-between px-3 bg-slate-900/30 py-2.5 rounded-xl border border-slate-800/60 w-[180px]">
                      <TransposeToggle
                        value={isTransposed}
                        onChange={val => {
                          setIsTransposed(val);
                          setSavedToDatabase(false);
                          setIngestionResult(null);
                        }}
                        className="w-full justify-between"
                      />
                    </div>
                  </div>
                </Card>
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
                <Card className="p-5 border-blue-500/20 bg-slate-950/40">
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
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-900/60">
                    <Badge variant="blue">Metadata File</Badge>
                    <div className="flex items-center justify-between px-3 bg-slate-900/30 py-2.5 rounded-xl border border-slate-800/60 w-[180px]">
                      <TransposeToggle
                        value={isMetadataTransposed}
                        onChange={val => {
                          setIsMetadataTransposed(val);
                          setSavedToDatabase(false);
                          setIngestionResult(null);
                        }}
                        className="w-full justify-between"
                      />
                    </div>
                  </div>
                </Card>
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
                onClick={() => setCurrentStep(metadataFile ? 1 : 2)}
              >
                {metadataFile ? 'Column Mapping' : 'Dataset Options'}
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
                  <p className="text-xs text-slate-500">Configure how metadata columns map and join with the abundance table.</p>
                </div>
              </CardHeader>
              <CardBody className="space-y-5">
                {isParsingColumns && (
                  <p className="text-xs text-slate-500 animate-pulse">Parsing columns…</p>
                )}
                {columnParseError && (
                  <div className="flex items-center gap-2 text-xs text-amber-400 bg-amber-500/5 border border-amber-500/20 rounded-xl p-3">
                    <AlertCircle size={14} />
                    <span>{columnParseError}</span>
                  </div>
                )}

                {metadataFile ? (
                  <>
                    {/* Abundance Join Column */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Abundance Join Column</label>
                      <p className="text-[11px] text-slate-600">Column in the abundance table containing the sample keys (usually the first column).</p>
                      {abundanceColumns.length > 0 ? (
                        <select
                          value={abundanceJoinCol}
                          onChange={e => setAbundanceJoinCol(e.target.value)}
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                        >
                          <option value="" disabled>Select column</option>
                          {abundanceColumns.map(col => <option key={col} value={col}>{col}</option>)}
                        </select>
                      ) : (
                        <input
                          value={abundanceJoinCol}
                          onChange={e => setAbundanceJoinCol(e.target.value)}
                          placeholder="e.g. SampleID"
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                        />
                      )}
                    </div>

                    {/* Metadata Join Column */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Metadata Join Column (Sample ID)</label>
                      <p className="text-[11px] text-slate-600">Column in the metadata table containing the sample keys to match against abundance keys (e.g. External_ID).</p>
                      {metadataColumns.length > 0 ? (
                        <select
                          value={metadataJoinCol}
                          onChange={e => setMetadataJoinCol(e.target.value)}
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-cyan-500/50"
                        >
                          <option value="" disabled>Select column</option>
                          {metadataColumns.map(col => <option key={col} value={col}>{col}</option>)}
                        </select>
                      ) : (
                        <input
                          value={metadataJoinCol}
                          onChange={e => setMetadataJoinCol(e.target.value)}
                          placeholder="e.g. External_ID"
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                        />
                      )}
                    </div>

                    {/* Patient/Subject ID Column */}
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Subject ID Column</label>
                      <p className="text-[11px] text-slate-600">Column in the metadata table identifying the subject/patient (e.g. Participant_ID).</p>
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
                          placeholder="e.g. Participant_ID"
                          className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                        />
                      )}
                    </div>

                    {/* Prefix and Suffix Transformations */}
                    <div className="pt-2 border-t border-slate-800/60 space-y-4">
                      <button
                        type="button"
                        onClick={() => setShowAdvancedTransformations(!showAdvancedTransformations)}
                        className="flex items-center gap-2 text-xs font-semibold text-cyan-400 hover:text-cyan-300 transition-colors focus:outline-none"
                      >
                        {showAdvancedTransformations ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <span>Advanced Key Transformations (Optional)</span>
                      </button>

                      {showAdvancedTransformations && (
                        <div className="space-y-4 pt-1">
                          <p className="text-[11px] text-slate-600">
                            Specify patterns to add or remove from abundance sample keys to align them with metadata identifiers.
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Prefix to Remove</label>
                          <input
                            value={abundancePrefixDel}
                            onChange={e => setAbundancePrefixDel(e.target.value)}
                            placeholder="e.g. sub-"
                            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Prefix to Add</label>
                          <input
                            value={abundancePrefixAdd}
                            onChange={e => setAbundancePrefixAdd(e.target.value)}
                            placeholder="e.g. sample_"
                            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Suffix to Remove</label>
                          <input
                            value={abundanceSuffixDel}
                            onChange={e => setAbundanceSuffixDel(e.target.value)}
                            placeholder="e.g. _profile"
                            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                          />
                        </div>
                        <div className="space-y-2">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Suffix to Add</label>
                          <input
                            value={abundanceSuffixAdd}
                            onChange={e => setAbundanceSuffixAdd(e.target.value)}
                            placeholder="e.g. _id"
                            className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500/50"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                      {/* Live Alignment Preview */}
                      {sampleIdExamples.length > 0 && (
                        <div className="bg-slate-900/40 rounded-2xl border border-slate-800 p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-slate-300">Live Sample ID Alignment Preview</p>
                            <Badge variant="muted" className="text-[10px]">
                              {metadataFile ? 'Abundance vs Metadata ID Match' : 'Abundance transformations'}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                            <div className="space-y-1.5 border-b md:border-b-0 md:border-r border-slate-800/80 pb-3 md:pb-0 md:pr-4">
                              <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-1">Abundance ID &rarr; Transformed</p>
                              {sampleIdExamples.slice(0, 1).map((ex, i) => (
                                <div key={i} className="flex flex-col py-1">
                                  <span className="text-slate-500 font-mono text-[11px] truncate" title={ex}>{ex}</span>
                                  <span className="text-cyan-400 font-mono font-semibold text-[11px] truncate" title={getTransformedKey(ex)}>{getTransformedKey(ex)}</span>
                                </div>
                              ))}
                            </div>
                            <div>
                              <p className="text-[10px] uppercase font-bold text-slate-500 tracking-wider mb-1">{metadataFile ? 'Metadata ID (Target)' : 'Explanation'}</p>
                              {metadataFile ? (
                                <div className="space-y-1.5">
                                  {metadataIdExamples.slice(0, 1).map((ex, i) => (
                                    <div key={i} className="flex flex-col py-1 h-[36px] justify-center">
                                      <span className="text-slate-300 font-mono text-[11px] truncate" title={ex.value}>{ex.value}</span>
                                      <span className="text-[9px] text-slate-600">Row {ex.rowNum}</span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="h-full flex items-center justify-center text-center text-slate-500 text-[10px] py-4">
                                  Upload a metadata file to compare transformed abundance IDs with metadata sample IDs.
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Match status helper banner */}
                          {(() => {
                            const transformed = sampleIdExamples[0] ? getTransformedKey(sampleIdExamples[0]) : '';
                            const targetVal = metadataIdExamples[0]?.value || '';
                            const isMatch = transformed && targetVal && transformed === targetVal;
                            return metadataFile ? (
                              <div className={cn(
                                "mt-3 flex items-center gap-2 text-[11px] border rounded-xl p-2.5",
                                isMatch
                                  ? "bg-emerald-500/5 border-emerald-500/20 text-emerald-400"
                                  : "bg-rose-500/5 border-rose-500/20 text-rose-400"
                              )}>
                                {isMatch ? (
                                  <CheckCircle size={14} className="text-emerald-400 shrink-0" />
                                ) : (
                                  <AlertCircle size={14} className="text-rose-400 shrink-0" />
                                )}
                                <span>
                                  {isMatch
                                    ? "Sample ID matches Metadata ID correctly!"
                                    : "Keys do not match. Please try to adjust Advanced Key Transformations."
                                  }
                                </span>
                              </div>
                            ) : null;
                          })()}
                        </div>
                      )}
                    </div>

                    {metadataJoinCol && patientIdColumn && metadataJoinCol === patientIdColumn && (
                      <p className="text-xs text-rose-400 bg-rose-500/5 border border-rose-500/20 rounded-xl p-3">
                        Metadata Join Column and Subject ID Column must be different columns.
                      </p>
                    )}
                  </>
                ) : (
                  <div className="text-center py-6">
                    <p className="text-sm text-slate-400">No metadata file uploaded.</p>
                    <p className="text-xs text-slate-500 mt-1">You can skip column mapping and proceed directly to options.</p>
                  </div>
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
              <Button variant="ghost" size="sm" onClick={() => setCurrentStep(metadataFile ? 1 : 0)}>← Back</Button>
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
                    { label: 'Abundance file', detail: abundanceFile?.name ?? 'Not uploaded', ok: Boolean(abundanceFile), skipped: false },
                    { label: 'Sample ID column', detail: sampleIdColumn || 'N/A — No metadata', ok: Boolean(sampleIdColumn), skipped: !metadataFile },
                    { label: 'Patient/Subject ID Column', detail: patientIdColumn || 'N/A — No metadata', ok: Boolean(patientIdColumn), skipped: !metadataFile },
                    { label: 'Transpose Abundance', detail: isTransposed ? 'Yes (Sample IDs in columns)' : 'No (Sample IDs in rows)', ok: true, skipped: false },
                    ...(metadataFile ? [
                      { label: 'Transpose Metadata', detail: isMetadataTransposed ? 'Yes' : 'No', ok: true, skipped: false },
                      { label: 'Abundance Join Column', detail: abundanceJoinCol || 'Default (First Column)', ok: true, skipped: false },
                      { label: 'Metadata Join Column', detail: metadataJoinCol || 'Not set', ok: Boolean(metadataJoinCol), skipped: false },
                      { label: 'Abundance Prefix (Remove / Add)', detail: `${abundancePrefixDel || 'None'} / ${abundancePrefixAdd || 'None'}`, ok: true, skipped: false },
                      { label: 'Abundance Suffix (Remove / Add)', detail: `${abundanceSuffixDel || 'None'} / ${abundanceSuffixAdd || 'None'}`, ok: true, skipped: false },
                    ] : []),
                    { label: 'Visibility', detail: isPublic ? 'Public' : 'Private', ok: true, skipped: false },
                  ].map(check => (
                    <div key={check.label} className="flex items-start gap-3 p-3 bg-slate-900/40 rounded-xl">
                      {check.skipped
                        ? <MinusCircle size={15} className="text-slate-600 mt-0.5 shrink-0" />
                        : check.ok
                          ? <CheckCircle size={15} className="text-emerald-400 mt-0.5 shrink-0" />
                          : <AlertCircle size={15} className="text-rose-400 mt-0.5 shrink-0" />}
                      <div>
                        <p className={cn('text-xs font-semibold', check.skipped ? 'text-slate-600' : 'text-slate-300')}>{check.label}</p>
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
        abundanceJoinCol={abundanceJoinCol}
        metadataJoinCol={metadataJoinCol}
        abundancePrefixAdd={abundancePrefixAdd}
        abundancePrefixDel={abundancePrefixDel}
        abundanceSuffixAdd={abundanceSuffixAdd}
        abundanceSuffixDel={abundanceSuffixDel}
        isTransposed={isTransposed}
        isMetadataTransposed={isMetadataTransposed}
        onChangeAbundanceTransposed={setIsTransposed}
        onChangeMetadataTransposed={setIsMetadataTransposed}
        showCombinedTab={currentStep === 3}
      />
    </PageLayout>
  );
}
