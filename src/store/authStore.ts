import { useEffect, useState } from 'react';

export type AuthUser = {
  id: number;
  name: string;
  email: string;
};

type AuthState = {
  currentUser: AuthUser | null;
  accessToken: string | null;
};

type AuthResponse = {
  access_token: string;
  token_type: 'bearer';
  scientist: {
    id: number;
    full_name: string;
    email: string;
  };
};

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');
const AUTH_USER_STORAGE_KEY = 'atlas-auth-user';
const AUTH_TOKEN_STORAGE_KEY = 'atlas-auth-token';

const listeners: Array<() => void> = [];

function emit() {
  listeners.forEach((fn) => fn());
}

function readStoredUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(AUTH_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthUser;
    if (!parsed || typeof parsed.id !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredUser(user: AuthUser | null) {
  if (typeof window === 'undefined') return;
  if (!user) {
    window.localStorage.removeItem(AUTH_USER_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
}

function readStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
}

function writeStoredToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (!token) {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4;
  const padded = padding === 0 ? normalized : normalized.padEnd(normalized.length + (4 - padding), '=');

  if (typeof window === 'undefined') {
    return padded;
  }

  return window.atob(padded);
}

export function getAccessTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;

  try {
    const payloadPart = token.split('.')[1];
    if (!payloadPart) return null;

    const payload = JSON.parse(decodeBase64Url(payloadPart)) as { exp?: number };
    if (typeof payload.exp !== 'number') return null;
    return payload.exp * 1000;
  } catch {
    return null;
  }
}

function buildInitialState(): AuthState {
  return {
    currentUser: readStoredUser(),
    accessToken: readStoredToken(),
  };
}

let state: AuthState = buildInitialState();

function syncStateFromStorage() {
  state = buildInitialState();
  emit();
}

export function getAuthState(): AuthState {
  return state;
}

async function requestAuth<T>(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = 'Unexpected error. Please try again.';
    try {
      const payload = (await response.json()) as { detail?: string };
      if (payload?.detail) message = payload.detail;
    } catch {
      // Ignore JSON parsing errors and fall back to a generic message.
    }
    return { ok: false as const, error: message };
  }

  const data = (await response.json()) as T;
  return { ok: true as const, data };
}

async function requestAuthenticated<T>(path: string, token: string) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    let message = 'Unexpected error. Please try again.';
    try {
      const payload = (await response.json()) as { detail?: string };
      if (payload?.detail) message = payload.detail;
    } catch {
      // Ignore JSON parsing errors and fall back to a generic message.
    }
    return { ok: false as const, error: message, status: response.status };
  }

  const data = (await response.json()) as T;
  return { ok: true as const, data };
}

function storeAuthSession(payload: AuthResponse) {
  const user: AuthUser = {
    id: payload.scientist.id,
    name: payload.scientist.full_name,
    email: payload.scientist.email,
  };

  writeStoredUser(user);
  writeStoredToken(payload.access_token);
  syncStateFromStorage();
  return user;
}

export async function registerUser(input: { name: string; email: string; password: string }) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name) return { ok: false as const, error: 'Name is required.' };
  if (!email) return { ok: false as const, error: 'Email is required.' };
  if (!password || password.length < 8) {
    return { ok: false as const, error: 'Password must be at least 8 characters.' };
  }

  try {
    const result = await requestAuth<AuthResponse>('/auth/signup', {
      full_name: name,
      email,
      password,
    });

    if (!result.ok) return result;
    const user = storeAuthSession(result.data);
    return { ok: true as const, user };
  } catch {
    return { ok: false as const, error: 'Unable to reach the server.' };
  }
}

export async function signInUser(input: { email: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    return { ok: false as const, error: 'Enter your email and password.' };
  }

  try {
    const result = await requestAuth<AuthResponse>('/auth/login', {
      email,
      password,
    });

    if (!result.ok) return result;
    const user = storeAuthSession(result.data);
    return { ok: true as const, user };
  } catch {
    return { ok: false as const, error: 'Unable to reach the server.' };
  }
}

export async function refreshAuthSession() {
  const token = readStoredToken();
  if (!token) {
    return { ok: false as const, error: 'No active session.' };
  }

  try {
    const result = await requestAuthenticated<AuthResponse>('/auth/refresh', token);

    if (!result.ok) {
      if (result.status === 401) {
        signOutUser();
        return { ok: false as const, error: 'Session expired. Please sign in again.' };
      }
      return { ok: false as const, error: result.error };
    }

    storeAuthSession(result.data);
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: 'Unable to reach the server.' };
  }
}

export function signOutUser() {
  writeStoredUser(null);
  writeStoredToken(null);
  syncStateFromStorage();
}

export function useAuthStore() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.push(rerender);

    return () => {
      const idx = listeners.indexOf(rerender);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }, []);

  return state;
}
