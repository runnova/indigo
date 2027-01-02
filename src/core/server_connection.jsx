import { createSignal } from "solid-js";

import { state, setState, setUnreads, setLoaded, unreads, isDmsServer } from "../App";
import { createStore, reconcile, produce } from "solid-js/store";
import {
  getAccounts,
  switchAccount,
  startCodeLogin,
  waitForCodeLogin,
  signInWithTokens,
} from "./accounts";
import { avatarUrl } from "./avatars.js";
import { readServerCache, writeServerCache } from "./storage/serverCache.js";
import { isMessagePing } from "./messagePings.js";
import { playPingSound } from "./pingSound.js";
import { notifyForMessage } from "./osNotifications.js";
import { syncPushOwners } from "./pushNotifications.js";

export const [serverEmojis, setServerEmojis] = createStore({});
export const [serverStickers, setServerStickers] = createStore({});

export const connections = new Map();

export const ROTUR_APP = "app_8e2233f6e4b5a577";
export const ROTUR_PERMISSIONS = [
  "account:profile",
  "account:settings",
  "account:view",
  "account:signins",
  "credits:view",
  "credits:manage",
  "credits:daily",
  "friends:view",
  "friends:manage",
  "friends:request",
  "friends:accept",
  "friends:remove",
  "friends:cancel",
  "status:update",
  "notifications:view",
  "notifications:receive",
  "validators:generate",
  "signing:keys",
  "signing:private",
  "encryption:keys",
  "blocked:view",
  "blocked:manage",
  "cosmetics:view",
  "cosmetics:equip",
  "cosmetics:buy",
];

const pinned = new Set();
const [connVersion, bumpConn] = createSignal(0);

function sendOn(connection, payload) {
  const ws = connection.ws;
  if (
    !ws ||
    ws.readyState !== WebSocket.OPEN ||
    connection.state.status !== "ready"
  ) {
    connection.pending.push(payload);
    return;
  }
  ws.send(JSON.stringify(payload));
}

function createView(connection) {
  const s = connection.state;
  const [status, setStatus] = createSignal(s.status);
  const [error, setError] = createSignal(null);
  const [serverInfo, setServerInfo] = createSignal(null);
  const [me, setMe] = createSignal(null);
  const [channels, setChannels] = createSignal([]);
  const [roles, setRoles] = createSignal([]);
  const [emojis, setEmojis] = createSignal([]);
  const [members, setMembers] = createSignal([]);
  const [membersOnline, setMembersOnline] = createSignal([]);
  const [lastEvent, setLastEvent] = createSignal(null);

  return {
    status,
    error,
    serverInfo,
    me,
    channels,
    roles,
    emojis,
    members,
    membersOnline,
    lastEvent,
    send: (payload) => sendOn(connection, payload),
    emit: (packet) => setLastEvent({ ...packet, _ts: Date.now() }),
    sync() {
      setStatus(s.status);
      setError(s.error ?? null);
      setServerInfo(s.serverInfo);
      setMe(s.me);
      setChannels(s.channels);
      setRoles(s.roles);
      setEmojis(s.emojis);
      setMembers(s.members);
      setMembersOnline(s.membersOnline);
    },
  };
}

export function getConnectionView(src) {
  connVersion();
  return connections.get(src)?.view ?? null;
}

export function pinServer(src) {
  pinned.add(src);
  if (connections.has(src)) return;
  if (src === state.current.server?.src) return;

  openIdle(src);
}
export const removeToken = () => tempState.rotur?.signOut();

export async function fetchRoturValidator(validatorKey) {
  const FIVE_MINUTES = 5 * 60 * 1000;
  const now = Date.now();

  const cached = state.validators?.[validatorKey];

  if (cached && cached.expiry > now) {
    return cached.validator;
  }

  if (!tempState.rotur?.token) {
    throw new Error("Not signed in to Rotur");
  }

  const data = await tempState.rotur.validators.generate(validatorKey);

  if (!data?.validator) {
    throw new Error("Rotur response missing validator field");
  }

  setState("validators", validatorKey, {
    validator: data.validator,
    expiry: Date.now() + FIVE_MINUTES,
  });

  return data.validator;
}

function showSigninDialog() {
  return new Promise((resolve, reject) => {
    const accounts = getAccounts().filter((a) => a?.data?.access_token);
    const dialog = document.createElement("dialog");
    dialog.className = "rotur-login-prompt";
    dialog.innerHTML = `
      <form method="dialog">
      <img class="rotur-login-icon" src="https://rotur.dev/Rotur%20Logo.png">

        <h1>Sign in with Rotur to continue to Indigo.</h1>
        <div class="rotur-saved-accounts" hidden></div>
        <button class="rotur-signin-button" value="signin">Add an account
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
          <path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
        </svg>
        </button>
        <button type="button" class="rotur-code-login-button">Login by Code</button>
        <div class="rotur-code-login" hidden>
          <p class="rotur-code-hint">Open <a href="https://rotur.dev/link" target="_blank" rel="noreferrer">rotur.dev/link</a> and enter this code:</p>
          <div class="rotur-code" hidden></div>
          <p class="rotur-code-status"></p>
        </div>
        <small>Rotur is a third party service, <br>please read their policy before use.</small>
      </form>
    `;

    const accountsContainer = dialog.querySelector(".rotur-saved-accounts");
    if (accounts.length > 0 && accountsContainer) {
      accountsContainer.hidden = false;

      const label = document.createElement("span");
      label.className = "rotur-saved-accounts-label";
      label.textContent = "Continue as";
      accountsContainer.appendChild(label);

      const list = document.createElement("div");
      list.className = "rotur-saved-accounts-list";

      for (const account of accounts) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "rotur-account-card";
        card.addEventListener("click", () => {
          switchAccount(account.data.access_token);
        });

        const avatar = document.createElement("img");
        avatar.className = "rotur-account-avatar";
        avatar.src = avatarUrl(account.username, { pfp: account.pfp });
        avatar.alt = account.username || "Account";

        const name = document.createElement("span");
        name.className = "rotur-account-name";
        name.textContent = account.username || "Unknown";

        card.appendChild(avatar);
        card.appendChild(name);
        list.appendChild(card);
      }

      accountsContainer.appendChild(list);
    }

    document.body.appendChild(dialog);

    const signInButton = dialog.querySelector(".rotur-signin-button");
    const codeButton = dialog.querySelector(".rotur-code-login-button");
    const codePanel = dialog.querySelector(".rotur-code-login");
    const codeLink = dialog.querySelector(".rotur-code-hint a");
    const codeEl = dialog.querySelector(".rotur-code");
    const codeStatus = dialog.querySelector(".rotur-code-status");
    let codeController = null;
    let tokenFromCode = null;

    const resetCodeLogin = () => {
      codeController?.abort();
      codeController = null;
      codePanel.hidden = true;
      codeEl.hidden = true;
      codeEl.textContent = "";
      codeButton.textContent = "Login by Code";
      signInButton.disabled = false;
    };

    codeButton.addEventListener("click", async () => {
      if (codeController) {
        resetCodeLogin();
        return;
      }

      const controller = new AbortController();
      codeController = controller;
      codeButton.textContent = "Cancel Login by Code";
      signInButton.disabled = true;
      codePanel.hidden = false;
      codeEl.hidden = true;
      codeEl.textContent = "";
      codeLink.href = "https://rotur.dev/link";
      codeStatus.textContent = "Getting a code...";
      codeStatus.classList.remove("rotur-code-error");

      try {
        const started = await startCodeLogin();
        if (codeController !== controller) return;

        codeLink.href =
          started.verification_uri_complete ||
          started.verification_uri ||
          "https://rotur.dev/link";
        codeEl.textContent = started.code;
        codeEl.hidden = false;
        codeStatus.textContent = "Waiting for approval...";

        const tokens = await waitForCodeLogin(started.code, started.secret, {
          signal: controller.signal,
        });
        if (codeController !== controller) return;

        codeStatus.textContent = "Signing in...";
        await signInWithTokens(tokens);
        if (codeController !== controller) return;

        tokenFromCode = tokens.access_token;
        codeController = null;
        dialog.close("signin");
      } catch (err) {
        if (err?.name === "AbortError" || controller.signal.aborted) return;
        if (codeController !== controller) return;
        codeController = null;
        codeButton.textContent = "Login by Code";
        signInButton.disabled = false;
        codeStatus.textContent = err?.message || "Code sign-in failed";
        codeStatus.classList.add("rotur-code-error");
      }
    });

    dialog.addEventListener("close", async () => {
      const action = dialog.returnValue;
      codeController?.abort();
      codeController = null;
      dialog.remove();

      if (action !== "signin") {
        reject(new Error("Sign-in cancelled"));
        return;
      }

      if (tokenFromCode) {
        resolve(tokenFromCode);
        return;
      }

      try {
        const token = await requestRoturToken();
        resolve(token);
      } catch (error) {
        reject(error);
      }
    });

    dialog.showModal();
  });
}

