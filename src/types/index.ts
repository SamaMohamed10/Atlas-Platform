import {
  Sliders, Zap, GitBranch, SlidersHorizontal, FlaskConical, Layers, RefreshCw
} from 'lucide-react';

/**
 * types/index.ts
 * ──────────────
 * Shared TypeScript types used across the Atlas frontend.
 * API-shaped types (ExperimentItem, ExperimentMetrics, etc.) live in
 * src/services/api.ts and are re-exported here for convenience.
 */
export type { ExperimentItem, ExperimentMetrics, IngestionResponse, DatasetItem, ModelInfo } from '../services/api';

// ── UI / store types ──────────────────────────────────────────────────────────

export type NavItem = {
  id: string;
  label: string;
  icon: string;
  path: string;
  badge?: string;
};

export type ModelCategory =
  | 'supervised'
  | 'unsupervised'
  | 'self_supervised'
  | 'statistical';

export type UploadedFile = {
  name: string;
  size: number;
  type: 'abundance' | 'metadata';
  status: 'pending' | 'processing' | 'ready' | 'error';
};

export type MappingField = {
  source: string;
  target: string;
  type: 'categorical' | 'numerical' | 'temporal' | 'identifier';
};

// ─── Step definition types ─────────────────────────────────────────────────────

export interface PreprocessingStepDef {
  type: string;
  label: string;
  icon: typeof Sliders;
  color: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'fuchsia';
  description: string;
  detail: string;
  defaultParams: Record<string, unknown>;
}

export type ColorKey = 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'indigo' | 'fuchsia';

export type ColorEntry = {
  border: string;
  bg: string;
  text: string;
  badge: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'rose' | 'muted';
};

// ─── Step definitions ──────────────────────────────────────────────────────────

