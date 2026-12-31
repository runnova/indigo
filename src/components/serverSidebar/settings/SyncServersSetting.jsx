import { Show } from "solid-js";
import { HiOutlineArrowDown, HiOutlineArrowPath, HiOutlineArrowUp } from "solid-icons/hi";
import { SettingIcon } from "./settingsIcons.jsx";
import { state } from "../../../state.js";
import {
  disableServerSync,
  enableServerSync,
  pullServerSync,
  pushServerSync,
  retryServerSync,
  serverSyncStatus,
} from "../../../core/roturServerSync.js";

function statusMessage(status) {
  switch (status.state) {
    case "signed-out":
      return "Sign in with Rotur to sync your servers.";
    case "needs-permission":
      return "Rotur needs permission to sync your servers. Turn sync off and on to allow it.";
    case "syncing":
      return "Syncing your server list with Rotur ...";
    case "idle":
      return "Your server list and folders are synced with Rotur. Changes here show up in originchats.com too.";
    case "error":
      return status.error || "Couldn't sync your server list.";
    default:
      return "";
  }
}

export function SyncServersSetting() {
  const status = serverSyncStatus;
  const checked = () => !!state.settings.roturServerSync;
  const canTransfer = () =>
    checked() && ["idle", "syncing", "error"].includes(status().state);

  const handleToggle = async (event) => {
    const input = event.currentTarget;
    if (!input.checked) {
      disableServerSync();
      return;
    }
    const ok = await enableServerSync();
    if (!ok) input.checked = false;
  };

  return (
    <div class="settings_item x">
      <SettingIcon setting="syncServers" />
      <div class="settings_section_label y">
        <span>Sync servers with Rotur</span>
        <small>
          Keep your server list and folders in sync with originchats.com through
          your Rotur account.
        </small>
        <Show when={status().state !== "off"}>
          <small classList={{ settings_import_error: status().state === "error" }}>
            {statusMessage(status())}
          </small>
        </Show>
      </div>
      <Show when={canTransfer()}>
        <div class="x" style={{ gap: "0.4em" }}>
          <button
            type="button"
            title="Push your servers to Rotur"
            aria-label="Push your servers to Rotur"
            disabled={status().state === "syncing"}
            onClick={() => void pushServerSync()}
          >
            <HiOutlineArrowUp />
          </button>
          <button
            type="button"
            title="Pull your servers from Rotur"
            aria-label="Pull your servers from Rotur"
            disabled={status().state === "syncing"}
            onClick={() => void pullServerSync()}
          >
            <HiOutlineArrowDown />
          </button>
        </div>
      </Show>
      <Show when={status().state === "error" && checked()}>
        <button type="button" onClick={() => retryServerSync()}>
          <HiOutlineArrowPath />
          <span>Retry</span>
        </button>
      </Show>
      <input
        class="settings_input"
        type="checkbox"
        checked={checked()}
        onChange={handleToggle}
      />
    </div>
  );
}
