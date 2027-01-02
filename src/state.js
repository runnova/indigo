import { createSignal, createEffect, createRoot } from "solid-js";
import { createStore } from "solid-js/store";
import { getActiveAccountData, cleanupOrphanedUserStates, patchAccountProfile } from "./core/accounts.js";
import { setItem } from "./core/storage/kv.js";
import { takeBootItem } from "./core/storage/bootData.js";
import {
  serverEmojis,
  patchConnectionMembers,
} from "./core/server_connection.jsx";
import { setActiveServerSrcResolver } from "./core/avatars.js";

export const [emojiPicker, setEmojiPicker] = createStore({
  open: false,
  x: 0,
  y: 0,
  owner: null,
  onSelect: null,
  width: null,
  height: null,
});

export const [replies, setReplies] = createStore({});

export const replyKey = (serverSrc, channel, threadId) =>
  `${serverSrc}|${channel}|${threadId ?? ""}`;

export const getReply = (key) => (key ? replies[key] ?? null : null);

export const hasReply = () => Object.values(replies).some(Boolean);

export function setReply(key, reply) {
  if (!key) return;
  setReplies(
    key,
    reply
      ? { id: reply.id, user: reply.user, content: reply.content }
      : null,
  );
}

export const defaultState = {
  servers: [{ src: "dms.mistium.com", icon: null, name: "dms" }],
  serverGroups: [],
  current: {
    channel: null,
    server: null,
    thread: null,
    channel_type: "",
  },
  serverChannels: {},
  savedEmojis: [],
  recentChannels: [],
  editing: null,
  blocked: [],
  profileNotes: {},
  validators: {},
  thirdBarContext: "members",
  searchQuery: "",
  theme: {
    stylesheets: [],
    quickCss: "",
  },
  settings: {
    version: 0,
    dmsServer: "dms.mistium.com",
    profileOverlays: true,
    nameplates: true,
    nameplateFade: true,
    profileNameplates: true,
    profileBanners: true,
    profileBackgrounds: true,
    typingCosmetics: true,
    shopEnabled: true,
    sendTypingStatus: true,
    ownerCrown: false,
    channelPreload: false,
    idleConnections: "keep",
    loadAttachments: "all",
    showNicknames: "nickname",
    blockedMessages: "collapsed",
    timestampFormat: "12h",
    messageLogger: false,
    thirdPartyEdits: "newest",
    thirdPartyEditIgnore: "",
    translateLanguage: "en",
    serverBarWidth: 66,
    firstBarWidth: 260,
    thirdBarWidth: 320,
    displayChannelName: true,
    parseMarkdown: true,
    twemoji: true,
    customProfileThemes: true,
    clientName: "Indigo",
    richPresence: false,
    showSendButton: true,
    pingSound: "triangle",
    osNotifications: true,
    quickReactions: "👍, ❤️, 😂, 🎉, 👎",
    autoReplyOnPing: false,
    showUnreadAmounts: true,
    autoApplyUpdates: false,
    disableClientCache: false,
    smoothMessageActions: false,
    animatedAvatars: "always",
    animatedOverlays: "always",
    animatedNameplates: "always",
    parsemdinstatuses: false,
    blocklists: [],
    roturServerSync: false,
    loaderImage: "",
    autoContrast: true,
  },
};

export const [unreads, setUnreads] = createStore({
  servers: {},
});

export const [preview, setPreview] = createSignal(null);
export const [loaded, setLoaded] = createStore({ done: false });

export function getServerUnreadTotal(src) {
  const server = unreads.servers?.[src];

  if (!server) return 0;

  return Object.entries(server)
    .filter(([key]) => key !== "online")
    .reduce((sum, [, entry]) => sum + (entry?.count ?? 0), 0);
}

export function getServerPingTotal(src) {
  const server = unreads.servers?.[src];

  if (!server) return 0;

  return Object.entries(server)
    .filter(([key]) => key !== "online")
    .reduce((sum, [, entry]) => sum + (entry?.ping_count ?? 0), 0);
}

export function getTotalUnreadCount() {
  let total = 0;
  for (const src of Object.keys(unreads.servers ?? {})) {
    total += getServerUnreadTotal(src);
  }
  return total;
}

export function getTotalPingCount() {
  let total = 0;
  for (const src of Object.keys(unreads.servers ?? {})) {
    total += getServerPingTotal(src);
  }
  return total;
}

