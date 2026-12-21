import { createSignal, For } from "solid-js";
import { Dynamic } from "solid-js/web";
import { state, setState } from "../../../App";

import {
  HiOutlineAdjustmentsHorizontal,
  HiOutlineArrowDownTray,
  HiOutlineArrowPath,
  HiOutlineCog6Tooth,
  HiOutlineEllipsisVertical,
  HiOutlinePaintBrush,
  HiOutlinePencilSquare,
  HiOutlinePuzzlePiece,
  HiOutlineShieldExclamation,
  HiOutlineTrash,
  HiOutlineUser,
} from "solid-icons/hi";

import ThemeSettings from "./Theme";
import appIcon from "/icon_small.svg";
import Customize from "./Customize.jsx";
import { GeneralSettings } from "./GeneralSettings.jsx";
import { ConfigSettings } from "./ConfigSettings.jsx";
import { AddonsSettings } from "./AddonsSettings.jsx";
import { BlocklistsSettings } from "./BlocklistsSettings.jsx";
import VersionUpdate from "./VersionUpdate.jsx";
import { clearCacheAndReload } from "../../../core/swClient.js";
import { YouSettings } from "./YouSettings.jsx";
import { removeItem } from "../../../core/storage/kv.js";
import { notify } from "../../utility/notifications/Notifications";
import { migrateLegacyStorage } from "../../../core/storage/migrateLegacy.js";
import SystemContextMenu, { menuState } from "../../Systemcontextmenu.js";

function AppIcon(props) {
  return <img src={appIcon} alt="" {...props} />;
}

function SettingInput(props) {
  return (
    <input
      class="settings_input"
      value={state.settings[props.setting]}
      onInput={(e) =>
        setState("settings", props.setting, e.currentTarget.value)
      }
    />
  );
}
function SettingCheckbox(props) {
  return (
    <input
      class="settings_input"
      type="checkbox"
      checked={state.settings[props.setting]}
      onChange={(e) =>
        setState("settings", props.setting, e.currentTarget.checked)
      }
    />
  );
}
function SettingSelect(props) {
  return (
    <select
      class="settings_input"
      value={state.settings[props.setting]}
      onChange={(e) =>
        setState("settings", props.setting, e.currentTarget.value)
      }
      disabled={props.disabled}
    >
      {props.children}
    </select>
  );
}
export { SettingInput, SettingCheckbox, SettingSelect };

const [activeTab, setActiveTab] = createSignal("general");

export function openSettings(id) {
  if (tabs.some((tab) => tab.id === id)) {
    setActiveTab(id);
    return true;
  }
  return false;
}

function clearE2EEState() {
  ["oce5.me", "oce5.trust", "oce5.seen"].forEach((k) => removeItem(k));
  notify({ text: "E2EE state cleared." });
}

async function migrateLegacyData() {
  const result = await migrateLegacyStorage({ force: true });
  const cleaned = result.cleared + result.orphans;

  if (result.migrated) {
    notify({
      text: `Moved ${result.migrated} entries to IndexedDB. Reloading…`,
    });
    setTimeout(() => window.location.reload(), 400);
    return;
  }

  notify({
    text: cleaned
      ? `Cleaned up ${cleaned} stale entries.`
      : "Nothing left in localStorage to migrate.",
  });
}

function AboutSettings() {
  const openMoreMenu = (e) => {
    e.stopPropagation();

    const button = e.currentTarget;

    if (menuState.open && menuState.contextElement === button) {
      SystemContextMenu.instance.close();
      return;
    }

    const rect = button.getBoundingClientRect();

    SystemContextMenu.instance.openAt(
      [
        {
          label: "Update Now",
          icon: HiOutlineArrowPath,
          fn: clearCacheAndReload,
        },
        {
          label: "Clear E2EE State",
          icon: HiOutlineTrash,
          fn: clearE2EEState,
        },
        {
          label: "Migrate Legacy Data",
          icon: HiOutlineArrowDownTray,
          fn: migrateLegacyData,
        },
      ],
      rect.left,
      rect.bottom,
      button,
    );
  };

  return (
    <>
      <VersionUpdate
        state={state}
        clearCacheAndReload={clearCacheAndReload}
      ></VersionUpdate>
      <h2>Indigo Client v{state.settings.version}</h2>
      <p>
        The cooler <a href="https://originchats.com?ref=runnova">OriginChats</a>{" "}
        client, built in SolidJS and vanila Javascript.
      </p>
      <p>
        Licensed under MPL 3.0. You can{" "}
        <a href="https://github.com/runnova/indigo/pulls">contribute</a> too!
        issues go <a href="https://github.com/runnova/indigo/issues">here</a>.
      </p>
      <div class="theme-actions">
        <button
          class="hl"
          onclick={() => {
            window.open("https://rotur.dev/pay/darkdot", "_blank");
          }}
        >
          Tip Indigo
        </button>
        <button
          onclick={() => {
            window.open("https://github.com/runnova/indigo", "_blank");
          }}
        >
          View Source
        </button>
        <button
          data-tooltip="More"
          aria-label="More"
          onclick={openMoreMenu}
        >
          <HiOutlineEllipsisVertical />
        </button>
      </div>
    </>
  );
}

const tabs = [
  {
    id: "general",
    title: "General",
    icon: HiOutlineCog6Tooth,
    component: GeneralSettings,
  },
  {
    id: "config",
    title: "Client",
    icon: HiOutlineAdjustmentsHorizontal,
    component: ConfigSettings,
  },
  {
    id: "themes",
    title: "Themes",
    icon: HiOutlinePaintBrush,
    component: ThemeSettings,
  },
  {
    id: "customize",
    title: "Customize",
    icon: HiOutlinePencilSquare,
    component: Customize,
  },
  {
    id: "addons",
    title: "Addons",
    icon: HiOutlinePuzzlePiece,
    component: AddonsSettings,
  },
  {
    id: "blocklists",
    title: "Blocklists",
    icon: HiOutlineShieldExclamation,
    component: BlocklistsSettings,
  },
  {
    id: "you",
    title: "Account",
    icon: HiOutlineUser,
    component: YouSettings,
  },
  {
    id: "about",
    title: "About",
    icon: AppIcon,
    component: AboutSettings,
  },
];

export default function SettingsPage() {
  const currentTab = () => tabs.find((tab) => tab.id === activeTab());

  return (
    <>
      <div class="fill x" style={{ height: "100%" }}>
        <nav
          class="y"
          style={{
            gap: ".3em",
            padding: ".5em",
            "background-color": "var(--bg-two)",
            "width": "12em"
          }}
        >
          <For each={tabs}>
            {(tab) => {
              const Icon = tab.icon;

              return (
                <button
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  class={`icon_button text ${
                    activeTab() === tab.id ? "active" : ""
                  }`}
                >
                  <Icon class="tab-icon" />
                  <span>{tab.title}</span>
                </button>
              );
            }}
          </For>
        </nav>

        <main class="fill settings_content" style={{ padding: "0 2em" }}>
          <Dynamic component={currentTab()?.component} />
        </main>
      </div>
    </>
  );
}
