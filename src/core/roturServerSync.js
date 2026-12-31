import { createEffect, createRoot, createSignal } from "solid-js";
import { state, setState, tempState } from "../state.js";
import { forgetServers } from "./serverManagement.js";
import {
  colorNameFromHex,
  colorToHex,
  renderedOrder,
} from "../components/serverSidebar/groups.js";

export const SYNC_BUCKET = "originchats/servers";
export const SYNC_SCOPE = "bucket:readwrite:originchats/servers";
const LAYOUT_KEY = "layout";
const EMPTY_LAYOUT = { version: 1, servers: [], folders: [] };

const [status, setStatus] = createSignal({
  state: "off",
  error: null,
  syncedAt: null,
});

export const serverSyncStatus = status;

const isRecord = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);

function canParseUrl(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function isShareableServer(url) {
  return (
    typeof url === "string" &&
    url.length > 0 &&
    url !== "dms.mistium.com" &&
    url !== "dms.originchats.com" &&
    url !== state.settings.dmsServer &&
    !url.startsWith("/") &&
    !(url in {}) &&
    !/[\\\s?#@]|:\/\//.test(url) &&
    canParseUrl("wss://" + url)
  );
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function readLayout(data) {
  if (
    !isRecord(data) ||
    data.version !== 1 ||
    !Array.isArray(data.servers) ||
    !Array.isArray(data.folders)
  ) {
    throw new Error("Unsupported server list");
  }

  const seen = new Set();

  const servers = data.servers.map((server) => {
    if (
      !isRecord(server) ||
      typeof server.url !== "string" ||
      !isShareableServer(server.url) ||
      seen.has(server.url)
    ) {
      throw new Error("Invalid server");
    }
    seen.add(server.url);
    return { url: server.url };
  });

  const folders = data.folders
    .map((folder) => {
      if (
        !isRecord(folder) ||
        typeof folder.id !== "string" ||
        typeof folder.name !== "string" ||
        !Array.isArray(folder.serverUrls) ||
        folder.serverUrls.some((url) => typeof url !== "string")
      ) {
        throw new Error("Invalid folder");
      }
      const color =
        typeof folder.color === "string" && /^#[0-9a-f]{6}$/i.test(folder.color)
          ? folder.color.toLowerCase()
          : undefined;
      return {
        id: folder.id,
        name: folder.name,
        color,
        serverUrls: folder.serverUrls.filter((url) => seen.delete(url)),
      };
    })
    .filter((folder) => folder.serverUrls.length);

  return { version: 1, servers, folders };
}

export function localLayout() {
  const servers = state.servers ?? [];
  const groups = state.serverGroups ?? [];
  const shareable = servers.filter((server) => isShareableServer(server.src));
  const shared = new Set(shareable.map((server) => server.src));
  const order = renderedOrder(shareable, groups).filter((src) => shared.has(src));
  const listed = order.map((src) => ({ url: src }));
  const inList = new Set(order);
  const claimed = new Set();

  const folders = groups
    .map((group) => {
      const serverUrls = (group.servers ?? []).filter(
        (src) => inList.has(src) && !claimed.has(src),
      );
      serverUrls.forEach((src) => claimed.add(src));
      return {
        id: group.id,
        name: group.name || "Folder",
        color: colorToHex(group.color),
        serverUrls,
      };
    })
    .filter((folder) => folder.serverUrls.length);

  return { version: 1, servers: listed, folders };
}

export function mergeLayout(remote, local, base) {
  if (base) {
    const localKeys = new Set(local.servers.map((server) => server.url));
    const remoteKeys = new Set(remote.servers.map((server) => server.url));
    const common = new Set(
      base.servers
        .map((server) => server.url)
        .filter((url) => localKeys.has(url) && remoteKeys.has(url)),
    );
    const shared = (layout) =>
      readLayout({
        ...layout,
        servers: layout.servers.filter((server) => common.has(server.url)),
      });

    if (same(shared(remote), shared(base)) && !same(shared(local), shared(base))) {
      [remote, local] = [local, remote];
    }
  }

  const known = new Set(remote.servers.map((server) => server.url));
  const before = new Set(base?.servers.map((server) => server.url));
  const localUrls = new Set(local.servers.map((server) => server.url));
  const keep = (url) => !before.has(url) || localUrls.has(url);
  const added = local.servers.filter(
    (server) => !known.has(server.url) && !before.has(server.url),
  );
  const extras = new Set(added.map((server) => server.url));
  const folders = remote.folders.map((folder) => ({
    ...folder,
    serverUrls: folder.serverUrls.filter(keep),
  }));

  for (const folder of local.folders) {
    const urls = folder.serverUrls.filter((url) => extras.has(url));
    if (!urls.length) continue;
    const existing = folders.find((candidate) => candidate.id === folder.id);
    if (existing) existing.serverUrls.push(...urls);
    else folders.push({ ...folder, serverUrls: urls });
  }

  return {
    version: 1,
    servers: [...remote.servers.filter((server) => keep(server.url)), ...added],
    folders: folders.filter((folder) => folder.serverUrls.length),
  };
}

function applyLayout(layout, added) {
  const current = state.servers ?? [];
  const bySrc = new Map(current.map((server) => [server.src, server]));

  const active = layout.servers.map(({ url }) => {
    const server = bySrc.get(url);
    if (server) {
      bySrc.delete(url);
      return server;
    }
    return { src: url, name: url, icon: null };
  });

  const removed = [];
  for (const src of bySrc.keys()) {
    if (isShareableServer(src)) removed.push(src);
  }
  const localOnly = current.filter(
    (server) => bySrc.has(server.src) && !isShareableServer(server.src),
  );

  const folders = layout.folders.map((folder) => {
    const previous = (state.serverGroups ?? []).find(
      (group) => group.id === folder.id,
    );
    return {
      id: folder.id,
      name: folder.name,
      color: colorNameFromHex(folder.color),
      collapsed: previous?.collapsed ?? false,
      servers: [...folder.serverUrls],
    };
  });

  for (const group of state.serverGroups ?? []) {
    const urls = (group.servers ?? []).filter((src) => !isShareableServer(src));
    if (!urls.length) continue;
    const existing = folders.find((folder) => folder.id === group.id);
    if (existing) existing.servers.push(...urls);
    else folders.push({ ...group, servers: urls });
  }

  if (removed.length) void forgetServers(removed);

  setState("servers", [...localOnly, ...active]);
  setState("serverGroups", folders);

  const fresh = (added ?? []).filter(
    (url) => !current.some((server) => server.src === url),
  );
  if (fresh.length) {
    tempState.notify?.({
      icon: "info",
      text: `Added ${fresh.length} synced server${fresh.length === 1 ? "" : "s"} from Rotur`,
    });
  }
}

function hasBucketScope() {
  const scope = tempState.rotur?.session?.current?.scope;
  return (
    typeof scope === "string" && scope.split(/\s+/).includes(SYNC_SCOPE)
  );
}

const markerKey = (userId) => `indigo_server_sync_revision:${userId}`;

function readMarker(userId) {
  try {
    return localStorage.getItem(markerKey(userId));
  } catch {
    return null;
  }
}

function writeMarker(userId, value) {
  try {
    if (value == null) localStorage.removeItem(markerKey(userId));
    else localStorage.setItem(markerKey(userId), value);
  } catch {}
}

function syncErrorMessage(error) {
  const code = error?.code ?? error?.data?.code;
  const message = error?.message ?? "";
  if (
    error?.status === 403 ||
    code === "permission_missing" ||
    error?.name === "RoturPermissionError"
  ) {
    return "Rotur didn't allow Indigo to use your server list. Turn sync off and on to allow it.";
  }
  if (code === "storage_full" || code === "app_storage_full" || error?.status === 413) {
    return "Your Rotur storage is full. Free some space, then retry.";
  }
  if (
    message === "Unsupported server list" ||
    message === "Invalid server" ||
    message === "Invalid folder"
  ) {
    return "The shared server list on Rotur isn't one Indigo understands, so it was left alone.";
  }
  return message || "Couldn't sync your server list.";
}

let active = null;

function isEnabled() {
  return !!state.settings.roturServerSync && hasBucketScope();
}

async function confirmImportLocal(urls) {
  const ok = await window.sure({
    title: "Add these servers to your shared list?",
    description: urls.join(", "),
    confirm: "Add servers",
    cancel: "Pause sync",
  });
  if (!ok) pauseServerSync();
  return ok;
}

async function confirmAdded(urls) {
  const ok = await window.sure({
    title: "Connect to synced servers?",
    description: urls.join(", "),
    confirm: "Connect",
    cancel: "Pause sync",
  });
  if (!ok) pauseServerSync();
  return ok;
}

function createEngine(userId, bucket) {
  let last = localLayout();
  let revision;
  let running = false;
  let pending = false;
  let refresh = true;
  let stopped = false;
  let pendingPush = false;
  let pendingPull = false;
  let forced = false;
  let marker = readMarker(userId);
  let previous = JSON.stringify(last);

  const enabled = () => !stopped && isEnabled();

  async function load() {
    const result = await bucket.read(LAYOUT_KEY);
    return {
      exists: result.value !== undefined,
      value: result.value,
      revision: result.revision,
    };
  }

  async function sync() {
    pending = true;
    if (running || stopped) return;
    running = true;

    try {
      while (pending && enabled()) {
        pending = false;

        if (refresh || revision === undefined) {
          refresh = false;
          setStatus((s) => ({ ...s, state: "syncing", error: null }));

          const result = await load();
          if (!enabled()) return;
          const local = localLayout();
          const pushNow = pendingPush;
          pendingPush = false;
          // A push overwrites whatever is saved, even a list this client can't read.
          const remote =
            !pushNow && result.exists ? readLayout(result.value) : undefined;
          const first = revision === undefined && !marker;
          const retry =
            revision === undefined && marker === "pending:" + result.revision;

          if (pendingPull) {
            pendingPull = false;
            if (!remote) {
              revision = result.revision;
              last = local;
              marker = revision || "cleared";
              writeMarker(userId, marker);
              setStatus({
                state: "error",
                error: "Nothing is saved on Rotur yet. Push your list first.",
                syncedAt: null,
              });
              continue;
            }
            const known = new Set(local.servers.map((server) => server.url));
            const added = remote.servers
              .map((server) => server.url)
              .filter((url) => !known.has(url));
            if (!enabled()) return;
            if (!same(local, localLayout())) {
              refresh = true;
              pending = true;
              continue;
            }
            applyLayout(remote, added);
            revision = result.revision;
            last = remote;
            marker = revision || "cleared";
            writeMarker(userId, marker);
            setStatus({ state: "idle", error: null, syncedAt: Date.now() });
            continue;
          }

          if (pushNow) {
            forced = true;
            revision = result.revision;
            last = null;
            marker = revision || "cleared";
            writeMarker(userId, marker);
          } else if (remote && !retry) {
            let next = first ? mergeLayout(remote, local) : remote;

            if (first && next.servers.length > remote.servers.length) {
              const extras = next.servers
                .slice(remote.servers.length)
                .map((server) => server.url);
              if (!(await confirmImportLocal(extras))) return;
              if (!enabled()) return;
            }

            if (!same(last, local) && !first)
              next =
                result.revision === revision
                  ? local
                  : mergeLayout(remote, local, last);

            const known = new Set(local.servers.map((server) => server.url));
            const added = next.servers
              .map((server) => server.url)
              .filter((url) => !known.has(url));

            if (added.length && !(await confirmAdded(added))) return;
            if (!enabled()) return;

            if (!same(local, localLayout())) {
              refresh = true;
              pending = true;
              continue;
            }

            if (!same(local, next)) applyLayout(next, added);
          }

          if (!pushNow) {
            revision = result.revision;
            last = remote ?? (first || retry ? EMPTY_LAYOUT : local);
            marker = revision || "cleared";
            writeMarker(userId, marker);
          }
        }

        const value = localLayout();
        if (same(last, value)) {
          setStatus({ state: "idle", error: null, syncedAt: Date.now() });
          continue;
        }
        marker = "pending:" + revision;
        writeMarker(userId, marker);

        try {
          setStatus((s) => ({ ...s, state: "syncing", error: null }));
          const saved = await bucket.set(LAYOUT_KEY, value, {
            ifRevision: revision,
          });
          if (!enabled()) return;
          revision = saved;
          last = value;
          forced = false;
          marker = revision;
          writeMarker(userId, marker);
          setStatus({ state: "idle", error: null, syncedAt: Date.now() });
        } catch (error) {
          if (error?.status !== 412) throw error;
          if (forced) pendingPush = true;
          forced = false;
          pending = true;
          refresh = true;
        }
      }
    } catch (error) {
      refresh = true;
      if (enabled()) {
        const message = syncErrorMessage(error);
        setStatus((s) => ({ ...s, state: "error", error: message }));
      }
    } finally {
      running = false;
      if (pending && enabled()) void sync();
    }
  }

  return {
    refresh(current) {
      if (current && current === revision) return;
      refresh = true;
      return sync();
    },
    changed(layout) {
      const next = JSON.stringify(layout);
      if (next === previous) return;
      previous = next;
      queueMicrotask(() => void sync());
    },
    push() {
      pendingPush = true;
      refresh = true;
      return sync();
    },
    pull() {
      pendingPull = true;
      refresh = true;
      return sync();
    },
    stop() {
      stopped = true;
    },
  };
}

function syncKey() {
  const rotur = tempState.rotur;
  return [
    rotur?.user?.id ?? "",
    rotur?.session?.current?.scope ?? "",
  ].join("|");
}

function stopActive() {
  if (!active) return;
  active.engine.stop();
  active.dispose?.();
  active.offReady?.();
  active.offUpdate?.();
  active = null;
}

function startSync() {
  stopActive();

  const rotur = tempState.rotur;
  const userId = rotur?.user?.id;
  if (!rotur?.token || userId == null) {
    setStatus({
      state: "signed-out",
      error: "Sign in with Rotur to sync your servers.",
      syncedAt: null,
    });
    return;
  }
  if (!hasBucketScope()) {
    setStatus({
      state: "needs-permission",
      error: "Rotur needs permission to sync your servers. Turn sync off and on to allow it.",
      syncedAt: null,
    });
    return;
  }

  const bucket = rotur.kv.bucket(SYNC_BUCKET);
  const engine = createEngine(String(userId), bucket);

  const offReady = rotur.socket.on("ready", () => void engine.refresh());
  const offUpdate = rotur.socket.on("kv_update", (msg) => {
    if (msg?.bucket !== SYNC_BUCKET) return;
    if (msg.key && msg.key !== LAYOUT_KEY) return;
    void engine.refresh(msg.revision);
  });

  const dispose = createRoot((disposeRoot) => {
    createEffect(() => engine.changed(localLayout()));
    return disposeRoot;
  });

  active = { key: syncKey(), engine, dispose, offReady, offUpdate };
  setStatus({ state: "syncing", error: null, syncedAt: null });
  void engine.refresh();
}

// Starts following the bucket when the setting is on. Safe to call again.
export function initServerSync() {
  if (!state.settings.roturServerSync) {
    stopActive();
    setStatus({ state: "off", error: null, syncedAt: null });
    return;
  }
  if (active && active.key === syncKey()) return;
  startSync();
}

function permissionErrorMessage(error) {
  const code = error?.code;
  if (code === "popup_blocked")
    return "Your browser blocked the Rotur sign-in window. Allow popups for Indigo and try again.";
  if (code === "closed" || code === "access_denied" || code === "aborted")
    return "Permission wasn't granted, so server sync is off.";
  const message = error?.message;
  return message && message !== "Sign in with Rotur didn't finish"
    ? message
    : "Rotur didn't allow Indigo to sync your servers.";
}

// Asks Rotur for the bucket permission (must run from a click) and turns sync
// on. Resolves true once sync has started.
export async function enableServerSync() {
  const rotur = tempState.rotur;
  if (!rotur?.token) {
    setStatus({
      state: "signed-out",
      error: "Sign in with Rotur to sync your servers.",
      syncedAt: null,
    });
    return false;
  }

  if (!hasBucketScope()) {
    setStatus((s) => ({ ...s, state: "syncing", error: null }));
    try {
      await rotur.signIn({ scope: [SYNC_SCOPE] });
    } catch (error) {
      setStatus({
        state: "error",
        error: permissionErrorMessage(error),
        syncedAt: null,
      });
      return false;
    }
  }

  if (!hasBucketScope()) {
    setStatus({
      state: "error",
      error: "Rotur didn't give Indigo permission to sync your servers.",
      syncedAt: null,
    });
    return false;
  }

  setState("settings", "roturServerSync", true);
  initServerSync();
  return true;
}

export function disableServerSync() {
  setState("settings", "roturServerSync", false);
  stopActive();
  setStatus({ state: "off", error: null, syncedAt: null });
}

// Turns sync off after the person says no to one of the sync dialogs.
function pauseServerSync() {
  setState("settings", "roturServerSync", false);
  stopActive();
  setStatus({ state: "off", error: null, syncedAt: null });
}

export function retryServerSync() {
  if (!state.settings.roturServerSync) return;
  if (!active) {
    startSync();
    return;
  }
  void active.engine.refresh();
}

// Uploads this client's server list and folders to Rotur as they are now.
export function pushServerSync() {
  if (!active) return;
  return active.engine.push();
}

// Replaces this client's server list and folders with what Rotur has saved.
export function pullServerSync() {
  if (!active) return;
  return active.engine.pull();
}
