import { applyReactionToMessage, isReactionEvent, parseReactionEvent } from "../core/reactionEvents.js";
import {
  readStoredChannel,
  writeStoredChannel,
  deleteStoredChannel,
  deleteStoredChannelsForServer,
  clearStoredChannels,
} from "../core/storage/channelStore.js";

export const PAGE_SIZE = 15;


const MAX_ENTRIES = 4;
const MAX_CACHED_MESSAGES = 150;
const STORE_DELAY_MS = 400;

const cache = new Map();
const pending = new Map();
const pendingStores = new Map();
const keyQueues = new Map();

export const cacheKey = (src, channel) =>
  src && channel ? `${src}::${channel}` : null;

export function normalizeMessage(m) {
  return { ...m, id: m.id ?? `system-${m.timestamp}-${m.user}` };
}

export function sortMessages(msgs) {
  const arr = Array.isArray(msgs) ? msgs : (msgs ?? []);
  return [...arr]
    .filter(Boolean)
    .map(normalizeMessage)
    .sort((a, b) => {
      const ta = Number(a.timestamp);
      const tb = Number(b.timestamp);
      if (ta !== tb) return ta - tb;
      return String(a.id).localeCompare(String(b.id));
    });
}

function remember(key, entry) {
  cache.delete(key);
  cache.set(key, entry);
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
}

export function getCached(key) {
  const entry = key && cache.get(key);
  if (!entry) return null;
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

export async function getCachedAsync(key) {
  if (!key) return null;

  const hit = getCached(key);
  if (hit) return hit;

  const stored = await readStoredChannel(key).catch(() => null);
  if (!stored) return null;

  const fresh = cache.get(key);
  if (fresh) return fresh;

  remember(key, stored);
  return stored;
}

function scheduleStore(key, entry) {
  const existing = pendingStores.get(key);
  if (existing) clearTimeout(existing.timer);

  const timer = setTimeout(() => {
    pendingStores.delete(key);
    void writeStoredChannel(key, entry).catch(() => {});
  }, STORE_DELAY_MS);

  pendingStores.set(key, { timer, entry });
}

function cancelStore(key) {
  const pendingStore = pendingStores.get(key);
  if (!pendingStore) return;
  clearTimeout(pendingStore.timer);
  pendingStores.delete(key);
}

export function setCached(key, messages, hasOlder) {
  if (!key) return;
  if (messages.length > MAX_CACHED_MESSAGES) {
    messages = messages.slice(-MAX_CACHED_MESSAGES);
    hasOlder = true;
  }
  const entry = { messages, hasOlder };
  remember(key, entry);
  scheduleStore(key, entry);
}

export function invalidate(key) {
  if (!key) return;
  cache.delete(key);
  cancelStore(key);
  void deleteStoredChannel(key).catch(() => {});
}

export function invalidateServer(src) {
  if (!src) return;
  const prefix = `${src}::`;

  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of [...pendingStores.keys()]) {
    if (key.startsWith(prefix)) cancelStore(key);
  }

  void deleteStoredChannelsForServer(src).catch(() => {});
}

export function clearCache() {
  cache.clear();
  for (const key of [...pendingStores.keys()]) cancelStore(key);
  void clearStoredChannels().catch(() => {});
}

export function preload(key, request) {
  if (!key) return Promise.resolve([]);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit.messages);
  if (pending.has(key)) return pending.get(key).promise;

  let resolve;
  const promise = new Promise((r) => (resolve = r));
  const timer = setTimeout(() => {
    pending.delete(key);
    resolve([]);
  }, 5000);
  pending.set(key, { promise, resolve, timer });

  getCachedAsync(key)
    .catch(() => null)
    .then((stored) => {
      const current = pending.get(key);
      if (!current || current.resolve !== resolve) return;

      if (stored) {
        clearTimeout(timer);
        pending.delete(key);
        resolve(stored.messages);
        return;
      }

      request();
    });

  return promise;
}

