import { createSignal } from "solid-js";
import { state, tempState } from "../state.js";
import { getItem, setItem, removeItem } from "./storage/kv.js";

export const PUSH_SOURCE = "originChats";

export const PUSH_SETTINGS_URL = "https://rotur.dev/account/notifications";

const VAPID_HASH_KEY = "pushVapidHash";
const PUSH_STATE_CACHE = "indigo-push";
const PUSH_STATE_KEY = "/__push-state";
const SW_READY_TIMEOUT_MS = 30_000;

export const [pushStatus, setPushStatus] = createSignal({
  state: "off",
  error: null,
});

function grantedScopes() {
  try {
    const scope = tempState.rotur?.session?.current?.scope;
    if (typeof scope !== "string") return null;
    return scope.split(/\s+/).filter(Boolean);
  } catch {
    return null;
  }
}

export function pushNeedsPermission() {
  const scopes = grantedScopes();
  return !!scopes && !scopes.includes("notifications:receive");
}

export function pushSupported() {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function encodeBase64Url(value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(text) {
  const padded = text + "=".repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function sha256(input, encode) {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return encode(new Uint8Array(digest));
}

let fingerprintPromise = null;

function deviceFingerprint() {
  fingerprintPromise ??= sha256(
    [
      navigator.platform || "unknown",
      `${screen.width}x${screen.height}x${screen.colorDepth}`,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      navigator.language,
      "indigo",
    ].join("|"),
    (bytes) =>
      Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
  return fingerprintPromise;
}

let vapidKey = null;

async function fetchVapidKey(rotur) {
  if (vapidKey) return vapidKey;

  const data = await rotur.push.vapidKeys();
  const bytes = decodeBase64Url(data.public_key);
  const hash = await sha256(bytes, encodeBase64Url);
  vapidKey = { bytes, hash };
  return vapidKey;
}

async function waitForActiveWorker() {
  try {
    if (!(await navigator.serviceWorker.getRegistration())) {
      await navigator.serviceWorker.register("./sw.js");
    }
  } catch (err) {
    console.warn("[Push] Could not register the service worker:", err);
  }

  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error("Timed out waiting for the service worker")),
        SW_READY_TIMEOUT_MS,
      ),
    ),
  ]);
}

async function getOrCreateSubscription(rotur) {
  const registration = await waitForActiveWorker();
  const key = await fetchVapidKey(rotur);
  const existing = await registration.pushManager.getSubscription();

  if (existing) {
    const savedHash = await getItem(VAPID_HASH_KEY);
    if (!savedHash || savedHash === key.hash) return existing;

    console.warn("[Push] VAPID key changed, resubscribing");
    try {
      await existing.unsubscribe();
    } catch (err) {
      console.warn("[Push] Could not drop old subscription:", err);
    }
  }

  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key.bytes,
  });

  setItem(VAPID_HASH_KEY, key.hash);
  return subscription;
}

async function joinedServerOwners() {
  const owners = new Map();

  const add = (owner) => {
    const name = typeof owner === "string" ? owner : (owner?.name ?? "");
    const trimmed = String(name).trim();
    if (trimmed) owners.set(trimmed.toLowerCase(), trimmed);
  };

  for (const server of state.servers ?? []) add(server.owner);

  return [...owners.values()];
}

let allowedOwners = null;

async function getAllowedOwners(rotur) {
  if (allowedOwners) return allowedOwners;

  const all = await rotur.push.allowedSenders();
  const senders = all?.[PUSH_SOURCE]?.senders ?? [];
  allowedOwners = new Set(
    senders
      .map((sender) => (typeof sender === "string" ? sender : sender?.username))
      .filter(Boolean)
      .map((name) => name.toLowerCase()),
  );

  return allowedOwners;
}

async function syncAllowedOwners(rotur) {
  const owners = await joinedServerOwners();
  if (!owners.length) return;

  const allowed = await getAllowedOwners(rotur);
  for (const owner of owners) {
    if (allowed.has(owner.toLowerCase())) continue;
    try {
      await rotur.push.allowSender(owner, PUSH_SOURCE);
      allowed.add(owner.toLowerCase());
    } catch (err) {
      console.warn(`[Push] Could not allow ${owner} to push:`, err);
    }
  }
}

