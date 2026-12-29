import { state, setState } from "../state";
import { getLatestVersion, compareVersions } from "../components/serverSidebar/settings/VersionUpdate.jsx";

export async function registerSW(swUrl = './sw.js') {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(swUrl);
  } catch (err) {
    console.error('Service worker registration failed:', err);
    return null;
  }
}

export async function clearCacheAndReload() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg && reg.active) {
      await new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        reg.active.postMessage({ type: 'CLEAR_CACHE' }, [channel.port2]);
        setTimeout(resolve, 2000);
      });
    }

    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }

    if (reg) await reg.unregister();
  } catch (err) {
    console.error('Failed to clear cache:', err);
  } finally {
    window.location.reload();
  }
}

window.appCache = { register: registerSW, clearCacheAndReload };

async function registerOnAppLoad() {
  const reg = await registerSW();

  if (state.settings.disableClientCache) {
    try {
      if (reg?.active) {
        reg.active.postMessage({ type: 'CLEAR_CACHE' });
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (err) {
      console.error('Failed to clear client cache:', err);
    }
  }

  if (state.settings.autoApplyUpdates) {
    try {
      const latest = await getLatestVersion();
      const current = state.settings.version;
      if (current != null && latest != null && compareVersions(current, latest) < 0) {
        setState("settings", "version", latest);
        await clearCacheAndReload();
      }
    } catch (err) {
      console.error('Auto-apply updates failed:', err);
    }
  }
}

// App.jsx is imported after the async boot, which can be after the load event
// already fired; register straight away in that case.
if (document.readyState === 'complete') {
  registerOnAppLoad();
} else {
  window.addEventListener('load', registerOnAppLoad, { once: true });
}
