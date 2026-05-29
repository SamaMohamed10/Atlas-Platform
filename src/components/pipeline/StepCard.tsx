import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { Slider } from '../ui/Slider';
import { Toggle } from '../ui/Toggle';
import { AlertCircle, ChevronDown, ChevronUp, GripVertical, Plus, Terminal, Trash2 } from 'lucide-react';
import { cn } from '../../utils/cn';
import { PREPROCESSING_STEP_DEFS, colorMap } from '../../types';
import { getPythonCodeSnippet } from './utils';
import { SearchableColumnSelect } from './SearchableColumnSelect';
import type { PreprocessingStepInstance, DatasetColumn } from '../../services/api';

interface StepStat { n_before: number; n_after: number; extra?: Record<string, unknown>; error?: string }

interface Props {
  step: PreprocessingStepInstance;
  isExpanded: boolean;
  isSelected: boolean;
  isCodeOpen: boolean;
  isDragging: boolean;
  errors: string[];
  stats: StepStat | undefined;
  columns: DatasetColumn[];
  columnsLoading?: boolean;
  onToggleExpand: () => void;
  onToggleSelect: () => void;
  onToggleEnabled: (val: boolean) => void;
  onDelete: () => void;
  onParamChange: (key: string, val: unknown) => void;
  onToggleCode: () => void;
  onAutoAddZeroReplacement: () => void;
  onAutoAddDropEmpty: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  onDragEnter: (e: React.DragEvent) => void;
  dragEnabled: boolean;
  onMouseEnterHandle: () => void;
  onMouseLeaveHandle: () => void;
}

