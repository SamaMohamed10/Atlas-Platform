/**
 * store/chatHistoryStore.ts
 * ─────────────────────────
 * Manages persistent chat history using localStorage.
 * Each "thread" is a conversation with a title, timestamp, and list of messages.
 * Threads are stored per-user (keyed by user email or fallback).
 */

const STORAGE_KEY = 'atlas-chat-history';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  experimentId?: number | null;
  timestamp: number;
};

export type ChatThread = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  attachedExperimentIds: number[];
  messages: ChatMessage[];
};

export type ChatHistoryState = {
  threads: ChatThread[];
  activeThreadId: string | null;
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getStorageKey(): string {
  try {
    const raw = window.localStorage.getItem('atlas-auth-user');
    if (raw) {
      const user = JSON.parse(raw) as { email?: string };
      if (user.email) return `${STORAGE_KEY}-${user.email}`;
    }
  } catch { /* ignore */ }
  return STORAGE_KEY;
}

function loadState(): ChatHistoryState {
  try {
    const raw = window.localStorage.getItem(getStorageKey());
    if (raw) {
      const parsed = JSON.parse(raw) as ChatHistoryState;
      if (Array.isArray(parsed.threads)) return parsed;
    }
  } catch { /* ignore */ }
  return { threads: [], activeThreadId: null };
}

function saveState(state: ChatHistoryState): void {
  try {
    window.localStorage.setItem(getStorageKey(), JSON.stringify(state));
  } catch { /* ignore — quota exceeded etc. */ }
}

// ─── Public API ─────────────────────────────────────────────────────────────

/** Load all threads from localStorage */
export function loadChatHistory(): ChatHistoryState {
  return loadState();
}

/** Create a new empty thread and return its id */
export function createThread(attachedExperimentIds: number[] = []): ChatThread {
  const state = loadState();
  const thread: ChatThread = {
    id: makeId(),
    title: 'New chat',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    attachedExperimentIds,
    messages: [],
  };
  state.threads.unshift(thread);
  state.activeThreadId = thread.id;
  saveState(state);
  return thread;
}

/** Append a message to a thread */
export function appendMessage(
  threadId: string,
  message: Omit<ChatMessage, 'id' | 'timestamp'>
): ChatMessage {
  const state = loadState();
  const thread = state.threads.find(t => t.id === threadId);
  if (!thread) throw new Error(`Thread ${threadId} not found`);

  const msg: ChatMessage = {
    ...message,
    id: makeId(),
    timestamp: Date.now(),
  };
  thread.messages.push(msg);
  thread.updatedAt = Date.now();

  // Auto-title from first user message
  if (thread.title === 'New chat' && message.role === 'user') {
    thread.title = message.content.slice(0, 50) + (message.content.length > 50 ? '…' : '');
  }

  saveState(state);
  return msg;
}

/** Update attached experiment IDs for a thread */
export function updateThreadExperiments(threadId: string, experimentIds: number[]): void {
  const state = loadState();
  const thread = state.threads.find(t => t.id === threadId);
  if (!thread) return;
  thread.attachedExperimentIds = experimentIds;
  thread.updatedAt = Date.now();
  saveState(state);
}

/** Delete a thread by id */
export function deleteThread(threadId: string): void {
  const state = loadState();
  state.threads = state.threads.filter(t => t.id !== threadId);
  if (state.activeThreadId === threadId) {
    state.activeThreadId = state.threads[0]?.id ?? null;
  }
  saveState(state);
}

/** Clear all chat history */
export function clearAllHistory(): void {
  const state: ChatHistoryState = { threads: [], activeThreadId: null };
  saveState(state);
}

/** Set the active thread id */
export function setActiveThread(threadId: string | null): void {
  const state = loadState();
  state.activeThreadId = threadId;
  saveState(state);
}

/** Get a single thread by id */
export function getThread(threadId: string): ChatThread | null {
  const state = loadState();
  return state.threads.find(t => t.id === threadId) ?? null;
}

/** Format a timestamp as a relative label */
export function formatThreadDate(ts: number): string {
  const now = Date.now();
  const diffMs = now - ts;
  const diffMins = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString();
}