async function requestRoturToken() {
  await tempState.rotur.signIn();
  return tempState.rotur.token;
}

const sleepers = new Map();
const DEEP_SLEEP_POLL_MS = 60 * 1000;
const DEEP_SLEEP_SWEEP_MS = 30 * 1000;

function deepSleepDelay() {
  return (state.settings.deepSleepMinutes ?? 10) * 60 * 1000;
}

function deepSleepEnabled() {
  return deepSleepDelay() > 0;
}

function neverSleeps(src) {
  return pinned.has(src) || isDmsServer(src);
}

function pollable(src) {
  if (!deepSleepEnabled() || neverSleeps(src)) return false;
  const server = state.servers.find((s) => s.src === src);
  return Boolean(server?.session_token && server.unreads_http);
}

function isStale(src) {
  const last = state.lastActive?.[src] ?? 0;
  return Date.now() - last > deepSleepDelay();
}

function canSleep(src) {
  return pollable(src) && isStale(src);
}

function markUsed(src) {
  setState("lastActive", (prev) => ({ ...prev, [src]: Date.now() }));
}

const PERSIST_DELAY_MS = 800;

const trackedStateKinds = [
  "members",
  "membersOnline",
  "channels",
  "roles",
  "emojis",
  "stickers",
  "serverInfo",
];

const offloadedKinds = ["members", "membersOnline"];

const isEmptyListValue = (value) =>
  value == null ||
  (Array.isArray(value)
    ? value.length === 0
    : typeof value === "object" && Object.keys(value).length === 0);

function needsPersist(connection) {
  const s = connection.state;
  const last = connection.persistedRefs ?? {};
  return trackedStateKinds.some((kind) => s[kind] !== last[kind]);
}

function scheduleConnectionPersist(connection) {
  if (!connection) return;
  if (connection.persistTimer != null) clearTimeout(connection.persistTimer);
  connection.persistTimer = setTimeout(() => {
    connection.persistTimer = null;
    void flushConnectionPersist(connection);
  }, PERSIST_DELAY_MS);
}

function flushConnectionPersist(connection) {
  if (!connection) return Promise.resolve();
  if (connection.persistTimer != null) {
    clearTimeout(connection.persistTimer);
    connection.persistTimer = null;
  }

  const last = (connection.persistedRefs ??= {});
  const s = connection.state;
  const jobs = [];

  for (const kind of trackedStateKinds) {
    const value = s[kind];
    if (value === undefined || value === last[kind]) continue;
    if (
      connection.listsDropped &&
      offloadedKinds.includes(kind) &&
      isEmptyListValue(value)
    ) {
      last[kind] = value;
      continue;
    }
    last[kind] = value;
    jobs.push(writeServerCache(connection.src, kind, value));
  }

  if (!jobs.length) return connection.persisting ?? Promise.resolve();

  connection.persisting = Promise.allSettled(jobs)
    .catch(() => {})
    .finally(() => {
      connection.persisting = null;
    });
  return connection.persisting;
}

const staleRequests = {
  members: { cmd: "users_list" },
  membersOnline: { cmd: "users_online" },
};

function dropConnectionLists(connection) {
  if (!connection || connection.listsDropped) return;

  void flushConnectionPersist(connection);

  const s = connection.state;
  connection.listsDropped = true;
  connection.staleKinds ??= new Set();

  for (const kind of offloadedKinds) {
    s[kind] = [];
  }

  connection.persistedRefs = {
    ...(connection.persistedRefs ?? {}),
    members: s.members,
    membersOnline: s.membersOnline,
  };

  connection.view?.sync();
}

function resumeConnectionLists(connection) {
  if (!connection?.listsDropped) return;

  connection.listsDropped = false;
  const stale = connection.staleKinds ?? new Set();
  connection.staleKinds = null;

  void hydrateConnectionCache(connection).then(() => {
    if (connections.get(connection.src) !== connection) return;
    if (connection.listsDropped) return;
    if (connection.state.status !== "ready") return;
    if (connection.ws?.readyState !== WebSocket.OPEN) return;

    for (const kind of stale) {
      const payload = staleRequests[kind];
      if (payload) sendOn(connection, payload);
    }
  });
}

function skipDroppedList(connection, ...kinds) {
  if (!connection.listsDropped) return false;
  for (const kind of kinds) connection.staleKinds?.add(kind);
  return true;
}

const isEmptyList = (value) => !Array.isArray(value) || value.length === 0;
const isEmptyObject = (value) =>
  !value || typeof value !== "object" || Object.keys(value).length === 0;
const hasServerEmojis = (src) =>
  Array.isArray(serverEmojis[src]) && serverEmojis[src].length > 0;
const hasServerStickers = (src) =>
  !!serverStickers[src] && Object.keys(serverStickers[src]).length > 0;

