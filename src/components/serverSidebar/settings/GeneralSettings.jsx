import { For } from "solid-js";
import { SettingCheckbox, SettingInput, SettingSelect } from "./Settings";
import { TRANSLATE_LANGUAGES } from "../../../core/services/translate.js";
import { PING_SOUND_OPTIONS, playPingSound } from "../../../core/pingSound.js";
import { SettingIcon } from "./settingsIcons.jsx";

export function GeneralSettings() {
  return (
    <>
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
        <SettingIcon setting="quickReactions" />
        <div class="settings_section_label y">
          <span>Quick reactions</span>
          <small>Emojis to show as quick reactions (comma-separated)</small>
        </div>
        <SettingInput setting="quickReactions" />
      </div>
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
        <SettingIcon setting="parsemdinstatuses" />
        <div class="settings_section_label y">
          <span>Parse markdown in status texts</span>
          <small>
            Let statuses use rich markdown. (allows videos and images)
          </small>
        </div>
        <SettingCheckbox setting="parsemdinstatuses" />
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

      <div class="settings_item x">
        <SettingIcon setting="profileOverlays" />
        <div class="settings_section_label">Profile Overlays</div>
        <SettingCheckbox setting="profileOverlays" />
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
        <SettingIcon setting="showUnreadAmounts" />
        <div class="settings_section_label y">
          <span>Show unread counts in channel list</span>
          <small>Show the unread message count instead of a dot.</small>
        </div>
        <SettingCheckbox setting="showUnreadAmounts" />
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
