import { useState } from 'react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import { Eye, Plus, Sliders, Zap } from 'lucide-react';
import { cn } from '../../utils/cn';
import { PREPROCESSING_STEP_DEFS, colorMap } from '../../types';
import { StepCard } from './StepCard';
import type { PreprocessingStepInstance, DatasetColumn } from '../../services/api';

interface StepStat { n_before: number; n_after: number; extra?: Record<string, unknown>; error?: string }

interface Props {
  steps: PreprocessingStepInstance[];
  setSteps: React.Dispatch<React.SetStateAction<PreprocessingStepInstance[]>>;
  stepStats: Record<string, StepStat>;
  validationErrors: Record<string, string[]>;
  columns: DatasetColumn[];
  columnsLoading?: boolean;
  selectedDatasetId: number | null;
  onOpenPreview: () => void;
}

// ─── Suggestion presets ────────────────────────────────────────────────────────

function makeId() { return Math.random().toString(36).substr(2, 9); }

const PRESET_THEMES: Record<string, { border: string; title: string; tag: string; action: string }> = {
  cyan: {
    border: 'border-cyan-950 bg-cyan-950/10 hover:border-cyan-500/40 hover:bg-cyan-950/20',
    title: 'text-cyan-400 group-hover:text-cyan-300',
    tag: 'bg-cyan-500/10 text-cyan-400',
    action: 'text-cyan-500/80'
  },
  indigo: {
    border: 'border-indigo-950 bg-indigo-950/10 hover:border-indigo-500/40 hover:bg-indigo-950/20',
    title: 'text-indigo-400 group-hover:text-indigo-300',
    tag: 'bg-indigo-500/10 text-indigo-400',
    action: 'text-indigo-500/80'
  },
  emerald: {
    border: 'border-emerald-950 bg-emerald-950/10 hover:border-emerald-500/40 hover:bg-emerald-950/20',
    title: 'text-emerald-400 group-hover:text-emerald-300',
    tag: 'bg-emerald-500/10 text-emerald-400',
    action: 'text-emerald-500/80'
  }
};

const PRESETS = [
  {
    key: 'clr' as const,
    label: 'Multi + CLR', tag: 'Compositional', color: 'cyan',
    desc: 'Applies Multiplicative Zero Replacement followed by a Center Log-Ratio transformation. Recommended for compositional datasets.',
    steps: () => [
      { id: makeId(), type: 'drop_empty_samples', enabled: true, params: {} },
      { id: makeId(), type: 'multiplicative_replacement', enabled: true, params: { delta: 1e-6 } },
      { id: makeId(), type: 'clr_ilr', enabled: true, params: {} },
    ]
  },
  {
    key: 'alr' as const,
    label: 'Multi + ALR', tag: 'Reference-Based', color: 'indigo',
    desc: 'Applies Multiplicative Zero Replacement followed by an Additive Log-Ratio transform. Great for relative abundance tables.',
    steps: () => [
      { id: makeId(), type: 'drop_empty_samples', enabled: true, params: {} },
      { id: makeId(), type: 'multiplicative_replacement', enabled: true, params: { delta: 1e-6 } },
      { id: makeId(), type: 'alr_transform', enabled: true, params: { referenceCol: '' } },
    ]
  },
  {
    key: 'denoise' as const,
    label: 'Denoise + CLR', tag: 'Standard Rigorous', color: 'emerald',
    desc: 'Filters samples by read depth, eliminates low-prevalence taxa, applies Multiplicative Zero Replacement, and runs CLR.',
    steps: () => [
      { id: makeId(), type: 'rarefaction', enabled: true, params: { minReadCount: 10000 } },
      { id: makeId(), type: 'prevalence', enabled: true, params: { prevalenceType: 'percentage', minPrevalencePct: 10, minPrevalenceCount: 5 } },
      { id: makeId(), type: 'drop_empty_samples', enabled: true, params: {} },
      { id: makeId(), type: 'multiplicative_replacement', enabled: true, params: { delta: 1e-6 } },
      { id: makeId(), type: 'clr_ilr', enabled: true, params: {} },
    ]
  },
];

