import { For, Show, createMemo, createResource, createSignal } from "solid-js";
import { Dynamic } from "solid-js/web";
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineCheck,
  HiOutlineUser,
} from "solid-icons/hi";
import { state, setState, tempState } from "../../state.js";
import { addTheme, resetThemes } from "../../themeManager.js";
import { markOnboarded } from "./onboarding.js";
import ServersPage from "./ServersPage.jsx";
import { importFromOriginChats } from "./transfer.js";
import { GROUP_COLORS, genId } from "../serverSidebar/groups.js";
import { notify } from "../utility/notifications/Notifications.jsx";
import "./onboarding.css";

const BASE = import.meta.env.BASE_URL;
const INDIGO_ICON = `${BASE}icon_small.svg`;
const ORIGINCHATS_ICON = "https://originchats.com/dms.png";
const THEME_BASE = `${BASE}themes/themes/`;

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

const THEME_OPTIONS = [
  {
    id: "oxygen",
    file: "oxygen.css",
    name: "Oxygen light",
    text: "A semi realistic light theme inspired by KDE oxygen",
    preview: "#f0f0f0",
  },
  {
    id: "none",
    file: null,
    name: "Dark",
    text: "No theme, just purely Indigo",
    preview: "#0d0d0d",
  },
  {
    id: "official",
    file: "official.css",
    name: "Clean dark",
    text: "A dark theme inspired by the official client",
    preview: "#bd93f9",
  },
  {
    id: "legacy",
    file: "legacy.css",
    name: "Legacy",
    text: "A minimal dark theme inspired by the early official client",
    preview: "#29ff86",
  },
];

