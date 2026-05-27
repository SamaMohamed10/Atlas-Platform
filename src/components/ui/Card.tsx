import React from 'react';
import { cn } from '../../utils/cn';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  glow?: 'cyan' | 'blue' | 'violet' | 'emerald' | 'none';
  hover?: boolean;
}

const glowMap = {
  cyan: 'hover:border-cyan-500/40 hover:shadow-[0_0_30px_rgba(0,200,212,0.08)]',
  blue: 'hover:border-blue-500/40 hover:shadow-[0_0_30px_rgba(59,130,246,0.08)]',
  violet: 'hover:border-violet-500/40 hover:shadow-[0_0_30px_rgba(139,92,246,0.08)]',
  emerald: 'hover:border-emerald-500/40 hover:shadow-[0_0_30px_rgba(16,185,129,0.08)]',
  none: '',
};

export function Card({ children, className, glow = 'none', hover, ...props }: CardProps) {
  return (
    <div
      {...props}
      className={cn(
        'rounded-2xl border border-[#1e2d45] bg-gradient-to-br from-[#111827] to-[#0d1220] transition-all duration-300',
        glow !== 'none' && glowMap[glow],
        hover && 'cursor-pointer hover:scale-[1.01]',
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-center justify-between px-6 py-4 border-b border-[#1e2d45]', className)}>
      {children}
    </div>
  );
}

export function CardBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('p-6', className)}>{children}</div>;
}
