import { For, Show, createMemo } from "solid-js";
import { HiOutlineEllipsisVertical } from "solid-icons/hi";

import { state } from "../../state";
import { twemojiUrl } from "./twemoji";
import SystemContextMenu from "../Systemcontextmenu";

export function MessageActions(props) {
  const reactions = createMemo(() =>
    (props.quickReactions ?? "👍, ❤️, 😂, 🎉, 👎")
      .split(",")
      .map((emoji) => emoji.trim())
      .filter(Boolean),
  );

  return (
    <div class="message_actions x">
      <Show when={reactions().length > 0}>
        <div class="quick_reactions x">
          <For each={reactions()}>
            {(emoji) => (
              <button
                data-tooltip={emoji}
                onClick={() =>
                  props.onQuickReact?.(emoji, props.messageId, props.channel)
                }
              >
                <Show
                  when={state.settings.twemoji === true}
                  fallback={emoji}
                >
                  <img
                    src={twemojiUrl(emoji)}
                    alt={emoji}
                    class="twemoji"
                  />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>

      <vr></vr>

      <button
        data-tooltip="More"
        data-context="message"
        data-id={props.messageId}
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          SystemContextMenu.instance.openContext(
            "message",
            rect.left,
            rect.bottom,
            e.currentTarget,
          );
        }}
      >
        <HiOutlineEllipsisVertical />
      </button>
    </div>
  );
}
