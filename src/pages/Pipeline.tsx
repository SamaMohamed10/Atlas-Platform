import { useState } from 'react';
import { PageLayout } from '../components/layout/PageLayout';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Toggle } from '../components/ui/Toggle';
import { Slider } from '../components/ui/Slider';
import {
  Sliders, ChevronDown, ChevronUp, Play, Info,
  TreePine, Layers, Zap, GitBranch, SlidersHorizontal, FlaskConical, ArrowRight
} from 'lucide-react';
import { cn } from '../utils/cn';

type StepId = 'clr_ilr' | 'zero_inflation' | 'batch_correction' | 'rarefaction' | 'prevalence' | 'phylogenetic_ilr';

type PipelineStepConfig = {
  id: StepId;
  label: string;
  shortLabel: string;
  icon: typeof Sliders;
  color: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose';
  description: string;
  detail: string;
  reference?: string;
};

const pipelineSteps: PipelineStepConfig[] = [
  {
    id: 'clr_ilr',
    label: 'CLR / ILR Transformation',
    shortLabel: 'CLR/ILR',
    icon: Zap,
    color: 'cyan',
    description: 'Converts relative abundance values into mathematically valid coordinates for modelling.',
    detail: 'The Centered Log-Ratio (CLR) and Isometric Log-Ratio (ILR) transformations address the compositional nature of microbiome data by removing the constraint that relative abundances sum to 1.',
    reference: 'Aitchison, 1986',
  },
  {
    id: 'zero_inflation',
    label: 'Zero-Inflation Denoising',
    shortLabel: 'mbDenoise',
    icon: Layers,
    color: 'blue',
    description: 'Separates genuine bacterial absence from missed detections due to low sequencing depth.',
    detail: 'mbDenoise applies a probabilistic two-component model to distinguish structural zeros (true biological absence) from sampling zeros (missed due to insufficient depth).',
    reference: 'Zhang et al., 2021',
  },
  {
    id: 'batch_correction',
    label: 'Batch Correction (ConQuR)',
    shortLabel: 'ConQuR',
    icon: GitBranch,
    color: 'violet',
    description: 'Removes lab-handling artefacts from multi-run datasets while preserving genuine biological differences.',
    detail: 'ConQuR uses a conditional quantile regression framework to remove technical batch effects without distorting biological signal, making it especially suitable for microbiome count data.',
    reference: 'Jiang et al., 2022',
  },
  {
    id: 'rarefaction',
    label: 'Rarefaction Depth Filter',
    shortLabel: 'Rarefaction',
    icon: SlidersHorizontal,
    color: 'emerald',
    description: 'Standardises sequencing effort across samples. Set minimum read count threshold.',
    detail: 'Samples with fewer reads than the threshold are removed. Remaining samples are optionally subsampled to the same depth to remove sampling effort bias.',
    reference: 'McMurdie & Holmes, 2014',
  },
  {
    id: 'prevalence',
    label: 'Prevalence Filter',
    shortLabel: 'Prevalence',
    icon: FlaskConical,
    color: 'amber',
    description: 'Removes taxa present in fewer than N% of samples to reduce noise before modelling.',
    detail: 'Low-prevalence taxa contribute mainly noise to clustering and statistical tests. Filtering them reduces dimensionality and computational cost.',
  },
  {
    id: 'phylogenetic_ilr',
    label: 'Phylogenetic ILR Basis',
    shortLabel: 'Phyl. ILR',
    icon: TreePine,
    color: 'rose',
    description: 'Encodes evolutionary relationships between species into the feature space before training.',
    detail: 'Uses a phylogenetic tree (e.g., from 16S sequences) to construct an ILR basis aligned with the evolutionary structure, ensuring that related taxa are treated similarly in the model.',
    reference: 'Silverman et al., 2017',
  },
];

