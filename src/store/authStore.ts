import { useEffect, useState } from 'react';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
};

type StoredUser = AuthUser & {
  password: string;
};

type AuthState = {
  users: AuthUser[];
  currentUser: AuthUser | null;
};

const USERS_STORAGE_KEY = 'atlas-users';
const SESSION_STORAGE_KEY = 'atlas-session-user-id';

const listeners: Array<() => void> = [];

function emit() {
  listeners.forEach((fn) => fn());
}

function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
  };
}

function readStoredUsers(): StoredUser[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredUser[];
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

function writeStoredUsers(users: StoredUser[]) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
}

function readSessionUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(SESSION_STORAGE_KEY);
}

function writeSessionUserId(userId: string | null) {
  if (typeof window === 'undefined') return;

  if (userId) {
    window.localStorage.setItem(SESSION_STORAGE_KEY, userId);
    return;
  }

  window.localStorage.removeItem(SESSION_STORAGE_KEY);
}

function buildInitialState(): AuthState {
  const storedUsers = readStoredUsers();
  const sessionUserId = readSessionUserId();
  const current = storedUsers.find((u) => u.id === sessionUserId) ?? null;

  return {
    users: storedUsers.map(toPublicUser),
    currentUser: current ? toPublicUser(current) : null,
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

export function registerUser(input: { name: string; email: string; password: string }) {
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!name) return { ok: false as const, error: 'Name is required.' };
  if (!email) return { ok: false as const, error: 'Email is required.' };
  if (!password || password.length < 6) {
    return { ok: false as const, error: 'Password must be at least 6 characters.' };
  }

  const users = readStoredUsers();
  if (users.some((u) => u.email.toLowerCase() === email)) {
    return { ok: false as const, error: 'An account with this email already exists.' };
  }

  const user: StoredUser = {
    id: `usr-${Date.now()}`,
    name,
    email,
    password,
  };

  const updatedUsers = [...users, user];
  writeStoredUsers(updatedUsers);
  writeSessionUserId(user.id);
  syncStateFromStorage();

  return { ok: true as const, user: toPublicUser(user) };
}

export function signInUser(input: { email: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const password = input.password;

  if (!email || !password) {
    return { ok: false as const, error: 'Enter your email and password.' };
  }

  const users = readStoredUsers();
  const match = users.find((u) => u.email.toLowerCase() === email && u.password === password);

  if (!match) {
    return { ok: false as const, error: 'Invalid email or password.' };
  }

  writeSessionUserId(match.id);
  syncStateFromStorage();

  return { ok: true as const, user: toPublicUser(match) };
}

export function signOutUser() {
  writeSessionUserId(null);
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