export function updateAppBadge() {
  if (typeof navigator !== "undefined" && "setAppBadge" in navigator) {
    const totalUnread = getTotalUnreadCount();
    const totalPings = getTotalPingCount();
    const badge = totalPings > 0 ? totalPings : totalUnread;
    if (badge > 0) {
      navigator.setAppBadge(badge).catch(() => {});
    } else {
      navigator.clearAppBadge().catch(() => {});
    }
  }
}

export function setChannelDraft(serverSrc, channelName, draft) {
  if (!serverSrc || !channelName) return;
  if (!unreads.servers[serverSrc]) {
    setUnreads("servers", serverSrc, {});
  }
  setUnreads("servers", serverSrc, channelName, (entry) => ({
    ...(entry || {}),
    draft: draft || "",
  }));
}

export function getChannelDraft(serverSrc, channelName) {
  if (!serverSrc || !channelName) return "";
  return unreads.servers?.[serverSrc]?.[channelName]?.draft || "";
}

const MAX_RECENT_CHANNELS = 20;

export function recordRecentChannel(serverSrc, channelName) {
  if (!serverSrc || !channelName) return;
  const entry = { src: serverSrc, channel: channelName, ts: Date.now() };
  const rest = (state.recentChannels ?? []).filter(
    (item) => !(item.src === serverSrc && item.channel === channelName),
  );
  setState("recentChannels", [entry, ...rest].slice(0, MAX_RECENT_CHANNELS));
}

export function isChannelPinned(serverSrc, channelName) {
  if (!serverSrc || !channelName) return false;
  return (state.pinnedChannels?.[serverSrc] ?? []).includes(channelName);
}

export function togglePinChannel(serverSrc, channelName) {
  if (!serverSrc || !channelName) return;
  const current = state.pinnedChannels?.[serverSrc] ?? [];
  const next = current.includes(channelName)
    ? current.filter((c) => c !== channelName)
    : [...current, channelName];
  setState("pinnedChannels", serverSrc, next);
}

export async function previewServer(serverSrc) {
  const res = await fetch(`https://${serverSrc}/info`);

  if (!res.ok) {
    throw new Error(`Failed to load server info (${res.status})`);
  }

  const data = await res.json();

  return {
    src: serverSrc,
    name: data.server?.name ?? serverSrc,
    icon: data.server?.icon || null,
    banner: data.server?.banner || null,
    owner: data.server?.owner ?? null,
    stats: {
      connectedUsers: data.stats?.connected_users ?? 0,
      totalUsers: data.stats?.total_users ?? 0,
      totalChannels: data.stats?.total_channels ?? 0,
      totalRoles: data.stats?.total_roles ?? 0,
    },
  };
}
let savedState;

const savedRaw = takeBootItem("state");
try {
    savedState = JSON.parse(savedRaw || "{}");
} catch (err) {
    console.error("Saved state is corrupted, resetting it", err);
    setItem("state_corrupt_backup", savedRaw);
    savedState = {};
}
void cleanupOrphanedUserStates();
const activeAccount = getActiveAccountData();
const activeToken = activeAccount?.access_token || null;
export const sidebarOwner = activeAccount?.user?.id ?? null;

