import { Show, createSignal, For, onCleanup } from "solid-js";
import { Dynamic } from "solid-js/web";
import { state, setState } from "../../../App";
import { isMobile } from "../../../state.js";
import { SETTING_PAGE_ICONS } from "./settingsIcons.jsx";

import {
  HiOutlineAdjustmentsHorizontal,
  HiOutlineArrowDownTray,
  HiOutlineArrowLeft,
  HiOutlineArrowPath,
  HiOutlineArrowPathRoundedSquare,
  HiOutlineCog6Tooth,
  HiOutlineEllipsisVertical,
  HiOutlineFire,
  HiOutlineMagnifyingGlass,
  HiOutlinePaintBrush,
  HiOutlinePuzzlePiece,
  HiOutlineShieldExclamation,
  HiOutlineTrash,
  HiOutlineUser,
} from "solid-icons/hi";

import ThemeSettings from "./Theme";
import appIcon from "/icon_small.svg";
import { GeneralSettings } from "./GeneralSettings.jsx";
import { ConfigSettings } from "./ConfigSettings.jsx";
import { AddonsSettings } from "./AddonsSettings.jsx";
import { BlocklistsSettings } from "./BlocklistsSettings.jsx";
import VersionUpdate from "./VersionUpdate.jsx";
import { clearCacheAndReload } from "../../../core/swClient.js";
import { YouSettings } from "./YouSettings.jsx";
import { RichPresenceSettings } from "./RichPresenceSettings.jsx";
import { DripSettings } from "./DripSettings.jsx";
import SettingsSearchResults from "./SettingsSearchResults.jsx";
import SearchBox from "../../utility/SearchBox.jsx";
import { lockDMs } from "../../../core/e2ee.js";
import { removeItem } from "../../../core/storage/kv.js";
import { notify } from "../../utility/notifications/Notifications";
import { migrateLegacyStorage } from "../../../core/storage/migrateLegacy.js";
import SystemContextMenu, { menuState } from "../../Systemcontextmenu.js";
import { redoOnboarding } from "../../onboardingDialog/onboarding.js";

function AppIcon(props) {
  return <img src={appIcon} alt="" {...props} />;
}

function RichPresenceIcon(props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      height="20px"
      width="20px"
      fill="currentColor"
      {...props}
    >
      <path d="M3.9,14.58q-0.7,0-1.16-0.56T2.42,12.82l1.2-6.24q0.14-0.72 0.71-1.2T5.67,4.92h8.67q0.76,0 1.33,0.47t0.71,1.22l1.2,6.24q0.13,0.65-0.33,1.19t-1.17,0.55q-0.25,0-0.49-0.06t-0.41-0.23l-2.11-1.71H6.93L4.82,14.29Q4.65,14.47 4.4,14.53T3.9,14.58Zm0.27-1.17L6.55,11.5h6.91l2.38,1.92q0.02,0.02 0.23,0.1q0.21,0 0.34-0.16T16.5,13L15.31,6.81q-0.06-0.35-0.35-0.58T14.33,6H5.67Q5.32,6 5.04,6.23T4.69,6.81L3.5,13q-0.04,0.21 0.08,0.36T3.9,13.52q0.08,0 0.28-0.1Zm10.05-3.2q0.2-0.2 0.2-0.47t-0.2-0.47t-0.47-0.2t-0.47,0.2t-0.2,0.47t0.2,0.47t0.47,0.2t0.47-0.2Zm-1.5-2q0.2-0.2 0.2-0.47t-0.2-0.47t-0.47-0.2t-0.47,0.2t-0.2,0.47t0.2,0.47t0.47,0.2t0.47-0.2ZM7.13,10.37H7.87V9.12H9.12V8.38H7.87V7.13H7.13V8.38H5.88V9.12H7.13v1.25ZM10.02,10Z" />
    </svg>
  );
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
// on mobile the page is two steps: the nav list, then the selected page
const [mobilePane, setMobilePane] = createSignal("nav");

export function openSettings(id) {
  if (tabs.some((tab) => tab.id === id)) {
    setActiveTab(id);
    // a specific tab was requested, so skip the nav list on mobile; the
    // plain "general" open (hotkey, sidebar button) starts at the nav
    setMobilePane(id === "general" ? "nav" : "content");
    return true;
  }
  return false;
}

function clearE2EEState() {
  lockDMs();
  ["oce5.me", "oce5.trust", "oce5.seen"].forEach((k) => removeItem(k));
  notify({ text: "E2EE state cleared." });
}

async function migrateLegacyData() {
  const result = await migrateLegacyStorage({ force: true });
  const cleaned = result.cleared + result.orphans;

  if (result.migrated) {
    notify({
      text: `Moved ${result.migrated} entries to IndexedDB. Reloading ...`,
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
        {
          label: "Redo Onboarding",
          icon: HiOutlineArrowPathRoundedSquare,
          fn: redoOnboarding,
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
        <button data-tooltip="More" aria-label="More" onclick={openMoreMenu}>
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
    title: "Appearance",
    icon: HiOutlinePaintBrush,
    component: ThemeSettings,
  },
  {
    id: "drip",
    title: "Drip Settings",
    icon: HiOutlineFire,
    component: DripSettings,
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
    id: "richpresence",
    title: "Rich Presence",
    icon: RichPresenceIcon,
    component: RichPresenceSettings,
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
  {
    id: "search",
    title: "Search Results",
    icon: HiOutlineMagnifyingGlass,
    component: SettingsSearchResults,
  },
];

export default function SettingsPage() {
  const [searchQuery, setSearchQuery] = createSignal("");
  onCleanup(() => setMobilePane("nav"));
  const currentTab = () => tabs.find((tab) => tab.id === activeTab());
  const visibleTabs = () =>
    tabs.filter((tab) => tab.id !== "search" || searchQuery().trim());

  const handleSearchInput = (event) => {
    const value = event.currentTarget.value;
    setSearchQuery(value);
    if (value.trim()) {
      setActiveTab("search");
      setMobilePane("content");
    } else if (activeTab() === "search") {
      setActiveTab("general");
      setMobilePane("nav");
    }
  };

  const openPage = (id) => {
    setSearchQuery("");
    setActiveTab(id);
    setMobilePane("content");
  };

  return (
    <>
      <div class="fill x" style={{ height: "100%" }}>
        <div
          className="settings_container x"
          classList={{
            "settings_container--mobile": isMobile(),
            "settings_container--nav": mobilePane() === "nav",
          }}
        >
          <nav
            class="y fill settings_nav"
          >
            <div className="nav_content y fill">
              <SearchBox
                class="settings_search"
                placeholder="Search settings..."
                value={searchQuery()}
                onInput={handleSearchInput}
              />
              <For each={visibleTabs()}>
                {(tab) => {
                  const Icon = tab.icon;

                  return (
                    <button
                      type="button"
                      onClick={() => openPage(tab.id)}
                      style={{ "--tab-color": SETTING_PAGE_ICONS[tab.id]?.color }}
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
            </div>
          </nav>

          <main class="fill settings_content_container">
            <Show when={isMobile()}>
              <button
                type="button"
                class="icon_button text settings_back"
                onClick={() => setMobilePane("nav")}
              >
                <HiOutlineArrowLeft /> Back
              </button>
            </Show>
            <div className="settings_content">
              <Dynamic
                component={currentTab()?.component}
                searchQuery={searchQuery()}
                openPage={openPage}
              />
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
