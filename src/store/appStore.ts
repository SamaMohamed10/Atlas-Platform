/**
 * store/appStore.ts
 * ─────────────────
 * Global app state. Experiments are loaded from the backend and kept in sync.
 * The store also tracks the last uploaded dataset ID so Pipeline can use it.
 */
import { useEffect, useState } from 'react';
import { fetchExperiments, runExperiment } from '../services/api';
import type { ExperimentItem, RunExperimentRequest } from '../services/api';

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

// ─── State shape ──────────────────────────────────────────────────────────────

export type AppState = {
  theme: ThemeMode;
  /** ID of the most recently uploaded dataset (set by DataIngestion) */
  activeDatasetId: number | null;
  /** Dataset display name (filename) */
  activeDatasetName: string | null;
  /** Experiments fetched from backend */
  experiments: ExperimentItem[];
  experimentsLoading: boolean;
  experimentsError: string | null;
  /** Running an experiment right now */
  runningExperiment: boolean;
  runExperimentError: string | null;
};

const defaultState: AppState = {
  theme: getStoredTheme(),
  activeDatasetId: null,
  activeDatasetName: null,
  experiments: [],
  experimentsLoading: false,
  experimentsError: null,
  runningExperiment: false,
  runExperimentError: null,
};

let _state: AppState = { ...defaultState };
applyTheme(_state.theme);

const _listeners: Array<() => void> = [];
function notify() { _listeners.forEach(fn => fn()); }

export function getState(): AppState { return _state; }

export function setState(partial: Partial<AppState>) {
  _state = { ..._state, ...partial };
  if (partial.theme) {
    applyTheme(partial.theme);
    persistTheme(partial.theme);
  }
  notify();
}

// ─── Actions ─────────────────────────────────────────────────────────────────

/** Called by DataIngestion after successful upload */
export function setActiveDataset(id: number, name: string) {
  setState({ activeDatasetId: id, activeDatasetName: name });
}

/** Load experiments from backend. Call on mount in Experiments + Evaluation pages. */
export async function loadExperiments(): Promise<void> {
  setState({ experimentsLoading: true, experimentsError: null });
  try {
    const experiments = await fetchExperiments();
    setState({ experiments, experimentsLoading: false });
  } catch (err) {
    setState({
      experimentsLoading: false,
      experimentsError: err instanceof Error ? err.message : 'Failed to load experiments.',
    });
  }
}

/** Submit a new experiment run then refresh the list. Returns the new experiment or throws. */
export async function submitExperiment(req: RunExperimentRequest): Promise<ExperimentItem> {
  setState({ runningExperiment: true, runExperimentError: null });
  try {
    const result = await runExperiment(req);
    // Reload full list so ordering is correct
    const experiments = await fetchExperiments().catch(() => [result, ..._state.experiments]);
    setState({
      runningExperiment: false,
      experiments,
    });
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Experiment failed.';
    setState({ runningExperiment: false, runExperimentError: msg });
    throw err;
  }
}

// ─── React hook ───────────────────────────────────────────────────────────────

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
