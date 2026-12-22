import { createSignal } from "solid-js";
import { tempState } from "../state.js";

export const ARRPC_WS_URL = "ws://localhost:1337";

const ACTIVITY_PREFIX = "rpc";
const RECONNECT_DELAY_MS = 10_000;
const MAX_LOG_ENTRIES = 100;

const LOCAL_NETWORK_PERMISSION_NAMES = [
  "loopback-network",
  "local-network-access",
  "local-network",
];

export const [arrpcStatus, setArrpcStatus] = createSignal("off");
export const [localNetworkPermission, setLocalNetworkPermission] =
  createSignal("unknown");
export const [roturBridgeStatus, setRoturBridgeStatus] = createSignal("idle");
export const [arrpcActivities, setArrpcActivities] = createSignal({});
export const [arrpcLog, setArrpcLog] = createSignal([]);

let logId = 0;

export function logArrpc(kind, text) {
  const entry = { id: ++logId, at: Date.now(), kind, text };
  setArrpcLog((log) => [entry, ...log].slice(0, MAX_LOG_ENTRIES));
}

export function clearArrpcLog() {
  setArrpcLog([]);
}

const log = (message) => {
  console.debug("[arRPC]", message);
  logArrpc("event", message);
};

const warn = (...data) => console.warn("[arRPC]", ...data);

const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isString = (value) => typeof value === "string";

const stripUndefined = (value) =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  );

let running = false;
let lifecycleVersion = 0;
let arrpcWS = null;
let reconnectTimer = null;
let permissionStatus = null;
let triedWithoutPermission = false;
let localAccessWorks = false;

let roturSocket = null;
let roturUnsubscribe = [];

const appDataCache = new Map();
const activityVersions = new Map();

function closeSocket(ws) {
  if (!ws) return;
  ws.onopen = null;
  ws.onclose = null;
  ws.onerror = null;
  ws.onmessage = null;
  try {
    ws.close();
  } catch {}
}

function clearTimer(timer) {
  if (timer) clearTimeout(timer);
  return null;
}

function displayPermission(state) {
  if (localAccessWorks && (state === "prompt" || state === "unknown")) {
    return "granted";
  }
  return state;
}

function updatePermission(state) {
  setLocalNetworkPermission(displayPermission(state));
}

function canAutoConnect() {
  return (
    !permissionStatus ||
    permissionStatus.state === "granted" ||
    localAccessWorks
  );
}

function scheduleReconnect() {
  if (!running || reconnectTimer || !canAutoConnect()) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectArrpc();
  }, RECONNECT_DELAY_MS);
}

function toDiscordAssets(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    isRecord(item) && isString(item.id) && isString(item.name)
      ? [{ id: item.id, name: item.name }]
      : [],
  );
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function getAppData(appId) {
  if (!appId) return { assets: [] };
  const cached = appDataCache.get(appId);
  if (cached) return cached;

  const request = (async () => {
    const id = encodeURIComponent(appId);
    const [applicationResult, assetsResult] = await Promise.allSettled([
      fetchJson(`https://discord.com/api/v10/applications/${id}/rpc`),
      fetchJson(`https://discord.com/api/v10/oauth2/applications/${id}/assets`),
    ]);

    if (applicationResult.status === "rejected") {
      warn("failed to fetch app data", appId, applicationResult.reason);
    }
    if (assetsResult.status === "rejected") {
      warn("failed to fetch app assets", appId, assetsResult.reason);
    }

    const application =
      applicationResult.status === "fulfilled" &&
      isRecord(applicationResult.value)
        ? applicationResult.value
        : {};

    return {
      ...application,
      assets:
        assetsResult.status === "fulfilled"
          ? toDiscordAssets(assetsResult.value)
          : [],
    };
  })();

  appDataCache.set(appId, request);
  const data = await request;
  appDataCache.set(appId, data);
  return data;
}

function resolveAsset(assetKey, appId, appData) {
  if (!assetKey) return undefined;
  if (/^(https?:|data:|blob:)/i.test(assetKey)) return assetKey;
  if (assetKey.startsWith("mp:")) {
    return `https://media.discordapp.net/${assetKey.slice(3)}`;
  }
  if (assetKey.startsWith("spotify:")) {
    return `https://i.scdn.co/image/${assetKey.slice("spotify:".length)}`;
  }

  const asset = appData.assets.find(
    (candidate) =>
      candidate.name === assetKey || candidate.id === assetKey,
  );
  if (asset && appId) {
    return `https://cdn.discordapp.com/app-assets/${appId}/${asset.id}.png`;
  }
  return undefined;
}

