import { For, Show, createSignal, onMount, onCleanup } from "solid-js";
import { SettingCheckbox, SettingInput, SettingSelect } from "./Settings";
import { state, setState } from "../../../App";
import { TRANSLATE_LANGUAGES } from "../../../core/services/translate.js";
import { PING_SOUND_OPTIONS, playPingSound } from "../../../core/pingSound.js";
import {
  notificationPermission,
  requestNotificationPermission,
} from "../../../core/osNotifications.js";
import {
  pushStatus,
  pushSupported,
  PUSH_SETTINGS_URL,
  requestPushPermission,
  stopPushNotifications,
  syncPushNotifications,
} from "../../../core/pushNotifications.js";
import { SettingIcon } from "./settingsIcons.jsx";
import LoaderImageSetting from "./LoaderImageSetting.jsx";

function DesktopNotificationsSetting() {
  const [permission, setPermission] = createSignal(notificationPermission());

  const refresh = () => {
    setPermission(notificationPermission());
    // Coming back from rotur.dev after removing the other originChats device.
    if (
      pushStatus().state === "conflict" &&
      pushSupported() &&
      state.settings.osNotifications !== false &&
      notificationPermission() === "granted"
    ) {
      void syncPushNotifications();
    }
  };

  onMount(() => {
    window.addEventListener("focus", refresh);
    onCleanup(() => window.removeEventListener("focus", refresh));

    if (
      pushSupported() &&
      state.settings.osNotifications !== false &&
      permission() === "granted"
    ) {
      void syncPushNotifications();
    }
  });

  const toggle = async (event) => {
    const checked = event.currentTarget.checked;
    setState("settings", "osNotifications", checked);
    if (checked) await syncPushNotifications();
    else await stopPushNotifications();
  };

  const description = () => {
    switch (permission()) {
      case "granted": {
        const status = pushStatus();
        if (status.state === "on")
          return "You'll also get them while Indigo is closed.";
        if (status.state === "permission")
          return "Shown while Indigo is open. Allow background notifications to get them while it's closed too.";
        if (status.state === "registering")
          return "Setting up notifications while Indigo is closed ...";
        if (status.state === "conflict")
          return "Shown while Indigo is open. Another originChats app (like the official client) already registered this account for originChats push, and Rotur lets one app register for that source. Remove that device on rotur.dev to let Indigo take over.";
        if (status.state === "error")
          return `Shown while Indigo is open. Background notifications couldn't be set up: ${status.error}`;
        if (status.state === "unsupported")
          return "Shown while Indigo is open. This browser can't do background notifications.";
        return "Show desktop notifications for mentions and direct messages.";
      }
      case "default":
        return "Get notified about mentions and direct messages while Indigo isn't focused.";
      case "denied":
        return "Blocked in your browser's site settings for this site.";
      default:
        return "This browser doesn't support notifications.";
    }
  };

  return (
    <div class="settings_item x">
      <SettingIcon setting="osNotifications" />
      <div class="settings_section_label y">
        <span>Desktop notifications</span>
        <small>{description()}</small>
      </div>
      <Show when={permission() === "granted"}>
        <Show when={pushStatus().state === "permission"}>
          <button
            type="button"
            class="settings_button"
            style={{ padding: "4px 10px", "font-size": "small" }}
            onClick={() => void requestPushPermission()}
          >
            Allow
          </button>
        </Show>
        <Show when={pushStatus().state === "conflict"}>
          <button
            type="button"
            class="settings_button"
            style={{ padding: "4px 10px", "font-size": "small" }}
            onClick={() => window.open(PUSH_SETTINGS_URL, "_blank")}
          >
            Open Rotur
          </button>
        </Show>
        <input
          class="settings_input"
          type="checkbox"
          checked={state.settings.osNotifications}
          onChange={toggle}
        />
      </Show>
      <Show when={permission() === "default"}>
        <button
          type="button"
          class="settings_button"
          style={{ padding: "4px 10px", "font-size": "small" }}
          onClick={async () => {
            await requestNotificationPermission();
            refresh();
            if (notificationPermission() === "granted") {
              void syncPushNotifications();
            }
          }}
        >
          Turn on
        </button>
      </Show>
    </div>
  );
}