async function fetchThemeIndex() {
  try {
    const res = await fetch(`${BASE}themes/index.json`);
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

function OptionButton(props) {
  return (
    <button
      type="button"
      class="onboarding_option y"
      classList={{ selected: props.selected }}
      onClick={props.onClick}
    >
      <span class="onboarding_option_head x">
        <Show when={props.icon}>
          <Show
            when={typeof props.icon === "string"}
            fallback={
              <Dynamic component={props.icon} class="onboarding_option_icon" />
            }
          >
            <img src={props.icon} alt="" class="onboarding_option_icon" />
          </Show>
        </Show>
        <span class="onboarding_option_title fill">{props.title}</span>
        <Show when={props.selected}>
          <HiOutlineCheck class="onboarding_option_check" />
        </Show>
      </span>
      <small>{props.text}</small>
    </button>
  );
}

function MemberCardPreview(props) {
  const me = () => tempState.conn?.me?.() ?? null;
  const user = () => tempState.rotur?.user ?? null;

  const username = () => me()?.username || user()?.username || "you";
  const displayName = () =>
    me()?.display_name || user()?.display_name || username();
  const avatar = () =>
    me()?.pfp ||
    user()?.pfp ||
    `https://avatars.rotur.dev/${encodeURIComponent(username())}`;

  return (
    <div class="onboarding_preview">
      <div class="members_list">
        <div class="member_item x onboarding_preview_item">
          <div class="pfpWO">
            <img src={avatar()} alt="" class="pfp overlayless" />
          </div>

          <div class="data y fill">
            <span class="username">
              <span style={{ "margin-right": "3pt" }}>{displayName()}</span>
              <img
                class="client_icon"
                src={props.icon}
                alt=""
                data-tooltip={props.clientName}
              />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function OnboardingDialog(props) {
  const [page, setPage] = createSignal(0);
  const [autoUpdate, setAutoUpdate] = createSignal(
    !!state.settings.autoApplyUpdates,
  );
  const [indigoClient, setIndigoClient] = createSignal(
    (state.settings.clientName || "Indigo") === "Indigo",
  );
  const [themeChoice, setThemeChoice] = createSignal(null);
  const [pickedServers, setPickedServers] = createSignal([]);
  const [importing, setImporting] = createSignal(false);
  const [importError, setImportError] = createSignal(null);

  const [themeIndex] = createResource(fetchThemeIndex);

  const themeOptions = createMemo(() =>
    THEME_OPTIONS.map((option) => {
      if (option.id === "none") return option;

      const entry = (themeIndex() ?? []).find(
        (theme) => theme.id === option.id,
      );

      return {
        ...option,
        name: entry?.name ?? option.name,
        text: entry?.description ?? option.text,
        preview: entry?.preview ?? option.preview,
      };
    }),
  );

  const finish = () => {
    markOnboarded();
    props.onClose?.();
  };

  // Skip just closes for now: the flag stays unset, so onboarding comes back
  // on the next launch until they've actually gone through it.
  const skip = () => {
    props.onClose?.();
  };

  const chooseAutoUpdate = (value) => {
    setAutoUpdate(value);
    setState("settings", "autoApplyUpdates", value);
  };

  const chooseClient = (value) => {
    setIndigoClient(value);
    setState("settings", "clientName", value ? "Indigo" : "originchats.com");
  };

  const chooseTheme = (option) => {
    setThemeChoice(option.id);
    resetThemes();
    if (option.file) addTheme(`${THEME_BASE}${option.file}`);
  };

  const toggleServer = (server) => {
    setPickedServers((list) =>
      list.some((entry) => entry.url === server.url)
        ? list.filter((entry) => entry.url !== server.url)
        : [...list, server],
    );
  };

  const finishServers = () => {
    const picked = pickedServers();

    if (picked.length) {
      setState("servers", (servers) => [
        ...servers,
        ...picked
          .filter((server) => !servers.some((s) => s.src === server.url))
          .map((server) => ({
            src: server.url,
            name: server.info?.server?.name ?? server.name ?? server.url,
            icon: server.info?.server?.icon ?? server.icon ?? null,
          })),
      ]);
    }

    finish();
  };

  const importServers = async () => {
    if (importing()) return;
    setImportError(null);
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
        setImportError("There were no servers to import.");
        return;
      }

      const known = new Set([
        ...state.servers.map((server) => server.src),
        ...imported.map((server) => server.src),
      ]);

      setState("servers", (servers) => [
        ...servers,
        ...imported.filter((server) =>
          !servers.some((existing) => existing.src === server.src),
        ),
      ]);

      const groups = (
        Array.isArray(file?.folders) ? file.folders : []
      )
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

      finish();
    } catch (error) {
      setImportError(importErrorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  const primaryLabel = () => {
    const count = pickedServers().length;
    if (!count) return "Continue to DMs";
    return `Join ${count} server${count === 1 ? "" : "s"}`;
  };

  return (
    <div class="onboarding_overlay">
      <div
        class="onboarding_dialog y"
        role="dialog"
        aria-modal="true"
        aria-label="Indigo setup"
      >
        <div class="onboarding_body y fill">
          <Show when={page() === 0}>
            <div class="onboarding_page onboarding_welcome y fill">
              <img src={`${BASE}icon.svg`} alt="" class="onboarding_logo" />
              <h1>Welcome to Indigo</h1>
              <p>
                Let's get your client ready. It's only a few clicks, and you can
                change everything again later in settings.
              </p>
              <div class="onboarding_welcome_actions x">
                <button
                  type="button"
                  class="hl"
                  onClick={() => setPage(1)}
                >
                  Go through setup
                </button>
                <button type="button" onClick={skip}>
                  Skip setup
                </button>
              </div>
            </div>
          </Show>

          <Show when={page() === 1}>
            <div class="onboarding_page y">

              <div class="onboarding_section y">
                <h2>Show your client</h2>
                <p class="onboarding_note">
                  You can choose if you want to show others that you are using Indigo.
                </p>

                <MemberCardPreview
                  icon={indigoClient() ? INDIGO_ICON : ORIGINCHATS_ICON}
                  clientName={indigoClient() ? "Indigo" : "originchats.com"}
                />

                <div class="onboarding_options x">
                  <OptionButton
                    title="Yes"
                    text="Show the Indigo icon next to your name."
                    icon={INDIGO_ICON}
                    selected={indigoClient()}
                    onClick={() => chooseClient(true)}
                  />
                  <OptionButton
                    title="No"
                    text="Look like you're on originchats.com instead."
                    icon={ORIGINCHATS_ICON}
                    selected={!indigoClient()}
                    onClick={() => chooseClient(false)}
                  />
                </div>
              </div>
              <div class="onboarding_section y">
                <h2>Client updates</h2>
                <p class="onboarding_note">
                  What should Indigo do when there's a new version?
                </p>
                <div class="onboarding_options x">
                  <OptionButton
                    title="Auto update"
                    text="Apply pending updates when you load the client."
                    selected={autoUpdate()}
                    onClick={() => chooseAutoUpdate(true)}
                  />
                  <OptionButton
                    title="Manual"
                    text="Only update when you ask it to from about."
                    selected={!autoUpdate()}
                    onClick={() => chooseAutoUpdate(false)}
                  />
                </div>
              </div>
            </div>
          </Show>

          <Show when={page() === 2}>
            <div class="onboarding_page y">
              <div class="onboarding_section y">
                <h2>Pick a theme</h2>
                <p class="onboarding_note">
                  Click one to try it out. There's plenty more in settings
                  later.
                </p>
              </div>

              <div class="onboarding_themes x">
                <For each={themeOptions()}>
                  {(option) => (
                    <button
                      type="button"
                      class="onboarding_theme y"
                      classList={{ selected: themeChoice() === option.id }}
                      onClick={() => chooseTheme(option)}
                    >
                      <div
                        class="onboarding_theme_swatch"
                        style={{
                          "background-color": option.preview ?? "var(--bg-three)",
                        }}
                      />
                      <span class="onboarding_theme_head x">
                        <span class="fill">{option.name}</span>
                        <Show when={themeChoice() === option.id}>
                          <HiOutlineCheck />
                        </Show>
                      </span>
                      <small>{option.text}</small>
                    </button>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <Show when={page() === 3}>
            <div class="onboarding_page y">
              <div class="onboarding_section y">
                <h2>Bring your servers</h2>
                <p class="onboarding_note">
                  Copy your server list from your originchats.com account, or
                  pick servers yourself.
                </p>
              </div>

              <div class="onboarding_options x">
                <OptionButton
                  title="Import servers from originchats.com"
                  text={
                    importing()
                      ? "Waiting for originchats.com…"
                      : "Copies your servers and folders from your originchats.com account."
                  }
                  icon={ORIGINCHATS_ICON}
                  onClick={importServers}
                />
                <OptionButton
                  title="I'll choose the servers myself"
                  text="Browse the public servers and pick what you want."
                  icon={HiOutlineUser}
                  onClick={() => setPage(4)}
                />
              </div>

              <Show when={importError()}>
                <p class="onboarding_note onboarding_import_error">
                  {importError()}
                </p>
              </Show>
            </div>
          </Show>

          <Show when={page() === 4}>
            <div class="onboarding_page onboarding_page_servers y">
              <div class="onboarding_section y">
                <h2>Pick some servers</h2>
                <p class="onboarding_note">
                  Join your favorite communities on your new client.
                </p>
              </div>

              <ServersPage
                picked={pickedServers}
                onToggle={toggleServer}
              />
            </div>
          </Show>
        </div>

        <Show when={page() > 0}>
          <div class="onboarding_footer x">
            <button
              type="button"
              class="onboarding_quiet"
              onClick={skip}
            >
              Skip setup
            </button>

            <div class="onboarding_dots x fill">
              <For each={[1, 2, 3, 4]}>
                {(step) => (
                  <span
                    class="onboarding_dot"
                    classList={{ active: page() === step }}
                  />
                )}
              </For>
            </div>

            <Show when={page() > 1}>
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
              >
                <HiOutlineArrowLeft />
                <span>Back</span>
              </button>
            </Show>

            <Show when={page() === 4}>
              <button type="button" class="hl" onClick={finishServers}>
                {primaryLabel()}
              </button>
            </Show>

            <Show when={page() < 4 && page() !== 3}>
              <button
                type="button"
                class="hl"
                onClick={() => setPage((current) => current + 1)}
              >
                <span>Next</span>
                <HiOutlineArrowRight />
              </button>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