function applicationIcon(appId, appData) {
  return appId && appData.icon
    ? `https://cdn.discordapp.com/app-icons/${appId}/${appData.icon}.png`
    : undefined;
}

function normalizeButtons(activity) {
  if (!Array.isArray(activity.buttons)) return undefined;
  const urls = activity.metadata?.button_urls ?? [];

  return activity.buttons.map((button, index) => {
    if (isRecord(button)) {
      return stripUndefined({ label: button.label, url: button.url });
    }
    const url = urls[index];
    if (url) return { label: String(button), url };
    return String(button);
  });
}

export function createActivityPayload(activity, activityId, appData) {
  const appId = activity.application_id;
  const rawLargeImage = activity.assets?.large_image;
  const rawSmallImage = activity.assets?.small_image;
  const largeImage =
    resolveAsset(rawLargeImage, appId, appData) ??
    applicationIcon(appId, appData);
  const smallImage = resolveAsset(rawSmallImage, appId, appData);
  const title =
    activity.details ?? activity.name ?? appData.name ?? "Unknown activity";
  const timestamps = activity.timestamps;

  return {
    ...activity,
    cmd: "add_activity",
    id: activityId,
    application: stripUndefined({
      id: appId,
      name: appData.name ?? activity.name ?? "",
      url:
        activity.url ??
        (appId
          ? `https://discord.com/application-directory/${appId}`
          : undefined),
    }),
    buttons: normalizeButtons(activity),
    assets: activity.assets
      ? stripUndefined({
          large_text: activity.assets.large_text,
          small_text: activity.assets.small_text,
          large_image: largeImage ?? rawLargeImage,
          small_image: smallImage ?? rawSmallImage,
        })
      : undefined,
    discord_assets: activity.assets
      ? stripUndefined({
          large_image: rawLargeImage,
          large_text: activity.assets.large_text,
          small_image: rawSmallImage,
          small_text: activity.assets.small_text,
        })
      : undefined,
    title,
    image: largeImage,
    status: activity.state,
    start_time: timestamps?.start ?? activity.created_at,
    media:
      timestamps?.start || timestamps?.end
        ? stripUndefined({
            title,
            artist: activity.state,
            album: activity.assets?.large_text,
            start: timestamps.start ?? 0,
            end: timestamps.end ?? 0,
          })
        : undefined,
  };
}

function sendToRoturStatus(message) {
  const socket = roturSocket ?? tempState.rotur?.socket;
  if (!socket?.connected) return false;
  socket.send(message);
  logArrpc("out", JSON.stringify(message));
  return true;
}

function removeActivitiesFromRotur() {
  for (const socketId of Object.keys(arrpcActivities())) {
    sendToRoturStatus({
      cmd: "remove_activity",
      id: `${ACTIVITY_PREFIX}-${socketId}`,
    });
  }
}

function onRoturReady() {
  if (!running) return;
  setRoturBridgeStatus("connected");
  log("rotur connected");

  for (const { payload } of Object.values(arrpcActivities())) {
    if (payload) sendToRoturStatus(payload);
  }
}

function onRoturClose() {
  if (!running) return;
  setRoturBridgeStatus("connecting");
  log("rotur disconnected");
}

function bindRotur() {
  const socket = tempState.rotur?.socket;
  if (!socket) return null;
  if (roturSocket === socket) return socket;

  unbindRotur();
  roturSocket = socket;
  roturUnsubscribe = [
    socket.on("ready", onRoturReady),
    socket.on("close", onRoturClose),
  ].filter(Boolean);
  return socket;
}

function unbindRotur() {
  for (const unsubscribe of roturUnsubscribe) unsubscribe();
  roturUnsubscribe = [];
  roturSocket = null;
}

function connectRotur() {
  if (!arrpcOpen()) return;
  const socket = bindRotur();
  if (!socket || !tempState.rotur?.token) {
    setRoturBridgeStatus("no-token");
    log("no rotur token available, cannot publish activity");
    return;
  }
  if (socket.connected) {
    if (roturBridgeStatus() !== "connected") {
      setRoturBridgeStatus("connected");
      log("rotur connected");
    }
  } else {
    setRoturBridgeStatus("connecting");
  }
}

function setActivity(socketId, entry) {
  setArrpcActivities((activities) => ({
    ...activities,
    [socketId]: { ...entry, socketId, updatedAt: Date.now() },
  }));
}

function removeActivity(socketId) {
  setArrpcActivities((activities) => {
    const next = { ...activities };
    delete next[socketId];
    return next;
  });
}

function resetSession() {
  removeActivitiesFromRotur();
  activityVersions.clear();
  setArrpcActivities({});
  closeSocket(arrpcWS);
  arrpcWS = null;
  setRoturBridgeStatus("idle");
}

