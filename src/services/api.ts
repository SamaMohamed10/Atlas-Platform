/**
 * services/api.ts
 * ───────────────
 * Thin typed wrapper around fetch.
 * All pages import from here — no raw fetch calls in components.
 */

import { signOutUser } from '../store/authStore';

const BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');

function getToken(): string | null {
  try {
    return window.localStorage.getItem('atlas-auth-token');
  } catch {
    return null;
  }
}

function authHeaders(extra: HeadersInit = {}): HeadersInit {
  const token = getToken();
  return token
    ? { Authorization: `Bearer ${token}`, ...extra }
    : { ...extra };
}

function expireAuthSession() {
  signOutUser();
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    if (res.status === 401) {
      expireAuthSession();
    }

    let msg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) msg = String(body.detail);
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

async function handleNoContent(res: Response): Promise<void> {
  if (!res.ok) {
    if (res.status === 401) {
      expireAuthSession();
    }

    let msg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) msg = String(body.detail);
    } catch { /* ignore */ }
    throw new Error(msg);
  }
}

// ─── Ingestion ────────────────────────────────────────────────────────────────

export type IngestedFileInfo = {
  file_name: string;
  storage_key: string;
  storage_provider: string;
  size_bytes: number;
  content_hash: string;
  integrity_hash: string;
  row_count: number | null;
  column_count: number | null;
  encryption: string | null;
};

export type IngestionResponse = {
  data_id: number;
  data_file: IngestedFileInfo;
  metadata_file: IngestedFileInfo | null;
};

export type DatasetItem = {
  data_id: number;
  file_name: string | null;
  row_count: number | null;
  column_count: number | null;
  is_time_series: boolean;
  sample_id_header: string | null;
  patient_id_header: string | null;
  is_public: boolean;
  abundance_type: 'relative' | 'absolute' | string;
  abundance_join_col: string | null;
  metadata_join_col: string | null;
  abundance_prefix_add: string | null;
  abundance_prefix_del: string | null;
  abundance_suffix_add: string | null;
  abundance_suffix_del: string | null;
};

