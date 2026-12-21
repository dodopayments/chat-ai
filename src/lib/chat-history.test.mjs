// Run with `npm test` (node:test + Node's built-in TypeScript type stripping).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

const { clearChatHistory, createMessageId, setChatHistory, updateMessageContent } = await import(
  './chat-history.ts'
);

const KEY = 'chat_messages';
const read = () => JSON.parse(localStorage.getItem(KEY) ?? '[]');

beforeEach(() => clearChatHistory());

test('updateMessageContent updates only the message with the id', () => {
  const messages = [
    { role: 'user', content: 'u1' },
    { id: 'a1', role: 'assistant', content: '' },
    { role: 'user', content: 'u2' },
  ];
  const next = updateMessageContent(messages, 'a1', 'hello');
  assert.deepEqual(next, [
    { role: 'user', content: 'u1' },
    { id: 'a1', role: 'assistant', content: 'hello' },
    { role: 'user', content: 'u2' },
  ]);
  assert.equal(messages[1].content, '', 'input is not mutated');
});

test('updateMessageContent returns the same array when the id is missing', () => {
  const messages = [{ role: 'user', content: 'u1' }];
  assert.equal(updateMessageContent(messages, 'gone', 'x'), messages);
});

test('createMessageId returns distinct ids', () => {
  const ids = new Set(Array.from({ length: 1000 }, createMessageId));
  assert.equal(ids.size, 1000);
});

test('streaming keeps a message another tab adds mid-stream', () => {
  setChatHistory([{ role: 'user', content: 'u1' }]);
  const id = createMessageId();
  setChatHistory((prev) => [...prev, { id, role: 'assistant', content: '' }]);
  setChatHistory((prev) => updateMessageContent(prev, id, 'par'));

  // Another tab appends a message directly to localStorage.
  localStorage.setItem(KEY, JSON.stringify([...read(), { role: 'user', content: 'u2' }]));

  setChatHistory((prev) => updateMessageContent(prev, id, 'partial answer'));
  assert.deepEqual(read(), [
    { role: 'user', content: 'u1' },
    { id, role: 'assistant', content: 'partial answer' },
    { role: 'user', content: 'u2' },
  ]);
});

test('streaming after a clear does not resurrect the reply', () => {
  const id = createMessageId();
  setChatHistory([{ role: 'user', content: 'u1' }, { id, role: 'assistant', content: 'a' }]);
  clearChatHistory();
  setChatHistory((prev) => updateMessageContent(prev, id, 'ab'));
  assert.deepEqual(read(), []);
});
