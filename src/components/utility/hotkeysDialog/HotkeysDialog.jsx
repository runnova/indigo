import { For, Show, createSignal, onMount, onCleanup } from "solid-js";
import { HiOutlineXMark } from "solid-icons/hi";
import "./style.css";

const [open, setOpen] = createSignal(false);

export function openHotkeysDialog() {
  setOpen(true);
}

export function closeHotkeysDialog() {
  setOpen(false);
}

export function isHotkeysDialogOpen() {
  return open();
}

const IS_MAC =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || "");

function keyLabel(key) {
  if (key === "Mod") return IS_MAC ? "⌘" : "Ctrl";
  return key;
}

export const HOTKEY_GROUPS = [
  {
    title: "General",
    hotkeys: [
      { label: "Open spotlight", keys: ["Mod", "/"] },
      { label: "Toggle settings", keys: ["Mod", "S"] },
      { label: "Search messages", keys: ["Mod", "F"] },
      { label: "Favorites space", keys: ["Mod", "Shift", "F"] },
    ],
  },
  {
    title: "Messages",
    hotkeys: [
      { label: "Jump into the message box", keys: ["Any key"] },
      { label: "Send message", keys: ["Enter"] },
      { label: "New line", keys: ["Shift", "Enter"] },
      {
        label: "Edit your last message",
        keys: ["↑"],
        note: "when the box is empty",
      },
      { label: "Save edit", keys: ["Enter"] },
      { label: "Cancel reply or edit", keys: ["Esc"] },
      {
        label: "Show edit and delete buttons",
        keys: ["Shift"],
        note: "hold while hovering a message",
      },
    ],
  },
  {
    title: "Suggestions",
    hotkeys: [
      { label: "Slash commands", keys: ["/"] },
      { label: "Mention someone", keys: ["@"] },
      { label: "Link a channel", keys: ["#"] },
      { label: "Insert an emoji", keys: [":"] },
      { label: "Next or previous suggestion", keys: ["↑", "↓"] },
      { label: "Pick a suggestion", keys: ["Tab"], note: "or Enter" },
      { label: "Close suggestions", keys: ["Esc"] },
    ],
  },
  {
    title: "Spotlight",
    hotkeys: [
      { label: "Move down or up", keys: ["↓", "↑"] },
      { label: "Open the selected result", keys: ["Enter"] },
      { label: "Close spotlight", keys: ["Esc"] },
    ],
  },
];

export default function HotkeysDialog() {
  onMount(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && open()) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  });

  return (
    <Show when={open()}>
      <div class="hotkeys_overlay" onClick={() => setOpen(false)}>
        <div
          class="hotkeys_panel"
          role="dialog"
          aria-modal="true"
          aria-label="Hotkeys"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="hotkeys_header">
            <h2>Hotkeys</h2>
            <button
              type="button"
              class="hotkeys_close"
              aria-label="Close"
              onClick={() => setOpen(false)}
            >
              <HiOutlineXMark />
            </button>
          </div>

          <div class="hotkeys_scroll">
            <div class="hotkeys_grid">
              <For each={HOTKEY_GROUPS}>
                {(group) => (
                  <section class="hotkeys_group">
                    <h3>{group.title}</h3>
                    <For each={group.hotkeys}>
                      {(hotkey) => (
                        <div class="hotkeys_row">
                          <span class="hotkeys_label">
                            {hotkey.label}
                            <Show when={hotkey.note}>
                              <small>{hotkey.note}</small>
                            </Show>
                          </span>
                          <span class="hotkeys_keys">
                            <For each={hotkey.keys}>
                              {(key) => (
                                <kbd class="hotkeys_key">{keyLabel(key)}</kbd>
                              )}
                            </For>
                          </span>
                        </div>
                      )}
                    </For>
                  </section>
                )}
              </For>
            </div>
          </div>
        </div>
      </div>
    </Show>
  );
}
