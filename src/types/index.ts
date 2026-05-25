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

export type PipelineStep =
  | 'clr_ilr'
  | 'zero_inflation'
  | 'batch_correction'
  | 'rarefaction'
  | 'prevalence'
  | 'phylogenetic_ilr';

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
