import { createStore } from "solid-js/store";
import { createEffect, createRoot, on } from "solid-js";
import { VoiceClient } from "@originchats/voice";
import { setItem, removeItem } from "./storage/kv.js";
import { takeBootPrefix } from "./storage/bootData.js";

const STORAGE_PREFIX = "voice_";

const bootValues = takeBootPrefix(STORAGE_PREFIX);
const local = new Map();

const storage = {
  getItem: (key) => {
    if (local.has(key)) return local.get(key);
    return bootValues.get(key) ?? null;
  },
  setItem: (key, value) => {
    const text = typeof value === "string" ? value : String(value);
    local.set(key, text);
    setItem(key, text);
  },
  removeItem: (key) => {
    local.set(key, null);
    removeItem(key);
  },
};

function readSetting(key, fallback) {
  try {
    const raw = storage.getItem(STORAGE_PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function writeSetting(key, value) {
  try {
    storage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
  }
}

let activeConn = null;
let myUsername = null;

let suppressLeaveSignal = false;

let joinTimer = null;

let boundConn = null;
let disposeBound = null;

export const client = new VoiceClient({
  signaling: {
    join: (channel, peerId) => {
      if (!activeConn) return;
      activeConn.send({ cmd: "voice_join", channel, peer_id: peerId });
    },
    leave: () => {
      if (suppressLeaveSignal) return;
      activeConn?.send({ cmd: "voice_leave" });
    },
    setMuted: (muted) => {
      activeConn?.send({ cmd: muted ? "voice_mute" : "voice_unmute" });
    },
  },
  settings: {
    getMicThreshold: () => readSetting("micThreshold", 5),
    getVideoHeight: () => readSetting("videoHeight", 1080),
    getVideoFps: () => readSetting("videoFps", 30),
    getNoiseSuppression: () => readSetting("noiseSuppression", true),
    getStartMuted: () => readSetting("startMuted", false),
    getStartDeafened: () => readSetting("startDeafened", false),
    getDefaultMicId: () => readSetting("defaultMicId", null),
    getDefaultCamId: () => readSetting("defaultCamId", null),
  },
  hooks: {
    shouldBlockJoin: () => false,
    onSelectedMicChange: (deviceId) => {
      writeSetting("defaultMicId", deviceId ?? null);
      setVoiceMeta("selectedMicId", deviceId || null);
    },
    onSelectedCamChange: (deviceId) => {
      writeSetting("defaultCamId", deviceId ?? null);
      setVoiceMeta("selectedCamId", deviceId || null);
    },
  },
  storage,
  logger: (level, ...args) => {
    if (level === "debug") return;
    console.warn("[voice]", ...args);
  },
});

export const [voice, setVoice] = createStore(client.getState());

export const [voiceMeta, setVoiceMeta] = createStore({
  status: "idle",
  error: null,
  focusedStream: null,
  watchingEnabled: true,
  serverSrc: null,
  myPeerId: null,
  devices: { audioinput: [], videoinput: [] },
  selectedMicId: readSetting("defaultMicId", null),
  selectedCamId: readSetting("defaultCamId", null),
});

client.subscribe((state) => {
  setVoice(state);
  if (!state.currentChannel && voiceMeta.status !== "idle") {
    setVoiceMeta({
      status: "idle",
      serverSrc: null,
      myPeerId: null,
      focusedStream: null,
      watchingEnabled: true,
    });
  }
});

function clearJoinTimer() {
  if (joinTimer !== null) {
    clearTimeout(joinTimer);
    joinTimer = null;
  }
}

const normChannel = (c) => (c == null ? "" : String(c).trim());

function frameChannelMatches(frame) {
  return (
    !!voice.currentChannel &&
    normChannel(frame.channel) === normChannel(voice.currentChannel)
  );
}

let iceRejoinTried = false;

const ICE_URL =
  /^(?:(stuns?)|(turns?)):(?:\[[\da-fA-F:.]+\]|[^\s/?@:#,<>[\]]+)(?::(\d{1,5}))?(\?transport=(?:udp|tcp))?$/;

function usableIceUrl(url, hasLogin) {
  if (typeof url !== "string") return false;
  const match = ICE_URL.exec(url);
  if (!match) return false;
  const relay = match[2] !== undefined;
  const port = Number(match[3] ?? 3478);
  if (!(port > 0 && port <= 65535)) return false;
  if (relay) return hasLogin;
  return match[4] === undefined;
}

function iceServersFrom(list) {
  if (!Array.isArray(list)) return null;
  const servers = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const username = typeof entry.username === "string" ? entry.username : "";
    const credential =
      typeof entry.credential === "string" ? entry.credential : "";
    const hasLogin = !!username && !!credential;
    const raw = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
    const urls = raw.filter((url) => usableIceUrl(url, hasLogin));
    if (!urls.length) continue;
    servers.push(hasLogin ? { urls, username, credential } : { urls });
  }
  return servers.length ? servers : null;
}

function abortLocalSession() {
  clearJoinTimer();
  suppressLeaveSignal = true;
  try {
    client.leave();
  } finally {
    suppressLeaveSignal = false;
  }
  activeConn = null;
  myUsername = null;
  setVoiceMeta({
    status: "idle",
    myPeerId: null,
    focusedStream: null,
    serverSrc: null,
  });
}

function handleVoiceFrame(frame) {
  if (!frame?.cmd) return;

  if (frame.cmd === "error") {
    const src = frame.src ?? "";
    if (!src.startsWith("voice_")) return;
    if (src === "voice_leave") return;
    const message =
      typeof frame.val === "string" ? frame.val : "Voice request failed";
    if (src === "voice_join") {
      abortLocalSession();
      setVoiceMeta("error", message);
      return;
    }
    setVoiceMeta("error", message);
    return;
  }

  switch (frame.cmd) {
    case "voice_join": {

      const val =
        frame.val && typeof frame.val === "object" ? frame.val : frame;
      if (!val || typeof val !== "object") return;
      if (voiceMeta.status !== "joining") return;
      if (!voice.currentChannel) return;
      if (frame.channel != null && !frameChannelMatches(frame)) return;
      const myPeerId = client.getMyPeerId();
      if (val.peer_id && myPeerId && val.peer_id !== myPeerId) return;
      const iceServers = iceServersFrom(val.ice_servers);
      if (iceServers) {
        const current = JSON.stringify(client._opts.iceServers ?? null);
        if (JSON.stringify(iceServers) !== current) {
          client._opts.iceServers = iceServers;
          if (!iceRejoinTried && activeConn) {
            const conn = activeConn;
            const channel = voice.currentChannel;
            const serverSrc = voiceMeta.serverSrc;
            clearJoinTimer();
            leaveVoiceChannel();
            void joinVoiceChannel(conn, channel, serverSrc);
            iceRejoinTried = true;
            return;
          }
        }
      }
      clearJoinTimer();
      client.onJoined(voice.currentChannel, val.participants ?? []);
      setVoiceMeta({ status: "joined", error: null, myPeerId });
      void refreshDevices();
      return;
    }

    case "voice_user_joined": {
      const user = frame.val ?? frame.user;
      if (!user?.username || !frameChannelMatches(frame)) return;
      if (myUsername && user.username === myUsername) return;
      if (!user.peer_id || user.peer_id === client.getMyPeerId()) return;
      client.onUserJoined(voice.currentChannel, user);
      return;
    }

    case "voice_user_updated": {
      const user = frame.val ?? frame.user;
      if (!user || !frameChannelMatches(frame)) return;
      client.onUserUpdated(voice.currentChannel, user);
      return;
    }

    case "voice_user_left": {
      const val = frame.val ?? frame.user ?? {};
      const username =
        typeof val === "string" ? val : val?.username ?? frame.username;
      if (!username || !frameChannelMatches(frame)) return;
      client.onUserLeft(voice.currentChannel, username);
      return;
    }

    default:
      return;
  }
}

function bindToConnection(conn) {
  if (!conn || typeof conn.lastEvent !== "function") return;
  disposeBound?.();
  boundConn = conn;
  createRoot((dispose) => {
    disposeBound = dispose;
    createEffect(
      on(
        () => conn.lastEvent(),
        (frame) => handleVoiceFrame(frame),
        { defer: true },
      ),
    );
  });
}

export async function refreshDevices() {
  try {
    const [audioinput, videoinput] = await Promise.all([
      client.getAudioInputDevices(),
      client.getVideoInputDevices(),
    ]);
    setVoiceMeta("devices", { audioinput, videoinput });
  } catch {
  }
}

if (
  typeof navigator !== "undefined" &&
  navigator.mediaDevices?.addEventListener
) {
  navigator.mediaDevices.addEventListener("devicechange", () => {
    void refreshDevices();
  });
  void refreshDevices();
}

export async function joinVoiceChannel(conn, channel, serverSrc) {
  if (!conn || !channel) return false;
  if (voiceMeta.status === "joining") return false;

  iceRejoinTried = false;
  if (client.isInChannel()) leaveVoiceChannel();

  setVoiceMeta({
    status: "joining",
    error: null,
    focusedStream: null,
    watchingEnabled: true,
    serverSrc: serverSrc ?? null,
  });

  activeConn = conn;
  myUsername = conn?.me?.()?.username ?? null;
  bindToConnection(conn);

  let ok = false;
  try {
    ok = await client.join(channel, {
      username: myUsername ?? undefined,
      serverId: serverSrc,
    });
  } catch (err) {
    console.warn("[voice] join failed:", err);
  }

  if (!ok) {
    activeConn = null;
    myUsername = null;
    setVoiceMeta({
      status: "idle",
      error:
        "Couldn't start voice. The voice relay or your microphone isn't available.",
    });
    return false;
  }

  setVoiceMeta("myPeerId", client.getMyPeerId());
  clearJoinTimer();
  joinTimer = setTimeout(() => {
    joinTimer = null;
    if (voiceMeta.status !== "joining") return;
    abortLocalSession();
    setVoiceMeta("error", "The server didn't answer the voice join request.");
  }, 10000);

  return true;
}

export function leaveVoiceChannel() {
  clearJoinTimer();
  if (client.isInChannel()) client.leave();
  activeConn = null;
  myUsername = null;
  setVoiceMeta({
    status: "idle",
    error: null,
    focusedStream: null,
    watchingEnabled: true,
    myPeerId: null,
    serverSrc: null,
  });
}

export function toggleVoiceMute() {
  client.toggleMute();
}
export function setVoiceMuted(muted) {
  if (client.isMuted !== !!muted) client.toggleMute();
}
export function toggleVoiceDeafen() {
  client.toggleDeafen();
}
export function setVoiceDeafened(deafened) {
  if (client.isDeafened !== !!deafened) client.toggleDeafen();
}

export async function toggleScreenShare() {
  await client.toggleScreenShare();
}
export async function toggleCamera() {
  await client.toggleCamera();
}
export function switchCamera(deviceId) {
  return client.switchCamera(deviceId);
}
export function flipCamera() {
  return client.flipCamera();
}
export function switchMicrophone(deviceId) {
  return client.switchMicrophone(deviceId);
}
export function setDefaultMicId(deviceId) {
  client.setDefaultMicId(deviceId || null);
}
export function setDefaultCamId(deviceId) {
  client.setDefaultCamId(deviceId || null);
}

export function focusStream(key) {
  if (!key) {
    stopWatching();
    return;
  }
  setVoiceMeta({ focusedStream: key, watchingEnabled: true });
}
export function stopWatching() {
  setVoiceMeta({ focusedStream: null, watchingEnabled: false });
}
export function syncFocusedStream(keys) {
  const cur = voiceMeta.focusedStream;
  if (voiceMeta.watchingEnabled) {
    if (!cur || !keys.includes(cur)) {
      setVoiceMeta("focusedStream", keys[0] ?? null);
    }
  } else if (cur && !keys.includes(cur)) {
    setVoiceMeta("focusedStream", null);
  }
}

export function setUserVolume(peerId, volume) {
  client.setUserVolume(peerId, volume);
}
export function getUserVolume(peerId) {
  return client.getUserVolume(peerId);
}
export function setUserMuted(peerId, muted) {
  client.setUserMuted(peerId, muted);
}
export function getUserMuted(peerId) {
  return client.getUserMuted(peerId);
}
export function setStreamVolume(peerId, volume) {
  client.setStreamVolume(peerId, volume);
}
export function getStreamVolume(peerId) {
  return client.getStreamVolume(peerId);
}
export function setStreamMuted(peerId, muted) {
  client.setStreamMuted(peerId, muted);
}
export function getStreamMuted(peerId) {
  return client.getStreamMuted(peerId);
}

export function retryPeer(peerId) {
  client.retryPeer?.(peerId);
}
export function resumeAudio() {
  try {
    // The SDK keeps its AudioContext private; poking it is the only way to recover from a browser that suspended it before the join click.
    client._audioOut?._ctx?.resume?.();
    client._audioCtx?.resume?.();
  } catch {
  }
}
export function dismissError() {
  setVoiceMeta("error", null);
}

export function getMyPeerId() {
  return voiceMeta.myPeerId;
}

export function getAudioInputDevices() {
  return client.getAudioInputDevices();
}
export function getVideoInputDevices() {
  return client.getVideoInputDevices();
}
