import { createSignal, Show } from "solid-js";
import { HiOutlineArrowDownTray } from "solid-icons/hi";
import { SettingIcon } from "./settingsIcons.jsx";
import { importFromOriginChats } from "../../onboardingDialog/transfer.js";
import { GROUP_COLORS, genId } from "../groups.js";
import { canSync, serverListScope } from "../../../core/serverListSync.js";
import { state, setState, tempState } from "../../../state.js";
import { notify } from "../../utility/notifications/Notifications";

const groupColorName = (value) => {
  const hex = String(value ?? "").trim().toLowerCase();
  if (!hex) return "blurple";
  const match = Object.keys(GROUP_COLORS).find(
    (name) => GROUP_COLORS[name].toLowerCase() === hex,
  );
  return match ?? "blurple";
};

const importErrorMessage = (error) => {
  const message = error?.message ?? "";
  if (message === "denied") return "Nothing was imported.";
  if (message === "signed_out")
    return "Sign in to originchats.com in the popup, then try again.";
  if (message === "The popup was blocked")
    return "Your browser blocked the popup. Allow popups for Indigo and try again.";
  return message || "The import failed.";
};

export function ImportServersSetting() {
  const [importing, setImporting] = createSignal(false);
  const [error, setError] = createSignal(null);

  const enableSync = async () => {
    setImporting(true);
    try {
      await tempState.rotur.signIn({ scope: [serverListScope] });
      if (canSync(tempState.rotur)) location.reload();
      else setError("Server sync is off. Allow the server list on Rotur to turn it on.");
    } catch (error) {
      setError(error.message);
    } finally {
      setImporting(false);
    }
  };

  const handleImport = async () => {
    if (importing()) return;
    setError(null);
    setImporting(true);

    try {
      const file = await importFromOriginChats(["servers", "folders"]);
      const imported = (Array.isArray(file?.servers) ? file.servers : [])
        .filter((server) => typeof server?.url === "string" && server.url.trim())
        .map((server) => ({
          src: server.url.trim(),
          name: server.name?.trim() || server.url.trim(),
          icon: server.icon || null,
        }));

      if (!imported.length) {
        setError("There were no servers to import.");
        return;
      }

      const known = new Set([
        ...state.servers.map((server) => server.src),
        ...imported.map((server) => server.src),
      ]);

      setState("servers", (servers) => [
        ...servers,
        ...imported.filter(
          (server) => !servers.some((existing) => existing.src === server.src),
        ),
      ]);

      const groups = (Array.isArray(file?.folders) ? file.folders : [])
        .map((folder) => {
          const servers = (
            Array.isArray(folder?.serverUrls) ? folder.serverUrls : []
          ).filter((url) => known.has(url));

          if (!servers.length) return null;

          return {
            id: genId(),
            name: folder.name?.trim() || "Folder",
            color: groupColorName(folder.color),
            collapsed: false,
            servers,
          };
        })
        .filter(Boolean);

      if (groups.length) {
        setState("serverGroups", (existing) => [...(existing ?? []), ...groups]);
      }

      notify({
        icon: "success",
        text: `Imported ${imported.length} server${imported.length === 1 ? "" : "s"} from originchats.com`,
      });
    } catch (err) {
      setError(importErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div class="settings_item x">
      <SettingIcon setting="importServers" />
      <div class="settings_section_label y">
        <span>Import servers from official client</span>
        <small>Copies your servers and folders from your originchats.com account.</small>
        <Show when={error()}>
          <small class="settings_import_error">{error()}</small>
        </Show>
      </div>
      <Show when={tempState.rotur.user && !canSync(tempState.rotur)}>
        <button type="button" class="hl" disabled={importing()} onClick={enableSync}>
          Sync with Rotur
        </button>
      </Show>
      <button
        type="button"
        class="hl"
        disabled={importing()}
        onClick={handleImport}
      >
        <HiOutlineArrowDownTray />
        <span>{importing() ? "Waiting for originchats.com…" : "Import servers"}</span>
      </button>
    </div>
  );
}
