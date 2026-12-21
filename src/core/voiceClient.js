import { createStore } from "solid-js/store";
import { createEffect, createRoot, on } from "solid-js";
import { VoiceClient } from "@originchats/voice";
import { kvStorage } from "./storage/kv.js";

const STORAGE_PREFIX = "voice_";

const storage = kvStorage;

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

// The connection the voice signaling goes over (an active connection, or a
// pane connection for a server tab that isn't the focused one).
let activeConn = null;
let myUsername = null;

// Set while we tear a broken join down locally, so we don't tell the server
// to leave a channel it never put us in.
let suppressLeaveSignal = false;

let joinTimer = null;

// Whatever connection's lastEvent we're currently feeding into the client.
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
  // No peerBroker / iceServers override on purpose: the SDK's defaults (public
  // PeerJS broker + public STUN) are what work out of the box. Self-hosting
  // can be layered in here later.
  logger: (level, ...args) => {
    if (level === "debug") return;
    console.warn("[voice]", ...args);
  },
});

export const [voice, setVoice] = createStore(client.getState());

// UI-only state the SDK doesn't surface in its snapshot.
export const [voiceMeta, setVoiceMeta] = createStore({
  // idle | joining | joined
  status: "idle",
  error: null,
  // Stream keys are "<peerId>:screen" / "<peerId>:camera" (or "local:screen").
  // Only one focused at a time.
  focusedStream: null,
  watchingEnabled: true,
  // The server the current voice session belongs to (the SDK snapshot has no
  // serverId, so the UI needs this to know which tab is in a call).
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
      // Response to our own voice_join: { val: { peer_id, participants } }
      const val = frame.val;
      if (!val || typeof val !== "object") return;
      if (voiceMeta.status !== "joining") return;
      if (!voice.currentChannel) return;
      if (frame.channel != null && !frameChannelMatches(frame)) return;
      const myPeerId = client.getMyPeerId();
      if (val.peer_id && myPeerId && val.peer_id !== myPeerId) return;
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

// One watched stream at a time. `key` is "<peerId>:<screen|camera>" or
// "local:<screen|camera>"; null/undefined stops watching.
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
// Keeps the focused stream pointing at something that still exists.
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
    // The SDK keeps its AudioContext private; nudging it awake is the only
    // way to recover from a browser that suspended it before the join click.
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
