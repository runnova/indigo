import { AddonUI, removeAddonPanel } from "./AddonsUI.jsx";
import { sendMessage } from "../useMessageSigning.js";
import {
  saveAddonData,
  getAddonData,
  getAllAddonData,
  clearAddonData,
  loadPersistedAddons,
} from "./AddonPersistence.js";
import {
  registerAddonCommand,
  unregisterAddonCommand,
  getAddonCommandsFor,
  removeAddonCommands,
  updateAddonProvider,
} from "./AddonCommands.js";
import { getConnectionView } from "../server_connection.jsx";
import {
  setRoturStatus,
  ownLiveStatus,
  PRESENCE_OPTIONS,
} from "../roturStatus.js";
import { state, tempState } from "../../App";

export const addons = new Map();
const hooks = new Map();

export function registerHook(hookName, callback) {
  if (!hooks.has(hookName)) {
    hooks.set(hookName, []);
  }
  hooks.get(hookName).push(callback);
}

export async function executeHook(hookName, data) {
  const callbacks = hooks.get(hookName) || [];
  let result = data;

  for (const callback of callbacks) {
    try {
      result = await callback(result);
    } catch (error) {
      console.error(`Error executing hook ${hookName}:`, error);
    }
  }

  return result;
}

function getAddonIdForUrl(url) {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash * 31 + url.charCodeAt(i)) | 0;
  }
  return `addon-${Math.abs(hash).toString(36)}`;
}

export function addonIconUrl() {
  return new URL("https://runnova.github.io/indigo/icon_small.svg", document.baseURI).href;
}

function defaultAddonName(url) {
  try {
    const file = new URL(url, document.baseURI).pathname.split("/").pop() || "";
    return decodeURIComponent(file).replace(/\.js$/i, "") || null;
  } catch {
    return null;
  }
}

function normalizeAlias(alias) {
  if (!alias || typeof alias !== "object") return null;
  const name = typeof alias.name === "string" ? alias.name.trim() : "";
  if (!name) return null;

  const out = { name: name.slice(0, 80) };
  if (typeof alias.avatar === "string" && alias.avatar.trim()) {
    out.avatar = alias.avatar.trim().slice(0, 2048);
  }
  const color = alias.usercolor ?? alias.color;
  if (typeof color === "string" && color.trim()) out.usercolor = color.trim();
  return out;
}

function addonContextSrc(src) {
  return src ?? tempState?.conn?.src ?? state.current?.server?.src ?? null;
}

