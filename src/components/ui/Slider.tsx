import { cn } from '../../utils/cn';

type Props = {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
  label?: string;
  unit?: string;
  color?: 'cyan' | 'blue' | 'violet';
};

const colorMap = {
  cyan: 'accent-cyan-400',
  blue: 'accent-blue-400',
  violet: 'accent-violet-400',
};

export function Slider({ min, max, step = 1, value, onChange, label, unit, color = 'cyan' }: Props) {
  return (
    <div>
      {label && (
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-slate-400">{label}</span>
          <span className={cn('text-sm font-mono font-medium', {
            'text-cyan-400': color === 'cyan',
            'text-blue-400': color === 'blue',
            'text-violet-400': color === 'violet',
          })}>
            {value.toLocaleString()}{unit}
          </span>
        </div>
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className={cn('w-full h-1.5 rounded-full bg-slate-700 cursor-pointer appearance-none', colorMap[color])}
      />
      <div className="flex justify-between mt-1">
        <span className="text-xs text-slate-600">{min.toLocaleString()}{unit}</span>
        <span className="text-xs text-slate-600">{max.toLocaleString()}{unit}</span>
      </div>
    </div>
  );
}