// ─── Add-step dropdown categories ─────────────────────────────────────────────

const ADD_CATEGORIES = [
  { title: 'Basic Filters', types: ['transpose', 'drop_empty_samples', 'drop_empty_features', 'rarefaction', 'prevalence', 'variance_filter', 'custom_filter'] },
  { title: 'Compositional Zero Handling', types: ['multiplicative_replacement', 'zero_inflation'] },
  { title: 'Log Transformations & Scaling', types: ['clr_ilr', 'alr_transform', 'ilr_transform', 'log10_transform'] },
  { title: 'Normalisation & Batch', types: ['relative_abundance', 'batch_correction'] },
];

// ─── PreprocessingPipeline ─────────────────────────────────────────────────────

export function PreprocessingPipeline({ steps, setSteps, stepStats, validationErrors, columns, columnsLoading, selectedDatasetId, onOpenPreview }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragEnabled, setDragEnabled] = useState<string | null>(null);
  const [addStepOpen, setAddStepOpen] = useState(false);
  const [expandedCodeIds, setExpandedCodeIds] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState('');
  const [confirmDesc, setConfirmDesc] = useState('');
  const [confirmAction, setConfirmAction] = useState<(() => void | Promise<void>) | null>(null);
  const [confirmDanger, setConfirmDanger] = useState(false);
  const [confirmLabel, setConfirmLabel] = useState('Confirm');

  const showConfirm = (title: string, desc: string, action: () => void | Promise<void>, danger = false, label = 'Confirm') => {
    setConfirmTitle(title);
    setConfirmDesc(desc);
    setConfirmAction(() => action);
    setConfirmDanger(danger);
    setConfirmLabel(label);
    setConfirmOpen(true);
  };

  // Step manipulation helpers
  const addStep = (type: string) => {
    const def = PREPROCESSING_STEP_DEFS.find(d => d.type === type);
    if (!def) return;
    const s: PreprocessingStepInstance = { id: makeId(), type: def.type, enabled: true, params: { ...def.defaultParams } };
    setSteps(prev => [...prev, s]);
    setExpandedId(s.id);
  };

  const updateParam = (stepId: string, key: string, val: unknown) =>
    setSteps(prev => prev.map(s => s.id === stepId ? { ...s, params: { ...s.params, [key]: val } } : s));

  const deleteStep = (stepId: string) => {
    setSteps(prev => prev.filter(s => s.id !== stepId));
    setSelectedIds(prev => { const n = new Set(prev); n.delete(stepId); return n; });
  };

  const autoAddBefore = (refId: string, type: string, params: Record<string, unknown>) => {
    setSteps(prev => {
      const idx = prev.findIndex(s => s.id === refId);
      if (idx === -1) return prev;
      const next = [...prev];
      next.splice(idx, 0, { id: makeId(), type, enabled: true, params });
      return next;
    });
  };

  const toggleCodeView = (id: string) =>
    setExpandedCodeIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const handleSelectAll = (checked: boolean) =>
    setSelectedIds(checked ? new Set(steps.map(s => s.id)) : new Set());

  const handleDeleteSelected = () => {
    if (selectedIds.size === 0) return;
    showConfirm(
      `Delete ${selectedIds.size} step(s)?`,
      'Permanently delete the selected steps. This action cannot be undone.',
      () => { setSteps(prev => prev.filter(s => !selectedIds.has(s.id))); setSelectedIds(new Set()); },
      true,
      'Delete'
    );
  };

  const handleToggleEnabledSelected = () =>
    setSteps(prev => prev.map(s => selectedIds.has(s.id) ? { ...s, enabled: !s.enabled } : s));

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, idx: number) => { setDraggedIdx(idx); e.dataTransfer.effectAllowed = 'move'; };
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === idx) return;
    setSteps(prev => {
      const r = [...prev]; const [rm] = r.splice(draggedIdx, 1); r.splice(idx, 0, rm); return r;
    });
    setDraggedIdx(idx);
  };

  return (
    <div>
      {/* Suggestion presets */}
      <div className="mb-4 bg-slate-900/40 rounded-2xl border border-slate-800/80 p-4">
        <p className="text-xs font-bold text-slate-200 flex items-center gap-1.5 uppercase tracking-wider">
          <Zap size={14} className="text-amber-400" /> Recommended Preprocessing Presets
        </p>
        <p className="text-[11px] text-slate-500 mt-0.5">Choose a preset to instantly initialize your pipeline. You can still customize steps afterwards.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mt-4">
          {PRESETS.map(preset => {
            const stepList = preset.steps();
            const theme = PRESET_THEMES[preset.color] || PRESET_THEMES.cyan;
            return (
              <button key={preset.key} type="button"
                onClick={() => { setSteps(stepList); if (stepList.length > 0) setExpandedId(stepList[0].id); }}
                className={cn(
                  'text-left p-3.5 rounded-xl border transition-all duration-300 cursor-pointer flex flex-col justify-between h-full group',
                  theme.border
                )}>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className={cn('text-xs font-semibold', theme.title)}>{preset.label}</span>
                    <span className={cn('text-[9px] px-1.5 py-0.5 rounded font-medium', theme.tag)}>{preset.tag}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 leading-relaxed">{preset.desc}</p>
                </div>
                <div className={cn('text-[9px] font-mono mt-3.5 group-hover:underline', theme.action)}>
                  Load Preset ({stepList.length} steps) &rarr;
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-3 bg-slate-900/20 p-3 rounded-2xl border border-[#1e2d45]">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => handleSelectAll(selectedIds.size !== steps.length)}
            className="w-4 h-4 rounded border flex items-center justify-center transition-all cursor-pointer shrink-0"
            style={{
              borderColor: steps.length > 0 && selectedIds.size === steps.length ? '#06b6d4' : '#334155',
              backgroundColor: steps.length > 0 && selectedIds.size === steps.length ? 'rgba(6,182,212,0.1)' : 'transparent',
            }}>
            {steps.length > 0 && selectedIds.size === steps.length && <div className="w-2 h-2 rounded bg-cyan-400" />}
          </button>
          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Preprocessing Pipeline</span>
          <Badge variant="muted">{steps.filter(s => s.enabled).length} / {steps.length} active</Badge>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 bg-slate-950 px-2 py-1 rounded-xl border border-slate-800 mr-2">
              <span className="text-[10px] text-slate-500 font-semibold">{selectedIds.size} selected:</span>
              <button onClick={handleToggleEnabledSelected} className="text-[10px] text-cyan-400 hover:underline px-1 py-0.5 cursor-pointer">Toggle Enabled</button>
              <span className="text-slate-700 text-[10px]">|</span>
              <button onClick={handleDeleteSelected} className="text-[10px] text-rose-400 hover:underline px-1 py-0.5 cursor-pointer">Delete</button>
            </div>
          )}
          <Button variant="outline" size="sm" icon={<Eye size={13} />}
            onClick={onOpenPreview} disabled={!selectedDatasetId} className="cursor-pointer">
            Preview Table
          </Button>

          {/* Add Step dropdown */}
          <div className="relative">
            <Button variant="primary" size="sm" icon={<Plus size={13} />}
              onClick={() => setAddStepOpen(!addStepOpen)} className="cursor-pointer">
              Add Step
            </Button>
            {addStepOpen && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setAddStepOpen(false)} />
                <div className="absolute right-0 top-full mt-1.5 z-30 bg-slate-950 border border-slate-800 rounded-xl shadow-2xl p-2 w-[380px] max-h-[420px] overflow-y-auto flex flex-col gap-2">
                  <div className="px-2 py-1.5 border-b border-slate-900 flex items-center justify-between">
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Select Preprocessing Step</p>
                    <span className="text-[9px] text-slate-600 font-semibold">Modular Pipeline</span>
                  </div>
                  {ADD_CATEGORIES.map((cat, ci) => (
                    <div key={ci} className="space-y-1">
                      <div className="px-2 py-1 text-[9px] font-bold text-slate-500 uppercase tracking-wider bg-slate-900/30 rounded-lg">{cat.title}</div>
                      <div className="grid grid-cols-1 gap-0.5">
                        {cat.types.map(t => {
                          const def = PREPROCESSING_STEP_DEFS.find(d => d.type === t);
                          if (!def) return null;
                          const Icon = def.icon;
                          const c = colorMap[def.color] || colorMap.cyan;
                          return (
                            <button key={t} type="button"
                              onClick={() => { addStep(def.type); setAddStepOpen(false); }}
                              className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-900 transition-colors text-slate-400 hover:text-slate-200 flex items-start gap-2.5 cursor-pointer">
                              <div className={cn('p-1 rounded-lg shrink-0 mt-0.5', c.bg, c.text)}><Icon size={12} /></div>
                              <div className="flex-1 min-w-0">
                                <span className="font-semibold text-slate-300 text-[11px] block truncate">{def.label}</span>
                                <span className="text-[9.5px] text-slate-500 block truncate mt-0.5">{def.description}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Empty state */}
      {steps.length === 0 && (
        <div className="border border-dashed border-[#1e2d45] bg-[#0b101c]/40 rounded-2xl p-8 text-center flex flex-col items-center justify-center mb-4">
          <Sliders size={24} className="text-slate-600 mb-3" />
          <p className="text-xs font-semibold text-slate-400">No Preprocessing Steps Added</p>
          <p className="text-[10px] text-slate-500 mt-1 max-w-sm">Click "+ Add Step" to build your pipeline, or choose a recommended preset above.</p>
        </div>
      )}

      {/* Step cards */}
      <div className="space-y-2.5">
        {steps.map((step, idx) => {
          const errors = validationErrors[step.id] || [];
          return (
            <StepCard
              key={step.id}
              step={step}
              isExpanded={expandedId === step.id}
              isSelected={selectedIds.has(step.id)}
              isCodeOpen={expandedCodeIds.has(step.id)}
              isDragging={draggedIdx === idx}
              errors={errors}
              stats={stepStats[step.id]}
              columns={columns}
              columnsLoading={columnsLoading}
              onToggleExpand={() => setExpandedId(expandedId === step.id ? null : step.id)}
              onToggleSelect={() => setSelectedIds(prev => { const n = new Set(prev); n.has(step.id) ? n.delete(step.id) : n.add(step.id); return n; })}
              onToggleEnabled={val => setSteps(prev => prev.map(s => s.id === step.id ? { ...s, enabled: val } : s))}
              onDelete={() => {
                showConfirm('Delete step', 'Permanently delete this step? This cannot be undone.', () => deleteStep(step.id), true, 'Delete');
              }}
              onParamChange={(key, val) => updateParam(step.id, key, val)}
              onToggleCode={() => toggleCodeView(step.id)}
              onAutoAddZeroReplacement={() => autoAddBefore(step.id, 'multiplicative_replacement', { delta: 1e-6 })}
              onAutoAddDropEmpty={() => autoAddBefore(step.id, 'drop_empty_samples', {})}
              onDragStart={e => handleDragStart(e, idx)}
              onDragOver={e => handleDragOver(e, idx)}
              onDragEnd={() => { setDraggedIdx(null); }}
              onDragEnter={e => e.preventDefault()}
              dragEnabled={dragEnabled === step.id}
              onMouseEnterHandle={() => setDragEnabled(step.id)}
              onMouseLeaveHandle={() => { if (draggedIdx === null) setDragEnabled(null); }}
            />
          );
        })}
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
    </div>
  );
}
