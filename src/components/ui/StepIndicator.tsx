import { cn } from '../../utils/cn';
import { Check } from 'lucide-react';

type Step = {
  id: string;
  label: string;
};

type Props = {
  steps: Step[];
  currentStep: number;
};

export function StepIndicator({ steps, currentStep }: Props) {
  return (
    <div className="flex items-center gap-0">
      {steps.map((step, index) => {
        const isDone = index < currentStep;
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
                  !isDone && !isActive && 'bg-transparent border-slate-700 text-slate-600'
                )}
              >
                {isDone ? <Check size={14} /> : <span>{index + 1}</span>}
              </div>
              <span
                className={cn(
                  'text-xs mt-1.5 font-medium whitespace-nowrap',
                  isActive && 'text-cyan-400',
                  isDone && 'text-slate-400',
                  !isActive && !isDone && 'text-slate-600'
                )}
              >
                {step.label}
              </span>
            </div>
            {!isLast && (
              <div
                className={cn(
                  'h-px w-12 mx-1 mb-5 transition-all duration-500',
                  index < currentStep ? 'bg-cyan-500' : 'bg-slate-800'
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
