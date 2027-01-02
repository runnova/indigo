// TEMPORARY: one-way migration of Indigo's old localStorage data into IDB

import { STORES, idbGetAll, idbPut } from "./idb.js";
import { writeServerCache } from "./serverCache.js";

const SDK_STORAGE_KEY = "rotur:app_8e2233f6e4b5a577";
const ACCOUNTS_KEY = "indigo_accounts";
const USER_STATE_PREFIX = "indigo_user_state:";

const LEGACY_KEYS = [
  "state",
  ACCOUNTS_KEY,
  "themes",
  "workspace",
  "indigo-addons",
  "indigo-addon-data",
];
const LEGACY_PREFIXES = [USER_STATE_PREFIX, "oce5.", "voice_"];
const LEGACY_STALE_KEYS = ["settings"];

function safeLocal() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function isLegacyKey(key) {
  if (LEGACY_KEYS.includes(key) || LEGACY_STALE_KEYS.includes(key)) return true;
  return LEGACY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function parseJSON(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function validOwners(local, accountsRaw) {
  const owners = new Set();
  const add = (value) => {
    if (value != null && value !== "") owners.add(String(value));
  };

  for (const account of parseJSON(accountsRaw) ?? []) {
    add(account?.data?.access_token);
    add(account?.userId);
    add(account?.data?.user?.id);
  }

  const active = parseJSON(local.getItem(SDK_STORAGE_KEY));
  add(active?.access_token);
  add(active?.user?.id);

  return owners;
}

async function extractEmojiCache(stateRaw) {
  const state = parseJSON(stateRaw);
  if (!state || typeof state !== "object" || !state.emojiCache) {
    return { stateRaw, moved: 0 };
  }

  const emojiCache = state.emojiCache ?? {};
  let moved = 0;

  for (const [src, cached] of Object.entries(emojiCache)) {
    if (!src || !cached || typeof cached !== "object") continue;
    if (cached.emojis !== undefined) {
      await writeServerCache(src, "emojis", cached.emojis);
      moved++;
    }
    if (cached.stickers !== undefined) {
      await writeServerCache(src, "stickers", cached.stickers);
      moved++;
    }
  }

  delete state.emojiCache;
  return { stateRaw: JSON.stringify(state), moved };
}

export async function migrateLegacyStorage({ force = false } = {}) {
  const local = safeLocal();
  if (!local) return { migrated: 0, orphans: 0, cleared: 0, skipped: false };

  const legacyKeys = [];
  for (let i = 0; i < local.length; i++) {
    const key = local.key(i);
    if (key && isLegacyKey(key)) legacyKeys.push(key);
  }

  if (!legacyKeys.length && !force) {
    return { migrated: 0, orphans: 0, cleared: 0, skipped: true };
  }

  const rows = await idbGetAll(STORES.kv);
  const existing = new Set(rows.map((row) => row.id));

  const accountsRaw =
    rows.find((row) => row.id === ACCOUNTS_KEY)?.value ??
    local.getItem(ACCOUNTS_KEY);
  const tokens = validOwners(local, accountsRaw);

  let migrated = 0;
  let orphans = 0;
  let cleared = 0;

  for (const key of legacyKeys) {
    if (LEGACY_STALE_KEYS.includes(key)) {
      local.removeItem(key);
      cleared++;
      continue;
    }

    if (key.startsWith(USER_STATE_PREFIX)) {
      const owner = key.slice(USER_STATE_PREFIX.length);
      if (!tokens.has(owner)) {
        local.removeItem(key);
        orphans++;
        continue;
      }
    }

    if (existing.has(key)) {
      local.removeItem(key);
      cleared++;
      continue;
    }

    let value = local.getItem(key);
    if (value == null) continue;

    if (key === "state") {
      const extracted = await extractEmojiCache(value);
      value = extracted.stateRaw;
    }

    const wrote = await idbPut(STORES.kv, { id: key, value });
    if (!wrote) {
      continue;
    }

    existing.add(key);
    local.removeItem(key);
    migrated++;
  }

  if (migrated || orphans || cleared) {
    console.info(
      `[migration] localStorage -> IndexedDB: ${migrated} migrated, ` +
        `${orphans} orphaned user states dropped, ${cleared} stale keys cleared`,
    );
  }

  return { migrated, orphans, cleared, skipped: false };
}

if (typeof window !== "undefined") {
  window.indigoLegacyMigration = migrateLegacyStorage;
}
