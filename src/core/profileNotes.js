import { state, setState, tempState } from "../state.js";

const NOTES_API = "https://api.rotur.dev/v3/me/notes";

const noteKey = (username) => String(username ?? "").trim().toLowerCase();

let noteLimit = 300;
let loadPromise = null;
const pendingWrites = new Set();

export function getProfileNote(username) {
  const key = noteKey(username);
  if (!key) return "";
  return state.profileNotes?.[key] ?? "";
}

export function getProfileNoteLimit() {
  return noteLimit;
}

function authToken() {
  return tempState.rotur?.token ?? null;
}

function normalizeNotes(notes) {
  const out = {};
  if (!notes || typeof notes !== "object") return out;
  for (const [username, note] of Object.entries(notes)) {
    const key = noteKey(username);
    if (key && typeof note === "string" && note) out[key] = note;
  }
  return out;
}

// Solid merges objects into a store, so keys the server no longer has need
// deleting by hand.
function replaceProfileNotes(next) {
  for (const key of Object.keys(state.profileNotes ?? {})) {
    if (!(key in next)) setState("profileNotes", key, undefined);
  }
  setState("profileNotes", next);
}

// Replaces the local notes with what Rotur has, keeping any note whose save is
// still in flight so a slow request can't undo the edit that started it.
export function syncProfileNotes(notes) {
  const next = normalizeNotes(notes);
  for (const key of pendingWrites) {
    const local = state.profileNotes?.[key];
    if (local) next[key] = local;
    else delete next[key];
  }
  replaceProfileNotes(next);
}

export async function loadProfileNotes() {
  const token = authToken();
  if (!token) return false;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(NOTES_API, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (!data || typeof data !== "object") return false;
      if (Number.isFinite(data.limit) && data.limit > 0) noteLimit = data.limit;
      syncProfileNotes(data.notes ?? {});
      return true;
    } catch {
      return false;
    } finally {
      loadPromise = null;
    }
  })();
  return loadPromise;
}

async function pushProfileNote(key, value) {
  const token = authToken();
  if (!token) return;

  pendingWrites.add(key);
  try {
    const url = `${NOTES_API}/${encodeURIComponent(key)}`;
    const headers = { Authorization: `Bearer ${token}` };
    const res = value
      ? await fetch(url, {
          method: "PUT",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ note: value }),
        })
      : await fetch(url, { method: "DELETE", headers });
    if (res.ok) return;
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || `Rotur refused the note (${res.status})`);
  } finally {
    pendingWrites.delete(key);
  }
}

export function setProfileNote(username, text, { remote = true } = {}) {
  const key = noteKey(username);
  if (!key) return Promise.resolve();
  const value = String(text ?? "").trim();

  const next = { ...state.profileNotes };
  if (value) next[key] = value;
  else delete next[key];
  replaceProfileNotes(next);

  // Notes only exist on Rotur; accounts from other home servers keep them here.
  if (!remote) return Promise.resolve();

  // The local copy stays either way; a failed push only means it didn't reach
  // Rotur yet.
  return pushProfileNote(key, value);
}
