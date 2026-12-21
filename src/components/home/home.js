import { createSignal } from "solid-js";
import {
  tempState,
  presenceStore,
  state,
  switchToChannel,
  setState,
} from "../../state.js";

const AVATAR_BASE = "https://avatars.rotur.dev";
const OFFLINE_STATUSES = ["offline", "invisible"];

const [friends, setFriends] = createSignal([]);
const [loading, setLoading] = createSignal(false);
const [error, setError] = createSignal("");
const [query, setQuery] = createSignal("");
const [collapsed, setCollapsed] = createSignal({
  online: false,
  offline: false,
});

export { friends, loading, error, query, setQuery, collapsed };

function normalize(entry) {
  if (typeof entry === "string") return { username: entry };
  const username = entry?.username ?? entry?.name ?? entry?.user;
  return { ...entry, username };
}

export function getAvatar(username) {
  const entry = presenceStore?.[username];
  const base =
    entry?.pfp || `${AVATAR_BASE}/${encodeURIComponent(username)}`;
  const version = entry?.pfpVersion;
  if (version == null || version === "") return base;
  return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`;
}

export function getPresence(username) {
  const entry = presenceStore?.[username];
  const status = entry?.presence ?? entry?.state ?? "offline";
  return {
    status,
    text: entry?.status ?? entry?.text ?? entry?.custom_status ?? "",
    online: !OFFLINE_STATUSES.includes(status),
  };
}

export function statusLabel(status) {
  return (
    {
      online: "Online",
      idle: "Idle",
      dnd: "Do not disturb",
      offline: "Offline",
      invisible: "Offline",
    }[status] ?? "Online"
  );
}

export async function loadFriends() {
  const rotur = tempState.rotur;
  if (!rotur?.friends?.list) return;

  setLoading(true);
  setError("");

  try {
    const res = await rotur.friends.list();
    const raw = res?.friends ?? [];
    const list = raw.map(normalize).filter((f) => f.username);
    setFriends(list);

    const watchable = list
      .map((f) => f.username)
      .filter(Boolean)
      .slice(0, 100);
    if (watchable.length) {
      try {
        rotur.socket?.watch?.(watchable);
      } catch (err) {
        console.error("Failed to watch friends:", err);
      }
    }

    const me = tempState.conn?.me?.();
    if (me) me.friends = raw;
  } catch (err) {
    console.error("Failed to load friends:", err);
    setError("Couldn't load your friends. Try again.");
  } finally {
    setLoading(false);
  }
}

function matchesQuery(friend) {
  const q = query().trim().toLowerCase();
  if (!q) return true;
  return friend.username.toLowerCase().includes(q);
}

function byName(a, b) {
  return a.username.localeCompare(b.username, undefined, {
    sensitivity: "base",
  });
}

export function onlineFriends() {
  return friends()
    .filter((f) => matchesQuery(f) && getPresence(f.username).online)
    .sort(byName);
}

export function offlineFriends() {
  return friends()
    .filter((f) => matchesQuery(f) && !getPresence(f.username).online)
    .sort(byName);
}

export function totalOnline() {
  return friends().filter((f) => getPresence(f.username).online).length;
}

export function toggleSection(name) {
  setCollapsed((prev) => ({ ...prev, [name]: !prev[name] }));
}

export async function openDm(username) {
  setState("current", {
    channel_type: "",
  });

  const dmsServer = state.settings?.dmsServer;
  if (!dmsServer) return;
  const channels = tempState.conn.channels?.() ?? [];
  const target = channels.find(
    (ch) => ch.display_name?.toLowerCase() === username.toLowerCase(),
  );

  if (!target) {
    tempState.notify({
      text: `No DM channel found for ${username}`,
    });
    return;
  }

  await switchToChannel(dmsServer, target.name);
}
