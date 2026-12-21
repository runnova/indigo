import {
  STORES,
  idbGet,
  idbPut,
  idbDelete,
  idbGetAll,
  idbDeleteBySource,
} from "./idb.js";

export const SERVER_CACHE_KINDS = [
  "emojis",
  "stickers",
  "members",
  "membersOnline",
  "channels",
  "roles",
  "serverInfo",
];

const idFor = (src, kind) => `${src}|${kind}`;

export async function readServerCache(src, kind) {
  if (!src || !kind) return undefined;
  const row = await idbGet(STORES.serverCache, idFor(src, kind));
  return row?.value;
}

export async function writeServerCache(src, kind, value) {
  if (!src || !kind) return false;
  return idbPut(STORES.serverCache, {
    id: idFor(src, kind),
    src,
    kind,
    value,
    updatedAt: Date.now(),
  });
}

export async function deleteServerCache(src) {
  if (!src) return false;
  return idbDeleteBySource(STORES.serverCache, src);
}

export async function pruneServerCaches(validSources) {
  const keep = new Set(validSources ?? []);
  const rows = await idbGetAll(STORES.serverCache);
  const stale = rows.filter((row) => row?.src && !keep.has(row.src));
  if (!stale.length) return 0;

  await Promise.all(stale.map((row) => idbDelete(STORES.serverCache, row.id)));
  return stale.length;
}
