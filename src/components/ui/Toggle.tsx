import { cn } from '../../utils/cn';

type Props = {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  color?: 'cyan' | 'blue' | 'violet' | 'emerald';
};

const colorMap = {
  cyan: 'bg-cyan-500',
  blue: 'bg-blue-500',
  violet: 'bg-violet-500',
  emerald: 'bg-emerald-500',
};

export function Toggle({ checked, onChange, label, description, color = 'cyan' }: Props) {
  return (
    <label className="flex items-start gap-3 cursor-pointer group">
      <div className="relative mt-0.5 flex-shrink-0">
        <input
          type="checkbox"
          className="sr-only"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
        />
        <div
          className={cn(
            'w-10 h-6 rounded-full transition-all duration-200 border',
            checked
              ? `${colorMap[color]} border-transparent`
              : 'bg-slate-800 border-slate-700'
          )}
        />
        <div
          className={cn(
            'absolute top-1 w-4 h-4 rounded-full bg-white shadow-md transition-all duration-200',
            checked ? 'left-5' : 'left-1'
          )}
        />
      </div>
      {(label || description) && (
        <div>
          {label && (
            <p className={cn('text-sm font-medium transition-colors', checked ? 'text-slate-100' : 'text-slate-400 group-hover:text-slate-300')}>
              {label}
            </p>
          )}
          {description && <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{description}</p>}
        </div>
      )}
    </label>
  );
}