function readUserState(key) {
  if (!key) return null;
  try {
    const raw = takeBootItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const savedUserState =
  readUserState(sidebarOwner != null ? `indigo_user_state:${sidebarOwner}` : null) ??
  readUserState(activeToken ? `indigo_user_state:${activeToken}` : null) ??
  {};

const nowValidators = Date.now();
const savedValidators = Object.fromEntries(
  Object.entries(savedState.validators ?? {}).filter(
    ([, entry]) => entry?.validator && entry.expiry > nowValidators,
  ),
);

const settings = {
  ...defaultState.settings,
  ...(savedState.settings ?? {}),
};
// These used to default to "hover"; move saved defaults to the new "always" once.
if (!settings.animationsDefaultAlways) {
  for (const key of [
    "animatedAvatars",
    "animatedOverlays",
    "animatedNameplates",
  ]) {
    if (settings[key] === "hover") settings[key] = "always";
  }
  settings.animationsDefaultAlways = true;
}

export const [state, setState] = createStore({
  servers:
    savedUserState.servers ??
    (activeToken ? null : savedState.servers) ??
    defaultState.servers,
  serverGroups:
    savedUserState.serverGroups ??
    (activeToken ? null : savedState.serverGroups) ??
    defaultState.serverGroups,
  current: {
    ...defaultState.current,
    ...((activeToken ? savedUserState.current : savedState.current) ?? {}),
  },
  serverChannels: {
    ...defaultState.serverChannels,
    ...(savedState.serverChannels ?? {}),
  },
  pinnedChannels: savedState.pinnedChannels ?? {},
    channelNicknames: savedState.channelNicknames ?? {},
  profileNotes: savedUserState.profileNotes ?? savedState.profileNotes ?? {},
  savedEmojis: Array.isArray(savedState.savedEmojis)
    ? savedState.savedEmojis
    : [],
  recentChannels: Array.isArray(savedState.recentChannels)
    ? savedState.recentChannels
    : [],
  editing: null,
  blocked: [],
  thirdBarContext: "members",
  searchQuery: "",
  theme: {
    ...defaultState.theme,
    ...(savedState.theme ?? {}),
  },
  settings,
  validators: savedValidators,
});

export const [serverBarWidth, setServerBarWidth] = createSignal(
  state.settings.serverBarWidth,
);

export function isDmsServer(src) {
  return !!src && src === state.settings?.dmsServer;
}

export const [firstBarWidth, setFirstBarWidth] = createSignal(
  state.settings.firstBarWidth,
);

export const [thirdBarWidth, setThirdBarWidth] = createSignal(
  state.settings.thirdBarWidth,
);

export var tempState = { rotur: {}, settings: { parsemdinstatuses: false }, preAckUnreadCounts: {} };
tempState.preAckUnreadCounts = {};

const dispose = createRoot((dispose) => {
    createEffect(() => {
        setState("settings", "firstBarWidth", firstBarWidth());
    });

    createEffect(() => {
        setState("settings", "thirdBarWidth", thirdBarWidth());
    });

    createEffect(() => {
        setState("settings", "serverBarWidth", serverBarWidth());
    });

    createEffect(() => {
      if (serverEmojis)
        tempState.serverEmojis = { ...serverEmojis };
    });

    return dispose;
});



window.tempState = tempState;
window.state = state;

setActiveServerSrcResolver(() => state.current?.server?.src);

export const [socketReady, setSocketReady] = createSignal(false);
export const [presenceStore, setPresenceStore] = createStore({});

const presenceUserIds = new Map();

const PRESENCE_TTL_MS = 30 * 60 * 1000;
const PRESENCE_PRUNE_MS = 60 * 1000;

function prunePresenceStore() {
  const cutoff = Date.now() - PRESENCE_TTL_MS;
  let removed = 0;

  for (const username of Object.keys(presenceStore)) {
    const entry = presenceStore[username];
    if (entry && (entry._seenAt ?? 0) < cutoff) {
      setPresenceStore(username, undefined);
      removed++;
    }
  }

  if (removed) {
    for (const [userId, username] of presenceUserIds) {
      if (!presenceStore[username]) presenceUserIds.delete(userId);
    }
  }

  return removed;
}

export { prunePresenceStore };

if (typeof window !== "undefined") {
  setInterval(prunePresenceStore, PRESENCE_PRUNE_MS);
}

function rememberPresenceUserId(userId, username) {
  if (userId != null && username) presenceUserIds.set(String(userId), username);
}

function presenceUsername(msg) {
  if (msg?.username) return msg.username;
  if (msg?.user_id != null) return presenceUserIds.get(String(msg.user_id)) ?? null;
  return null;
}

function stampVersion(url, version) {
  if (!url || version == null || version === "") return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${encodeURIComponent(version)}`;
}

function withoutQuery(url) {
  return typeof url === "string" ? url.split("?")[0] : url;
}

export function applyRoomState(msg) {
  const members = msg?.members ?? msg?.users;
  if (!Array.isArray(members)) return;
  for (const m of members) {
    if (!m?.username) continue;
    rememberPresenceUserId(m.user_id, m.username);
    setPresenceStore(m.username, (prev) => ({
      ...prev,
      presence: m.presence,
      activities: m.activities ?? [],
      status: m.status ?? "",
      data: m.data,
      _seenAt: Date.now(),
    }));
  }
}

export function applyMemberJoin(msg) {
  if (!msg?.username) return;
  rememberPresenceUserId(msg.user_id, msg.username);
  setPresenceStore(msg.username, (prev) => ({
    ...prev,
    presence: msg.presence ?? prev?.presence,
    status: msg.status ?? prev?.status,
    activities: msg.activities ?? prev?.activities ?? [],
    _seenAt: Date.now(),
  }));
}

export function applyStatusUpdate(msg) {
  const username = presenceUsername(msg);
  if (!username) return;
  rememberPresenceUserId(msg.user_id, username);
  setPresenceStore(username, (prev) => ({
    ...prev,
    presence: msg.presence ?? prev?.presence,
    status: msg.status ?? prev?.status,
    activities: msg.activities ?? prev?.activities ?? [],
    _seenAt: Date.now(),
  }));
}

export function applyProfileUpdate(msg) {
  const key = msg?.key;
  const value = msg?.value;
  const oldUsername = presenceUsername(msg);
  if (!oldUsername || !key) return;
  rememberPresenceUserId(msg.user_id, oldUsername);

  if (key === "username") {
    const newUsername = typeof value === "string" ? value : null;
    if (!newUsername || newUsername === oldUsername) return;
    rememberPresenceUserId(msg.user_id, newUsername);

    const previous = presenceStore[oldUsername];
    setPresenceStore(newUsername, (prev) => ({
      ...previous,
      ...prev,
      username: newUsername,
      _seenAt: Date.now(),
    }));
    setPresenceStore(oldUsername, undefined);

    patchConnectionMembers(oldUsername, { username: newUsername });
    patchAccountProfile({ oldUsername, username: newUsername });
    return;
  }

  if (key === "pfp") {
    const version = msg.version;
    const nextPfp =
      typeof value === "string" && /^https?:\/\//.test(value) ? value : undefined;

    setPresenceStore(oldUsername, (prev) => ({
      ...prev,
      ...(nextPfp ? { pfp: nextPfp } : {}),
      ...(version != null ? { pfpVersion: version } : {}),
      _seenAt: Date.now(),
    }));

    const pfpFor = (member) =>
      stampVersion(
        nextPfp ??
          withoutQuery(member.pfp) ??
          `https://avatars.rotur.dev/${encodeURIComponent(oldUsername)}`,
        version,
      );

    patchConnectionMembers(oldUsername, (member) => ({
      pfp: pfpFor(member),
    }));
    patchAccountProfile({
      oldUsername,
      pfp: pfpFor({ pfp: nextPfp }),
    });
    return;
  }

  if (key === "display_name") {
    const displayName = value ?? null;
    setPresenceStore(oldUsername, (prev) => ({
      ...prev,
      display_name: displayName,
      _seenAt: Date.now(),
    }));
    patchConnectionMembers(oldUsername, { display_name: displayName });
    return;
  }

  if (key === "sys.banner") {
    setPresenceStore(oldUsername, (prev) => ({ ...prev, banner: value ?? null, _seenAt: Date.now() }));
    patchConnectionMembers(oldUsername, { banner: value ?? null });
    return;
  }

  if (key === "sys.overlay") {
    setPresenceStore(oldUsername, (prev) => ({ ...prev, overlay: value ?? null, _seenAt: Date.now() }));
    patchConnectionMembers(oldUsername, { overlay: value ?? null });
    return;
  }

  if (key === "sys.group") {
    setPresenceStore(oldUsername, (prev) => ({ ...prev, group: value ?? null, _seenAt: Date.now() }));
    patchConnectionMembers(oldUsername, { group: value ?? null });
  }
}

