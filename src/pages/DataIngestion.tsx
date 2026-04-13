import { useState, useCallback } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card, CardBody, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StepIndicator } from '../components/ui/StepIndicator';
import {
  FileText, Table, ChevronRight,
  CheckCircle, AlertCircle, Trash2, Info,
  Calendar, Tag, Hash, ToggleLeft, ArrowRight, CloudUpload,
} from 'lucide-react';
import { cn } from '../utils/cn';

const ingestionSteps = [
  { id: 'upload', label: 'Upload Files' },
  { id: 'mapping', label: 'Map Metadata' },
  { id: 'timepoints', label: 'Time Points' },
  { id: 'validate', label: 'Validate' },
];

type FileItem = {
  name: string;
  size: number;
  type: 'abundance' | 'metadata';
  status: 'ready' | 'error';
  rows?: number;
  cols?: number;
};

const templateFields = [
  { name: 'sample_id', type: 'identifier', required: true },
  { name: 'subject_id', type: 'identifier', required: true },
  { name: 'timepoint', type: 'temporal', required: true },
  { name: 'diagnosis', type: 'categorical', required: false },
  { name: 'age', type: 'numerical', required: false },
  { name: 'bmi', type: 'numerical', required: false },
  { name: 'antibiotics', type: 'categorical', required: false },
  { name: 'collection_site', type: 'categorical', required: false },
];

const mockColumns = ['SampleID', 'PatientID', 'Visit', 'Disease', 'Age', 'BMI', 'Abx_use', 'Site', 'Gender'];

const typeIcon = (type: string) => {
  if (type === 'identifier') return <Hash size={12} className="text-cyan-400" />;
  if (type === 'temporal') return <Calendar size={12} className="text-violet-400" />;
  if (type === 'categorical') return <Tag size={12} className="text-blue-400" />;
  return <Hash size={12} className="text-emerald-400" />;
};

const typeBadge: Record<string, 'cyan' | 'violet' | 'blue' | 'emerald'> = {
  identifier: 'cyan',
  temporal: 'violet',
  categorical: 'blue',
  numerical: 'emerald',
};

function DropZone({ type, label, onDrop }: {
  type: 'abundance' | 'metadata';
  label: string;
  onDrop: (f: FileItem) => void;
}) {
  const [dragging, setDragging] = useState(false);

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(e.type === 'dragover');
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      onDrop({
        name: file.name,
        size: file.size,
        type,
        status: 'ready',
        rows: type === 'abundance' ? 2847 : 312,
        cols: type === 'abundance' ? 314 : 9,
      });
    }
  }, [type, onDrop]);

  const handleClick = () => {
    onDrop({
      name: type === 'abundance' ? 'hmp2_abundance.tsv' : 'hmp2_metadata.csv',
      size: type === 'abundance' ? 4200000 : 48000,
      type,
      status: 'ready',
      rows: type === 'abundance' ? 2847 : 312,
      cols: type === 'abundance' ? 314 : 9,
    });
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
        {(type === 'abundance' ? ['.tsv', '.csv', '.biom'] : ['.csv', '.xlsx', '.tsv']).map(ext => (
          <Badge key={ext} variant="muted" className="text-[10px]">{ext}</Badge>
        ))}
      </div>
    </div>
  );
}

