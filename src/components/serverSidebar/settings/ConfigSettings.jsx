import { createSignal } from "solid-js";
import { SettingCheckbox, SettingInput, SettingSelect } from "./Settings";
import { exportState, importState, parseStateExport } from "../../../core/stateTransfer.js";
import { notify } from "../../utility/notifications/Notifications";
import { HiOutlineArrowDownTray, HiOutlineArrowUpTray } from "solid-icons/hi";
import { SettingIcon } from "./settingsIcons.jsx";
import { ImportServersSetting } from "./ImportServersSetting.jsx";

function StateBackup() {
    const [busy, setBusy] = createSignal(false);

    const handleExport = async () => {
        if (busy()) return;
        setBusy(true);
        try {
            const { filename, entries } = await exportState();
            notify({
                icon: "success",
                text: `Exported ${entries} entries to ${filename}`,
            });
        } catch (error) {
            notify({
                icon: "error",
                text: `Failed to export state: ${error.message}`,
            });
        } finally {
            setBusy(false);
        }
    };

    const handleImport = () => {
        if (busy()) return;

        const input = document.createElement("input");
        input.type = "file";
        input.accept = ".json,application/json";
        input.onchange = async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;

            setBusy(true);
            try {
                const text = await file.text();
                // parse first so a wrong file is rejected before anything changes
                const parsed = parseStateExport(text);
                const when = parsed.exportedAt
                    ? ` from ${new Date(parsed.exportedAt).toLocaleString()}`
                    : "";
                const confirmed = await window.makesure({
                    title: "Restore state backup?",
                    description: `This replaces your current servers, settings, themes and accounts with the ${parsed.entries.length} entries${when}, then reloads Indigo.`,
                    confirm: "Restore",
                });
                if (!confirmed) {
                    setBusy(false);
                    return;
                }
                const { keys } = await importState(parsed);
                notify({
                    icon: "success",
                    text: `Restored ${keys} entries, reloading…`,
                });
                setTimeout(() => window.location.reload(), 500);
            } catch (error) {
                setBusy(false);
                notify({
                    icon: "error",
                    text: `Failed to import state: ${error.message}`,
                });
            }
        };
        input.click();
    };

    return (
        <div class="settings_item x">
            <SettingIcon setting="stateBackup" />
            <div class="settings_section_label y">
              <span>State backup</span>
              <small>Export everything in Indigo (servers, settings, themes, accounts) to JSON, or restore it. It includes account tokens, keep it safe.</small>
            </div>
            <div class="theme-actions" style={{ "margin-top": 0 }}>
                <button type="button" onClick={handleExport} disabled={busy()}>
                    <HiOutlineArrowDownTray />
                    <span>Export</span>
                </button>
                <button type="button" onClick={handleImport} disabled={busy()}>
                    <HiOutlineArrowUpTray />
                    <span>Import</span>
                </button>
            </div>
        </div>
    );
}

export function ConfigSettings() {
    return (
        <>
            <h2 class="settings_title">Client</h2>

            <div class="settings_item x">
                <SettingIcon setting="clientName" />
                <div class="settings_section_label">Use client name / domain</div>
                <SettingInput setting="clientName" />
            </div>

            <div class="settings_item x">
                <SettingIcon setting="deviceType" />
                <div class="settings_section_label">Use device type</div>
                <SettingSelect setting="deviceType">
                    <option value="mobile">Mobile</option>
                    <option value="computer">Computer</option>
                    <option value="web">Web</option>
                </SettingSelect>
            </div>

            <div class="settings_item x">
                <SettingIcon setting="dmsServer" />
                <div class="settings_section_label">DMs server</div>
                <SettingInput setting="dmsServer" />
            </div>

            <div class="settings_item x">
                <SettingIcon setting="idleConnections" />
                <div class="settings_section_label">Idle connections</div>
                <SettingSelect setting="idleConnections">
                    <option value="keep">Keep connected</option>
                    <option value="none">No idle connections</option>
                    <option value="dms">Keep DMs connected</option>
                </SettingSelect>
            </div>

            <div class="settings_item x">
                <SettingIcon setting="channelPreload" />
                <div class="settings_section_label y">
                    <span>Preload channels on hover</span>
                    <small>Load messages when hovering channels before clicking.</small>
                </div>
                <SettingCheckbox setting="channelPreload" />
            </div>

            <div class="settings_item x">
                <SettingIcon setting="loadAttachments" />
                <div class="settings_section_label">Load attachments</div>
                <SettingSelect setting="loadAttachments" disabled>
                    <option value="all">Load everything</option>
                    <option value="ondemand">Load on demand</option>
                    <option value="link">Display as link</option>
                </SettingSelect>
            </div>

            <h2 class="settings_title">Updates</h2>

            <div class="settings_item x">
                <SettingIcon setting="autoApplyUpdates" />
                <div class="settings_section_label y">
                    <span>Automatically apply pending updates on load</span>
                    <small>Keep the client up to date.</small>
                </div>
                <SettingCheckbox setting="autoApplyUpdates" />
            </div>
            <div class="settings_item x">
                <SettingIcon setting="disableClientCache" />
                <div class="settings_section_label y">
                    <span>Download the client on every load</span>
                    <small>Never serve a cached client, only useful for developers.</small>
                </div>
                <SettingCheckbox setting="disableClientCache" />
            </div>

            <p class="settings_subt">
                Your installed version and any pending update are on the About
                page.
            </p>

            <h2 class="settings_title">Data</h2>

            <StateBackup />
            <ImportServersSetting />
        </>
    );
}
