import {
  For,
  Show,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { render } from "solid-js/web";
import { customEmojiUrl } from "../../../core/emojiUrls.js";
import { twemojiUrl } from "../../messages/twemoji.js";
import { state } from "../../../state.js";
import { avatarUrl } from "../../../core/avatars.js";
import "./style.css";

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const CUSTOM_EMOJI = /^<emoji:([^/]+)\/([^>]+)>$/;

const usernameOf = (voter) =>
  typeof voter === "string" ? voter : (voter?.username ?? voter?.name ?? "");

const EmojiGlyph = (props) => {
  const match = () => CUSTOM_EMOJI.exec(props.emoji ?? "");

  return (
    <Show
      when={match()}
      fallback={
        <Show
          when={state.settings.twemoji && PICTOGRAPHIC.test(props.emoji ?? "")}
          fallback={<span class="voters_dialog_emoji_text">{props.emoji}</span>}
        >
          <img
            class="voters_dialog_emoji"
            src={twemojiUrl(props.emoji)}
            alt={props.emoji}
            draggable={false}
            loading="lazy"
          />
        </Show>
      }
    >
      {(m) => (
        <img
          class="voters_dialog_emoji"
          src={customEmojiUrl(m()[1], m()[2])}
          alt=""
          draggable={false}
          loading="lazy"
        />
      )}
    </Show>
  );
};

const CloseIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path d="m18 6-12 12M6 6l12 12" />
  </svg>
);

function VotersDialog(props) {
  const [selected, setSelected] = createSignal(props.initialKey ?? null);

  const items = createMemo(() => props.getItems?.() ?? []);

  const active = createMemo(() => {
    const list = items();
    if (!list.length) return null;
    return (
      list.find((item) => String(item.key) === String(selected())) ?? list[0]
    );
  });

  const voters = createMemo(() =>
    (active()?.voters ?? []).map(usernameOf).filter(Boolean),
  );

  const handleKeyDown = (event) => {
    if (event.key === "Escape") props.onClose();
  };

  document.addEventListener("keydown", handleKeyDown);
  onCleanup(() => document.removeEventListener("keydown", handleKeyDown));

  return (
    <div
      class="voters-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) props.onClose();
      }}
    >
      <section
        class="voters-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={props.header}
      >
        <header class="voters-dialog-header">
          <div class="voters-dialog-heading">
            <Show when={props.headerIcon}>
              <div class="voters-dialog-icon">{props.headerIcon}</div>
            </Show>
            <h2>{props.header}</h2>
          </div>

          <button
            class="voters-dialog-close"
            onClick={props.onClose}
            aria-label="Close dialog"
          >
            <CloseIcon />
          </button>
        </header>

        <div class="voters-dialog-body">
          <div class="voters-dialog-list">
            <For each={items()}>
              {(item) => (
                <button
                  type="button"
                  class="voters-dialog-item"
                  classList={{
                    selected:
                      String(active()?.key) === String(item.key),
                  }}
                  onClick={() => setSelected(item.key)}
                >
                  <span class="voters-dialog-item-main">
                    <Show when={item.emoji}>
                      <EmojiGlyph emoji={item.emoji} />
                    </Show>
                    <Show when={item.label}>
                      <span class="voters-dialog-label">{item.label}</span>
                    </Show>
                  </span>
                  <span class="voters-dialog-count">{item.count ?? 0}</span>
                </button>
              )}
            </For>
          </div>

          <div class="voters-dialog-voters">
            <Show
              when={active() && voters().length > 0}
              fallback={
                <div class="voters-dialog-empty">
                  {props.emptyText ?? "No one yet"}
                </div>
              }
            >
              <For each={voters()}>
                {(username) => (
                  <div class="voters-dialog-voter">
                    <img
                      class="pfp"
                      src={avatarUrl(username)}
                      alt=""
                      draggable={false}
                      loading="lazy"
                    />
                    <span>{username}</span>
                  </div>
                )}
              </For>
            </Show>
          </div>
        </div>
      </section>
    </div>
  );
}

let closeDialog = null;

export function openVotersDialog(options = {}) {
  closeDialog?.();

  const host = document.createElement("div");
  host.className = "voters-dialog-host";
  document.body.appendChild(host);

  let dispose;

  const close = () => {
    if (closeDialog === close) closeDialog = null;
    dispose?.();
    host.remove();
  };

  closeDialog = close;

  dispose = render(
    () => <VotersDialog {...options} onClose={close} />,
    host,
  );

  return close;
}

export function closeVotersDialog() {
  closeDialog?.();
}