export async function writePushStateCache() {
  try {
    const cache = await caches.open(PUSH_STATE_CACHE);
    await cache.put(
      PUSH_STATE_KEY,
      new Response(
        JSON.stringify({
          enabled:
            state.settings?.osNotifications !== false &&
            !!tempState.rotur?.token &&
            Notification.permission === "granted",
          username: tempState.rotur?.user?.username ?? null,
        }),
      ),
    );
  } catch (err) {
    console.warn("[Push] Could not save push state:", err);
  }
}

function pushAllowed() {
  return (
    pushSupported() &&
    !!tempState.rotur?.token &&
    Notification.permission === "granted" &&
    !!state.settings?.osNotifications
  );
}

let busy = null;

export function syncPushNotifications() {
  if (busy) return busy;
  busy = runSync().finally(() => {
    busy = null;
  });
  return busy;
}

async function runSync() {
  await writePushStateCache();

  if (!pushSupported()) {
    setPushStatus({ state: "unsupported", error: null });
    return;
  }
  if (!state.settings?.osNotifications || Notification.permission !== "granted") {
    setPushStatus({ state: "off", error: null });
    return;
  }

  const rotur = tempState.rotur;
  if (!rotur?.token) {
    setPushStatus({ state: "off", error: null });
    return;
  }

  if (pushNeedsPermission()) {
    setPushStatus({ state: "permission", error: null });
    return;
  }

  setPushStatus({ state: "registering", error: null });

  try {
    const fingerprint = await deviceFingerprint();
    const check = await rotur.push.check(PUSH_SOURCE, fingerprint);
    const subscription = await getOrCreateSubscription(rotur);

    if (!check?.registered || check.endpoint !== subscription.endpoint) {
      await rotur.push.register(
        subscription.endpoint,
        encodeBase64Url(subscription.getKey("p256dh")),
        encodeBase64Url(subscription.getKey("auth")),
        PUSH_SOURCE,
        fingerprint,
      );
    }

    await syncAllowedOwners(rotur);
    setPushStatus({ state: "on", error: null });
  } catch (err) {
    console.warn("[Push] Could not turn on background notifications:", err);

    if (
      err?.code === "notify_source_taken" ||
      /can't register devices for that source/i.test(err?.message ?? "")
    ) {
      setPushStatus({ state: "conflict", error: null });
      return;
    }

    setPushStatus({
      state: "error",
      error: String(err?.message ?? err),
    });
  }
}

export async function stopPushNotifications() {
  await writePushStateCache();
  setPushStatus({ state: "off", error: null });

  const rotur = tempState.rotur;
  if (pushSupported() && rotur?.token && !pushNeedsPermission()) {
    try {
      const fingerprint = await deviceFingerprint();
      const check = await rotur.push.check(PUSH_SOURCE, fingerprint);
      if (check?.registered && check.device_id) {
        await rotur.push.deleteDevice(check.device_id);
      }
    } catch (err) {
      console.warn("[Push] Could not unregister this device:", err);
    }
  }

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    await subscription?.unsubscribe();
  } catch (err) {
    console.warn("[Push] Could not drop the push subscription:", err);
  }

  removeItem(VAPID_HASH_KEY);
}

export async function syncPushOwners() {
  await writePushStateCache();
  if (!pushAllowed() || pushNeedsPermission()) return;

  try {
    await syncAllowedOwners(tempState.rotur);
  } catch (err) {
    console.warn("[Push] Could not sync server owners:", err);
  }
}

export async function requestPushPermission() {
  const rotur = tempState.rotur;
  if (!rotur?.token) return;

  try {
    await rotur.signIn({ scope: ["notifications:receive"] });
    await syncPushNotifications();
  } catch (err) {
    console.warn("[Push] Could not ask for the push permission:", err);
    setPushStatus({ state: "error", error: String(err?.message ?? err) });
  }
}

let listenersAttached = false;

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  window.addEventListener("online", () => {
    if (pushAllowed()) void syncPushNotifications();
  });

  navigator.permissions
    ?.query?.({ name: "notifications" })
    .then((status) => {
      status.addEventListener("change", () => {
        if (pushAllowed()) void syncPushNotifications();
        else void writePushStateCache();
      });
    })
    .catch(() => {});
}

export async function initPushNotifications() {
  await writePushStateCache();

  if (!pushSupported()) {
    setPushStatus({ state: "unsupported", error: null });
    return;
  }

  attachListeners();

  if (pushAllowed()) await syncPushNotifications();
  else setPushStatus({ state: "off", error: null });
}