function reduceEntry(entry, event, messageLogger) {
  const msgs = entry.messages;
  const hasOlder = !!entry.hasOlder;

  switch (event.cmd) {
    case "message_new": {
      const m = event.message ?? event.val ?? event.data;
      if (!m || m.id == null) return null;
      const i = msgs.findIndex((x) => x.id === m.id);
      if (i !== -1) {
        const next = msgs.slice();
        next[i] = m;
        return { messages: next, hasOlder };
      }
      let next = [...msgs, m];
      if (next.length > MAX_CACHED_MESSAGES) {
        next = next.slice(-MAX_CACHED_MESSAGES);
        return { messages: next, hasOlder: true };
      }
      return { messages: next, hasOlder };
    }
    case "message_edit": {
      if (event.id == null) return null;
      const inc = event.message ?? event.val ?? event.data ?? {};
      const next = msgs.map((m) =>
        m.id !== event.id
          ? m
          : {
              ...m,
              content: inc.content ?? m.content,
              attachments: inc.attachments ?? m.attachments ?? [],
              embeds: inc.embeds ?? m.embeds ?? [],
              edited: true,
              edited_at: inc.edited_at ?? m.edited_at,
              edited_by: inc.edited_by ?? null,
              author_id: inc.author_id ?? null,
              key_id: inc.key_id ?? null,
              certificate: inc.certificate ?? null,
              signature: inc.signature ?? null,
              signed_at: inc.signed_at ?? null,
            },
      );
      return { messages: next, hasOlder };
    }
    case "message_delete": {
      const id = event.id ?? event.val;
      if (id == null) return null;
      const next = messageLogger
        ? msgs.map((m) => (m.id === id ? { ...m, deleted: true } : m))
        : msgs.filter((m) => m.id !== id);
      return { messages: next, hasOlder };
    }
    default: {
      if (isReactionEvent(event.cmd)) {
        const parsed = parseReactionEvent(event);
        if (!parsed) return null;
        return {
          messages: msgs.map((m) => applyReactionToMessage(m, event)),
          hasOlder,
        };
      }
      return null;
    }
  }
}

function queueKey(key, fn) {
  const previous = keyQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(fn)
    .catch(() => {})
    .finally(() => {
      if (keyQueues.get(key) === next) keyQueues.delete(key);
    });
  keyQueues.set(key, next);
  return next;
}

function applyEventToStored(key, event, messageLogger) {
  return queueKey(key, async () => {
    const stored = await readStoredChannel(key).catch(() => null);
    if (!stored) return;

    const reduced = reduceEntry(stored, event, messageLogger);
    if (!reduced) return;

    const fresh = cache.get(key);
    if (fresh) {
      fresh.messages = reduced.messages;
      fresh.hasOlder = reduced.hasOlder;
      scheduleStore(key, fresh);
      return;
    }

    await writeStoredChannel(key, reduced).catch(() => {});
  });
}

export function applyEventToCache(key, event, { messageLogger = false } = {}) {
  if (!key || !event?.cmd) return;

  if (event.cmd === "messages_get") {
    const list = (() => {
      if (Array.isArray(event.val)) return event.val;
      if (Array.isArray(event.messages)) return event.messages;
      if (Array.isArray(event.results)) return event.results;
      if (event.val && Array.isArray(event.val.messages)) return event.val.messages;
      return [];
    })();
    setCached(key, sortMessages(list), list.length >= PAGE_SIZE);
    const p = pending.get(key);
    if (p) {
      clearTimeout(p.timer);
      pending.delete(key);
      p.resolve(cache.get(key).messages);
    }
    return;
  }

  const entry = cache.get(key);
  if (!entry) {
    void applyEventToStored(key, event, messageLogger);
    return;
  }

  const reduced = reduceEntry(entry, event, messageLogger);
  if (!reduced) return;

  entry.messages = reduced.messages;
  entry.hasOlder = reduced.hasOlder;
  scheduleStore(key, entry);
}
