import { keys, getItem, setItem, removeItem, flushStorage } from "./storage/kv.js";
import { state } from "../state.js";

const FORMAT = "indigo-state-export";
const FORMAT_VERSION = 1;

// The only thing Indigo keeps outside the kv store: the rotur SDK's active account.
const SDK_STORAGE_KEY = "rotur:app_8e2233f6e4b5a577";

const STATE_SHAPE_KEYS = ["settings", "servers", "serverGroups", "theme"];

function looksLikePersistedState(value) {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    STATE_SHAPE_KEYS.some((key) => key in value)
  );
}

export async function buildStateExport() {
  const kv = {};

  const entries = await Promise.all(
    (await keys()).map(async (key) => [key, await getItem(key)]),
  );
  for (const [key, value] of entries) {
    if (typeof value === "string") kv[key] = value;
  }

  const local = {};
  try {
    const active = window.localStorage.getItem(SDK_STORAGE_KEY);
    if (active != null) local[SDK_STORAGE_KEY] = active;
  } catch {}

  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    client: { version: state?.settings?.version ?? null },
    kv,
    localStorage: local,
  };
}

export async function exportState() {
  await flushStorage();

  const data = await buildStateExport();
  const json = JSON.stringify(data, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `indigo-state-${stamp}.json`;

  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  return {
    filename,
    entries: Object.keys(data.kv).length + Object.keys(data.localStorage).length,
  };
}

export function parseStateExport(text) {
  let parsed;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file isn't valid JSON.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("That file isn't an Indigo state export.");
  }

  const local =
    parsed.localStorage && typeof parsed.localStorage === "object"
      ? parsed.localStorage
      : null;

  let kv = parsed.kv;
  let legacy = false;

  // also accept a bare saved "state" object
  if (!kv && looksLikePersistedState(parsed)) {
    kv = { state: JSON.stringify(parsed) };
    legacy = true;
  }

  if (!kv || typeof kv !== "object" || Array.isArray(kv)) {
    throw new Error("That file isn't an Indigo state export.");
  }

  const entries = Object.entries(kv).filter(
    ([key, value]) => typeof key === "string" && typeof value === "string",
  );

  if (!entries.length) {
    throw new Error("That export doesn't contain any state.");
  }

  return {
    entries,
    localStorage: legacy ? null : local,
    legacy,
    exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : null,
  };
}

export async function importState(input) {
  const { entries, localStorage: local } =
    typeof input === "string" ? parseStateExport(input) : input;
  const incoming = new Map(entries);

  // a restore replaces what's there, so keys the export doesn't know about go away
  for (const key of await keys()) {
    if (!incoming.has(key)) removeItem(key);
  }

  for (const [key, value] of incoming) setItem(key, value);

  if (local) {
    try {
      if (typeof local[SDK_STORAGE_KEY] === "string") {
        window.localStorage.setItem(SDK_STORAGE_KEY, local[SDK_STORAGE_KEY]);
      } else {
        window.localStorage.removeItem(SDK_STORAGE_KEY);
      }
    } catch {}
  }

  await flushStorage();

  return { keys: incoming.size };
}