export function DataIngestion() {
  const [currentStep, setCurrentStep] = useState(0);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [mappings, setMappings] = useState<Record<string, string>>({
    sample_id: 'SampleID',
    subject_id: 'PatientID',
    timepoint: '',
    diagnosis: 'Disease',
    age: 'Age',
    bmi: 'BMI',
  });
  const [timepointCol, setTimepointCol] = useState('Visit');
  const [timepointType, setTimepointType] = useState<'ordinal' | 'continuous'>('ordinal');

  const addFile = (f: FileItem) => {
    setFiles(prev => {
      const filtered = prev.filter(p => p.type !== f.type);
      return [...filtered, f];
    });
  };

  const removeFile = (type: string) => setFiles(prev => prev.filter(f => f.type !== type));

  const abundanceFile = files.find(f => f.type === 'abundance');
  const metadataFile = files.find(f => f.type === 'metadata');

  const canProceed = [
    files.length === 2,
    Object.values(mappings).filter(Boolean).length >= 3,
    !!timepointCol,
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
                <Info size={16} className="text-cyan-400 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-slate-500 space-y-1 leading-relaxed">
                  <p><span className="text-slate-400 font-medium">Abundance Table:</span> OTU/ASV/species-level count matrix (taxa × samples). Supported: .tsv, .csv, .biom (QIIME2)</p>
                  <p><span className="text-slate-400 font-medium">Metadata:</span> Sample annotation table with at minimum a sample ID column and one clinical/environmental variable.</p>
                </div>
              </div>
            </Card>

            {files.length === 2 && (
              <div className="flex justify-end">
                <Button variant="primary" onClick={() => setCurrentStep(1)} icon={<ChevronRight size={15} />}>
                  Proceed to Mapping
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Step 1: Mapping */}
        {currentStep === 1 && (
          <Card>
            <CardHeader>
              <div>
                <p className="text-sm font-semibold text-slate-200">Column Mapping</p>
                <p className="text-xs text-slate-500">Match your metadata columns to the Atlas template fields</p>
              </div>
              <Badge variant="blue">9 columns detected</Badge>
            </CardHeader>
            <CardBody>
              <div className="space-y-3">
                {templateFields.map(field => (
                  <div key={field.name} className="grid grid-cols-5 gap-4 items-center py-3 border-b border-slate-900/80 last:border-0">
                    <div className="col-span-2 flex items-center gap-2">
                      {typeIcon(field.type)}
                      <div>
                        <p className="text-sm font-medium text-slate-300 font-mono">{field.name}</p>
                        <Badge variant={typeBadge[field.type]} className="mt-0.5">{field.type}</Badge>
                      </div>
                    </div>
                    <div className="col-span-1 text-center">
                      <ArrowRight size={14} className="text-slate-700 mx-auto" />
                    </div>
                    <div className="col-span-2">
                      <select
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50 transition-colors"
                        value={mappings[field.name] || ''}
                        onChange={e => setMappings(m => ({ ...m, [field.name]: e.target.value }))}
                      >
                        <option value="">-- Select column --</option>
                        {mockColumns.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between mt-4">
                <Button variant="ghost" size="sm" onClick={() => setCurrentStep(0)}>← Back</Button>
                <Button variant="primary" size="sm" onClick={() => setCurrentStep(2)} icon={<ChevronRight size={14} />}>
                  Next: Time Points
                </Button>
              </div>
            </CardBody>
          </Card>
        )}

        {/* Step 2: Time Points */}
        {currentStep === 2 && (
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <div>
                  <p className="text-sm font-semibold text-slate-200">Time Point Configuration</p>
                  <p className="text-xs text-slate-500">Define longitudinal structure of your dataset</p>
                </div>
              </CardHeader>
              <CardBody className="space-y-6">
                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-2 block">Timepoint Column</label>
                  <select
                    className="w-full md:w-80 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-cyan-500/50"
                    value={timepointCol}
                    onChange={e => setTimepointCol(e.target.value)}
                  >
                    <option value="">-- Select column --</option>
                    {mockColumns.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-400 mb-2 block">Timepoint Scale</label>
                  <div className="flex gap-3">
                    {(['ordinal', 'continuous'] as const).map(t => (
                      <button
                        key={t}
                        onClick={() => setTimepointType(t)}
                        className={cn(
                          'flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-medium transition-all',
                          timepointType === t
                            ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-300'
                            : 'border-slate-800 text-slate-500 hover:border-slate-700'
                        )}
                      >
                        <ToggleLeft size={15} />
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-slate-600 mt-2">
                    {timepointType === 'ordinal'
                      ? 'Visit 1, Visit 2 … — order is preserved, distances are not assumed equal.'
                      : 'Numeric days/weeks from baseline — exact temporal distances are used in trajectory modelling.'}
                  </p>
                </div>

                {timepointCol && (
                  <div>
                    <label className="text-xs font-semibold text-slate-400 mb-2 block">Detected Time Points</label>
                    <div className="flex flex-wrap gap-2">
                      {['Baseline', 'Week 2', 'Week 4', 'Week 8', 'Week 12', 'Week 24'].map((tp, i) => (
                        <div key={tp} className={cn(
                          'flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium',
                          i === 0 ? 'border-violet-500/40 bg-violet-500/10 text-violet-300' : 'border-slate-800 text-slate-400'
                        )}>
                          <Calendar size={11} />
                          {tp}
                          {i === 0 && <Badge variant="violet" className="text-[9px] ml-1">reference</Badge>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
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
                    { label: 'Sample ID match', detail: '312 / 312 samples matched across files', ok: true },
                    { label: 'Required fields mapped', detail: 'sample_id, subject_id, timepoint ✓', ok: true },
                    { label: 'No duplicate samples', detail: 'All sample IDs are unique', ok: true },
                    { label: 'Missing values', detail: '4.2% missing in BMI column (acceptable)', ok: true },
                    { label: 'Count data integrity', detail: 'All values ≥ 0, integer format', ok: true },
                    { label: 'Timepoint column', detail: `"${timepointCol || 'Visit'}" · 6 unique timepoints`, ok: true },
                  ].map(check => (
                    <div key={check.label} className="flex items-start gap-3 p-3 bg-slate-900/40 rounded-xl">
                      {check.ok
                        ? <CheckCircle size={15} className="text-emerald-400 mt-0.5 flex-shrink-0" />
                        : <AlertCircle size={15} className="text-rose-400 mt-0.5 flex-shrink-0" />}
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
                { label: 'Timepoints', value: '6', color: 'text-violet-400' },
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
                <Button variant="secondary" size="sm" icon={<CloudUpload size={14} />}>Save Dataset</Button>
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