export const PREPROCESSING_STEP_DEFS: PreprocessingStepDef[] = [
  {
    type: 'transpose',
    label: 'Transpose Dataframe',
    icon: RefreshCw,
    color: 'emerald',
    description: 'Swaps samples and features/taxa columns.',
    detail: 'Swaps rows and columns if the uploaded abundance table lists features as rows and samples as columns.',
    defaultParams: {}
  },
  {
    type: 'drop_empty_samples',
    label: 'Drop Empty Samples',
    icon: SlidersHorizontal,
    color: 'emerald',
    description: 'Removes samples/rows where the sum of features is zero.',
    detail: 'Transforms like Multiplicative Zero Replacement require non-zero total sums. This step drops samples that have zero counts across all feature columns.',
    defaultParams: {}
  },
  {
    type: 'drop_empty_features',
    label: 'Drop Empty Features',
    icon: SlidersHorizontal,
    color: 'emerald',
    description: 'Removes taxa/columns that are zero across ALL samples.',
    detail: 'Drops feature columns (taxa) that have a count of zero in every sample. These features carry no information and can cause issues in downstream transforms.',
    defaultParams: {}
  },
  {
    type: 'rarefaction',
    label: 'Rarefaction Depth Filter',
    icon: SlidersHorizontal,
    color: 'emerald',
    description: 'Removes low-depth samples below a read-count threshold.',
    detail: 'Samples with fewer reads than the minimum threshold are dropped to equalise sequencing effort across samples.',
    defaultParams: { minReadCount: 10000, readCountCol: '' }
  },
  {
    type: 'prevalence',
    label: 'Prevalence Filter',
    icon: FlaskConical,
    color: 'amber',
    description: 'Drops taxa present in fewer than a threshold of samples.',
    detail: 'Low-prevalence taxa contribute mainly noise. Choose either percentage of samples or absolute sample count.',
    defaultParams: { prevalenceType: 'percentage', minPrevalencePct: 10, minPrevalenceCount: 5 }
  },
  {
    type: 'variance_filter',
    label: 'Variance Filter',
    icon: SlidersHorizontal,
    color: 'amber',
    description: 'Drops taxa with low variance across all samples.',
    detail: 'Taxa with near-constant abundance are uninformative for models. This step removes features with low variance.',
    defaultParams: { minVariance: 0.0001 }
  },
  {
    type: 'zero_inflation',
    label: 'Simple Pseudo-count Addition',
    icon: Layers,
    color: 'blue',
    description: 'Adds a constant small value (epsilon) to avoid zeros.',
    detail: 'Simple pseudo-count smoothing (e.g. ε = 1e-6) to distinguish structural zeros from sampling zeros before log-ratio transforms.',
    defaultParams: { epsilon: 1e-6 }
  },
  {
    type: 'multiplicative_replacement',
    label: 'Multiplicative Zero Replacement',
    icon: Zap,
    color: 'indigo',
    description: 'Replaces zeros while maintaining compositional sums.',
    detail: 'Mathematical zero replacement following scikit-bio multiplicative replacement formula. Replaces zeros with a delta and scales non-zero entries proportionately.',
    defaultParams: { delta: 1e-6 }
  },
  {
    type: 'relative_abundance',
    label: 'Relative Abundance (TSS)',
    icon: SlidersHorizontal,
    color: 'blue',
    description: 'Converts raw sequencing counts to proportions per sample.',
    detail: 'Divides each taxon count by the total reads in that sample. Normalises variation in sequencing depth.',
    defaultParams: {}
  },
  {
    type: 'clr_ilr',
    label: 'Centered Log-Ratio (CLR)',
    icon: Zap,
    color: 'cyan',
    description: 'Transforms composition to centered log-ratio coordinates.',
    detail: 'Transforms data using centered log-ratios. Requires zero-replacement step before running.',
    defaultParams: {}
  },
  {
    type: 'alr_transform',
    label: 'Additive Log-Ratio (ALR)',
    icon: Zap,
    color: 'violet',
    description: 'Transforms composition relative to a reference column.',
    detail: 'Requires zero-replacement step before running and selecting a reference column.',
    defaultParams: { referenceCol: '' }
  },
  {
    type: 'ilr_transform',
    label: 'Isometric Log-Ratio (ILR)',
    icon: Zap,
    color: 'violet',
    description: 'Transforms data into isometric log-ratio coordinates.',
    detail: 'Isometric Log-Ratio transformation using orthonormal basis projection. Requires zero-replacement step before running.',
    defaultParams: {}
  },
  {
    type: 'log10_transform',
    label: 'Log10 Transform',
    icon: Zap,
    color: 'blue',
    description: 'Applies log10 transformation with a pseudo-count to compress dynamic range.',
    detail: 'Applies log10(x + pseudo_count) to stabilise variance and compress highly skewed abundance values.',
    defaultParams: { pseudo_count: 1.0 }
  },
  {
    type: 'batch_correction',
    label: 'Batch Correction',
    icon: GitBranch,
    color: 'violet',
    description: 'Removes lab-handling artefacts.',
    detail: 'Median-centering removes technical batch effects. Requires selecting a batch column from metadata.',
    defaultParams: { batchCol: '' }
  },
  {
    type: 'custom_filter',
    label: 'Custom Column Filter',
    icon: Sliders,
    color: 'fuchsia',
    description: 'Filters samples based on a custom column condition.',
    detail: 'Specify column, comparison operator, and value to filter samples dynamically.',
    defaultParams: { column: '', operator: '==', value: '' }
  }
];

// ─── Color map ─────────────────────────────────────────────────────────────────

export const colorMap: Record<string, ColorEntry> = {
  cyan:    { border: 'border-cyan-500/30',    bg: 'bg-cyan-500/10',    text: 'text-cyan-400',    badge: 'cyan'    as const },
  blue:    { border: 'border-blue-500/30',    bg: 'bg-blue-500/10',    text: 'text-blue-400',    badge: 'blue'    as const },
  violet:  { border: 'border-violet-500/30',  bg: 'bg-violet-500/10',  text: 'text-violet-400',  badge: 'violet'  as const },
  emerald: { border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-400', badge: 'emerald' as const },
  amber:   { border: 'border-amber-500/30',   bg: 'bg-amber-500/10',   text: 'text-amber-400',   badge: 'amber'   as const },
  rose:    { border: 'border-rose-500/30',    bg: 'bg-rose-500/10',    text: 'text-rose-400',    badge: 'rose'    as const },
  indigo:  { border: 'border-indigo-500/30',  bg: 'bg-indigo-500/10',  text: 'text-indigo-400',  badge: 'violet'  as const },
  fuchsia: { border: 'border-fuchsia-500/30', bg: 'bg-fuchsia-500/10', text: 'text-fuchsia-400', badge: 'rose'    as const }
};
