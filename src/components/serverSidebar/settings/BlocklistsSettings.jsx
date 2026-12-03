import { createSignal, createMemo, For, Show } from "solid-js";
import { HiOutlineArrowPath, HiOutlineXMark } from "solid-icons/hi";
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
    <div class="y" style={{ gap: "1.5em", "padding-bottom": "2em" }}>
      <div>
        <h2>public lists</h2>
        <p style={{ opacity: 0.8, "margin-bottom": "0.75em" }}>
          Supports URLs to <code>.txt</code> files with usernames in every line.
        </p>

        <form
          onSubmit={handleAddUrl}
          class="x"
          style={{ gap: "0.5em", "margin-bottom": "0.75em" }}
        >
          <input
            class="settings_input fill"
            type="url"
            placeholder="https://example.com/blocklist.txt"
            value={newUrl()}
            onInput={(e) => setNewUrl(e.currentTarget.value)}
          />
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button type="submit" class="hl" disabled={syncing()}>
              Add
            </button>
            <Show when={blocklists().length > 0}>
              <button
                type="button"
                onClick={() => handleSync()}
                disabled={syncing()}
              >
                <HiOutlineArrowPath />
                <span>{syncing() ? "Syncing..." : "Sync All"}</span>
              </button>
            </Show>
          </div>
        </form>

        <Show when={status()}>
          <p
            style={{
              "font-size": "0.9em",
              opacity: 0.85,
              "margin-bottom": "0.75em",
            }}
          >
            {status()}
          </p>
        </Show>

        <Show
          when={blocklists().length > 0}
          fallback={<p style={{ opacity: 0.6 }}>No public lists added.</p>}
        >
          <div class="y" style={{ gap: "0.4em" }}>
            <For each={blocklists()}>
              {(url) => (
                <div
                  class="x"
                  style={{
                    gap: "0.5em",
                    "align-items": "center",
                    padding: "0.4em 0.6em",
                    "background-color": "var(--bg-two)",
                    "border-radius": "6px",
                  }}
                >
                  <span
                    class="fill"
                    style={{
                      "word-break": "break-all",
                      "font-size": "0.95em",
                    }}
                  >
                    {url}
                  </span>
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
          </div>
        </Show>
      </div>

      <div>
        <div
          class="x"
          style={{
            "align-items": "center",
            "justify-content": "space-between",
            "margin-bottom": "0.5em",
          }}
        >
          <h2 style={{ margin: 0 }}>
            Blocked Users ({state.blocked?.length || 0})
          </h2>
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <form action="" class="x">
              <Show when={(state.blocked?.length || 0) > 0}>
                <input
                  class="settings_input"
                  type="text"
                  placeholder="Filter blocked users..."
                  value={filter()}
                  onInput={(e) => setFilter(e.currentTarget.value)}
                  style={{ width: "100%", "margin-bottom": "0.75em" }}
                />
              </Show>
            </form>
          </div>
        </div>

        <form
          onSubmit={handleBlockUser}
          class="x"
          style={{ gap: "0.5em", "margin-bottom": "0.75em" }}
        >
          <input
            class="settings_input fill"
            type="text"
            placeholder="Username to block"
            value={newUsername()}
            onInput={(e) => setNewUsername(e.currentTarget.value)}
          />
          <div class="theme-actions" style={{ "margin-top": 0 }}>
            <button type="submit" class="hl">
              Block
            </button>
            <button type="submit" onClick={() => fetchBlockedUsers()}>
              Refresh
            </button>
          </div>
        </form>

        <Show
          when={filteredBlocked().length > 0}
          fallback={
            <p style={{ opacity: 0.6 }}>
              {state.blocked?.length
                ? "No blocked users match your filter."
                : "No blocked users."}
            </p>
          }
        >
          <div class="y" style={{ gap: "0.4em" }}>
            <For each={filteredBlocked()}>
              {(username) => (
                <div
                  class="x"
                  style={{
                    gap: "0.5em",
                    "align-items": "center",
                    padding: "0.4em 0.6em",
                    "background-color": "var(--bg-two)",
                    "border-radius": "6px",
                  }}
                >
                  <span class="fill">{username}</span>
                  <div class="theme-actions" style={{ "margin-top": 0 }}>
                    <button
                      type="button"
                      onClick={() => unblockUser(username)}
                      title="Unblock"
                      aria-label="Unblock"
                    >
                      <HiOutlineXMark />
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </Show>
      </div>
    </div>
  );
}
