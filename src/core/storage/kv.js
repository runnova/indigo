import { STORES, idbGetAll, idbWriteBatch, idbReady } from "./idb.js";

const memory = new Map();
const pending = new Map();

let ready = false;
let flushTimer = null;
let flushing = null;
const FLUSH_DELAY_MS = 25;

function toRecord(key, value) {
  return { id: key, value };
}

export async function initStorage() {
  const rows = await idbGetAll(STORES.kv);
  for (const row of rows) {
    if (row?.id != null && !memory.has(row.id)) memory.set(row.id, row.value);
  }
  ready = true;

  if (typeof window !== "undefined") {
    const flushOnHide = () => {
      if (pending.size) void flushStorage();
    };
    window.addEventListener("pagehide", flushOnHide);
    window.addEventListener("beforeunload", flushOnHide);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushOnHide();
    });
  }

  return memory.size;
}

export function isStorageReady() {
  return ready;
}

export function getItem(key) {
  if (memory.has(key)) return memory.get(key);
  return pending.has(key) ? pending.get(key) : null;
}

export function hasItem(key) {
  return getItem(key) !== null;
}

export function setItem(key, value) {
  if (key == null) return;
  const text = typeof value === "string" ? value : String(value);
  memory.set(key, text);
  pending.set(key, text);
  scheduleFlush();
}

export function removeItem(key) {
  if (key == null) return;
  if (!memory.has(key) && !pending.has(key)) return;
  memory.delete(key);
  pending.set(key, null);
  scheduleFlush();
}

export function keys() {
  return [...memory.keys()];
}

export function length() {
  return memory.size;
}

export function clear() {
  const ids = [...memory.keys()];
  memory.clear();
  for (const id of ids) pending.set(id, null);
  scheduleFlush();
}

export function getJSON(key, fallback = null) {
  const raw = getItem(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setJSON(key, value) {
  setItem(key, JSON.stringify(value));
}

function scheduleFlush() {
  if (flushTimer != null || flushing) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushStorage();
  }, FLUSH_DELAY_MS);
}

export async function flushStorage() {
  if (flushing) {
    await flushing;
    if (pending.size) return flushStorage();
    return;
  }

  if (!pending.size) return;

  const batch = [...pending.entries()];
  pending.clear();

  const ops = batch.map(([key, value]) =>
    value === null ? { id: key, delete: true } : toRecord(key, value),
  );

  flushing = idbWriteBatch(STORES.kv, ops)
    .catch(() => false)
    .finally(() => {
      flushing = null;
      if (pending.size) scheduleFlush();
    });

  await flushing;
}

export const kvStorage = {
  getItem,
  setItem,
  removeItem,
};

export { idbReady };
