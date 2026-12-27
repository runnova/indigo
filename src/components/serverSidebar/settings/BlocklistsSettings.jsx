import { createSignal, createMemo, For, Show } from "solid-js";
import { HiOutlineArrowPath, HiOutlineXMark } from "solid-icons/hi";
import { SettingSelect } from "./Settings";
import { SettingIcon } from "./settingsIcons.jsx";
import { state, setState } from "../../../state.js";
import {
  blockUser,
  unblockUser,
  fetchBlockedUsers,
  syncBlocklists,
} from "../../../core/blocked.js";

export function BlocklistsSettings() {
  const [newUrl, setNewUrl] = createSignal("");
  const [newUsername, setNewUsername] = createSignal("");
  const [filter, setFilter] = createSignal("");
  const [syncing, setSyncing] = createSignal(false);
  const [status, setStatus] = createSignal("");

  const blocklists = () => state.settings.blocklists || [];

  const filteredBlocked = createMemo(() => {
    const q = filter().trim().toLowerCase();
    const list = state.blocked || [];
    if (!q) return list;
    return list.filter((u) => u.toLowerCase().includes(q));
  });

  const handleAddUrl = async (e) => {
    e.preventDefault();
    const url = newUrl().trim();
    if (!url) return;

    if (blocklists().includes(url)) {
      setStatus("That blocklist URL is already added.");
      return;
    }

    setState("settings", "blocklists", [...blocklists(), url]);
    setNewUrl("");
    await handleSync([url]);
  };

  const handleRemoveUrl = (url) => {
    setState(
      "settings",
      "blocklists",
      blocklists().filter((item) => item !== url),
    );
  };

  const handleSync = async (urls = blocklists()) => {
    if (syncing()) return;
    setSyncing(true);
    setStatus("Syncing blocklists...");
    try {
      const { added, errors } = await syncBlocklists(urls);
      if (errors.length > 0) {
        setStatus(
          `Added ${added} user(s). ${errors.length} error(s): ${errors
            .map((e) => `${e.url} (${e.error})`)
            .join(", ")}`,
        );
      } else {
        setStatus(`Synced successfully. Added ${added} new user(s).`);
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleBlockUser = async (e) => {
    e.preventDefault();
    const username = newUsername().trim();
    if (!username) return;
    const ok = await blockUser(username);
    if (ok) {
      setNewUsername("");
    }
  };

  return (
    <>
      <h2 class="settings_title">
        Blocked Users ({state.blocked?.length || 0})
      </h2>

      <div class="settings_item x">
        <SettingIcon setting="blockedMessages" />
        <div class="settings_section_label y">
          <span>Messages from blocked users</span>
          <small>How to show messages from people you blocked.</small>
        </div>
        <SettingSelect setting="blockedMessages">
          <option value="collapsed">Show collapsed</option>
          <option value="show">Always Show</option>
          <option value="hide">Always Hide</option>
        </SettingSelect>
      </div>

      <div class="settings_item x">
        <SettingIcon setting="blockUser" />
        <div class="settings_section_label y">
          <span>Block a user</span>
          <small>Blocked users are hidden from your chats.</small>
        </div>
        <form onSubmit={handleBlockUser} class="settings_inline_form">
          <input
            class="settings_input"
            type="text"
            placeholder="Username to block"
            value={newUsername()}
            onInput={(e) => setNewUsername(e.currentTarget.value)}
          />
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button type="submit" class="hl">
              Block
            </button>
            <button type="button" onClick={() => fetchBlockedUsers()}>
              Refresh
            </button>
          </div>
        </form>
      </div>

      <Show when={(state.blocked?.length || 0) > 0}>
        <div class="settings_item x">
          <SettingIcon setting="blockedFilter" />
          <div class="settings_section_label">Filter blocked users</div>
          <div class="settings_inline_form">
            <input
              class="settings_input"
              type="text"
              placeholder="Filter blocked users..."
              value={filter()}
              onInput={(e) => setFilter(e.currentTarget.value)}
            />
          </div>
        </div>
      </Show>

      <Show
        when={filteredBlocked().length > 0}
        fallback={
          <p class="settings_subt">
            {state.blocked?.length
              ? "No blocked users match your filter."
              : "No blocked users."}
          </p>
        }
      >
        <For each={filteredBlocked()}>
          {(username) => (
            <div class="settings_item x">
              <SettingIcon setting="blockedUser" />
              <div class="settings_section_label">{username}</div>
              <div class="theme-actions" style={{ "margin-top": 0 }}>
                <button
                  type="button"
                  onClick={() => unblockUser(username)}
                  title="Unblock"
                  aria-label="Unblock"
                >
                  <HiOutlineXMark />
                  <span>Unblock</span>
                </button>
              </div>
            </div>
          )}
        </For>
      </Show>

      <h2 class="settings_title">Public Lists</h2>

      <div class="settings_item x">
        <SettingIcon setting="blocklistAdd" />
        <div class="settings_section_label y">
          <span>Add a public list</span>
          <small>
            Supports URLs to .txt files with usernames in every line.
          </small>
        </div>
        <form onSubmit={handleAddUrl} class="settings_inline_form">
          <input
            class="settings_input"
            type="url"
            placeholder="https://example.com/blocklist.txt"
            value={newUrl()}
            onInput={(e) => setNewUrl(e.currentTarget.value)}
          />
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button type="submit" class="hl" disabled={syncing()}>
              Add
            </button>
          </div>
        </form>
      </div>

      <Show when={blocklists().length > 0}>
        <div class="settings_item x">
          <SettingIcon setting="blocklistSync" />
          <div class="settings_section_label y">
            <span>Sync public lists</span>
            <small>Fetch the latest entries from every list you added.</small>
          </div>
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button
              type="button"
              onClick={() => handleSync()}
              disabled={syncing()}
            >
              <HiOutlineArrowPath />
              <span>{syncing() ? "Syncing..." : "Sync All"}</span>
            </button>
          </div>
        </div>

        <For each={blocklists()}>
          {(url) => (
            <div class="settings_item x">
              <SettingIcon setting="blocklist" />
              <div class="settings_section_label y">
                <span style={{ "word-break": "break-all" }}>{url}</span>
              </div>
              <div class="theme-actions" style={{ "margin-top": 0 }}>
                <button
                  type="button"
                  onClick={() => handleSync([url])}
                  disabled={syncing()}
                >
                  <HiOutlineArrowPath />
                  <span>Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveUrl(url)}
                  title="Remove"
                  aria-label="Remove"
                >
                  <HiOutlineXMark />
                </button>
              </div>
            </div>
          )}
        </For>
      </Show>

      <Show when={status()}>
        <p class="settings_subt">{status()}</p>
      </Show>

      <Show when={blocklists().length === 0}>
        <p class="settings_subt">No public lists added.</p>
      </Show>
    </>
  );
}