export function GeneralSettings() {
  return (
    <>
      <h2 class="settings_title">Notifications</h2>

      <div class="settings_item x">
        <SettingIcon setting="pingSound" />
        <div class="settings_section_label y">
          <span>Ping sound</span>
          <small>Choose what plays when you're mentioned or pinged</small>
        </div>
        <div class="x" style={{ gap: "8px", "align-items": "center" }}>
          <SettingSelect setting="pingSound">
            <For each={PING_SOUND_OPTIONS}>
              {(option) => (
                <option value={option.value}>{option.label}</option>
              )}
            </For>
          </SettingSelect>
          <button
            type="button"
            class="settings_button"
            style={{ padding: "4px 10px", "font-size": "small" }}
            onClick={() => playPingSound()}
            title="Test ping sound"
          >
            Test
          </button>
        </div>
      </div>
      <DesktopNotificationsSetting />
      <div class="settings_item x">
        <SettingIcon setting="showUnreadAmounts" />
        <div class="settings_section_label y">
          <span>Show unread counts in channel list</span>
          <small>Show the unread message count instead of a dot.</small>
        </div>
        <SettingCheckbox setting="showUnreadAmounts" />
      </div>

      <h2 class="settings_title">General</h2>

      <div class="settings_item x">
        <SettingIcon setting="sendTypingStatus" />
        <div class="settings_section_label y">
          <span>Send typing</span>
          <small>Turn this off and nobody knows you are typing.</small>
        </div>
        <SettingCheckbox setting="sendTypingStatus" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="twemoji" />
        <div class="settings_section_label y">
          <span>Twemoji</span>
          <small>Use twemoji instead of system emojis.</small>
        </div>
        <SettingCheckbox setting="twemoji" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="parsemdinstatuses" />
        <div class="settings_section_label y">
          <span>Parse markdown in status texts</span>
          <small>
            Let statuses use rich markdown. (allows videos and images)
          </small>
        </div>
        <SettingCheckbox setting="parsemdinstatuses" />
      </div>

      <h2 class="settings_title">Chat</h2>

      <div class="settings_item x">
        <SettingIcon setting="showSendButton" />
        <div class="settings_section_label y">
          <span>Show a send button</span>
          <small>Shows a button you can click to send messages.</small>
        </div>
        <SettingCheckbox setting="showSendButton" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="quickReactions" />
        <div class="settings_section_label y">
          <span>Quick reactions</span>
          <small>Emojis to show as quick reactions (comma-separated)</small>
        </div>
        <SettingInput setting="quickReactions" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="parseMarkdown" />
        <div class="settings_section_label y">
          <span>Parse markdown in messages</span>
          <small>
            Control all markdown rendering (emojis and inline attachments too)
          </small>
        </div>
        <SettingCheckbox setting="parseMarkdown" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="messageLogger" />
        <div class="settings_section_label y">
          <span>Message logger</span>
          <small>
            Display deleted messages in red instead of removing them.
          </small>
        </div>
        <SettingCheckbox setting="messageLogger" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="thirdPartyEdits" />
        <div class="settings_section_label y">
          <span>Third-party edits</span>
          <small>How to show a message someone else edited.</small>
        </div>
        <SettingSelect setting="thirdPartyEdits">
          <option value="newest">Only newest edit</option>
          <option value="lines">New line, old one dimmed</option>
          <option value="ignore">Ignore them</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="thirdPartyEditIgnore" />
        <div class="settings_section_label y">
          <span>Third-party edit ignore list</span>
          <small>
            Usernames whose edits are always ignored, comma separated.
          </small>
        </div>
        <SettingInput setting="thirdPartyEditIgnore" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="translateLanguage" />
        <div class="settings_section_label y">
          <span>Translate language</span>
          <small>Language the message context menu translates into.</small>
        </div>
        <SettingSelect setting="translateLanguage">
          <For each={TRANSLATE_LANGUAGES}>
            {(lang) => <option value={lang.code}>{lang.name}</option>}
          </For>
        </SettingSelect>
      </div>

      <h2 class="settings_title">Display</h2>

      <LoaderImageSetting />
      <div class="settings_item x">
        <SettingIcon setting="profileOverlays" />
        <div class="settings_section_label">Profile Overlays</div>
        <SettingCheckbox setting="profileOverlays" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="nameplates" />
        <div class="settings_section_label y">
          <span>Nameplates</span>
          <small>Show nameplate cosmetics in the member list.</small>
        </div>
        <SettingCheckbox setting="nameplates" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="nameplateFade" />
        <div class="settings_section_label y">
          <span>Fade nameplates</span>
          <small>Fade the nameplate into the row. Turn off to show the full image.</small>
        </div>
        <SettingCheckbox setting="nameplateFade" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="customProfileThemes" />
        <div class="settings_section_label y">
          <span>Strictly follow the user theme in popouts</span>
          <small>Use user theme from their Rotur profile.</small>
        </div>
        <SettingCheckbox setting="customProfileThemes" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="timestampFormat" />
        <div class="settings_section_label">Timestamp clock</div>
        <SettingSelect setting="timestampFormat">
          <option value="12h">12-hour</option>
          <option value="24h">24-hour</option>
          <option value="utc">UTC (12-hour)</option>
          <option value="unix">Unix timestamp</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="showNicknames" />
        <div class="settings_section_label">Show Nicknames</div>
        <SettingSelect setting="showNicknames" disabled>
          <option value="nickname">Nickname</option>
          <option value="nickname_username">Nickname (Username)</option>
          <option value="username">Username</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="displayChannelName" />
        <div class="settings_section_label">
          Display channel name above display name
        </div>
        <SettingCheckbox setting="displayChannelName" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="ownerCrown" />
        <div class="settings_section_label">Owner crown</div>
        <SettingCheckbox setting="ownerCrown" />
      </div>

      <h2 class="settings_title">Animations</h2>

      <div class="settings_item x">
        <SettingIcon setting="smoothMessageActions" />
        <div class="settings_section_label y">
          <span>Animate the message actions bar</span>
          <small>Smooth the action bar moving on message hover.</small>
        </div>
        <SettingCheckbox setting="smoothMessageActions" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="animatedAvatars" />
        <div class="settings_section_label y">
          <span>Animated avatars</span>
          <small>Play moving avatars always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedAvatars">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="animatedOverlays" />
        <div class="settings_section_label y">
          <span>Animated overlays</span>
          <small>Play moving avatar overlays always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedOverlays">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="animatedNameplates" />
        <div class="settings_section_label y">
          <span>Animated nameplates</span>
          <small>Play moving nameplates always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedNameplates">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="reducedMotion" />
        <div class="settings_section_label y">
          <span>Disable animations</span>
          <small>Turn off all transitions and animations.</small>
        </div>
        <SettingCheckbox setting="reducedMotion" />
      </div>
    </>
  );
}
