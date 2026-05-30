import { cn } from '../../utils/cn';
import { Check, SkipForward } from 'lucide-react';

type Step = {
  id: string;
  label: string;
};

type Props = {
  steps: Step[];
  currentStep: number;
  skippedSteps?: string[];
};

export function StepIndicator({ steps, currentStep, skippedSteps = [] }: Props) {
  return (
    <div className="flex items-center gap-0">
      {steps.map((step, index) => {
        const isSkipped = skippedSteps.includes(step.id);
        const isDone = index < currentStep && !isSkipped;
        const isActive = index === currentStep;
        const isLast = index === steps.length - 1;

        return (
          <div key={step.id} className="flex items-center">
            <div className="flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-all duration-300',
                  isDone && 'bg-cyan-500 border-cyan-500 text-white',
                  isActive && 'bg-transparent border-cyan-400 text-cyan-400 shadow-[0_0_12px_rgba(0,200,212,0.4)]',
                  isSkipped && 'bg-slate-900/40 border-slate-700/60 border-dashed text-slate-600',
                  !isDone && !isActive && !isSkipped && 'bg-transparent border-slate-700 text-slate-600'
                )}
              >
                {isDone ? (
                  <Check size={14} />
                ) : isSkipped ? (
                  <SkipForward size={12} />
                ) : (
                  <span>{index + 1}</span>
                )}
              </div>
              <span
                className={cn(
                  'text-xs mt-1.5 font-medium whitespace-nowrap flex flex-col items-center',
                  isActive && 'text-cyan-400',
                  isDone && 'text-slate-400',
                  isSkipped && 'text-slate-600 line-through decoration-slate-800/80',
                  !isActive && !isDone && !isSkipped && 'text-slate-600'
                )}
              >
                <span>{step.label}</span>
                {isSkipped && <span className="text-[9px] text-slate-600/80 mt-0.5 no-underline font-normal">(No Metadata)</span>}
              </span>
            </div>
            {!isLast && (
              <div
                className={cn(
                  'h-px w-12 mx-1 mb-5 transition-all duration-500',
                  index < currentStep ? 'bg-cyan-500' : 'bg-slate-800',
                  isSkipped && 'border-t border-dashed border-slate-800 bg-transparent h-0'
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
