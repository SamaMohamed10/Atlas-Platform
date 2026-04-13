import React from 'react';
import { cn } from '../../utils/cn';

type BadgeVariant = 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'muted';

const variantClasses: Record<BadgeVariant, string> = {
  cyan: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30',
  blue: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  violet: 'bg-violet-500/10 text-violet-400 border-violet-500/30',
  emerald: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  amber: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  rose: 'bg-rose-500/10 text-rose-400 border-rose-500/30',
  muted: 'bg-slate-500/10 text-slate-400 border-slate-500/30',
};

type Props = {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
  dot?: boolean;
};

export function Badge({ children, variant = 'muted', className, dot }: Props) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border',
        variantClasses[variant],
        className
      )}
    >
      {dot && (
        <span className={cn('w-1.5 h-1.5 rounded-full', {
          'bg-cyan-400': variant === 'cyan',
          'bg-blue-400': variant === 'blue',
          'bg-violet-400': variant === 'violet',
          'bg-emerald-400': variant === 'emerald',
          'bg-amber-400': variant === 'amber',
          'bg-rose-400': variant === 'rose',
          'bg-slate-400': variant === 'muted',
        })} />
      )}
      {children}
    </span>
  );
}
