import { useEffect, useState } from 'react';
import type { PipelineStep, ModelType, UploadedFile, MappingField, ExperimentRun } from '../types';

type ThemeMode = 'dark' | 'light';

function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const saved = window.localStorage.getItem('atlas-theme');
  return saved === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
}

function persistTheme(theme: ThemeMode) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem('atlas-theme', theme);
}

export type AppState = {
  theme: ThemeMode;
  uploadedFiles: UploadedFile[];
  mappingFields: MappingField[];
  timePointColumn: string;
  selectedSteps: PipelineStep[];
  pipelineParams: Record<string, Record<string, number | string | boolean>>;
  selectedModel: ModelType | null;
  hyperparams: Record<string, number | string | boolean>;
  experiments: ExperimentRun[];
  activeExperimentId: string | null;
};

const defaultState: AppState = {
  theme: getStoredTheme(),
  uploadedFiles: [],
  mappingFields: [],
  timePointColumn: '',
  selectedSteps: [],
  pipelineParams: {
    rarefaction: { minReadCount: 10000 },
    prevalence: { minPrevalence: 10 },
    clr_ilr: { method: 'clr' },
    batch_correction: { covariates: '' },
  },
  selectedModel: null,
  hyperparams: {},
  experiments: [
    {
      id: 'exp-001',
      name: 'Baseline CLR + KMeans',
      model: 'contrastive_clustering',
      steps: ['clr_ilr', 'rarefaction'],
      status: 'completed',
      ari: 0.71,
      nmi: 0.68,
      silhouette: 0.54,
      createdAt: '2025-06-10T14:22:00Z',
      duration: '4m 12s',
    },
    {
      id: 'exp-002',
      name: 'Full Pipeline + Time Series',
      model: 'time_series',
      steps: ['clr_ilr', 'zero_inflation', 'batch_correction', 'rarefaction', 'prevalence'],
      status: 'completed',
      ari: 0.84,
      nmi: 0.79,
      silhouette: 0.62,
      createdAt: '2025-06-11T09:05:00Z',
      duration: '11m 38s',
    },
    {
      id: 'exp-003',
      name: 'Phylogenetic ILR Run',
      model: 'supervised_classification',
      steps: ['phylogenetic_ilr', 'prevalence', 'zero_inflation'],
      status: 'running',
      createdAt: '2025-06-12T08:00:00Z',
    },
  ],
  activeExperimentId: 'exp-002',
};

let _state: AppState = { ...defaultState };
const _listeners: Array<() => void> = [];

applyTheme(_state.theme);

function notify() {
  _listeners.forEach(fn => fn());
}

export function getState(): AppState {
  return _state;
}

export function setState(partial: Partial<AppState>) {
  _state = { ..._state, ...partial };

  if (partial.theme) {
    applyTheme(partial.theme);
    persistTheme(partial.theme);
  }

  notify();
}

export function useAppStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick(t => t + 1);
    _listeners.push(rerender);

    return () => {
      const idx = _listeners.indexOf(rerender);
      if (idx >= 0) _listeners.splice(idx, 1);
    };
  }, []);

  return { state: _state, setState };
}
