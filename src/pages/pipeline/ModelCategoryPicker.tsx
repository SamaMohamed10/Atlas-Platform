import { BrainCircuit, Sliders } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Slider } from '../../components/ui/Slider';
import { Toggle } from '../../components/ui/Toggle';
import { Badge } from '../../components/ui/Badge';
import { cn } from '../../utils/cn';
import { MODEL_CATEGORIES, type ModelCategoryConfig } from './modelConfig';
import { colorMap } from './types';

interface Props {
  selectedCategoryId: ModelCategoryConfig['id'];
  setSelectedCategoryId: (id: ModelCategoryConfig['id']) => void;
  paramValues: Record<string, number | string | boolean>;
  setParam: (key: string, value: number | string | boolean) => void;
}

export function ModelCategoryPicker({ selectedCategoryId, setSelectedCategoryId, paramValues, setParam }: Props) {
  const activeCategory = MODEL_CATEGORIES.find(m => m.id === selectedCategoryId) ?? MODEL_CATEGORIES[0];
  const mc = colorMap[activeCategory.color];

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

      <Card className="mt-4">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-[#1e2d45]">
          <Sliders size={15} className="text-slate-500" />
          <p className="text-sm font-semibold text-slate-200">Configure — {activeCategory.label}</p>
        </div>
        <div className="p-5 space-y-5">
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
                            'text-left px-4 py-3 rounded-xl border text-sm transition-all cursor-pointer',
                            isActive ? `${mc.border} ${mc.bg} ${mc.text} font-semibold` : 'border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-400'
                          )}>
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }
            if (param.type === 'slider') {
              return (
                <Slider key={param.key} label={param.label}
                  min={param.min!} max={param.max!} step={param.step}
                  value={paramValues[param.key] as number}
                  onChange={v => setParam(param.key, v)}
                  unit={param.unit} color="cyan" />
              );
            }
            if (param.type === 'toggle') {
              return (
                <div key={param.key} className="flex items-center justify-between">
                  <p className="text-sm text-slate-400">{param.label}</p>
                  <Toggle checked={Boolean(paramValues[param.key])} onChange={v => setParam(param.key, v)} color="cyan" />
                </div>
              );
            }
            return null;
          })}
        </div>
      </Card>
    </div>
  );
}
