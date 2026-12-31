import { For, Show } from "solid-js";
import { SettingCheckbox } from "./Settings";
import { state } from "../../../App";
import {
  ARRPC_WS_URL,
  arrpcLog,
  arrpcStatus,
  clearArrpcLog,
  localNetworkPermission,
  reconnectRichPresence,
  roturBridgeStatus,
} from "../../../core/richPresence.js";
import "./richpresence.css";
import { SettingIcon } from "./settingsIcons.jsx";

const ARRPC_STATUS = {
  off: { label: "Off", tone: "neutral" },
  "needs-permission": { label: "Waiting for permission", tone: "warning" },
  blocked: { label: "Blocked by browser", tone: "danger" },
  connecting: { label: "Connecting ...", tone: "warning" },
  connected: { label: "Connected", tone: "success" },
  disconnected: { label: "Not reachable", tone: "danger" },
};

const PERMISSION_STATUS = {
  granted: { label: "Allowed", tone: "success" },
  prompt: { label: "Not asked yet", tone: "warning" },
  denied: { label: "Denied", tone: "danger" },
  unsupported: { label: "Not required by this browser", tone: "neutral" },
  unknown: { label: "Unknown", tone: "neutral" },
};

const ROTUR_STATUS = {
  idle: { label: "Waiting for activity sharing", tone: "neutral" },
  connecting: { label: "Connecting ...", tone: "warning" },
  connected: { label: "Publishing", tone: "success" },
  "no-token": { label: "Not signed in", tone: "danger" },
};

function statusInfo(map, status) {
  return map[status] ?? { label: status, tone: "neutral" };
}

const STEP_STATE = {
  success: "done",
  warning: "active",
  danger: "error",
  neutral: "idle",
};

function stepState(map, status) {
  return STEP_STATE[statusInfo(map, status).tone] ?? "idle";
}

const STEPS = [
  {
    id: "arrpc",
    label: `arRPC (${ARRPC_WS_URL})`,
    map: ARRPC_STATUS,
    status: arrpcStatus,
  },
  {
    id: "permission",
    label: "Local network access",
    map: PERMISSION_STATUS,
    status: localNetworkPermission,
  },
  {
    id: "rotur",
    label: "rotur status",
    map: ROTUR_STATUS,
    status: roturBridgeStatus,
  },
];

function progressOf(states) {
  const n = states.length;
  const k = states.findIndex((s) => s !== "done");
  const leading = k === -1 ? n : k;

  if (leading === n) return 100;
  if (leading === 0) return 0;

  const center = (i) => (i / (n - 1)) * 100;
  if (states[leading] === "idle") return center(leading - 1);
  return (center(leading - 1) + center(leading)) / 2;
}

function fillToneOf(states) {
  const k = states.findIndex((s) => s !== "done");
  if (k === -1 || states[k] === "idle") return "success";
  return states[k] === "active" ? "warning" : "danger";
}

export function RichPresenceSettings() {
  const stepStates = () => STEPS.map((step) => stepState(step.map, step.status()));
  const progress = () => progressOf(stepStates());
  const fillTone = () => fillToneOf(stepStates());

  return (
    <>
      <h2 class="settings_title">Rich Presence</h2>

      <div class="settings_item x">
        <SettingIcon setting="richPresence" />
        <div class="settings_section_label y">
          <span>Share activity from this computer</span>
          <small>needs arRPC installed. Data is sent to rotur</small>
        </div>
        <SettingCheckbox setting="richPresence" />
      </div>

      <Show when={state.settings.richPresence}>
        <h2 class="settings_title">Connection</h2>

        <div
          class="rp_status_list"
          style={{ "--rp-progress": `${progress()}%` }}
          data-fill={fillTone()}
        >
          <div class="rp_track" aria-hidden="true">
            <div class="rp_track_fill" />
          </div>
          <For each={STEPS}>
            {(step) => {
              const info = () => statusInfo(step.map, step.status());
              return (
                <div
                  class="rp_status_row"
                  data-state={stepState(step.map, step.status())}
                >
                  <span class="rp_status_dot" />
                  <span class="rp_status_label">{step.label}</span>
                  <span class={`rp_status_value rp_status_${info().tone}`}>
                    {info().label}
                  </span>
                </div>
              );
            }}
          </For>
        </div>

        <div class="theme-actions" style={{"padding-top": ".5em"}}>
          <button
            class="hl"
            onClick={() => reconnectRichPresence()}
            disabled={arrpcStatus() === "connecting"}
          >
            Reconnect
          </button>
        </div>

        <h2 class="settings_title">Debug log</h2>
        <Show
          when={arrpcLog().length}
          fallback={<p class="rp_log_empty">Nothing logged yet.</p>}
        >
          <div class="rp_log">
            <For each={arrpcLog()}>
              {(entry) => (
                <div class="rp_log_entry">
                  <span class="rp_log_time">
                    {new Date(entry.at).toLocaleTimeString()}
                  </span>
                  <span class={`rp_log_kind rp_log_kind_${entry.kind}`}>
                    {entry.kind}
                  </span>
                  <span class="rp_log_text">{entry.text}</span>
                </div>
              )}
            </For>
          </div>
        </Show>

        <div class="theme-actions" style={{"padding-top": ".5em"}}>
          <button
            onClick={() => clearArrpcLog()}
            disabled={!arrpcLog().length}
          >
            Clear log
          </button>
        </div>
      </Show>
    </>
  );
}
