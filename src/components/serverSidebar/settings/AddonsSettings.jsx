import { createSignal, Show, For, onMount } from "solid-js";
import {
  getLoadedAddons,
  loadAddon,
  unloadAddon,
} from "../../../core/addons/AddonsSystem";
import { getAddonPanel } from "../../../core/addons/AddonsUI";
import { renderAddonUIElement } from "../../../core/addons/AddonsUI";
import {
  persistAddons,
  clearAddonData,
  exportAddonData,
  importAddonData,
} from "../../../core/addons/AddonPersistence";
import "../../../core/addons/addons.css";
import { HiOutlineXCircle, HiOutlineChevronDown } from "solid-icons/hi";
import { notify } from "../../utility/notifications/Notifications";
import { SettingIcon } from "./settingsIcons.jsx";

export function AddonsSettings() {
  const [addonUrl, setAddonUrl] = createSignal("");
  const [loadedAddons, setLoadedAddons] = createSignal([]);
  const [expandedAddon, setExpandedAddon] = createSignal(null);
  const [isLoading, setIsLoading] = createSignal(false);

  const [availableAddons, setAvailableAddons] = createSignal([]);
  const [indexError, setIndexError] = createSignal(null);

  const getAddonSrc = (name) =>
    new URL(`addons/${name}.js`, document.baseURI).href;
  const findLoadedBySrc = (name) =>
    loadedAddons().find((a) => a.url === getAddonSrc(name));

  onMount(async () => {
    try {
      setIsLoading(true);

      fetch(new URL("addons/index.json", document.baseURI))
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((list) => setAvailableAddons(list))
        .catch((err) => {
          console.warn("[Settings] Failed to load addon index:", err);
          setIndexError(err.message);
        });

      setLoadedAddons([...getLoadedAddons()]);
    } catch (error) {
      console.error("[Settings] Failed to load addons:", error);
    } finally {
      setIsLoading(false);
    }
  });

  const installAddon = async (url) => {
    try {
      setIsLoading(true);
      const addonId = await loadAddon(url);
      const updatedAddons = getLoadedAddons();
      setLoadedAddons([...updatedAddons]);
      persistAddons(updatedAddons);
      notify({
        icon: "success",
        text: `Addon loaded successfully: ${addonId}`,
      });
    } catch (error) {
      notify({
        icon: "warning",
        text: `Failed to load addon: ${error.message}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadAddon = async () => {
    const url = addonUrl().trim();
    if (!url) {
      notify({ icon: "error", text: "Please enter an addon URL" });
      return;
    }
    await installAddon(url);
    setAddonUrl("");
  };

  const handleUnloadAddon = (addonId) => {
    if (unloadAddon(addonId)) {
      const updatedAddons = getLoadedAddons();
      setLoadedAddons([...updatedAddons]);
      persistAddons(updatedAddons);
      clearAddonData(addonId);

      if (expandedAddon() === addonId) {
        setExpandedAddon(null);
      }

      notify({ icon: "success", text: "Addon unloaded" });
    }
  };

  const getAddonUIPanel = (addonId) => {
    const panelId = `panel-${addonId}`;
    return getAddonPanel(panelId);
  };

  const handleExportAddonSettings = (addonId) => {
    try {
      const json = exportAddonData(addonId);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${addonId}-settings.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      notify({
        icon: "error",
        text: `Failed to export addon settings: ${error.message}`,
      });
    }
  };

  const handleImportAddonSettings = (addon) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        setIsLoading(true);
        const text = await file.text();
        importAddonData(addon.id, text);
        unloadAddon(addon.id);
        await loadAddon(addon.url);
        const updatedAddons = getLoadedAddons();
        setLoadedAddons([...updatedAddons]);
        persistAddons(updatedAddons);
        notify({ icon: "success", text: "Addon settings imported" });
      } catch (error) {
        notify({
          icon: "error",
          text: `Failed to import addon settings: ${error.message}`,
        });
      } finally {
        setIsLoading(false);
      }
    };
    input.click();
  };

  return (
    <>
      <h2 class="settings_title">Addons</h2>

      <p class="settings_subt">
        Addons extend Indigo with extra features. Load one from a URL or pick
        one from the list below.
      </p>

      <h3 class="theme-section-head x">Load from URL</h3>

      <div class="settings_item x">
        <SettingIcon page="addons" />
        <div class="settings_section_label y">
          <span>Addon URL</span>
          <small>Link to an addon .js file.</small>
        </div>
        <form
          class="settings_inline_form"
          onSubmit={(e) => {
            e.preventDefault();
            handleLoadAddon();
          }}
        >
          <input
            type="url"
            placeholder="https://example.com/addon.js"
            value={addonUrl()}
            onInput={(e) => setAddonUrl(e.currentTarget.value)}
            class="settings_input"
            disabled={isLoading()}
          />
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button type="submit" class="hl" disabled={isLoading()}>
              {isLoading() ? "Loading..." : "Load"}
            </button>
          </div>
        </form>
      </div>

      <h3 class="theme-section-head x">
        Available
        <span class="theme-section-count">{availableAddons().length}</span>
      </h3>

      <Show
        when={availableAddons().length > 0}
        fallback={
          <p class="settings_subt">
            {indexError()
              ? `Couldn't load addon list (${indexError()})`
              : "No addons available."}
          </p>
        }
      >
        <For each={availableAddons()}>
          {(item) => {
            const installed = () => findLoadedBySrc(item.name);
            return (
              <div class="settings_item x">
                <SettingIcon page="addons" />
                <div class="settings_section_label y">
                  <span>{item.name}</span>
                  <Show when={item.desc}>
                    <small>{item.desc}</small>
                  </Show>
                </div>

                <div class="theme-actions" style={{ "margin-top": 0 }}>
                  <Show
                    when={installed()}
                    fallback={
                      <button
                        type="button"
                        class="hl"
                        disabled={isLoading()}
                        onClick={() => installAddon(getAddonSrc(item.name))}
                      >
                        Load
                      </button>
                    }
                  >
                    {(addon) => (
                      <button
                        type="button"
                        class="addon-unload-button"
                        disabled={isLoading()}
                        onClick={() => handleUnloadAddon(addon().id)}
                      >
                        <HiOutlineXCircle />
                        <span>Unload</span>
                      </button>
                    )}
                  </Show>
                </div>
              </div>
            );
          }}
        </For>
      </Show>

      <h3 class="theme-section-head x">
        Loaded
        <span class="theme-section-count">{loadedAddons().length}</span>
      </h3>

      <Show
        when={loadedAddons().length > 0}
        fallback={<p class="settings_subt">No addons loaded.</p>}
      >
        <For each={loadedAddons()}>
          {(addon) => {
            const isExpanded = () => expandedAddon() === addon.id;
            const panel = () => getAddonUIPanel(addon.id);
            const hasUI = () => !!panel();

            return (
              <div class="addon-item" data-addon-id={addon.id}>
                <div class="settings_item x">
                  <SettingIcon page="addons" />
                  <div class="settings_section_label y">
                    <span>{addon.id}</span>
                    <small class="addon-item-url">{addon.url}</small>
                  </div>

                  <div class="theme-actions" style={{ "margin-top": 0 }}>
                    <button
                      type="button"
                      onClick={() => handleExportAddonSettings(addon.id)}
                      title="Export addon settings as JSON"
                      disabled={isLoading()}
                    >
                      Export
                    </button>
                    <button
                      type="button"
                      onClick={() => handleImportAddonSettings(addon)}
                      title="Import addon settings from JSON"
                      disabled={isLoading()}
                    >
                      Import
                    </button>
                    <Show when={hasUI()}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAddon(isExpanded() ? null : addon.id)
                        }
                        class="addon-expand-button"
                        classList={{ expanded: isExpanded() }}
                        title={isExpanded() ? "Collapse" : "Expand"}
                        aria-label={isExpanded() ? "Collapse" : "Expand"}
                      >
                        <HiOutlineChevronDown />
                      </button>
                    </Show>
                    <button
                      type="button"
                      class="addon-unload-button"
                      title="Unload addon"
                      disabled={isLoading()}
                      onClick={() => handleUnloadAddon(addon.id)}
                    >
                      <HiOutlineXCircle />
                      <span>Unload</span>
                    </button>
                  </div>
                </div>

                <Show when={isExpanded() && panel()}>
                  {(panelData) => (
                    <div class="addon-manager-item-content">
                      <div class="addon-panel-inline">
                        <div class="addon-panel-inline-content">
                          <For each={panelData().elements}>
                            {(element) => renderAddonUIElement(element)}
                          </For>
                        </div>
                      </div>
                    </div>
                  )}
                </Show>
              </div>
            );
          }}
        </For>
      </Show>
    </>
  );
}