async function hydrateConnectionCache(connection) {
  const src = connection.src;

  const [emojis, stickers, members, membersOnline, channels, roles, serverInfo] =
    await Promise.all([
      readServerCache(src, "emojis"),
      readServerCache(src, "stickers"),
      readServerCache(src, "members"),
      readServerCache(src, "membersOnline"),
      readServerCache(src, "channels"),
      readServerCache(src, "roles"),
      readServerCache(src, "serverInfo"),
    ]).catch(() => []);

  if (connections.get(src) !== connection) return;

  const s = connection.state;
  const last = (connection.persistedRefs ??= {});
  const listsOffloaded = !!connection.listsDropped;
  let changed = false;

  if (Array.isArray(emojis) && isEmptyList(s.emojis) && !hasServerEmojis(src)) {
    s.emojis = emojis;
    setServerEmojis(src, emojis);
    last.emojis = emojis;
    changed = true;
  }
  if (stickers && isEmptyObject(s.stickers) && !hasServerStickers(src)) {
    s.stickers = stickers;
    setServerStickers(src, reconcile(stickers));
    last.stickers = stickers;
    changed = true;
  }
  if (!listsOffloaded && Array.isArray(members) && isEmptyList(s.members)) {
    s.members = members;
    last.members = members;
    changed = true;
  }
  if (!listsOffloaded && Array.isArray(membersOnline) && isEmptyList(s.membersOnline)) {
    s.membersOnline = membersOnline;
    last.membersOnline = membersOnline;
    changed = true;
  }
  if (Array.isArray(channels) && isEmptyList(s.channels)) {
    s.channels = channels;
    last.channels = channels;
    changed = true;
  }
  if (roles && isEmptyObject(s.roles)) {
    s.roles = roles;
    last.roles = roles;
    changed = true;
  }
  if (serverInfo !== undefined && s.serverInfo == null) {
    s.serverInfo = serverInfo;
    last.serverInfo = serverInfo;
    changed = true;
  }

  if (changed) syncActive(connection);
}

function cacheEmojiData(src, patch) {
  const connection = connections.get(src);

  for (const [key, value] of Object.entries(patch)) {
    void writeServerCache(src, key, value).catch(() => {});
    if (connection) {
      connection.persistedRefs = {
        ...(connection.persistedRefs ?? {}),
        [key]: value,
      };
    }
  }
}

async function hydrateEmojiData(src) {
  const connection = connections.get(src);
  if (!connection) return;
  return hydrateConnectionCache(connection);
}

function applyUnreadsPayload(src, unreadsMap) {
  const dms = isDmsServer(src);
  const openChannel =
    src === state.current.server?.src ? state.current.channel : null;
  setUnreads("servers", src, (prev) => {
    const next = { ...prev };

    for (const [name, info] of Object.entries(unreadsMap ?? {})) {
      const isOpen = !!openChannel && name === openChannel;
      const count = isOpen ? 0 : (info.unread_count ?? 0);
      next[name] = {
        ...prev?.[name],
        count,
        ping_count: isOpen ? 0 : dms ? count : (info.ping_count ?? 0),
      };
    }

    return next;
  });
}

class SessionExpired extends Error {}

async function fetchUnreadsHttp(src, entry, signal) {
  const server = state.servers.find((s) => s.src === src);
  const headers = { Authorization: `Bearer ${server.session_token}` };
  if (entry.etag) headers["If-None-Match"] = entry.etag;

  const res = await fetch(`https://${src}/unreads`, { headers, signal });

  if (res.status === 304) return null;
  if (res.status === 401 || res.status === 403) throw new SessionExpired();
  if (!res.ok) throw new Error(`unreads ${res.status}`);

  entry.etag = res.headers.get("ETag");
  return res.json();
}

function expireSession(src) {
  const idx = state.servers.findIndex((s) => s.src === src);
  if (idx !== -1) setState("servers", idx, "session_token", null);
  stopSleepPoll(src);
  openIdle(src);
}

async function refreshServerInfo(src, signal) {
  const res = await fetch(`https://${src}/info`, { signal });
  if (!res.ok) return;

  const data = await res.json();
  const name = data.server?.name;
  const icon = data.server?.icon || null;
  const idx = state.servers.findIndex((s) => s.src === src);
  if (idx === -1) return;

  if (name && state.servers[idx].name !== name) {
    setState("servers", idx, "name", name);
  }
  if (state.servers[idx].icon !== icon) {
    setState("servers", idx, "icon", icon);
  }
}

function startSleepPoll(src) {
  if (sleepers.has(src)) return;

  setUnreads("servers", src, (prev) => prev ?? { online: false });

  const entry = {
    timer: null,
    controller: null,
    stopped: false,
    infoDone: false,
    etag: null,
  };
  sleepers.set(src, entry);

  const tick = async () => {
    entry.controller = new AbortController();
    const { signal } = entry.controller;

    try {
      if (!entry.infoDone) {
        entry.infoDone = true;
        await refreshServerInfo(src, signal).catch(() => {});
      }
      const data = await fetchUnreadsHttp(src, entry, signal);
      if (entry.stopped) return;
      if (data) applyUnreadsPayload(src, data.unreads);
      setUnreads("servers", src, "online", true);
    } catch (err) {
      if (entry.stopped) return;
      if (err instanceof SessionExpired) {
        expireSession(src);
        return;
      }
      setUnreads("servers", src, "online", false);
    }

    if (!entry.stopped) {
      entry.timer = setTimeout(tick, DEEP_SLEEP_POLL_MS);
    }
  };

  tick();
}

function stopSleepPoll(src) {
  const entry = sleepers.get(src);
  if (!entry) return;

  entry.stopped = true;
  clearTimeout(entry.timer);
  entry.controller?.abort();
  sleepers.delete(src);
}

function enterDeepSleep(src) {
  const connection = connections.get(src);

  if (connection) {
    if (connection.mode === "active") return;
    closeConnection(connection, { sleep: true });
  }

  startSleepPoll(src);
}

function openIdle(src) {
  const token = tempState.rotur?.token ?? null;
  createConnection(
    { src },
    token,
    token ? null : { username: "guest", password: "guest" },
  );
}

function sweepDeepSleep() {
  if (!deepSleepEnabled()) return;

  for (const connection of [...connections.values()]) {
    if (connection.mode === "active") continue;
    if (canSleep(connection.src)) enterDeepSleep(connection.src);
  }
}

setInterval(sweepDeepSleep, DEEP_SLEEP_SWEEP_MS);

