import { BrainCircuit, Sliders, BookOpen, Target, ChevronRight, Info, Sparkles } from 'lucide-react';
import { Card } from '../ui/Card';
import { Slider } from '../ui/Slider';
import { Toggle } from '../ui/Toggle';
import { Badge } from '../ui/Badge';
import { cn } from '../../utils/cn';
import { MODEL_CATEGORIES, type ModelCategoryConfig, type ModelOption } from './modelConfig';
import { colorMap, type ColorEntry } from '../../types';
import { SearchableColumnSelect } from './SearchableColumnSelect';
import type { DatasetColumn } from '../../services/api';

interface Props {
  selectedCategoryId: ModelCategoryConfig['id'];
  setSelectedCategoryId: (id: ModelCategoryConfig['id']) => void;
  paramValues: Record<string, number | string | boolean>;
  setParam: (key: string, value: number | string | boolean) => void;
  columns: DatasetColumn[];
  columnsLoading?: boolean;
  targetColumn: string;
  setTargetColumn: (value: string) => void;
}

const sliderColorMap: Record<string, 'cyan' | 'blue' | 'violet' | 'emerald'> = {
  cyan: 'cyan',
  blue: 'blue',
  violet: 'violet',
  emerald: 'emerald',
};

export function ModelCategoryPicker({
  selectedCategoryId,
  setSelectedCategoryId,
  paramValues,
  setParam,
  columns,
  columnsLoading,
  targetColumn,
  setTargetColumn,
}: Props) {
  const activeCategory = MODEL_CATEGORIES.find(m => m.id === selectedCategoryId) ?? MODEL_CATEGORIES[0];
  const mc = colorMap[activeCategory.color];
  const targetColumns = columns.filter(c => c.category === 'metadata' || c.type === 'string');

  // Find the currently selected model option
  const selectKey = {
    supervised: 'supervised_model',
    unsupervised: 'unsupervised_model',
    statistical: 'statistical_method',
    self_supervised: 'ssl_model',
  }[selectedCategoryId];

  const selectedModelKey = selectKey ? String(paramValues[selectKey] ?? activeCategory.models[0].backendKey) : activeCategory.models[0].backendKey;
  const activeModel = activeCategory.models.find(m => m.backendKey === selectedModelKey) ?? activeCategory.models[0];

  // Filter params by showForModels
  const modelSelectParam = activeCategory.params.find(param => param.key === selectKey);
  const visibleParams = activeCategory.params.filter(param => {
    if (param.key === selectKey) return false;
    if (!param.showForModels) return true;
    return param.showForModels.includes(selectedModelKey);
  });

  return (
    <div>
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Model Category</h3>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {MODEL_CATEGORIES.map(cat => {
          const c = colorMap[cat.color];
          const isSelected = selectedCategoryId === cat.id;
          return (
            <button key={cat.id} onClick={() => setSelectedCategoryId(cat.id)}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all duration-200 hover:scale-[1.01] cursor-pointer',
                isSelected ? `${c.border} ${c.bg} ring-1 ring-inset ring-white/5` : 'border-[#1e2d45] bg-[#111827]/80 hover:border-slate-700'
              )}>
              <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center mb-3', isSelected ? c.bg : 'bg-slate-900')}>
                <BrainCircuit size={18} className={isSelected ? c.text : 'text-slate-600'} />
              </div>
              <p className={cn('text-sm font-semibold mb-1', isSelected ? 'text-slate-100' : 'text-slate-500')}>{cat.label}</p>
              <p className="text-[10px] text-slate-500 leading-relaxed line-clamp-2">{cat.description}</p>
              <div className="flex flex-wrap gap-1 mt-3">
                {cat.models.slice(0, 3).map(m => (
                  <Badge key={m.backendKey} variant={c.badge} className="text-[9px]">{m.label}</Badge>
                ))}
                {cat.models.length > 3 && <Badge variant="muted" className="text-[9px]">+{cat.models.length - 3}</Badge>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Category description */}
      <div className={cn('mt-3 rounded-xl border p-3', mc.border, mc.bg)}>
        <p className={cn('text-[11px] leading-relaxed', mc.text)}>
          <span className="font-semibold">{activeCategory.label}: </span>
          {activeCategory.longDescription}
        </p>
      </div>

      {/* ── Unified Parameters + Model Explanation Card ── */}
      <div className="mt-5 space-y-4">
        {/* Model Selection (Above explanation) */}
        {modelSelectParam && modelSelectParam.options && (
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-widest pl-1">Select Architecture</label>
            <div className="flex flex-wrap gap-2">
              {modelSelectParam.options.map(opt => {
                const isActive = paramValues[modelSelectParam.key] === opt.backendKey;
                return (
                  <button
                    key={opt.backendKey}
                    onClick={() => setParam(modelSelectParam.key, opt.backendKey)}
                    className={cn(
                      'px-4 py-2 rounded-xl border text-xs font-medium transition-all',
                      isActive 
                        ? `${mc.bg} ${mc.text} border-transparent shadow-lg shadow-${activeCategory.color}-500/20 ring-1 ring-inset ring-white/10` 
                        : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-700 hover:text-slate-200 hover:bg-slate-800'
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <Card className={cn('overflow-hidden transition-all duration-300', mc.border, 'shadow-[0_0_30px_rgba(0,0,0,0.15)]')}>

          {/* ── Model Overview Header (inside card) ── */}
          <div className={cn('relative px-6 py-6 bg-gradient-to-br to-transparent', {
            'from-cyan-500/10': activeCategory.color === 'cyan',
            'from-blue-500/10': activeCategory.color === 'blue',
            'from-violet-500/10': activeCategory.color === 'violet',
            'from-emerald-500/10': activeCategory.color === 'emerald',
          })}>
            {/* Accent line */}
            <div className={cn('absolute top-0 left-0 right-0 h-[1px]', mc.bg.replace('/10', '/30'))} />
            <div className={cn('absolute top-0 left-0 bottom-0 w-[2px]', mc.bg.replace('/10', '/50'))} />

            <div className="flex items-start gap-4 mb-4">
              <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-lg', mc.bg)}>
                <BrainCircuit size={24} className={mc.text} />
              </div>
              <div className="flex-1 min-w-0 pt-1">
                <div className="flex items-center gap-3 flex-wrap mb-1">
                  <h4 className="text-lg font-bold text-slate-100">{activeModel.label}</h4>
                  <Badge variant={mc.badge} className="text-[10px] uppercase tracking-wider">{activeCategory.label}</Badge>
                </div>
                <p className="text-sm text-slate-400 leading-relaxed max-w-3xl">{activeModel.description}</p>
              </div>
            </div>

            {/* Two-column info grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              {/* How it works */}
              <div className="rounded-xl border border-slate-800/60 bg-slate-900/40 backdrop-blur-sm p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className={cn('p-1.5 rounded-lg', mc.bg)}>
                    <BookOpen size={12} className={mc.text} />
                  </div>
                  <span className={cn('text-[10px] font-bold uppercase tracking-widest', mc.text)}>How it works</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeModel.longDescription}</p>
              </div>

              {/* When to use */}
              <div className="rounded-xl border border-amber-900/30 bg-amber-900/10 backdrop-blur-sm p-4">
                <div className="flex items-center gap-2 mb-2">
                  <div className="p-1.5 rounded-lg bg-amber-500/10">
                    <Target size={12} className="text-amber-400" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">When to use</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{activeModel.whenToUse}</p>
              </div>
            </div>

            {/* Output metrics + papers */}
            <div className="flex items-center gap-2 flex-wrap">
              {activeModel.outputMetrics.length > 0 && (
                <>
                  <Sparkles size={12} className={mc.text} />
                  {activeModel.outputMetrics.slice(0, 5).map(m => (
                    <span key={m} className={cn('text-[10px] font-medium px-2 py-1 rounded-md border', mc.border, mc.bg, mc.text)}>
                      {m}
                    </span>
                  ))}
                  {activeModel.outputMetrics.length > 5 && (
                    <span className="text-[10px] text-slate-500">+{activeModel.outputMetrics.length - 5} more</span>
                  )}
                </>
              )}
              {activeModel.papers && (
                <span className="text-[10px] text-slate-500 italic ml-auto flex items-center gap-1">
                  <BookOpen size={10} />
                  {activeModel.papers}
                </span>
              )}
            </div>
          </div>

          {/* ── Separator + Parameters Section ── */}
          <div className="bg-[#0b1120]">
            <div className="flex items-center gap-3 px-6 py-4 border-t border-b border-slate-800/80 bg-slate-900/20">
              <div className={cn('p-1.5 rounded-lg', mc.bg)}>
                <Sliders size={14} className={mc.text} />
              </div>
              <h3 className="text-sm font-bold text-slate-200">Hyperparameters</h3>
              <Badge variant="muted" className="text-[10px]">
                {visibleParams.length} available
              </Badge>
            </div>

            <div className="p-6">
              {/* Target column for supervised */}
              {activeCategory.id === 'supervised' && (
                <div className="mb-6 rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60">
                  <label className="text-xs font-bold text-slate-300 uppercase tracking-widest mb-3 block">Target Column</label>
                  <SearchableColumnSelect
                    value={targetColumn}
                    onChange={setTargetColumn}
                    columns={targetColumns}
                    isLoading={columnsLoading}
                    placeholder="Choose label column..."
                  />
                  <p className="mt-3 text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5">
                    <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400" />
                    Pick the metadata label to predict, for example IR_IS_classification.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 lg:gap-5">
                {/* Parameter controls */}
                {visibleParams.map(param => {
                  if (param.type === 'select' && param.options) {
                    return (
                      <div key={param.key} className="rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60 flex flex-col justify-between group relative overflow-hidden">
                        <div className={cn('absolute left-0 top-0 bottom-0 w-1 opacity-0 group-hover:opacity-100 transition-opacity', mc.bg.replace('/10', '/50'))} />
                        <label className="text-xs font-bold text-slate-300 uppercase tracking-widest mb-3 block pl-1">{param.label}</label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3 pl-1">
                          {param.options.map(opt => {
                            const isActive = paramValues[param.key] === opt.backendKey;
                            return (
                              <button key={opt.backendKey} onClick={() => setParam(param.key, opt.backendKey)}
                                className={cn(
                                  'text-left px-3.5 py-3 rounded-xl border text-[11px] transition-all cursor-pointer flex items-center justify-between',
                                  isActive 
                                    ? `${mc.border} ${mc.bg} ${mc.text} font-bold shadow-sm ring-1 ring-inset ring-white/5` 
                                    : 'border-slate-800/80 bg-slate-950/50 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                )}>
                                <span>{opt.label}</span>
                                {isActive && <ChevronRight size={12} className={mc.text} />}
                              </button>
                            );
                          })}
                        </div>
                        {param.description && (
                          <p className="text-[11px] text-slate-500 leading-relaxed flex items-start gap-1.5 mt-auto pl-1">
                            <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                            {param.description}
                          </p>
                        )}
                      </div>
                    );
                  }
                  if (param.type === 'segmented' && param.options) {
                    return (
                      <div key={param.key} className="rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60 flex flex-col justify-center group relative overflow-hidden">
                        <div className={cn('absolute left-0 top-0 bottom-0 w-1 opacity-0 group-hover:opacity-100 transition-opacity', mc.bg.replace('/10', '/50'))} />
                        <label className="text-xs font-bold text-slate-300 uppercase tracking-widest mb-3 block pl-1">{param.label}</label>
                        <div className="flex bg-slate-950/80 border border-slate-800 rounded-lg p-1 ml-1 overflow-x-auto">
                          {param.options.map(opt => {
                            const isActive = paramValues[param.key] === opt.backendKey;
                            return (
                              <button key={opt.backendKey} onClick={() => setParam(param.key, opt.backendKey)}
                                className={cn(
                                  'flex-1 px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap',
                                  isActive ? 'bg-slate-800 text-slate-100 shadow-sm' : 'text-slate-500 hover:text-slate-300'
                                )}>
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                        {param.description && (
                          <p className="text-[11px] text-slate-500 mt-4 leading-relaxed flex items-start gap-1.5 pl-1">
                            <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                            {param.description}
                          </p>
                        )}
                      </div>
                    );
                  }
                  if (param.type === 'number') {
                    return (
                      <div key={param.key} className="rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60 flex flex-col justify-center group relative overflow-hidden">
                        <div className={cn('absolute left-0 top-0 bottom-0 w-1 opacity-0 group-hover:opacity-100 transition-opacity', mc.bg.replace('/10', '/50'))} />
                        <div className="flex items-center justify-between mb-2 pl-1">
                          <label className="text-xs font-bold text-slate-300 uppercase tracking-widest">{param.label}</label>
                          <input 
                            type="number" 
                            min={param.min} 
                            max={param.max} 
                            step={param.step} 
                            value={paramValues[param.key] as number}
                            onChange={e => setParam(param.key, Number(e.target.value))}
                            className={cn('bg-slate-950/80 border rounded-lg px-3 py-1.5 text-sm font-mono font-medium outline-none transition-colors w-28 text-right focus:border-opacity-100 border-slate-800', mc.text)}
                          />
                        </div>
                        {param.description && (
                          <p className="text-[11px] text-slate-500 mt-2 leading-relaxed flex items-start gap-1.5 pl-1">
                            <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                            {param.description}
                          </p>
                        )}
                      </div>
                    );
                  }
                  if (param.type === 'slider') {
                    return (
                      <div key={param.key} className="rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60 flex flex-col justify-center group relative overflow-hidden">
                        {/* Subtle left accent line */}
                        <div className={cn('absolute left-0 top-0 bottom-0 w-1 opacity-0 group-hover:opacity-100 transition-opacity', mc.bg.replace('/10', '/50'))} />
                        
                        <div className="pl-1">
                          <Slider
                            label={param.label}
                            min={param.min!} max={param.max!} step={param.step}
                            value={paramValues[param.key] as number}
                            onChange={v => setParam(param.key, v)}
                            unit={param.unit} color={sliderColorMap[activeCategory.color]}
                          />
                          {param.description && (
                            <p className="text-[11px] text-slate-500 mt-4 leading-relaxed flex items-start gap-1.5">
                              <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                              {param.description}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  }
                  if (param.type === 'toggle') {
                    return (
                      <div key={param.key} className="rounded-2xl border border-slate-800/60 bg-slate-900/30 p-5 shadow-sm transition-all hover:border-slate-700/60 flex flex-col justify-center group relative overflow-hidden">
                         {/* Subtle left accent line */}
                         <div className={cn('absolute left-0 top-0 bottom-0 w-1 opacity-0 group-hover:opacity-100 transition-opacity', mc.bg.replace('/10', '/50'))} />
                         
                        <div className="flex items-center justify-between mb-2 pl-1">
                          <p className="text-xs font-bold text-slate-300 uppercase tracking-widest">{param.label}</p>
                          <Toggle checked={Boolean(paramValues[param.key])} onChange={v => setParam(param.key, v)} color={sliderColorMap[activeCategory.color] as any} />
                        </div>
                        {param.description && (
                          <p className="text-[11px] text-slate-500 mt-2 leading-relaxed flex items-start gap-1.5 pl-1">
                            <Info size={12} className="flex-shrink-0 mt-0.5 text-slate-400 opacity-60 group-hover:opacity-100 transition-opacity" />
                            {param.description}
                          </p>
                        )}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
