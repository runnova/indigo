import { state, setState } from "../state.js";

const getToken = () => tempState.rotur?.token ?? null;

function normalizeBlockedList(data) {
  const list = Array.isArray(data)
    ? data
    : (data?.items ?? data?.blocked ?? []);
  return list
    .map((entry) => (typeof entry === "string" ? entry : entry?.username))
    .filter(Boolean);
}

export function isUserBlocked(username) {
  if (!username) return false;
  const target = username.toLowerCase();
  return state.blocked.some((u) => u.toLowerCase() === target);
}

export async function fetchBlockedUsers() {
  const token = getToken();
  if (!token) return;

  try {
    const data = await tempState.rotur.me.blocked();
    setState("blocked", normalizeBlockedList(data));
    await syncBlocklists();
  } catch (err) {
    console.error("Failed to fetch blocked users:", err);
  }
}

function parseBlocklistText(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export async function syncBlocklists(urls = state.settings.blocklists) {
  const token = getToken();
  if (!token || !Array.isArray(urls) || urls.length === 0) {
    return { added: 0, errors: [] };
  }

  const seen = new Set();
  const candidates = [];
  const errors = [];

  for (const url of urls) {
    if (!url || typeof url !== "string") continue;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        errors.push({ url, error: `HTTP ${res.status}` });
        continue;
      }
      const text = await res.text();
      for (const username of parseBlocklistText(text)) {
        const key = username.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          candidates.push(username);
        }
      }
    } catch (err) {
      console.error(`Failed to fetch blocklist ${url}:`, err);
      errors.push({ url, error: err?.message || "Fetch failed" });
    }
  }

  let added = 0;
  for (const username of candidates) {
    if (!isUserBlocked(username)) {
      const ok = await blockUser(username);
      if (ok) added++;
    }
  }

  return { added, errors };
}

export async function blockUser(username) {
  const token = getToken();
  if (!token || !username) return false;

  try {
    await tempState.rotur.me.block(username);
    if (!isUserBlocked(username)) {
      setState("blocked", (prev) => [...prev, username]);
    }
    return true;
  } catch (err) {
    console.error("Failed to block user:", err);
    return false;
  }
}

export async function unblockUser(username) {
  const token = getToken();
  if (!token || !username) return false;

  try {
    await tempState.rotur.me.unblock(username);
    const target = username.toLowerCase();
    setState("blocked", (prev) =>
      prev.filter((u) => u.toLowerCase() !== target),
    );
    return true;
  } catch (err) {
    console.error("Failed to unblock user:", err);
    return false;
  }
}