export var conn;
export function setConn(c) {
  conn = c;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openMessageLink({ host, channel, threadId, id }) {
  const alreadyThere =
    state.current.server?.src === host &&
    state.current.channel === channel &&
    (state.current.thread?.id ?? null) === (threadId ?? null);

  if (!alreadyThere) {
    await switchToChannel(host, channel, threadId);
    await sleep(300);
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const list = tempState.virtMsgList;
    if (list?.jumpToMessage) {
      try {
        const result = await list.jumpToMessage(id);
        if (result !== false) return;
      } catch {}
    }
    await sleep(250);
  }
}

export function clearJoinUrl() {
  const params = new URLSearchParams(window.location.search);

  params.delete("s");
  params.delete("c");
  params.delete("t");
  params.delete("m");
  params.delete("message");

  const query = params.toString();

  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}

export const [connectFailed, setConnectFailed] = createSignal(false);

let connectSeq = 0;

// resolves with "ready", "failed" or "superseded" (a newer connect request
// took over, so this attempt should stop quietly instead of trying other servers)
function waitForConnection(seq, timeout = 15000) {
  return new Promise((resolve) => {
    const started = Date.now();
    let interval;

    const settle = (outcome) => {
      clearInterval(interval);
      resolve(outcome);
    };

    const check = () => {
      if (seq !== connectSeq) return settle("superseded");

      const status = conn?.status?.();
      if (status === "ready") return settle("ready");
      if (status === "error" || status === "closed") return settle("failed");
      if (Date.now() - started >= timeout) return settle("failed");
    };

    interval = setInterval(check, 50);
    check();
  });
}

function connectTo(server) {
  const seq = ++connectSeq;

  if (tempState.rotur?.token) {
    conn.connect(server, tempState.rotur.token);
  } else {
    conn.connectCracked(server, {
      username: "guest",
      password: "guest",
    });
  }

  return seq;
}

// connects to `server`; if it never comes up (after its retries), moves on to
// the next saved server, one at a time. resolves with the server that got
// ready, or null if none did.
export async function connectUntilReady(server) {
  setConnectFailed(false);

  const servers = state.servers.filter((s) => s?.src);
  const tried = new Set();
  let target = server;
  let first = true;

  for (;;) {
    tried.add(target.src);
    if (first) {
      setState("current", { server: { ...target } });
      first = false;
    } else {
      // falling back to another server: don't carry the old channel over
      setState("current", {
        server: { ...target },
        channel: null,
        thread: null,
      });
    }

    const seq = connectTo(target);
    const outcome = await waitForConnection(seq);
    if (outcome === "ready") return target;
    if (outcome === "superseded") return null;

    const index = servers.findIndex((s) => s.src === target.src);
    const next = [
      ...servers.slice(index + 1),
      ...servers.slice(0, Math.max(0, index)),
    ].find((s) => !tried.has(s.src));

    if (!next) {
      setConnectFailed(true);
      return null;
    }

    tempState.notify?.({
      icon: "error",
      text: `Couldn't connect to ${target.name || target.src}, trying ${next.name || next.src}.`,
    });

    target = next;
  }
}

export async function switchToChannel(server, channel, threadId, messageId) {
  const src =
    typeof server === "string" ? server : (server?.src ?? server?.url);
  let normalizedServer = state.servers.find((s) => s.src === src);
  if (!normalizedServer) {
    normalizedServer =
      typeof server === "object" ? { ...server, src } : { src };
    setState("servers", (servers) => [...servers, normalizedServer]);
  }
  const previousServer = state.current.server?.src;
  if (previousServer !== normalizedServer.src || conn?.status() !== "ready") {
    const requested = { ...normalizedServer };
    setState("current", {
      server: requested,
      channel:
        channel || state.serverChannels?.[normalizedServer.src] || null,
      thread: null,
    });
    const connected = await connectUntilReady(requested);
    if (!connected) return;
    normalizedServer =
      state.servers.find((s) => s.src === connected.src) ?? connected;
    if (connected.src !== requested.src) {
      // the requested server never came up; we're on another one now
      channel = null;
      threadId = undefined;
      messageId = undefined;
    }
  } else {
    setState("current", { server: { ...normalizedServer } });
  }
  const resolvedChannel =
    channel ||
    state.serverChannels?.[normalizedServer.src] ||
    conn.channels?.()?.find((c) => c.type !== "separator" && c.type !== "link")?.name ||
    null;

  setState("current", "channel", resolvedChannel);
  if (normalizedServer.src && resolvedChannel) {
    setState("serverChannels", normalizedServer.src, resolvedChannel);
    recordRecentChannel(normalizedServer.src, resolvedChannel);
  }

  if (threadId) {
    const channels = conn.channels?.() ?? [];
    const parentChannel = channels.find((ch) => ch.name === channel);
    const thread =
      parentChannel?.threads?.find((t) => t.id === threadId) ?? null;
    setState("current", "thread", thread);
  } else {
    setState("current", "thread", null);
  }

  if (messageId) {
    await sleep(500);
    await openMessageLink({ host: normalizedServer.src, channel: resolvedChannel, threadId, id: messageId });
  }
}

export const [thirdBarCollapsed, setThirdBarCollapsed] = createSignal(false);
export const [urlDeepLinkActive, setUrlDeepLinkActive] = createSignal(false);
export const [pendingServerJoin, setPendingServerJoin] = createSignal(null);

export const [isMobile, setIsMobile] = createSignal(false);
export const [mobileView, setMobileView] = createSignal("channels");

if (typeof window !== "undefined") {
  const mediaQuery = window.matchMedia("(max-width: 1000px)");
  setIsMobile(mediaQuery.matches);
  mediaQuery.addEventListener?.("change", (e) => {
    const matches = e.matches;
    setIsMobile(matches);
    if (!matches) {
      setMobileView("channels");
    }
  });
}

export async function logout() {
  tempState.conn?.close?.();
  await tempState.rotur?.signOut();
  const { flushStorage } = await import("./core/storage/kv.js");
  await flushStorage();
  window.location.reload();
}