export async function loadAddon(url) {
  const addonId = getAddonIdForUrl(url);
  if (addons.has(addonId)) {
    unloadAddon(addonId);
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch addon: ${response.status}`);
    }

    const code = await response.text();

    const provider = {
      id: addonId,
      name: defaultAddonName(url) || addonId,
      icon: addonIconUrl(),
    };
    const cleanupFns = [];

    const setName = (name) => {
      const clean = typeof name === "string" ? name.trim().slice(0, 80) : "";
      if (!clean) return provider.name;
      provider.name = clean;
      updateAddonProvider(addonId, { name: clean });
      return clean;
    };

    const resolveAlias = (alias) => {
      const own = { name: provider.name, avatar: provider.icon };
      if (alias === false || alias == null) return null;
      if (alias === true) return normalizeAlias(own);
      if (typeof alias === "string") {
        return normalizeAlias({ ...own, name: alias.trim() || provider.name });
      }
      if (typeof alias !== "object") return normalizeAlias(own);
      return normalizeAlias({ ...own, ...alias });
    };

    const withAddonAlias = (options) => {
      const { alias, ...rest } = options ?? {};
      return { ...rest, alias: alias === false ? null : resolveAlias(alias ?? true) };
    };

    const addonAPI = {
      registerHook: (hookName, callback) => {
        if (typeof callback === "function") {
          callback.__addonId = addonId;
        }
        return registerHook(hookName, callback);
      },
      executeHook,
      id: addonId,
      get name() {
        return provider.name;
      },
      set name(value) {
        setName(value);
      },
      setName,
      get icon() {
        return provider.icon;
      },
      set icon(value) {
        if (typeof value !== "string" || !value.trim()) return;
        provider.icon = value.trim();
        updateAddonProvider(addonId, { icon: provider.icon });
      },
      alias: (name, extra = {}) => {
        if (typeof name === "object" && name !== null) {
          return normalizeAlias({ ...name, avatar: name.avatar ?? provider.icon });
        }
        return normalizeAlias({
          ...extra,
          name: typeof name === "string" && name.trim() ? name.trim() : provider.name,
          avatar: extra.avatar ?? provider.icon,
        });
      },
      onUnload: (fn) => {
        if (typeof fn === "function") cleanupFns.push(fn);
      },
      UIClass: AddonUI,
      persistence: {
        saveAddonData: (key, value) => saveAddonData(addonId, key, value),
        getAddonData: (key, defaultValue) =>
          getAddonData(addonId, key, defaultValue),
        getAllAddonData: () => getAllAddonData(addonId),
      },
      messages: {
        sendMessage: (content, options = {}) => {
          const opts = withAddonAlias(options);
          return sendMessage(content, opts.attachments || [], opts.onPayload, opts);
        },
        replyToMessage: (message, content, options = {}) => {
          const replyTo = typeof message === "object" && message !== null ? message.id : message;
          const channel = options.channel ?? (typeof message === "object" && message !== null ? message.channel : undefined);
          const opts = withAddonAlias(options);
          return sendMessage(content, opts.attachments || [], opts.onPayload, {
            ...opts,
            replyTo,
            channel,
          });
        },
        current: () => ({
          src: addonContextSrc(),
          channel: state.current?.channel ?? null,
          threadId: state.current?.thread?.id ?? null,
        }),
      },
      notify: (payload) =>
        tempState?.notify?.(
          typeof payload === "string" ? { text: payload } : (payload ?? {}),
        ),
      status: {
        get: () => ownLiveStatus(),
        presenceOptions: () => PRESENCE_OPTIONS.map((option) => option.id),
        set: (value, presence) =>
          setRoturStatus(
            typeof value === "string"
              ? { status: value, presence }
              : { ...(value ?? {}) },
          ),
      },
      commands: {
        register: (definition) => registerAddonCommand(provider, definition),
        unregister: (name) => unregisterAddonCommand(addonId, name),
        list: () => getAddonCommandsFor(addonId),
      },
      users: {
        list: (src) => getConnectionView(addonContextSrc(src))?.members?.() ?? [],
        online: (src) =>
          getConnectionView(addonContextSrc(src))?.membersOnline?.() ?? [],
        get: (username, src) => {
          if (!username) return null;
          const target = String(username).replace(/^@/, "").toLowerCase();
          const view = getConnectionView(addonContextSrc(src));
          for (const list of [view?.members?.(), view?.membersOnline?.()]) {
            const found = (list ?? []).find(
              (user) => (user?.username ?? "").toLowerCase() === target,
            );
            if (found) return found;
          }
          return null;
        },
        me: (src) => getConnectionView(addonContextSrc(src))?.me?.() ?? null,
      },
      server: {
        src: (src) => addonContextSrc(src),
        current: (src) => {
          const serverSrc = addonContextSrc(src);
          const view = getConnectionView(serverSrc);
          const info = view?.serverInfo?.() ?? null;
          return {
            src: serverSrc,
            name: info?.name ?? null,
            icon: info?.icon ?? null,
            info,
            channels: view?.channels?.() ?? [],
            roles: view?.roles?.() ?? [],
          };
        },
      },
      utils: {
        replaceText: (text, from, to) => {
          const escapedFrom = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return text.replace(new RegExp(escapedFrom, "g"), to);
        },
        contains: (text, substring) => text.includes(substring),
      },
    };

    const addonFunction = new Function(
      "addon",
      `${code}\nreturn typeof onLoad !== 'undefined' ? onLoad(addon) : null;`,
    );

    const addonExports = await addonFunction(addonAPI);

    addons.set(addonId, {
      id: addonId,
      url,
      loadedAt: Date.now(),
      exports: addonExports,
      code,
      api: addonAPI,
      cleanup: cleanupFns,
    });

    console.log(`[Addon] Loaded addon: ${addonId}`);
    return addonId;
  } catch (error) {
    console.error(`[Addon] Failed to load addon from ${url}:`, error);
    throw error;
  }
}

export function unloadAddon(addonId) {
  if (!addons.has(addonId)) {
    console.warn(`[Addon] Addon not found: ${addonId}`);
    return false;
  }

  const addon = addons.get(addonId);

  const panelId = `panel-${addonId}`;
  removeAddonPanel(panelId);
  removeAddonCommands(addonId);

  try {
    addon.exports?.unload?.();
    addon.exports?.onUnload?.();
  } catch (error) {
    console.error(`[Addon] Unload handler failed for ${addonId}:`, error);
  }

  for (const fn of addon.cleanup ?? []) {
    try {
      fn();
    } catch (error) {
      console.error(`[Addon] Cleanup failed for ${addonId}:`, error);
    }
  }

  addons.delete(addonId);

  for (const [hookName, callbacks] of hooks.entries()) {
    hooks.set(
      hookName,
      callbacks.filter((cb) => cb.__addonId !== addonId),
    );
  }

  console.log(`[Addon] Unloaded addon: ${addonId}`);
  return true;
}

export function getLoadedAddons() {
  return Array.from(addons.values());
}

export function getAddon(addonId) {
  return addons.get(addonId);
}

export function hasAddon(addonId) {
  return addons.has(addonId);
}

export async function restoreAddons() {
  const persisted = await loadPersistedAddons();

  for (const addon of persisted) {
    try {
      await loadAddon(addon.url);
      console.log(`[Addon] Restored addon: ${addon.url}`);
    } catch (error) {
      console.warn(`[Addon] Failed to restore addon ${addon.url}:`, error);
    }
  }

  return getLoadedAddons();
}
