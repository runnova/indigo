import {
  STORES,
  idbGet,
  idbGetAllKeys,
  idbClear,
  idbWriteBatch,
  idbReady,
} from "./idb.js";

const pending = new Map();
let inflight = null;

let ready = false;
let flushTimer = null;
let flushing = null;
const FLUSH_DELAY_MS = 25;

function toRecord(key, value) {
  return { id: key, value };
}

export async function initStorage() {
  const ok = await idbReady();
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

  return ok;
}

export function isStorageReady() {
  return ready;
}

function queued(key) {
  if (pending.has(key)) return pending.get(key);
  if (inflight?.has(key)) return inflight.get(key);
  return undefined;
}

export async function getItem(key) {
  if (key == null) return null;
  const local = queued(key);
  if (local !== undefined) return local;
  const record = await idbGet(STORES.kv, key);
  return record?.value ?? null;
}

export async function hasItem(key) {
  return (await getItem(key)) !== null;
}

export function setItem(key, value) {
  if (key == null) return;
  const text = typeof value === "string" ? value : String(value);
  pending.set(key, text);
  scheduleFlush();
}

export function removeItem(key) {
  if (key == null) return;
  pending.set(key, null);
  scheduleFlush();
}

export async function keys() {
  const stored = await idbGetAllKeys(STORES.kv);
  const out = new Set(stored);
  for (const map of [inflight, pending]) {
    if (!map) continue;
    for (const [key, value] of map) {
      if (value === null) out.delete(key);
      else out.add(key);
    }
  }
  return [...out];
}

export async function length() {
  return (await keys()).length;
}

export async function clear() {
  pending.clear();
  if (flushing) await flushing;
  await idbClear(STORES.kv);
}

export async function getJSON(key, fallback = null) {
  const raw = await getItem(key);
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
  inflight = new Map(batch);

  const ops = batch.map(([key, value]) =>
    value === null ? { id: key, delete: true } : toRecord(key, value),
  );

  flushing = idbWriteBatch(STORES.kv, ops)
    .catch(() => false)
    .finally(() => {
      flushing = null;
      inflight = null;
      if (pending.size) scheduleFlush();
    });

  await flushing;
}

export { idbReady };
