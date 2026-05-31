import { cn } from '../../utils/cn';
import { useRef, useEffect, useState } from 'react';

type Props = {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (v: number) => void;
  label?: string;
  unit?: string;
  color?: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
};

const textColors = {
  cyan: 'text-cyan-400',
  blue: 'text-blue-400',
  violet: 'text-violet-400',
  emerald: 'text-emerald-400',
  amber: 'text-amber-400',
  rose: 'text-rose-400',
};

const fillColors = {
  cyan: 'bg-cyan-400',
  blue: 'bg-blue-400',
  violet: 'bg-violet-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
};

const glowShadows = {
  cyan: 'shadow-[0_0_12px_rgba(34,211,238,0.7)]',
  blue: 'shadow-[0_0_12px_rgba(96,165,250,0.7)]',
  violet: 'shadow-[0_0_12px_rgba(167,139,250,0.7)]',
  emerald: 'shadow-[0_0_12px_rgba(52,211,153,0.7)]',
  amber: 'shadow-[0_0_12px_rgba(251,191,36,0.7)]',
  rose: 'shadow-[0_0_12px_rgba(251,113,133,0.7)]',
};

export function Slider({ min, max, step = 1, value, onChange, label, unit = '', color = 'cyan' }: Props) {
  const percent = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));

  return (
    <div className="w-full relative group">
      {label && (
        <div className="flex items-center justify-between mb-3">
          <span className="text-[13px] font-medium text-slate-300 tracking-wide">{label}</span>
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900/80 border border-slate-700/50">
            <span className={cn('text-sm font-mono font-bold', textColors[color])}>
              {Number.isInteger(value) ? value : Number(value).toFixed(Math.max(1, (step.toString().split('.')[1] || '').length))}
            </span>
            {unit && <span className="text-[10px] text-slate-500 font-medium uppercase tracking-wider">{unit}</span>}
          </div>
        </div>
      )}

      {/* Custom Slider Track Container */}
      <div className="relative h-2 w-full flex items-center">
        {/* Background track (glassy) */}
        <div className="absolute inset-0 w-full h-1.5 rounded-full bg-slate-800/80 shadow-inner overflow-hidden top-1/2 -translate-y-1/2">
          {/* Active track fill */}
          <div 
            className={cn('h-full transition-all duration-75', fillColors[color])}
            style={{ width: `${percent}%` }}
          />
        </div>

        {/* Custom Thumb (moves synchronously with input) */}
        <div 
          className={cn(
            'absolute w-4 h-4 bg-white rounded-full border-[3px] border-slate-900 top-1/2 -translate-y-1/2 -ml-2 pointer-events-none transition-transform duration-75 group-hover:scale-125 group-active:scale-95',
            glowShadows[color]
          )}
          style={{ left: `${percent}%` }}
        />

        {/* Invisible native range input for interaction (placed over the custom track) */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10 m-0 p-0"
        />
      </div>

      <div className="flex justify-between mt-2.5">
        <span className="text-[10px] font-medium text-slate-500">{min}{unit}</span>
        <span className="text-[10px] font-medium text-slate-500">{max}{unit}</span>
      </div>
    </div>
  );
}