async function handleActivityMessage(socketId, rawActivity, msg, current) {
  const activityId = `${ACTIVITY_PREFIX}-${socketId}`;
  const version = (activityVersions.get(activityId) ?? 0) + 1;
  activityVersions.set(activityId, version);

  if (rawActivity == null) {
    removeActivity(socketId);
    sendToRoturStatus({ cmd: "remove_activity", id: activityId });
    return;
  }

  if (!isRecord(rawActivity)) return;
  setActivity(socketId, { raw: msg });

  const appData = await getAppData(rawActivity.application_id);

  if (!current() || activityVersions.get(activityId) !== version) return;
  const payload = createActivityPayload(rawActivity, activityId, appData);
  setActivity(socketId, { raw: msg, payload });
  sendToRoturStatus(payload);
}

async function onArrpcMessage(ev, source) {
  if (arrpcWS !== source) return;
  logArrpc("in", String(ev.data));

  let msg;
  try {
    msg = JSON.parse(String(ev.data));
  } catch {
    return;
  }

  if (isRecord(msg)) {
    await handleActivityMessage(
      String(msg.socketId),
      msg.activity,
      msg,
      () => arrpcWS === source,
    );
  }
}

function arrpcOpen() {
  return running && arrpcWS?.readyState === WebSocket.OPEN;
}

function connectArrpc() {
  if (!running) return;
  reconnectTimer = clearTimer(reconnectTimer);
  resetSession();
  setArrpcStatus("connecting");

  let ws;
  try {
    ws = new WebSocket(ARRPC_WS_URL);
  } catch (err) {
    log(`failed to open arRPC socket (${err?.message ?? err})`);
    setArrpcStatus("disconnected");
    scheduleReconnect();
    return;
  }

  arrpcWS = ws;
  ws.onopen = () => {
    if (arrpcWS !== ws) return;
    localAccessWorks = true;
    updatePermission(localNetworkPermission());
    setArrpcStatus("connected");
    log("arRPC connected");
    connectRotur();
  };
  ws.onmessage = (ev) => void onArrpcMessage(ev, ws);
  ws.onerror = () => {
    if (arrpcWS === ws) logArrpc("event", "arRPC socket error");
  };
  ws.onclose = (event) => {
    if (arrpcWS !== ws) return;
    resetSession();
    log(`arRPC disconnected (code ${event.code})`);

    if (!canAutoConnect()) {
      void applyPermission();
      return;
    }

    setArrpcStatus("disconnected");
    scheduleReconnect();
  };
}

async function queryLocalNetworkPermission(version) {
  if (permissionStatus) return permissionStatus.state;
  if (!navigator.permissions?.query) return "unsupported";

  for (const name of LOCAL_NETWORK_PERMISSION_NAMES) {
    if (!running || version !== lifecycleVersion) return "unsupported";

    try {
      const status = await navigator.permissions.query({ name });
      if (!running || version !== lifecycleVersion) return "unsupported";
      permissionStatus = status;
      permissionStatus.onchange = () => void applyPermission();
      return permissionStatus.state;
    } catch {}
  }

  return "unsupported";
}

async function applyPermission() {
  const version = lifecycleVersion;
  const permission = await queryLocalNetworkPermission(version);

  if (!running || version !== lifecycleVersion) return;
  updatePermission(permission);

  if (permission === "denied") {
    resetSession();
    setArrpcStatus("blocked");
    log("local network access is blocked");
  } else if (arrpcWS) {
    return;
  } else if (permission === "prompt" && triedWithoutPermission && !localAccessWorks) {
    setArrpcStatus("needs-permission");
  } else {
    triedWithoutPermission = true;
    connectArrpc();
  }
}

export function reconnectRichPresence() {
  if (!running) {
    start();
    return;
  }
  log("manual reconnect");
  connectArrpc();
}

function start() {
  if (running) return;
  if (typeof WebSocket === "undefined") return;
  running = true;
  triedWithoutPermission = false;
  log("enabling rich presence bridge");
  void applyPermission();
}

function stop() {
  lifecycleVersion++;
  if (arrpcStatus() === "off") {
    running = false;
    return;
  }

  if (permissionStatus) {
    permissionStatus.onchange = null;
    permissionStatus = null;
  }

  reconnectTimer = clearTimer(reconnectTimer);

  resetSession();
  running = false;
  triedWithoutPermission = false;
  localAccessWorks = false;
  unbindRotur();
  setArrpcStatus("off");
  setLocalNetworkPermission("unknown");
  log("rich presence bridge disabled");
}

export function applyRichPresence(enabled) {
  if (enabled) start();
  else stop();
}