export async function authenticate({
  handshake,
  roturToken,
  crackedUser,
  onToken,
}) {
  const authMode = handshake.auth_mode ?? "rotur";

  if (authMode === "cracked-only" || (authMode === "cracked" && crackedUser)) {
    if (!crackedUser) {
      throw new Error(
        "Server requires cracked auth but no credentials provided",
      );
    }

    return {
      cmd: "login",
      username: crackedUser.username,
      password: crackedUser.password,
    };
  }

  let token = roturToken;

  if (!token) {
    token = await showSigninDialog();
    if (onToken) {
      onToken(token);
    }
  }

  const validator = await fetchRoturValidator(handshake.validator_key);

  return {
    cmd: "auth",
    client: state.settings.clientName || "Indigo",
    device: state.settings.deviceType || "computer",
    validator,
  };
}
export function reconnectServer(src) {
  const connection = connections.get(src);

  if (!connection) return false;

  if (connection.reconnectTimer) {
    clearTimeout(connection.reconnectTimer);
    connection.reconnectTimer = null;
  }

  connection.reconnectAttempts = 0;
  connection.state.status = "connecting";
  connection.state.error = null;

  syncActive(connection);

  if (
    connection.ws &&
    connection.ws.readyState !== WebSocket.CLOSED &&
    connection.ws.readyState !== WebSocket.CLOSING
  ) {
    connection.ws.close();
  } else {
    openSocket(connection);
  }

  return true;
}

export function ensureConnected(
  server,
  { roturToken = null, crackedUser = null } = {},
) {
  const src = server.src;

  if (connections.has(src)) return connections.get(src);
  if (sleepers.has(src)) return null;

  if (canSleep(src)) {
    startSleepPoll(src);
    return null;
  }

  if (!shouldKeepIdle(src)) {
    if (pollable(src) && getIdlePolicy() !== "none") startSleepPoll(src);
    return null;
  }

  return createConnection(server, roturToken, crackedUser);
}

function openSocket(connection) {
  let ws;

  try {
    ws = new WebSocket(`wss://${connection.src}`);
  } catch {
    connection.state.error =
      "Failed to connect to " + connection.src + ". It may be down.";
    connection.state.status = "error";
    syncActive(connection);
    handleDisconnect(connection);
    return;
  }

  connection.ws = ws;
  if (connection.mode === "active") {
    connection.ui?.setSocket?.(ws);
  }

  ws.onopen = () => {
    connection.state.status = "handshake";
    syncActive(connection);
  };

  ws.onmessage = (ev) => {
    const packet = JSON.parse(ev.data);

    handlePacket(connection, packet);
  };

  ws.onerror = () => {
    connection.state.error =
      "Failed to connect to " + connection.src + ". It may be down.";

    syncActive(connection);
  };

  ws.onclose = () => {
    handleDisconnect(connection);
  };
}

function getIdlePolicy() {
  return state.settings.idleConnections ?? "keep";
}

function shouldKeepIdle(src) {
  if (neverSleeps(src)) return true;
  switch (getIdlePolicy()) {
    case "none":
      return false;
    case "dms":
      return isDmsServer(src);
    case "keep":
    default:
      return true;
  }
}

function closeConnection(connection, { sleep = false } = {}) {
  if (connection.reconnectTimer) {
    clearTimeout(connection.reconnectTimer);
    connection.reconnectTimer = null;
  }

  void flushConnectionPersist(connection);

  connections.delete(connection.src);
  bumpConn((v) => v + 1);
  if (!sleep) setUnreads("servers", connection.src, "online", false);

  const ws = connection.ws;

  if (ws) {
    ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
    try {
      ws.close();
    } catch {}
  }

  connection.ws = null;
  connection.pending.length = 0;
  if (connection.persistTimer != null) {
    clearTimeout(connection.persistTimer);
    connection.persistTimer = null;
  }

  const s = connection.state;
  s.members = [];
  s.membersOnline = [];
  s.channels = [];
  s.roles = [];
  s.emojis = [];
  s.stickers = {};
  s.serverInfo = null;
  connection.persistedRefs = {};
  connection.lastEvent = null;

  setServerEmojis(
    produce((store) => {
      delete store[connection.src];
    }),
  );
  setServerStickers(
    produce((store) => {
      delete store[connection.src];
    }),
  );
}

export function applyIdlePolicy() {
  for (const connection of [...connections.values()]) {
    if (connection.mode === "active") continue;

    const src = connection.src;

    if (!shouldKeepIdle(src)) {
      if (pollable(src) && getIdlePolicy() !== "none") enterDeepSleep(src);
      else closeConnection(connection);
    } else if (canSleep(src)) {
      enterDeepSleep(src);
    }
  }

  for (const src of [...sleepers.keys()]) {
    if (pollable(src)) continue;

    stopSleepPoll(src);

    if (shouldKeepIdle(src)) openIdle(src);
    else setUnreads("servers", src, "online", false);
  }
  const dms = state.settings.dmsServer;
  if (
    dms &&
    dms !== state.current.server?.src &&
    state.servers.some((s) => s.src === dms) &&
    !connections.has(dms)
  ) {
    stopSleepPoll(dms);
    openIdle(dms);
  }
}

function handleDisconnect(connection) {
  setUnreads("servers", connection.src, "online", false);

  if (connection.mode === "idle" && pollable(connection.src)) {
    enterDeepSleep(connection.src);
    return;
  }

  if (
    connection.mode === "active" &&
    connection.reconnectAttempts < connection.maxReconnectAttempts
  ) {
    connection.reconnectAttempts++;

    connection.state.status = "connecting";
    connection.state.error = null;

    syncActive(connection);

    connection.reconnectTimer = setTimeout(() => {
      openSocket(connection);
    }, 2000);

    return;
  }

  // out of retries: "error" only once we've actually given up, so callers
  // waiting on the connection know it's not coming back
  connection.state.status = connection.state.error ? "error" : "closed";

  syncActive(connection);
}
function createConnection(server, roturToken, crackedUser) {
  const connection = {
    src: server.src,
    roturToken,
    crackedUser,
    ws: null,
    mode: "idle",
    pending: [],
    reconnectAttempts: 0,
    maxReconnectAttempts: 2,
    reconnectTimer: null,
    persistTimer: null,
    persisting: null,
    listsDropped: true,
    staleKinds: null,
    state: {
      status: "connecting",
      error: null,
      serverInfo: null,
      me: null,
      channels: [],
      roles: [],
      emojis: [],
      stickers: {},
      members: [],
      membersOnline: [],
      loaded: false,
    },
  };
  stopSleepPoll(server.src);
  connection.view = createView(connection);
  connection.persistedRefs = {
    members: connection.state.members,
    membersOnline: connection.state.membersOnline,
    channels: connection.state.channels,
    roles: connection.state.roles,
    emojis: connection.state.emojis,
    stickers: connection.state.stickers,
    serverInfo: connection.state.serverInfo,
  };

  setUnreads("servers", server.src, (prev) => prev ?? { online: false });
  connections.set(server.src, connection);
  bumpConn((v) => v + 1);
  void hydrateConnectionCache(connection);

  openSocket(connection);

  return connection;
}
function syncActive(connection) {
  if (connection.mode !== "active") {
    dropConnectionLists(connection);
    void flushConnectionPersist(connection);
    connection.view?.sync();
    return;
  }

  connection.view?.sync();
  if (needsPersist(connection)) scheduleConnectionPersist(connection);

  const ui = connection.ui;

  if (!ui) return;

  ui.setStatus(connection.state.status);
  ui.setServerInfo(connection.state.serverInfo);
  ui.setMe(connection.state.me);
  ui.setChannels(connection.state.channels);
  ui.setRoles(connection.state.roles);
  ui.setEmojis(connection.state.emojis);
  ui.setMembers(connection.state.members);
  ui.setMembersOnline(connection.state.membersOnline);
  ui.setError(connection.state.error ?? null);
}

