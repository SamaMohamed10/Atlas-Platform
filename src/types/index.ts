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

export type ModelType =
  | 'supervised_classification'
  | 'contrastive_clustering'
  | 'statistical'
  | 'time_series';

export type MetricResult = {
  name: string;
  value: number;
  benchmark?: number;
  unit?: string;
};

export type ExperimentRun = {
  id: string;
  name: string;
  model: ModelType;
  steps: PipelineStep[];
  status: 'running' | 'completed' | 'failed';
  ari?: number;
  nmi?: number;
  silhouette?: number;
  createdAt: string;
  duration?: string;
};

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
