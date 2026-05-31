import { BrainCircuit, Sliders, BookOpen, Target, ChevronRight } from 'lucide-react';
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

function ModelExplanationCard({ model, c }: { model: ModelOption; c: ColorEntry }) {
  return (
    <div className={cn(
      'rounded-2xl border p-4 transition-all duration-300 animate-fadeIn',
      'bg-gradient-to-br from-slate-900/60 to-slate-950/60',
      c.border,
    )}>
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className={cn('text-sm font-bold mb-0.5', c.text)}>{model.label}</p>
          <p className="text-[11px] text-slate-400 leading-relaxed">{model.description}</p>
        </div>
        {model.papers && (
          <div className={cn('flex-shrink-0 ml-3 text-[9px] font-semibold px-2 py-1 rounded-lg border', c.border, c.bg, c.text)}>
            📄 Ref
          </div>
        )}
      </div>

      {/* Long description */}
      <div className={cn('rounded-xl border p-3 mb-3', c.border, c.bg)}>
        <div className="flex items-center gap-1.5 mb-1.5">
          <BookOpen size={11} className={c.text} />
          <p className={cn('text-[10px] font-semibold uppercase tracking-wider', c.text)}>How it works</p>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">{model.longDescription}</p>
      </div>

      {/* When to use */}
      <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 mb-3">
        <div className="flex items-center gap-1.5 mb-1.5">
          <Target size={11} className="text-amber-400" />
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">When to use</p>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">{model.whenToUse}</p>
      </div>

      {/* Output metrics */}
      {model.outputMetrics.length > 0 && (
        <div>
          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Output Metrics</p>
          <div className="flex flex-wrap gap-1.5">
            {model.outputMetrics.map(m => (
              <span key={m} className={cn('text-[10px] px-2 py-0.5 rounded-lg border', c.border, c.bg, c.text)}>
                {m}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Paper reference */}
      {model.papers && (
        <p className="text-[10px] text-slate-600 mt-3 italic border-t border-slate-800 pt-2">{model.papers}</p>
      )}
    </div>
  );
}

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

      <div className="mt-4 grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Left: Parameters */}
        <Card>
          <div className="flex items-center gap-2 px-5 py-4 border-b border-[#1e2d45]">
            <Sliders size={15} className="text-slate-500" />
            <p className="text-sm font-semibold text-slate-200">Configure — {activeCategory.label}</p>
          </div>
          <div className="p-5 space-y-5">
            {activeCategory.id === 'supervised' && (
              <div>
                <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">Target Column</label>
                <SearchableColumnSelect
                  value={targetColumn}
                  onChange={setTargetColumn}
                  columns={targetColumns}
                  isLoading={columnsLoading}
                  placeholder="Choose label column..."
                />
                <p className="mt-2 text-[11px] text-slate-500">
                  Pick the metadata label to predict, for example IR_IS_classification.
                </p>
              </div>
            )}

            {activeCategory.params.map(param => {
              if (param.type === 'select' && param.options) {
                return (
                  <div key={param.key}>
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 block">{param.label}</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {param.options.map(opt => {
                        const isActive = paramValues[param.key] === opt.backendKey;
                        return (
                          <button key={opt.backendKey} onClick={() => setParam(param.key, opt.backendKey)}
                            className={cn(
                              'text-left px-3 py-2.5 rounded-xl border text-xs transition-all cursor-pointer group',
                              isActive ? `${mc.border} ${mc.bg} ${mc.text} font-semibold` : 'border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-400'
                            )}>
                            <div className="flex items-center justify-between">
                              <span>{opt.label}</span>
                              {isActive && <ChevronRight size={12} className={mc.text} />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }
              if (param.type === 'slider') {
                return (
                  <div key={param.key}>
                    <Slider
                      label={param.label}
                      min={param.min!} max={param.max!} step={param.step}
                      value={paramValues[param.key] as number}
                      onChange={v => setParam(param.key, v)}
                      unit={param.unit} color="cyan"
                    />
                    {param.description && (
                      <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">{param.description}</p>
                    )}
                  </div>
                );
              }
              if (param.type === 'toggle') {
                return (
                  <div key={param.key}>
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-slate-400">{param.label}</p>
                      <Toggle checked={Boolean(paramValues[param.key])} onChange={v => setParam(param.key, v)} color="cyan" />
                    </div>
                    {param.description && (
                      <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">{param.description}</p>
                    )}
                  </div>
                );
              }
              return null;
            })}
          </div>
        </Card>

        {/* Right: Model Explanation */}
        <div>
          <ModelExplanationCard model={activeModel} c={mc} />
        </div>
      </div>
    </div>
  );
}
