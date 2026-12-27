
import { AddonUI, removeAddonPanel } from "./AddonsUI.jsx";
import { sendMessage } from "../useMessageSigning.js";
import {
  saveAddonData,
  getAddonData,
  getAllAddonData,
  clearAddonData,
  loadPersistedAddons,
} from "./AddonPersistence.js";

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

    const addonAPI = {
      registerHook: (hookName, callback) => {
        if (typeof callback === "function") {
          callback.__addonId = addonId;
        }
        return registerHook(hookName, callback);
      },
      executeHook,
      id: addonId,
      UIClass: AddonUI,
      persistence: {
        saveAddonData: (key, value) => saveAddonData(addonId, key, value),
        getAddonData: (key, defaultValue) =>
          getAddonData(addonId, key, defaultValue),
        getAllAddonData: () => getAllAddonData(addonId),
      },
      messages: {
        sendMessage: (content, options = {}) =>
          sendMessage(content, options.attachments || [], options.onPayload, options),
        replyToMessage: (message, content, options = {}) => {
          const replyTo = typeof message === "object" && message !== null ? message.id : message;
          const channel = options.channel ?? (typeof message === "object" && message !== null ? message.channel : undefined);
          return sendMessage(content, options.attachments || [], options.onPayload, {
            ...options,
            replyTo,
            channel,
          });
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
