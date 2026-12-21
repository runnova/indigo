import {
  STORES,
  idbGet,
  idbPut,
  idbDelete,
  idbGetAll,
  idbClear,
  idbDeleteBySource,
} from "./idb.js";

const srcOf = (key) => String(key ?? "").split("::")[0];

export async function readStoredChannel(key) {
  if (!key) return null;
  const row = await idbGet(STORES.channelCache, key);
  const value = row?.value;
  if (!value || !Array.isArray(value.messages)) return null;
  return { messages: value.messages, hasOlder: !!value.hasOlder };
}

export async function writeStoredChannel(key, entry) {
  if (!key || !entry) return false;
  return idbPut(STORES.channelCache, {
    id: key,
    src: srcOf(key),
    channel: key.slice(srcOf(key).length + 2),
    value: { messages: entry.messages, hasOlder: !!entry.hasOlder },
    updatedAt: Date.now(),
  });
}

export async function deleteStoredChannel(key) {
  if (!key) return false;
  return idbDelete(STORES.channelCache, key);
}

export async function deleteStoredChannelsForServer(src) {
  if (!src) return false;
  return idbDeleteBySource(STORES.channelCache, src);
}

export async function clearStoredChannels() {
  return idbClear(STORES.channelCache);
}

export async function pruneStoredChannels(validSources, maxEntries = 120) {
  const keep = new Set(validSources ?? []);
  const rows = await idbGetAll(STORES.channelCache);
  const stale = rows.filter((row) => !keep.has(row.src));
  const fresh = rows
    .filter((row) => keep.has(row.src))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));

  const overflow = fresh.slice(maxEntries);
  const doomed = [...stale, ...overflow];

  await Promise.all(doomed.map((row) => idbDelete(STORES.channelCache, row.id)));
  return doomed.length;
}
