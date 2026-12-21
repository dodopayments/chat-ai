import { useSyncExternalStore } from 'react';

export interface ChatMessage {
  /** Set on streamed assistant replies so chunks update the right message. */
  id?: string;
  role: 'user' | 'assistant';
  content: string;
}

/** Unique id for a message. Does not need a secure context (unlike crypto.randomUUID). */
export function createMessageId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Set the content of the message with the given id, leaving every other message
 * (including ones added later by another tab) in place. Returns `messages`
 * unchanged if no message has that id, e.g. because the history was cleared.
 */
export function updateMessageContent(
  messages: ChatMessage[],
  id: string,
  content: string,
): ChatMessage[] {
  if (!messages.some((m) => m.id === id)) return messages;
  return messages.map((m) => (m.id === id ? { ...m, content } : m));
}

type ChatHistoryUpdate = ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[]);

const STORAGE_KEY = 'chat_messages';
const EMPTY: ChatMessage[] = [];

const listeners = new Set<() => void>();

// Cache the parsed value by its raw string so getSnapshot returns a stable
// reference until the stored value actually changes.
let cachedRaw: string | null = null;
let cachedMessages: ChatMessage[] = EMPTY;

function parse(raw: string | null): ChatMessage[] {
  if (!raw) return EMPTY;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as ChatMessage[]) : EMPTY;
  } catch {
    return EMPTY;
  }
}

function getSnapshot(): ChatMessage[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedMessages = parse(raw);
  }
  return cachedMessages;
}

// localStorage is not available during SSR; the server render and hydration
// start from an empty history, and React re-renders with the stored one.
function getServerSnapshot(): ChatMessage[] {
  return EMPTY;
}

function emit() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY || event.key === null) emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

function write(raw: string | null, messages: ChatMessage[]) {
  if (raw === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, raw);
  cachedRaw = raw;
  cachedMessages = messages;
  emit();
}

/** Replace or update the stored chat history (same call shapes as a useState setter). */
export function setChatHistory(update: ChatHistoryUpdate) {
  const next = typeof update === 'function' ? update(getSnapshot()) : update;
  write(JSON.stringify(next), next);
}

/** Remove the stored chat history. */
export function clearChatHistory() {
  write(null, EMPTY);
}

/** Chat history persisted in localStorage, shared by every subscriber. */
export function useChatHistory(): ChatMessage[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