export function StepCard({
  step, isExpanded, isSelected, isCodeOpen, isDragging,
  errors, stats, columns, columnsLoading,
  onToggleExpand, onToggleSelect, onToggleEnabled, onDelete,
  onParamChange, onToggleCode,
  onAutoAddZeroReplacement, onAutoAddDropEmpty,
  onDragStart, onDragOver, onDragEnd, onDragEnter,
  dragEnabled, onMouseEnterHandle, onMouseLeaveHandle
}: Props) {
  const def = PREPROCESSING_STEP_DEFS.find(d => d.type === step.type) ?? PREPROCESSING_STEP_DEFS[0];
  const c = colorMap[def.color];
  const isOn = step.enabled;

  const hasDroppedIds = stats?.extra?.dropped_ids && (stats.extra.dropped_ids as string[]).length > 0;
  const isFilterStep = ['drop_empty_samples', 'drop_empty_features', 'rarefaction', 'custom_filter'].includes(step.type);

  return (
    <Card
      key={step.id}
      id={`step-card-${step.id}`}
      className={cn(
        'overflow-visible transition-all',
        errors.length > 0 ? 'border-rose-500/50 bg-rose-500/5 shadow-[0_0_12px_rgba(239,68,68,0.1)]'
          : (isOn ? c.border : 'border-slate-800/50 opacity-80'),
        isDragging ? 'border-dashed border-cyan-500 bg-cyan-500/5' : ''
      )}
      draggable={dragEnabled}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnter={onDragEnter}
      onDragEnd={onDragEnd}
    >
      {/* Header row */}
      <div onClick={onToggleExpand} className="flex items-center gap-3 px-4 py-3.5 cursor-pointer hover:bg-slate-900/10 transition-colors rounded-t-2xl">
        <div className="flex items-center gap-2.5 shrink-0" onClick={e => e.stopPropagation()}>
          <div
            onMouseEnter={onMouseEnterHandle}
            onMouseLeave={onMouseLeaveHandle}
            onMouseDown={onMouseEnterHandle}
            onMouseUp={onMouseLeaveHandle}
            onClick={e => e.stopPropagation()}
            className="cursor-grab p-1 text-slate-500 hover:text-slate-300 active:cursor-grabbing shrink-0"
            title="Drag to reorder"
          >
            <GripVertical size={14} />
          </div>
          <button
            type="button"
            onClick={e => { e.stopPropagation(); onToggleSelect(); }}
            className="w-4 h-4 rounded border flex items-center justify-center transition-all cursor-pointer shrink-0"
            style={{
              borderColor: isSelected ? '#06b6d4' : '#334155',
              backgroundColor: isSelected ? 'rgba(6,182,212,0.1)' : 'transparent',
              boxShadow: isSelected ? '0 0 8px rgba(6,182,212,0.25)' : 'none'
            }}
          >
            {isSelected && <div className="w-2 h-2 rounded bg-cyan-400" />}
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className={cn('text-sm font-semibold', isOn ? 'text-slate-200' : 'text-slate-600')}>{def.label}</p>
            {step.type === 'rarefaction' && (
              <Badge variant="amber" className="text-[9px] px-1 py-0 border-amber-500/20 bg-amber-500/5">In Review</Badge>
            )}
            {errors.length > 0 && (
              <span className="text-[10px] text-rose-200 font-bold flex items-center gap-1 bg-rose-500/20 border border-rose-500/40 rounded-full px-2 py-0.5 animate-pulse shadow-sm">
                <AlertCircle size={11} className="text-rose-400" />
                <span>{errors.length} {errors.length > 1 ? 'Errors' : 'Error'}</span>
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 truncate">{def.description}</p>

          {/* Stats badge */}
          {stats && isOn && (stats.n_before !== stats.n_after || hasDroppedIds || isFilterStep) && (
            <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-400 font-medium">
              <span className="bg-slate-900 border border-[#1e2d45] rounded-md px-1.5 py-0.5">
                Samples: <strong className="text-slate-200">{stats.n_before}</strong>
                {stats.n_before !== stats.n_after && <> &rarr; <strong className="text-slate-200">{stats.n_after}</strong></>}
              </span>
              {step.type === 'drop_empty_samples' && (
                <span className={cn('rounded-md px-1.5 py-0.5 border font-semibold',
                  hasDroppedIds ? 'bg-rose-950/20 border-rose-900/30 text-rose-350' : 'bg-emerald-950/20 border-emerald-900/30 text-emerald-400'
                )}>
                  {hasDroppedIds ? `Will drop ${(stats.extra!.dropped_ids as string[]).length} empty sample(s)` : 'No empty samples'}
                </span>
              )}
              {step.type === 'drop_empty_features' && stats.extra?.dropped_feature_count !== undefined && (
                <span className={cn('rounded-md px-1.5 py-0.5 border font-semibold',
                  (stats.extra.dropped_feature_count as number) > 0 ? 'bg-rose-950/20 border-rose-900/30 text-rose-350' : 'bg-emerald-950/20 border-emerald-900/30 text-emerald-400'
                )}>
                  {(stats.extra.dropped_feature_count as number) > 0
                    ? `Drops ${stats.extra.dropped_feature_count} zero feature(s)`
                    : 'No empty features'}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0" onClick={e => e.stopPropagation()}>
          <Toggle checked={isOn} onChange={onToggleEnabled} color="cyan" />
          <button onClick={e => { e.stopPropagation(); onToggleExpand(); }} className="text-slate-500 hover:text-slate-300 cursor-pointer">
            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          <button
            onClick={e => { e.stopPropagation(); onDelete(); }}
            className="text-slate-500 hover:text-white hover:bg-rose-500/20 hover:border-rose-500/30 border border-transparent p-2 rounded-full transition-all cursor-pointer shrink-0 flex items-center justify-center w-8 h-8"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Expanded body */}
      {isExpanded && (
        <div className="border-t border-slate-800/60 px-5 py-4 space-y-4 bg-slate-900/30 rounded-b-2xl">
          <p className="text-xs text-slate-500 leading-relaxed">{def.detail}</p>

          {/* Validation errors */}
          {errors.length > 0 && (
            <div className="p-3.5 rounded-xl border border-rose-500/20 bg-rose-500/5 space-y-2">
              <p className="text-xs font-semibold text-rose-450 flex items-center gap-1.5">
                <AlertCircle size={13} /> Configuration Warnings
              </p>
              <ul className="list-disc pl-4 space-y-1">
                {errors.map((err, i) => <li key={i} className="text-[11px] text-rose-400 leading-relaxed">{err}</li>)}
              </ul>
              {errors.some(e => e.includes('Zero Replacement')) && (
                <button type="button" onClick={onAutoAddZeroReplacement}
                  className="text-[11px] font-semibold text-cyan-400 hover:underline flex items-center gap-1 mt-1 cursor-pointer">
                  <Plus size={11} /> Add Multiplicative Replacement before this step
                </button>
              )}
              {errors.some(e => e.includes('Drop Empty Samples')) && (
                <button type="button" onClick={onAutoAddDropEmpty}
                  className="text-[11px] font-semibold text-cyan-400 hover:underline flex items-center gap-1 mt-1 cursor-pointer">
                  <Plus size={11} /> Add Drop Empty Samples before this step
                </button>
              )}
            </div>
          )}

          {/* Step-specific parameters */}
          <StepParams step={step} columns={columns} columnsLoading={columnsLoading} onParamChange={onParamChange} />

          {/* Dropped IDs detail */}
          {step.type === 'drop_empty_samples' && stats && (
            <div className="text-[10px] bg-slate-950 border border-[#1e2d45] rounded-xl p-2.5 font-mono text-slate-400 max-h-24 overflow-y-auto mb-3">
              {hasDroppedIds ? (
                <>
                  <span className="text-[9px] text-rose-400 font-bold uppercase tracking-wider block mb-1">
                    Sample IDs that will be dropped ({(stats.extra!.dropped_ids as string[]).length})
                  </span>
                  {(stats.extra!.dropped_ids as string[]).join(', ')}
                </>
              ) : (
                <span className="text-[9px] text-emerald-400 font-bold uppercase tracking-wider block">
                  No empty samples found in this step.
                </span>
              )}
            </div>
          )}

          {['rarefaction', 'relative_abundance'].includes(step.type) && stats?.extra && (
            <div className={cn(
              "text-[11px] border rounded-xl p-3 mb-3 flex flex-col gap-1.5",
              (stats.extra.dataType as string) === 'Relative Abundance'
                ? "bg-rose-500/10 border-rose-500/20 text-rose-350"
                : "bg-emerald-500/5 border-emerald-500/20 text-emerald-400"
            )}>
              <div className="flex items-center gap-1.5 font-semibold">
                <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", 
                  (stats.extra.dataType as string) === 'Relative Abundance' ? "bg-rose-450" : "bg-emerald-400"
                )} />
                <span>Sequencing Depth Profile: {stats.extra.dataType as string}</span>
              </div>
              <div className="text-[10px] text-slate-400 grid grid-cols-2 gap-2 mt-0.5">
                <div>
                  <span className="text-slate-500 block uppercase text-[9px] tracking-wider font-semibold">Mean Depth</span>
                  {stats.extra.meanReadsPerSample !== undefined ? Math.round(Number(stats.extra.meanReadsPerSample)).toLocaleString() : 'N/A'} reads
                </div>
                <div>
                  <span className="text-slate-500 block uppercase text-[9px] tracking-wider font-semibold">Min Depth</span>
                  {stats.extra.minReadsPerSample !== undefined ? Math.round(Number(stats.extra.minReadsPerSample)).toLocaleString() : 'N/A'} reads
                </div>
              </div>
            </div>
          )}

          {/* Python code toggle */}
          <div className="border-t border-slate-800/40 pt-3.5">
            <button type="button" onClick={onToggleCode}
              className="text-[10px] text-slate-500 hover:text-slate-300 flex items-center gap-1.5 font-semibold cursor-pointer border border-slate-800 rounded-lg px-2.5 py-1 bg-slate-950/20 hover:bg-slate-900/40 transition-all">
              <Terminal size={11} />
              {isCodeOpen ? 'Hide Python Code' : 'Show Python Code'}
            </button>
            {isCodeOpen && (
              <div className="mt-2.5 rounded-xl bg-slate-950 border border-slate-900 p-3 font-mono text-[10px] text-cyan-400 overflow-x-auto leading-relaxed shadow-inner">
                <div className="flex items-center justify-between border-b border-slate-900 pb-1 mb-2">
                  <span className="text-[9px] text-slate-600 font-bold uppercase tracking-wider">Python Source (Backend)</span>
                  <span className="text-[9px] text-slate-600">numpy / pandas</span>
                </div>
                <pre className="whitespace-pre-wrap">{getPythonCodeSnippet(step.type, step.params)}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

// ─── Step-specific parameter controls ─────────────────────────────────────────

function StepParams({ step, columns, columnsLoading, onParamChange }: {
  step: PreprocessingStepInstance;
  columns: DatasetColumn[];
  columnsLoading?: boolean;
  onParamChange: (key: string, val: unknown) => void;
}) {
  const p = step.params;
  const set = (key: string, val: unknown) => onParamChange(key, val);

  if (step.type === 'rarefaction') return (
    <div className="space-y-3">
      <Slider label="Minimum Read Count" min={1000} max={50000} step={1000}
        value={p.minReadCount ?? 10000} onChange={v => set('minReadCount', v)} color="cyan" />
      <div className="space-y-1">
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Read Count Column (Optional)</span>
        <SearchableColumnSelect value={p.readCountCol || ''} columns={columns} isLoading={columnsLoading}
          onChange={v => set('readCountCol', v)} placeholder="Dynamic sum of features (Default)" />
      </div>
    </div>
  );

  if (step.type === 'prevalence') return (
    <div className="space-y-3.5">
      <div>
        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block">Prevalence Type</span>
        <div className="flex gap-2">
          {['percentage', 'count'].map(t => (
            <button key={t} type="button" onClick={() => set('prevalenceType', t)}
              className={cn('px-3 py-1.5 rounded-lg border text-xs font-semibold capitalize transition-all cursor-pointer',
                p.prevalenceType === t ? 'border-cyan-500/30 bg-cyan-500/10 text-cyan-400' : 'border-slate-800 text-slate-500 hover:border-slate-700'
              )}>{t}</button>
          ))}
        </div>
      </div>
      {p.prevalenceType === 'percentage'
        ? <Slider label="Minimum Prevalence (%)" min={1} max={100} step={5} value={p.minPrevalencePct ?? 10} onChange={v => set('minPrevalencePct', v)} unit="%" color="blue" />
        : <Slider label="Minimum Sample Count" min={1} max={50} step={1} value={p.minPrevalenceCount ?? 5} onChange={v => set('minPrevalenceCount', v)} unit=" samples" color="blue" />
      }
    </div>
  );

  if (step.type === 'zero_inflation') return (
    <div>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block">Epsilon Value (ε)</span>
      <div className="grid grid-cols-5 gap-2">
        {[1e-6, 1e-5, 1e-4, 1e-3, 1e-2].map(val => (
          <button key={val} type="button" onClick={() => set('epsilon', val)}
            className={cn('px-2 py-1.5 rounded-lg border text-[11px] font-mono transition-all cursor-pointer',
              p.epsilon === val ? 'border-blue-500/30 bg-blue-500/10 text-blue-450' : 'border-slate-800 text-slate-500 hover:border-slate-700'
            )}>{val.toExponential()}</button>
        ))}
      </div>
    </div>
  );

  if (step.type === 'multiplicative_replacement') return (
    <div>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block">Delta Value (δ)</span>
      <div className="grid grid-cols-5 gap-2">
        {[1e-6, 1e-5, 1e-4, 1e-3, 1e-2].map(val => (
          <button key={val} type="button" onClick={() => set('delta', val)}
            className={cn('px-2 py-1.5 rounded-lg border text-[11px] font-mono transition-all cursor-pointer',
              p.delta === val ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-400' : 'border-slate-800 text-slate-500 hover:border-slate-700'
            )}>{val.toExponential()}</button>
        ))}
      </div>
    </div>
  );

  if (step.type === 'alr_transform') return (
    <div className="space-y-1">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Reference Column</span>
      <SearchableColumnSelect value={p.referenceCol || ''} columns={columns} isLoading={columnsLoading}
        onChange={v => set('referenceCol', v)} placeholder="Select reference column..." />
    </div>
  );

  if (step.type === 'batch_correction') return (
    <div className="space-y-1">
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Batch Column (Metadata)</span>
      <SearchableColumnSelect value={p.batchCol || ''} columns={columns.filter(c => c.category === 'metadata')} isLoading={columnsLoading}
        onChange={v => set('batchCol', v)} placeholder="Select batch column..." />
    </div>
  );

  if (step.type === 'variance_filter') return (
    <div>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block">Minimum Variance Threshold</span>
      <input type="number" step="0.0001" min="0" value={p.minVariance ?? 0.0001}
        onChange={e => set('minVariance', parseFloat(e.target.value) || 0)}
        className="w-full max-w-xs bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50" />
    </div>
  );

  if (step.type === 'log10_transform') return (
    <div>
      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block">Pseudo-count</span>
      <input type="number" step="0.1" min="0" value={p.pseudo_count ?? 1.0}
        onChange={e => set('pseudo_count', parseFloat(e.target.value) || 0)}
        className="w-full max-w-xs bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50" />
    </div>
  );

  if (step.type === 'custom_filter') {
    const colInfo = columns.find(c => c.name === p.column);
    const isNumeric = colInfo?.type === 'numeric';
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 items-end">
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Column</span>
          <SearchableColumnSelect value={p.column || ''} columns={columns} isLoading={columnsLoading}
            onChange={v => set('column', v)} placeholder="Select column..." />
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Operator</span>
          <select value={p.operator || '=='} onChange={e => set('operator', e.target.value)}
            className="w-full bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50 cursor-pointer">
            <option value="==">== (Equals)</option>
            <option value="!=">!= (Not Equals)</option>
            {isNumeric ? (
              <>
                <option value="<">&lt; (Less Than)</option>
                <option value=">">&gt; (Greater Than)</option>
                <option value="<=">&lt;= (Less Than or Equal)</option>
                <option value=">=">&gt;= (Greater Than or Equal)</option>
              </>
            ) : (
              <option value="contains">contains</option>
            )}
          </select>
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider block">Value</span>
          <input type="text" value={p.value || ''} onChange={e => set('value', e.target.value)}
            placeholder="Filter value..."
            className="w-full bg-slate-900 border border-[#1e2d45] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/50" />
        </div>
      </div>
    );
  }

  return null;
}