const colorMap = {
  cyan: { border: 'border-cyan-500/30', bg: 'bg-cyan-500/10', text: 'text-cyan-400', badge: 'cyan' as const },
  blue: { border: 'border-blue-500/30', bg: 'bg-blue-500/10', text: 'text-blue-400', badge: 'blue' as const },
  violet: { border: 'border-violet-500/30', bg: 'bg-violet-500/10', text: 'text-violet-400', badge: 'violet' as const },
  emerald: { border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
  amber: { border: 'border-amber-500/30', bg: 'bg-amber-500/10', text: 'text-amber-400', badge: 'amber' as const },
  rose: { border: 'border-rose-500/30', bg: 'bg-rose-500/10', text: 'text-rose-400', badge: 'rose' as const },
};

export function Pipeline() {
  const [enabled, setEnabled] = useState<Record<StepId, boolean>>({
    clr_ilr: true,
    zero_inflation: false,
    batch_correction: false,
    rarefaction: true,
    prevalence: true,
    phylogenetic_ilr: false,
  });
  const [expanded, setExpanded] = useState<StepId | null>('clr_ilr');
  const [clrMethod, setClrMethod] = useState<'clr' | 'ilr'>('clr');
  const [rarefactionDepth, setRarefactionDepth] = useState(10000);
  const [minPrevalence, setMinPrevalence] = useState(10);
  const [batchCovariate, setBatchCovariate] = useState('collection_site');

  const activeCount = Object.values(enabled).filter(Boolean).length;

  const toggleStep = (id: StepId, val: boolean) => {
    setEnabled(e => ({ ...e, [id]: val }));
  };

  return (
    <PageLayout
      title="Pre-processing Pipeline"
      subtitle={`${activeCount} of ${pipelineSteps.length} steps enabled · Configure techniques for your analysis`}
      actions={
        <Button variant="primary" size="sm" icon={<Play size={13} />}>
          Run Pre-processing
        </Button>
      }
    >
      <div className="max-w-4xl mx-auto space-y-4">

        {/* Pipeline summary bar */}
        <Card className="p-4">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-500 mr-1">Active pipeline:</span>
            {pipelineSteps.map(s => {
              if (!enabled[s.id]) return null;
              const c = colorMap[s.color];
              return (
                <Badge key={s.id} variant={c.badge}>{s.shortLabel}</Badge>
              );
            })}
            {activeCount === 0 && <span className="text-xs text-slate-600 italic">No steps selected</span>}
            <div className="ml-auto flex items-center gap-1.5">
              <span className="text-xs text-slate-500">Est. runtime:</span>
              <span className="text-xs font-mono text-cyan-400">~{activeCount * 2}–{activeCount * 5} min</span>
            </div>
          </div>
        </Card>

        {/* Step cards */}
        {pipelineSteps.map((step, idx) => {
          const Icon = step.icon;
          const c = colorMap[step.color];
          const isExpanded = expanded === step.id;
          const isEnabled = enabled[step.id];

          return (
            <Card
              key={step.id}
              className={cn(
                'transition-all duration-200',
                isEnabled && `border-opacity-60 ${c.border}`
              )}
            >
              {/* Header row */}
              <div className="flex items-center gap-4 px-5 py-4">
                {/* Order */}
                <div className={cn(
                  'w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold flex-shrink-0',
                  isEnabled ? `${c.bg} ${c.text}` : 'bg-slate-900 text-slate-700'
                )}>
                  {String(idx + 1).padStart(2, '0')}
                </div>

                {/* Icon + label */}
                <div className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0',
                  isEnabled ? c.bg : 'bg-slate-900'
                )}>
                  <Icon size={18} className={isEnabled ? c.text : 'text-slate-700'} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className={cn('text-sm font-semibold', isEnabled ? 'text-slate-100' : 'text-slate-600')}>
                      {step.label}
                    </p>
                    {step.reference && (
                      <Badge variant="muted" className="text-[10px]">{step.reference}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">{step.description}</p>
                </div>

                <div className="flex items-center gap-3 flex-shrink-0">
                  <Toggle
                    checked={isEnabled}
                    onChange={v => toggleStep(step.id, v)}
                    color={step.color === 'amber' || step.color === 'rose' ? 'violet' : step.color}
                  />
                  <button
                    onClick={() => setExpanded(isExpanded ? null : step.id)}
                    className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-300 hover:bg-slate-800/60 transition-colors"
                  >
                    {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </div>

              {/* Expanded params */}
              {isExpanded && (
                <div className="border-t border-[#1e2d45] px-5 pb-5 pt-4">
                  <div className="flex gap-3 mb-4">
                    <Info size={14} className="text-slate-600 flex-shrink-0 mt-0.5" />
                    <p className="text-xs text-slate-500 leading-relaxed">{step.detail}</p>
                  </div>

                  {/* CLR/ILR params */}
                  {step.id === 'clr_ilr' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-slate-400">Transformation Method</p>
                      <div className="flex gap-3">
                        {(['clr', 'ilr'] as const).map(m => (
                          <button
                            key={m}
                            onClick={() => setClrMethod(m)}
                            className={cn(
                              'px-4 py-2 rounded-xl border text-xs font-mono font-semibold uppercase tracking-wider transition-all',
                              clrMethod === m
                                ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-300'
                                : 'border-slate-800 text-slate-600 hover:border-slate-700'
                            )}
                          >
                            {m.toUpperCase()}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-slate-600">
                        {clrMethod === 'clr'
                          ? 'CLR: symmetric, produces D-1 features, good default for most models.'
                          : 'ILR: orthonormal basis, produces D-1 uncorrelated features, optimal for linear models.'}
                      </p>
                    </div>
                  )}

                  {/* Rarefaction params */}
                  {step.id === 'rarefaction' && (
                    <div className="space-y-4">
                      <Slider
                        label="Minimum Read Depth"
                        min={1000}
                        max={50000}
                        step={500}
                        value={rarefactionDepth}
                        onChange={setRarefactionDepth}
                        unit=" reads"
                        color="cyan"
                      />
                      <div className="bg-slate-900/50 rounded-xl p-3 text-xs text-slate-500">
                        At this threshold, <span className="text-emerald-400 font-semibold">298 / 312</span> samples will be retained (4.5% removed).
                      </div>
                    </div>
                  )}

                  {/* Prevalence params */}
                  {step.id === 'prevalence' && (
                    <div className="space-y-4">
                      <Slider
                        label="Minimum Prevalence"
                        min={1}
                        max={50}
                        step={1}
                        value={minPrevalence}
                        onChange={setMinPrevalence}
                        unit="%"
                        color="blue"
                      />
                      <div className="bg-slate-900/50 rounded-xl p-3 text-xs text-slate-500">
                        <span className="text-amber-400 font-semibold">1,204 taxa</span> will be removed (≤{minPrevalence}% prevalence). <span className="text-slate-400">1,643 taxa</span> will be retained.
                      </div>
                    </div>
                  )}

                  {/* Batch correction params */}
                  {step.id === 'batch_correction' && (
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-slate-400">Batch Variable</p>
                      <select
                        value={batchCovariate}
                        onChange={e => setBatchCovariate(e.target.value)}
                        className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-violet-500/50 transition-colors w-full md:w-72"
                      >
                        {['collection_site', 'sequencing_batch', 'extraction_kit', 'operator'].map(v => (
                          <option key={v} value={v}>{v}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Generic enabled/disabled notice */}
                  {!isEnabled && (
                    <div className="flex items-center gap-2 p-3 bg-slate-900/40 rounded-xl text-xs text-slate-600">
                      <Info size={13} />
                      Enable this step to configure its parameters.
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}

        {/* Proceed */}
        <div className="flex justify-end pt-2">
          <Button variant="primary" size="lg" icon={<ArrowRight size={16} />}>
            Save & Proceed to Model Selection
          </Button>
        </div>
      </div>
    </PageLayout>
  );
}
