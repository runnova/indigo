// Imported by both service workers: the workbox one built for production
// (vite-plugin-pwa `importScripts`) and the dev one at the repo root.

const PUSH_STATE_CACHE = "indigo-push";
const PUSH_STATE_KEY = "/__push-state";
const ENCRYPTED_HOSTS = ["dms.mistium.com", "dms.originchats.com"];
const SEALED_NOTICE = "🔒 Encrypted message";

// Safari and iOS revoke a push subscription after a few pushes that show no
// notification, so there a skipped push still posts one and closes it again.
const requiresVisiblePush =
  /AppleWebKit/.test(navigator.userAgent) &&
  !/Chrome|Chromium|Android/.test(navigator.userAgent);
const SUPPRESSED_TAG = "indigo-suppressed";

async function showAndDismiss(title) {
  await self.registration.showNotification(title, {
    tag: SUPPRESSED_TAG,
    silent: true,
  });
  const shown = await self.registration.getNotifications({
    tag: SUPPRESSED_TAG,
  });
  shown.forEach((notification) => notification.close());
}

async function readPushState() {
  try {
    const cache = await caches.open(PUSH_STATE_CACHE);
    const response = await cache.match(PUSH_STATE_KEY);
    return response ? await response.json() : null;
  } catch {
    return null;
  }
}

function hostFromUrl(url) {
  if (!url) return "";
  try {
    const text = String(url);
    if (!text.includes("://")) return text.split("/")[0].toLowerCase();
    return new URL(text.replace(/^wss?:\/\//i, "https://")).host.toLowerCase();
  } catch {
    return String(url)
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
      .split("/")[0]
      .toLowerCase();
  }
}

function notificationBody(raw, server) {
  const text = typeof raw === "string" ? raw : "";
  if (ENCRYPTED_HOSTS.includes(server)) return SEALED_NOTICE;
  if (text.startsWith(SEALED_NOTICE) || /\noce5\.[A-Za-z0-9_-]+/.test(text)) {
    return SEALED_NOTICE;
  }

  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  return clean.length > 100 ? `${clean.slice(0, 100)}...` : clean;
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let payload = {};
      if (event.data) {
        try {
          payload = event.data.json();
        } catch {
          payload = {};
        }
      }

      const data =
        payload?.data && typeof payload.data === "object" ? payload.data : {};
      const title = payload?.title || data.title || "Indigo";

      const shouldShow = async () => {
        const saved = await readPushState();
        if (saved && saved.enabled === false) return false;

        const from = data.from ?? data.actor ?? payload?.from;
        // Never notify someone about their own message.
        if (
          saved?.username &&
          from &&
          String(from).toLowerCase() === String(saved.username).toLowerCase()
        ) {
          return false;
        }

        // While the app is open it shows its own notifications; only wake a closed client.
        const clientList = await clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        if (!clientList.length) return true;
        if (!/Mobi|Android/i.test(navigator.userAgent)) return false;
        return !clientList.some((client) => client.visibilityState === "visible");
      };

      if (!(await shouldShow())) {
        // Safari revokes a subscription after a few pushes that show nothing, so
        // there a skipped push still posts a quiet one and closes it again.
        if (requiresVisiblePush) await showAndDismiss(title);
        return;
      }

      const server = hostFromUrl(
        data.source ?? payload.server ?? payload.serverUrl,
      );
      const channel = data.channelName ?? data.channel ?? null;
      const thread = data.threadId ?? data.thread ?? null;
      const route = server
        ? {
            server,
            ...(channel ? { channel } : {}),
            ...(thread ? { thread } : {}),
          }
        : null;

      const body = notificationBody(
        payload?.body ?? data.content ?? payload?.content ?? "",
        server,
      );
      const tag = [server, channel].filter(Boolean).join(":") || "indigo";

      await self.registration.showNotification(title, {
        body,
        icon: new URL("icon_small.png", self.registration.scope).href,
        tag,
        renotify: true,
        data: { route },
      });
    })(),
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  const applicationServerKey =
    event.oldSubscription?.options?.applicationServerKey;

  event.waitUntil(
    self.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey })
      .then(async (subscription) => {
        const clientList = await clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        for (const client of clientList) {
          client.postMessage({
            type: "PUSH_SUBSCRIPTION_CHANGED",
            endpoint: subscription.endpoint,
          });
        }
      })
      .catch((err) =>
        console.warn("[SW] pushsubscriptionchange failed:", err),
      ),
  );
});

self.addEventListener("notificationclick", (event) => {
  const notification = event.notification;
  const route = notification.data?.route ?? null;
  notification.close();

  event.waitUntil(
    (async () => {
      const scope = self.registration.scope;
      const clientList = await clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client =
        clientList.find((c) => c.focused) ??
        clientList.find((c) => c.url.startsWith(scope)) ??
        clientList[0];

      if (client) {
        client.postMessage({ type: "NOTIFICATION_CLICK", route });
        await client.focus?.();
        return;
      }

      const url = new URL(scope);
      if (route?.server) url.searchParams.set("s", route.server);
      if (route?.channel) url.searchParams.set("c", route.channel);
      if (route?.thread) url.searchParams.set("t", route.thread);
      await clients.openWindow(url.href);
    })(),
  );
});