export async function uploadDataset(form: FormData): Promise<IngestionResponse> {
  const res = await fetch(`${BASE}/ingestion/upload`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<IngestionResponse>(res);
}

export interface IngestionPreviewTable {
  shape: { rows: number; cols: number };
  preview: {
    columns: string[];
    rows: Record<string, any>[];
  };
}

export interface IngestionPreviewResponse {
  abundance: IngestionPreviewTable;
  metadata: IngestionPreviewTable | null;
  combined: IngestionPreviewTable | null;
}

export async function previewIngestion(form: FormData): Promise<IngestionPreviewResponse> {
  const res = await fetch(`${BASE}/ingestion/preview`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<IngestionPreviewResponse>(res);
}


export async function fetchDatasets(): Promise<DatasetItem[]> {
  const res = await fetch(`${BASE}/ingestion/datasets`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ datasets: DatasetItem[] }>(res);
  return data.datasets;
}

export async function fetchDatasetPreview(datasetId: number): Promise<IngestionPreviewResponse> {
  const res = await fetch(`${BASE}/ingestion/datasets/${datasetId}/preview`, {
    headers: authHeaders(),
  });
  return handleResponse<IngestionPreviewResponse>(res);
}

export async function deleteDataset(dataId: number): Promise<void> {
  const res = await fetch(`${BASE}/ingestion/${dataId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleNoContent(res);
}

// ─── Experiments / Pipelines ──────────────────────────────────────────────────

export interface PreprocessingStepInstance {
  id: string;
  type: string;
  enabled: boolean;
  params: Record<string, any>;
}

export interface DatasetColumn {
  name: string;
  type: 'numeric' | 'string';
  category: 'abundance' | 'metadata';
}

export interface PreviewData {
  shape: { rows: number; cols: number };
  preview: {
    columns: string[];
    rows: Record<string, any>[];
  };
}

export interface StepStat {
  id: string;
  type: string;
  enabled: boolean;
  n_before: number;
  n_after: number;
  extra: Record<string, any>;
  error?: string;
}

export interface PreprocessingPreviewResponse {
  before: PreviewData;
  after: PreviewData;
  step_stats?: StepStat[];
}

export type ExperimentMetrics = {
  accuracy: number | null;
  f1_weighted: number | null;
  roc_auc: number | null;
  silhouette: number | null;
  ari: number | null;
  nmi: number | null;
  calinski_harabasz: number | null;
  davies_bouldin: number | null;
  extra: Record<string, unknown> | null;
};

export type ExperimentItem = {
  experiment_id: number;
  pipeline_id: number;
  experiment_name: string;
  is_public: boolean;
  status: 'completed' | 'failed' | 'running' | string;
  model_type: string;
  model_category: string;
  preprocessing_steps: (string | PreprocessingStepInstance)[];
  metrics: ExperimentMetrics;
  created_at: string;
  duration_seconds: number | null;
  data_id?: number | null;
};

export type PipelineItem = {
  pipeline_id: number;
  name: string;
  model_type: string | null;
  hyperparameters: Record<string, unknown> | null;
  operations_queue: string[] | null;
};

export type PipelineDetailResponse = {
  pipeline: PipelineItem;
  experiments: ExperimentItem[];
};

export type DashboardExperimentItem = {
  experiment_id: number;
  pipeline_id: number;
  pipeline_name: string;
  experiment_name: string;
  is_public: boolean;
  status: 'completed' | 'failed' | 'running' | string;
  model_type: string | null;
  results_type: string;
  results: string | null;
};

export type DashboardExperimentsResponse = {
  experiments: DashboardExperimentItem[];
};

export type PublicExperimentItem = {
  experiment_id: number;
  pipeline_id: number;
  pipeline_name: string;
  experiment_name: string;
  owner_name: string;
  is_public: boolean;
  status: 'completed' | 'failed' | 'running' | string;
  model_type: string | null;
  model_category: string;
  preprocessing_steps: (string | Record<string, unknown>)[];
  metrics: ExperimentMetrics;
  created_at: string;
  duration_seconds: number | null;
};

export type PublicExperimentsResponse = {
  experiments: PublicExperimentItem[];
  page: number;
  page_size: number;
  total: number;
  has_more: boolean;
};

export type RunExperimentRequest = {
  experiment_name: string;
  data_id: number;
  preprocessing_steps: PreprocessingStepInstance[];
  model_category: string;
  model_type: string;
  hyperparameters?: Record<string, unknown>;
  target_column?: string;
  group_column?: string;
  is_public?: boolean;
};

export type RunExperimentResponse = ExperimentItem & { message: string };

export type SaveOrRunRequest = {
  pipeline_name?: string | null;
  experiment_name?: string | null;
  data_id?: number | null;
  preprocessing_steps?: PreprocessingStepInstance[];
  model_category?: string | null;
  model_type?: string | null;
  is_public?: boolean;
  hyperparameters?: Record<string, unknown> | null;
  target_column?: string | null;
  group_column?: string | null;
};

export type SaveOrRunResponse = {
  pipeline: PipelineItem;
  experiment: RunExperimentResponse | null;
  message: string;
};

export type UpdateExperimentRequest = {
  experiment_name?: string | null;
  is_public?: boolean | null;
};

export type UpdateExperimentResponse = {
  experiment: ExperimentItem;
  message: string;
  pipeline_hyperparameters?: Record<string, unknown> | null;
};

export type UpdatePipelineRequest = {
  pipeline_name?: string | null;
  model_type?: string | null;
  hyperparameters?: Record<string, unknown> | null;
  operations_queue?: string[] | null;
};

export async function runExperiment(req: RunExperimentRequest): Promise<RunExperimentResponse> {
  const res = await fetch(`${BASE}/pipelines/run-experiment`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<RunExperimentResponse>(res);
}

export async function saveOrRunPipeline(req: SaveOrRunRequest): Promise<SaveOrRunResponse> {
  const res = await fetch(`${BASE}/pipelines/save-or-run`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<SaveOrRunResponse>(res);
}

export async function fetchPipeline(id: number): Promise<PipelineDetailResponse> {
  const res = await fetch(`${BASE}/pipelines/${id}`, {
    headers: authHeaders(),
  });
  return handleResponse<PipelineDetailResponse>(res);
}

export async function fetchPipelines(): Promise<PipelineItem[]> {
  const res = await fetch(`${BASE}/pipelines/`, {
    headers: authHeaders(),
  });
  return handleResponse<PipelineItem[]>(res);
}

export async function fetchDashboardExperiments(): Promise<DashboardExperimentItem[]> {
  const res = await fetch(`${BASE}/dashboard/experiments`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<DashboardExperimentsResponse>(res);
  return data.experiments;
}

export async function fetchPublicExperiments(page = 1, pageSize = 6): Promise<PublicExperimentsResponse> {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const res = await fetch(`${BASE}/mlflow/public-experiments?${params.toString()}`, {
    headers: authHeaders(),
  });
  return handleResponse<PublicExperimentsResponse>(res);
}

export type RunFromPipelineRequest = {
  experiment_name: string;
  data_id: number;
  is_public?: boolean;
  target_column?: string | null;
  group_column?: string | null;
};

export async function runExperimentOnPipeline(pipelineId: number, req: RunFromPipelineRequest): Promise<RunExperimentResponse> {
  const res = await fetch(`${BASE}/pipelines/${pipelineId}/run`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<RunExperimentResponse>(res);
}

export async function updateExperiment(id: number, req: UpdateExperimentRequest): Promise<UpdateExperimentResponse> {
  const res = await fetch(`${BASE}/pipelines/experiments/${id}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<UpdateExperimentResponse>(res);
}

export async function updatePipeline(id: number, req: UpdatePipelineRequest): Promise<PipelineItem> {
  const res = await fetch(`${BASE}/pipelines/${id}`, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<PipelineItem>(res);
}

export async function deleteExperiment(id: number): Promise<void> {
  const res = await fetch(`${BASE}/pipelines/experiments/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleNoContent(res);
}

export async function deletePipeline(id: number): Promise<void> {
  const res = await fetch(`${BASE}/pipelines/${id}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleNoContent(res);
}

export async function fetchDatasetColumns(datasetId: number): Promise<DatasetColumn[]> {
  const res = await fetch(`${BASE}/ingestion/datasets/${datasetId}/columns`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ columns: DatasetColumn[] }>(res);
  return data.columns;
}

export async function previewPreprocessing(req: {
  data_id: number;
  preprocessing_steps: PreprocessingStepInstance[];
}): Promise<PreprocessingPreviewResponse> {
  const res = await fetch(`${BASE}/pipelines/preview-preprocessing`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<PreprocessingPreviewResponse>(res);
}

export async function fetchExperiments(): Promise<ExperimentItem[]> {
  const res = await fetch(`${BASE}/pipelines/experiments`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ experiments: ExperimentItem[] }>(res);
  return data.experiments;
}

export async function fetchExperiment(id: number): Promise<ExperimentItem> {
  const res = await fetch(`${BASE}/pipelines/experiments/${id}`, {
    headers: authHeaders(),
  });
  return handleResponse<ExperimentItem>(res);
}

// ─── Chat ───────────────────────────────────────────────────────────────────

export type ChatRequest = {
  experiment_id?: number | null;
  experiment_ids?: number[] | null;
  prompt?: string | null;
};

export type ChatResponse = {
  answer: string;
  experiment_id: number;
  pipeline_id?: number;
  experiment_ids?: number[];
  pipeline_ids?: number[];
};

export async function chatAboutExperiment(req: ChatRequest): Promise<ChatResponse> {
  const res = await fetch(`${BASE}/chat/experiment`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<ChatResponse>(res);
}

export type ThreadListItem = {
  id: number;
  title: string | null;
  summary: string | null;
  updated_at: string;
};

export async function fetchThreads(): Promise<ThreadListItem[]> {
  const res = await fetch(`${BASE}/chat/threads`, {
    headers: authHeaders(),
  });
  return handleResponse<ThreadListItem[]>(res);
}

export async function createThread(title?: string): Promise<ThreadListItem> {
  const res = await fetch(`${BASE}/chat/threads`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ title }),
  });
  return handleResponse<ThreadListItem>(res);
}

export async function deleteThread(threadId: number): Promise<void> {
  const res = await fetch(`${BASE}/chat/threads/${threadId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  return handleNoContent(res);
}

export type MessageItem = {
  id: number;
  role: 'user' | 'assistant' | string;
  content: string;
  sequence: number;
  metadata?: Record<string, any> | null;
  created_at: string;
};

export async function fetchThreadMessages(threadId: number, offset = 0, limit = 50): Promise<{ messages: MessageItem[]; total: number }> {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  const res = await fetch(`${BASE}/chat/threads/${threadId}/messages?${params.toString()}`, {
    headers: authHeaders(),
  });
  return handleResponse<{ messages: MessageItem[]; total: number }>(res);
}

export async function postThreadMessage(threadId: number, prompt: string) {
  const res = await fetch(`${BASE}/chat/threads/${threadId}/messages`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ thread_id: threadId, prompt }),
  });
  return handleResponse<ChatResponse>(res);
}

// ─── AI Models ────────────────────────────────────────────────────────────────

export type ModelInfo = {
  id: number;
  model_name: string;
  model_type: string;
  adjustable_parameters: Record<string, unknown> | null;
};

export async function fetchModels(): Promise<ModelInfo[]> {
  const res = await fetch(`${BASE}/ai-models/`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ models: ModelInfo[] }>(res);
  return data.models;
}