function matchesUser(user, ref, fallbackName) {
  if (!user) return false;
  if (ref?.id != null && user.id === ref.id) return true;
  const name = ref?.username ?? fallbackName;
  return !!name && user.username?.toLowerCase() === name.toLowerCase();
}

function applyUserPatch(connection, ref, patch) {
  if (!patch || !Object.keys(patch).length) return;
  if (skipDroppedList(connection, "members", "membersOnline")) return;
  const username = typeof ref === "string" ? ref : ref?.username;
  const merge = (u) => (matchesUser(u, ref, username) ? { ...u, ...patch } : u);
  connection.state.members = connection.state.members.map(merge);
  connection.state.membersOnline = connection.state.membersOnline.map(merge);
  if (matchesUser(connection.state.me, ref, username)) {
    connection.state.me = { ...connection.state.me, ...patch };
  }
  syncActive(connection);
}

function patchChannelVoiceState(connection, channelName, updater) {
  if (!channelName) return;
  let changed = false;
  const next = connection.state.channels.map((ch) => {
    if (ch?.name !== channelName) return ch;
    const current = Array.isArray(ch.voice_state) ? ch.voice_state : [];
    const updated = updater(current);
    if (updated === current) return ch;
    changed = true;
    return { ...ch, voice_state: updated };
  });
  if (changed) {
    connection.state.channels = next;
    syncActive(connection);
  }
}

// The chat server's user objects don't carry cosmetics (nameplates, typing
// text, ...): the client fetches those from Rotur. Keep the ones we already
// have on the members when the server sends a fresh list, so the list doesn't
// wipe every nameplate until the next fetch.
function withKnownCosmetics(previous, next) {
  if (!Array.isArray(next)) return next;
  const cosmeticsByName = new Map();
  for (const user of previous ?? []) {
    if (user?.username && user.cosmetics) {
      cosmeticsByName.set(user.username.toLowerCase(), user.cosmetics);
    }
  }
  if (!cosmeticsByName.size) return next;
  return next.map((user) => {
    if (user?.username === undefined || user.cosmetics) return user;
    const cosmetics = cosmeticsByName.get(user.username.toLowerCase());
    return cosmetics ? { ...user, cosmetics } : user;
  });
}

export function patchConnectionMembers(username, patch) {
  if (!username || !patch) return;
  const target = username.toLowerCase();

  for (const connection of connections.values()) {
    const resolve = typeof patch === "function" ? patch : () => patch;
    let changed = false;

    const apply = (list) => {
      let dirty = false;
      const next = (list ?? []).map((u) => {
        if (!u?.username || u.username.toLowerCase() !== target) return u;
        const update = resolve(u);
        if (!update) return u;
        dirty = true;
        return { ...u, ...update };
      });
      if (dirty) {
        changed = true;
        return next;
      }
      return list;
    };

    const members = apply(connection.state.members);
    const online = apply(connection.state.membersOnline);

    const me = connection.state.me;
    if (me?.username?.toLowerCase() === target) {
      const update = resolve(me);
      if (update) {
        changed = true;
        connection.state.me = { ...me, ...update };
      }
    }

    if (!changed) continue;
    connection.state.members = members ?? connection.state.members;
    connection.state.membersOnline = online ?? connection.state.membersOnline;
    syncActive(connection);
  }
}

function handlePacket(connection, packet) {
  resolveWaiters(connection, packet);
  handlePacketInner(connection, packet);
  connection.view?.emit(packet);
}

function waitForPacket(connection, match, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const waiter = { match, resolve };

    waiter.timer = setTimeout(() => {
      connection.waiters = (connection.waiters ?? []).filter(
        (w) => w !== waiter,
      );
      reject(new Error("Timed out waiting for the server"));
    }, timeout);

    connection.waiters = [...(connection.waiters ?? []), waiter];
  });
}

function resolveWaiters(connection, packet) {
  if (!connection.waiters?.length) return;

  for (const waiter of [...connection.waiters]) {
    if (!waiter.match(packet)) continue;

    clearTimeout(waiter.timer);
    connection.waiters = connection.waiters.filter((w) => w !== waiter);
    waiter.resolve(packet);
  }
}

let nextListener = 0;

// Sends a packet to the DMs server and waits for the reply carrying the same
// listener, which the server echoes on both success and error responses.
export async function sendDmsPacket(payload, timeout = 10000) {
  const connection = connections.get(state.settings.dmsServer);
  if (!connection) throw new Error("Not connected to the DMs server");

  const listener = `indigo-dm-${++nextListener}`;
  const reply = waitForPacket(
    connection,
    (packet) => packet.listener === listener,
    timeout,
  );

  sendOn(connection, { ...payload, listener });

  const packet = await reply;
  if (packet.cmd === "error") {
    throw new Error(packet.val || "The DMs server refused that");
  }
  return packet;
}

const isLeaveReply = (packet) =>
  packet.cmd === "user_leave" &&
  (!!packet.val?.user || packet.val?.messages_deleted !== undefined);

export async function leaveServer(src, { deleteMessages = false } = {}) {
  const connection = connections.get(src);

  if (!connection) throw new Error("not connected to that server");

  const status = connection.state.status;
  if (status === "error" || status === "closed") {
    throw new Error(connection.state.error ?? "not connected to that server");
  }

  const reply = waitForPacket(connection, isLeaveReply);

  sendOn(connection, { cmd: "user_leave", delete_messages: deleteMessages });

  const packet = await reply;

  // the server drops the socket right after the reply; don't reconnect to a
  // server we are no longer a member of
  connection.reconnectAttempts = connection.maxReconnectAttempts;
  if (connection.mode !== "active") closeConnection(connection);

  return packet.val;
}

