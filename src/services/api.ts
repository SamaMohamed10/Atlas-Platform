/**
 * services/api.ts
 * ───────────────
 * Thin typed wrapper around fetch.
 * All pages import from here — no raw fetch calls in components.
 */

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

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) msg = String(body.detail);
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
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
};

export async function uploadDataset(form: FormData): Promise<IngestionResponse> {
  const res = await fetch(`${BASE}/ingestion/upload`, {
    method: 'POST',
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<IngestionResponse>(res);
}

export async function fetchDatasets(): Promise<DatasetItem[]> {
  const res = await fetch(`${BASE}/ingestion/datasets`, {
    headers: authHeaders(),
  });
  const data = await handleResponse<{ datasets: DatasetItem[] }>(res);
  return data.datasets;
}

// ─── Experiments / Pipelines ──────────────────────────────────────────────────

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
  status: 'completed' | 'failed' | 'running' | string;
  model_type: string;
  model_category: string;
  preprocessing_steps: string[];
  metrics: ExperimentMetrics;
  created_at: string;
  duration_seconds: number | null;
};

export type RunExperimentRequest = {
  experiment_name: string;
  data_id: number;
  preprocessing_steps: string[];
  model_category: string;
  model_type: string;
  hyperparameters?: Record<string, unknown>;
  target_column?: string;
  group_column?: string;
};

export type RunExperimentResponse = ExperimentItem & { message: string };

export async function runExperiment(req: RunExperimentRequest): Promise<RunExperimentResponse> {
  const res = await fetch(`${BASE}/pipelines/run-experiment`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  return handleResponse<RunExperimentResponse>(res);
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
