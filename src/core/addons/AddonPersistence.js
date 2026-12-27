import { getItem, setItem, removeItem } from "../storage/kv.js";

const STORAGE_KEY = 'indigo-addons';
const ADDON_DATA_KEY = 'indigo-addon-data';

let addonsRaw = null;
let addonDataRaw = null;
let loadPromise = null;

export function initAddonPersistence() {
  loadPromise ??= Promise.all([
    getItem(STORAGE_KEY),
    getItem(ADDON_DATA_KEY),
  ]).then(([addons, data]) => {
    addonsRaw = addons;
    addonDataRaw = data;
  });
  return loadPromise;
}

function parseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeAddons(raw) {
  addonsRaw = raw;
  if (raw == null) removeItem(STORAGE_KEY);
  else setItem(STORAGE_KEY, raw);
}

function writeAddonData(raw) {
  addonDataRaw = raw;
  if (raw == null) removeItem(ADDON_DATA_KEY);
  else setItem(ADDON_DATA_KEY, raw);
}

export function persistAddons(addons) {
  try {
    const addonList = addons.map(addon => ({
      id: addon.id,
      url: addon.url,
    }));

    const state = {
      loadedAddons: addonList,
      timestamp: Date.now(),
    };

    writeAddons(JSON.stringify(state));
    console.log('[Persistence] Addons saved', addonList.length);
  } catch (error) {
    console.error('[Persistence] Failed to save addons:', error);
  }
}

export async function loadPersistedAddons() {
  await initAddonPersistence();

  try {
    const state = parseJson(addonsRaw, null);
    const addons = state?.loadedAddons || [];

    console.log('[Persistence] Loaded', addons.length, 'addon URLs');
    return addons;
  } catch (error) {
    console.error('[Persistence] Failed to load addons:', error);
    return [];
  }
}

export function saveAddonData(addonId, key, value) {
  try {
    const allData = parseJson(addonDataRaw, {});

    if (!allData[addonId]) {
      allData[addonId] = {};
    }

    allData[addonId][key] = value;

    writeAddonData(JSON.stringify(allData));
    console.log(`[Persistence] Saved addon data: ${addonId}/${key}`);
  } catch (error) {
    console.error('[Persistence] Failed to save addon data:', error);
  }
}

export function getAddonData(addonId, key, defaultValue = null) {
  try {
    const allData = parseJson(addonDataRaw, {});
    const addonData = allData[addonId];

    if (!addonData) return defaultValue;

    const value = addonData[key];
    return value !== undefined ? value : defaultValue;
  } catch (error) {
    console.error('[Persistence] Failed to get addon data:', error);
    return defaultValue;
  }
}

export function getAllAddonData(addonId) {
  try {
    const allData = parseJson(addonDataRaw, {});
    return allData[addonId] || {};
  } catch (error) {
    console.error('[Persistence] Failed to get addon data:', error);
    return {};
  }
}

export function clearAddonData(addonId) {
  try {
    const allData = parseJson(addonDataRaw, {});

    delete allData[addonId];

    if (Object.keys(allData).length === 0) {
      writeAddonData(null);
    } else {
      writeAddonData(JSON.stringify(allData));
    }

    console.log(`[Persistence] Cleared data for addon: ${addonId}`);
  } catch (error) {
    console.error('[Persistence] Failed to clear addon data:', error);
  }
}

export function clearAllAddonData() {
  try {
    writeAddonData(null);
    writeAddons(null);
    console.log('[Persistence] Cleared all addon data');
  } catch (error) {
    console.error('[Persistence] Failed to clear all data:', error);
  }
}

export function getAddonStorageInfo() {
  try {
    return {
      addonUrls: parseJson(addonsRaw, null),
      addonData: parseJson(addonDataRaw, null),
      storageSize: (addonsRaw?.length || 0) + (addonDataRaw?.length || 0),
    };
  } catch (error) {
    console.error('[Persistence] Failed to get storage info:', error);
    return null;
  }
}

export function exportAddonData(addonId) {
  const data = getAllAddonData(addonId);
  return JSON.stringify(
    {
      addonId,
      exportedAt: new Date().toISOString(),
      data,
    },
    null,
    2,
  );
}

export function importAddonData(addonId, jsonInput) {
  const parsed = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid addon settings JSON');
  }

  const nextData =
    parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
      ? parsed.data
      : parsed;

  const allData = parseJson(addonDataRaw, {});
  allData[addonId] = nextData;
  writeAddonData(JSON.stringify(allData));
  console.log(`[Persistence] Imported data for addon: ${addonId}`);
  return nextData;
}