// opens a socket to a server (waking it from deep sleep if needed) and waits
// until it's ready, for one-off actions like leaving a server from the manage
// page. throws if it never comes up.
export async function connectForAction(
  server,
  { roturToken = null, crackedUser = null } = {},
  timeout = 15000,
) {
  const src = server.src;
  let connection = connections.get(src);

  if (!connection) {
    stopSleepPoll(src);
    connection = createConnection(server, roturToken, crackedUser);
  }

  const started = Date.now();

  while (Date.now() - started < timeout) {
    if (connections.get(src) !== connection) break;

    const status = connection.state.status;
    if (status === "ready") return connection;
    if (status === "error" || status === "closed") break;

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  if (connections.get(src) === connection && connection.state.status !== "ready") {
    closeConnection(connection);
  }

  throw new Error(connection.state.error ?? `Couldn't connect to ${src}`);
}

// forgets a server's live connection and sleep poll
export function dropServerConnection(src) {
  stopSleepPoll(src);

  const connection = connections.get(src);
  if (connection) closeConnection(connection);
}

// acks every unread channel on a server that has a ready socket
export function ackAllUnreads(src) {
  const connection = connections.get(src);
  if (!connection || connection.state.status !== "ready") return;

  const serverUnreads = unreads.servers?.[src] ?? {};

  for (const [channel, entry] of Object.entries(serverUnreads)) {
    if (channel === "online") continue;
    if (!(entry?.count > 0 || entry?.ping_count > 0)) continue;
    sendOn(connection, { cmd: "unreads_ack", channel });
  }
}

function handlePacketInner(connection, packet) {
  if (connection.mode === "active") {
    connection.ui?.emit(packet);
  }

  switch (packet.cmd) {
    case "handshake": {
      const val = packet.val ?? {};

      const info = {
        src: connection.src,
        name: val.server?.name ?? connection.src,
        icon: val.server?.icon ?? null,
        banner: val.server?.banner ?? null,
        owner: val.server?.owner ?? null,
      };

      const serverIdx = state.servers.findIndex((s) => s.src === info.src);
      const unreadsHttp = (val.capabilities ?? []).includes("unreads_http_v1");

      if (serverIdx === -1) {
        setState("servers", (servers) => [
          ...servers,
          {
            src: info.src,
            name: info.name,
            icon: info.icon,
            owner: info.owner,
            unreads_http: unreadsHttp,
          },
        ]);
      } else {
        setState("servers", serverIdx, "unreads_http", unreadsHttp);
        setState("servers", serverIdx, "owner", info.owner);
      }

      connection.state.serverInfo = {
        ...info,
        limits: val.limits ?? {},
        attachments: val.attachments ?? null,
        auth_mode: val.auth_mode ?? "rotur",
        validator_key: val.validator_key ?? null,
        capabilities: val.capabilities ?? [],
        signing_url: val.signing_url ?? null,
        server_time: val.server_time ?? null,
      };

      connection.state.status = "authenticating";

      // A server's owner is who Rotur lets push for it, so tell push about new owners.
      void syncPushOwners();

      syncActive(connection);

      authenticate({
        handshake: val,
        roturToken: connection.roturToken,
        crackedUser: connection.crackedUser,
        onToken(token) {
          connection.roturToken = token;
        },
      })
        .then((packet) => {
          connection.ws.send(JSON.stringify(packet));
        })
        .catch((err) => {
          if (err.message === "Sign-in cancelled") {
            connection.reconnectAttempts = connection.maxReconnectAttempts;
          }
          connection.state.error = err.message;
          connection.state.status = "error";

          syncActive(connection);

          connection.ws?.close();
        });

      break;
    }

    case "auth_success":
      break;

    case "auth_error":
      connection.state.error = packet.val ?? "Authentication failed";

      connection.state.status = "error";

      syncActive(connection);

      connection.ws?.close();

      break;

    case "ready": {
      setUnreads("servers", connection.src, "online", true);
      connection.state.status = "ready";
      connection.state.error = null;
      connection.reconnectAttempts = 0;
      const readyVal = packet.val ?? {};
      connection.state.me = packet.user ?? readyVal.user ?? null;
      connection.state.channels = packet.channels ?? readyVal.channels ?? [];

      const readyIdx = state.servers.findIndex((s) => s.src === connection.src);
      const sessionToken = packet.session_token ?? readyVal.session_token;
      if (readyIdx !== -1 && sessionToken) {
        setState("servers", readyIdx, "session_token", sessionToken);
      }

      while (connection.pending.length) {
        connection.ws.send(JSON.stringify(connection.pending.shift()));
      }

      syncActive(connection);

      if (!connection.state.loaded) {
        connection.state.loaded = true;
        setLoaded({ done: true });
      }

      const echoedCapabilities = [
          "ping",
          "capabilities",
          "config_get",
          "config_update",
          "server_update",
          "server_stats",
          // "server_maintenance",
          // "webhook_create",
          "webhook_get",
          // "webhook_list",
          // "webhook_update",
          // "webhook_delete",
          // "webhook_regenerate",
          "channels_get",
          "channel_get",
          // "channel_create",
          // "channel_update",
          // "channel_move",
          // "channel_delete",
          "message_new",
          "message_signatures_v1",
          "message_get",
          "messages_batch",
          "message_replies",
          "messages_get",
          "messages_around",
          "messages_search",
          "pings_get",
          "message_edit",
          "message_delete",
          "message_pin",
          "message_unpin",
          "messages_pinned",
          "poll_vote",
          "poll_end",
          "poll_get",
          "unreads_get",
          "unreads_ack",
          "unreads_update",
          "threads_get",
          "thread_create",
          "thread_get",
          "thread_delete",
          "thread_update",
          "thread_join",
          "thread_leave",
          "thread_pin",
          "thread_unpin",
          "user_metadata_v1",
          "users_online",
          "users_list",
          "users_banned",
          "user_ban",
          "user_unban",
          "user_kick",
          "user_timeout",
          "user_update",
          "user_leave",
          "status_set",
          "status_get",
          "roles_list",
          "role_create",
          "role_update",
          "role_delete",
          "role_reorder",
          "user_roles_get",
          "user_roles_set",
          "role_edit",
          "self_role_add",
          "self_role_remove",
          "self_roles_list",
          "self_roles_reorder",
          "reaction_new",
          "reaction_delete",
          "emoji_add",
          "emoji_delete",
          "emoji_list",
          "emoji_get",
          "emoji_update",
          "sticker_add",
          "sticker_delete",
          "sticker_list",
          "sticker_get",
          "sticker_update",
          "asset_add",
          "asset_delete",
          "asset_get",
          "asset_list",
          "asset_update",
          "attachment_upload",
          "attachment_get",
          "attachment_list",
          "attachment_delete",
          "slash_register",
          "slash_list",
          "slash_call",
          "slash_signatures_v1",
          "slash_response",
          "voice_join",
          "voice_leave",
          "voice_mute",
          "voice_unmute",
          "voice_state",
          "report_create",
          "report_list",
          "report_resolve",
          "modlog_get",
          "modlog_summary",
          "access_mode_set",
          "access_mode_get",
          "whitelist_add",
          "whitelist_remove",
          "whitelist_list",
          "server_password_set",
          "application_submit",
          "application_list",
          "application_review",
          "application_delete",
          "invite_create",
          "invite_list",
          "invite_delete",
          // "plugin_list",
          // "plugin_get",
          // "plugin_install",
          // "plugin_uninstall",
          // "plugin_enable",
          // "plugin_disable",
          // "plugin_reload",
          // "plugin_file_list",
          // "plugin_file_get",
          // "plugin_file_put",
          "typing",
          "server_side_embeds",
          "auth",
        ];

        connection.ws.send(
          JSON.stringify({
            cmd: "capabilities",
            val: echoedCapabilities,
          }),
        );

        const readyChannels = packet.channels ?? readyVal.channels ?? [];
        if (!readyChannels.length > 0)
          connection.ws.send(JSON.stringify({ cmd: "channels_get" }));
        connection.ws.send(JSON.stringify({ cmd: "users_list" }));
        connection.ws.send(JSON.stringify({ cmd: "users_online" }));
        connection.ws.send(JSON.stringify({ cmd: "roles_list" }));
        connection.ws.send(JSON.stringify({ cmd: "assets_get", type: "emoji" }));
        connection.ws.send(JSON.stringify({ cmd: "assets_get", type: "sticker" }));

        if (connection.mode !== "active") {
          connection.ws.send(JSON.stringify({ cmd: "unreads_get" }));
        }

      break;
    }
    case "channels_get":
      connection.state.channels = packet.val ?? packet.channels ?? [];
      syncActive(connection);
      break;

    case "roles_list":
      const rolesVal = packet.val ?? packet.roles ?? {};
      connection.state.roles = rolesVal.roles ?? rolesVal;
      syncActive(connection);
      break;

    case "emoji_list":
    case "asset_list":
    case "assets_get":
    case "sticker_list": {
      const assetVal = packet.val ?? {};
      const assetType =
        assetVal.type ??
        packet.type ??
        (packet.cmd === "sticker_list" ? "sticker" : "emoji");

      if (assetType === "sticker") {
        connection.state.stickers =
          packet.stickers ?? assetVal.stickers ?? {};
        setServerStickers(
          connection.src,
          reconcile(connection.state.stickers),
        );
        cacheEmojiData(connection.src, {
          stickers: connection.state.stickers,
        });
      } else {
        connection.state.emojis =
          packet.emojis ?? assetVal.emojis ?? assetVal.val ?? [];
        setServerEmojis(connection.src, connection.state.emojis);
        cacheEmojiData(connection.src, { emojis: connection.state.emojis });
      }
      syncActive(connection);
      break;
    }

    case "users_list":
      if (skipDroppedList(connection, "members")) break;
      connection.state.members = withKnownCosmetics(
        connection.state.members,
        packet.users ?? packet.val?.users ?? packet.val ?? [],
      );

      syncActive(connection);
      break;

    case "users_online":
      if (skipDroppedList(connection, "membersOnline")) break;
      connection.state.membersOnline = withKnownCosmetics(
        connection.state.membersOnline,
        packet.users ?? packet.val?.users ?? packet.val ?? [],
      );
      syncActive(connection);
      break;

    case "error":
      console.warn("[ws] server error:", packet.val, packet.src ?? "");
      break;

    case "rate_limit":
      console.warn("[ws] rate limited for", packet.length, "ms");
      break;
    case "unreads_get":
      applyUnreadsPayload(connection.src, packet.unreads ?? packet.val?.unreads ?? packet.val);
      break;

    case "unreads_update":
    case "unreads_ack": {
      const key = packet.thread_id ? `thread/${packet.thread_id}` : packet.channel;
      if (!key || !unreads.servers?.[connection.src]?.[key]) break;
      setUnreads("servers", connection.src, key, (entry) => ({
        ...entry,
        count: 0,
        ping_count: 0,
      }));
      break;
    }

    case "message_new": {
      const message = packet.message ?? packet.val ?? packet.data ?? null;
      const channelName = packet.channel;

      if (!message || !channelName || message.ephemeral) break;

      const me = connection.state.me;
      const username = me?.username?.toLowerCase();
      const author =
        typeof message.user === "string" ? message.user.toLowerCase() : null;
      if (username && author === username) break;

      const openHere =
        connection.mode === "active" &&
        connection.src === state.current.server?.src &&
        channelName === state.current.channel;

      const pinged =
        isDmsServer(connection.src) ||
        isMessagePing(message, me, connection.state.roles);

      if (openHere) {
        sendOn(connection, { cmd: "unreads_ack", channel: channelName });
        if (unreads.servers?.[connection.src]?.[channelName]) {
          setUnreads("servers", connection.src, channelName, (entry) => ({
            ...(entry ?? {}),
            count: 0,
            ping_count: 0,
          }));
        }
        if (document.hidden && pinged) {
          notifyForMessage(message, {
            src: connection.src,
            channel: channelName,
            me,
            roles: connection.state.roles,
            channels: connection.state.channels,
          });
        }
        break;
      }

      if (pinged) {
        playPingSound();
        notifyForMessage(message, {
          src: connection.src,
          channel: channelName,
          me,
          roles: connection.state.roles,
          channels: connection.state.channels,
        });
      }

      if (!unreads.servers?.[connection.src]) {
        setUnreads("servers", connection.src, {});
      }

      setUnreads("servers", connection.src, channelName, (entry) => ({
        ...(entry ?? {}),
        count: (entry?.count ?? 0) + 1,
        ping_count: (entry?.ping_count ?? 0) + (pinged ? 1 : 0),
      }));
      break;
    }

    case "user_connect": {
      if (skipDroppedList(connection, "membersOnline")) break;
      const user = packet.user ?? packet.val?.user ?? packet.val;
      if (
        user &&
        !connection.state.membersOnline.some(
          (u) => u.username === user.username,
        )
      ) {
        connection.state.membersOnline = [
          ...connection.state.membersOnline,
          user,
        ];
      }
      syncActive(connection);
      break;
    }

    case "user_disconnect": {
      if (skipDroppedList(connection, "membersOnline")) break;
      const username =
        packet.username ?? packet.user?.username ?? packet.val?.username ?? packet.val?.user?.username;
      connection.state.membersOnline = connection.state.membersOnline.filter(
        (u) => u.username !== username,
      );
      syncActive(connection);
      break;
    }

    case "user_join": {
      if (skipDroppedList(connection, "members", "membersOnline")) break;
      const user = packet.user ?? packet.val?.user ?? packet.val;
      if (user?.username) {
        const exists = connection.state.members.some(
          (u) => u.username === user.username,
        );
        if (exists) {
          applyUserPatch(connection, user, user);
        } else {
          connection.state.members = [...connection.state.members, user];
          syncActive(connection);
        }
      }
      break;
    }

    case "user_leave":
    case "user_kick": {
      if (skipDroppedList(connection, "members", "membersOnline")) break;
      const username =
        packet.username ?? packet.user?.username ?? packet.val?.username ?? packet.val?.user?.username;
      connection.state.members = connection.state.members.filter(
        (u) => u.username !== username,
      );
      connection.state.membersOnline = connection.state.membersOnline.filter(
        (u) => u.username !== username,
      );
      syncActive(connection);
      break;
    }

    case "user_update":
    case "nickname_update":
    case "nickname_remove": {
      const payload = packet.val ?? packet.user ?? {};
      const object = typeof payload === "object" && payload ? payload : null;
      const ref =
        object?.user ??
        object ??
        (packet.username ? { username: packet.username } : null);
      const patch = {
        ...(object?.user && typeof object.user === "object" ? object.user : {}),
        ...(object ?? {}),
      };
      delete patch.user;
      if (packet.cmd === "nickname_remove") patch.nickname = null;
      applyUserPatch(connection, ref, patch);
      syncActive(connection);
      break;
    }

    case "status_get": {
      const val = packet.val ?? {};
      const ref = val.user ?? packet.user ?? val;
      const status = val.status ?? packet.status;
      if (status !== undefined) applyUserPatch(connection, ref, { status });
      syncActive(connection);
      break;
    }

    case "user_clients": {
      const val = packet.val ?? {};
      const ref = val.user ?? packet.user ?? val;
      const patch = {};
      if (val.clients !== undefined) patch.clients = val.clients;
      if (val.devices !== undefined) patch.devices = val.devices;
      applyUserPatch(connection, ref, patch);
      syncActive(connection);
      break;
    }

    case "user_get": {
      if (skipDroppedList(connection, "members")) break;
      const user = packet.val?.user ?? packet.val;
      if (user?.username) {
        applyUserPatch(connection, user, user);
        const exists = connection.state.members.some(
          (u) => u.username === user.username,
        );
        if (!exists) {
          connection.state.members = [...connection.state.members, user];
          syncActive(connection);
        }
      }
      break;
    }

    case "user_cosmetics":
    case "cosmetics_update":
    case "user_cosmetics_update": {
      const val = packet.val ?? {};
      const ref = val.user ?? packet.user ?? val;
      const cosmetics = val.cosmetics ?? packet.cosmetics;
      if (cosmetics && typeof cosmetics === "object") {
        applyUserPatch(connection, ref, { cosmetics });
      }
      break;
    }
    case "voice_state": {
      const val = packet.val ?? packet;
      const list = Array.isArray(val) ? val : (val?.participants ?? []);
      const entries = list.map((u) => ({
        id: u.id,
        username: u.username,
        muted: !!u.muted,
      }));
      patchChannelVoiceState(connection, packet.channel, () => entries);
      break;
    }

    case "voice_user_joined": {
      const v = packet.val ?? packet.user;
      if (!v?.username) break;
      const entry = { id: v.id, username: v.username, muted: !!v.muted };
      patchChannelVoiceState(connection, packet.channel, (list) =>
        list.some((u) => u?.username === v.username)
          ? list.map((u) =>
              u?.username === v.username ? { ...u, ...entry } : u,
            )
          : [...list, entry],
      );
      break;
    }

    case "voice_user_updated": {
      const v = packet.val ?? packet.user;
      if (!v?.username) break;
      patchChannelVoiceState(connection, packet.channel, (list) => {
        if (!list.some((u) => u?.username === v.username)) return list;
        return list.map((u) =>
          u?.username === v.username
            ? { ...u, id: v.id ?? u.id, muted: !!v.muted }
            : u,
        );
      });
      break;
    }

    case "voice_user_left": {
      const v = packet.val ?? packet.user;
      const username =
        typeof v === "string" ? v : v?.username ?? packet.username;
      if (!username) break;
      patchChannelVoiceState(connection, packet.channel, (list) => {
        if (!list.some((u) => u?.username === username)) return list;
        return list.filter((u) => u?.username !== username);
      });
      break;
    }

    default:
      break;
  }
}
export function useServerConnection() {
  let ws = null;

  const [status, setStatus] = createSignal("idle");
  const [serverInfo, setServerInfo] = createSignal(null);
  const [me, setMe] = createSignal(null);
  const [channels, setChannels] = createSignal([]);
  const [roles, setRoles] = createSignal([]);
  const [emojis, setEmojis] = createSignal([]);
  const [members, setMembers] = createSignal([]);
  const [membersOnline, setMembersOnline] = createSignal([]);
  const [lastEvent, setLastEvent] = createSignal(null);
  const [error, setError] = createSignal(null);

  let _roturToken = null;
  let _crackedUser = null;
  let _currentSrc = null;
  let activeConnection = null;

  function attachConnection(connection) {
    connection.ui = {
      setSocket(socket) {
        ws = socket;
      },
      setStatus,
      setServerInfo,
      setMe,
      setChannels,
      setRoles,
      setEmojis,
      setMembers,
      setMembersOnline,
      setError,
      emit: (packet) =>
        setLastEvent({
          ...packet,
          _ts: Date.now(),
        }),
    };
    setStatus(connection.state.status);
    setError(connection.state.error ?? null);

    setServerInfo(connection.state.serverInfo);

    setMe(connection.state.me);

    setChannels(connection.state.channels);

    setRoles(connection.state.roles);

    setEmojis(connection.state.emojis);

    setMembers(connection.state.members);

    setMembersOnline(connection.state.membersOnline);

    // the socket may have died while this connection was idle
    if (connection.ws?.readyState === WebSocket.CLOSED) {
      reconnectServer(connection.src);
    }
  }
  function emit(packet) {
    setLastEvent({ ...packet, _ts: Date.now() });
  }

  function connect(server, roturToken) {
    release();

    let connection = connections.get(server.src);

    if (!connection) {
      connection = createConnection(server, roturToken, null);
    }

    connection.mode = "active";
    markUsed(connection.src);
    activeConnection = connection;

    setLastEvent(null);
    attachConnection(connection);

    ws = connection.ws;

    resumeConnectionLists(connection);
    applyIdlePolicy();
  }

  function connectCracked(server, credentials) {
    release();

    let connection = connections.get(server.src);

    if (!connection) {
      connection = createConnection(server, null, credentials);
    }

    connection.mode = "active";
    markUsed(connection.src);

    activeConnection = connection;
    ws = connection.ws;
    attachConnection(connection);

    resumeConnectionLists(connection);
    applyIdlePolicy();
  }

  function register(username, password) {
    send({
      cmd: "register",
      username,
      password,
    });
  }

  function send(payload) {
    const connection = activeConnection;

    if (!connection) return;

    const ws = connection.ws;

    if (ws.readyState !== WebSocket.OPEN || status() !== "ready") {
      connection.pending.push(payload);
      return;
    }

    ws.send(JSON.stringify(payload));
  }

  function release() {
    if (activeConnection) {
      markUsed(activeConnection.src);
      activeConnection.mode = "idle";
      dropConnectionLists(activeConnection);

      if (activeConnection.reconnectTimer) {
        clearTimeout(activeConnection.reconnectTimer);
        activeConnection.reconnectTimer = null;
      }
    }

    activeConnection = null;
    ws = null;

    setStatus("idle");
  }

  function disconnect() {
    release();
    applyIdlePolicy();
  }

  return {
    status,
    serverInfo,
    me,
    setMe,
    channels,
    roles,
    emojis,
    members,
    membersOnline,
    lastEvent,
    error,
    hydrateEmojiData,

    connect,
    connectCracked,
    ensureConnected,
    register,
    send,
    disconnect,
  };
}
