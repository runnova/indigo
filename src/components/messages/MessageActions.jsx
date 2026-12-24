import { For, Show, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import {
  HiOutlineArrowUturnLeft,
  HiOutlineEllipsisVertical,
  HiOutlineFaceSmile,
  HiOutlinePencil,
  HiOutlineTrash,
} from "solid-icons/hi";

import { state } from "../../state";
import { twemojiUrl } from "./twemoji";
import SystemContextMenu from "../Systemcontextmenu";

export function MessageActions(props) {
  const [shiftHeld, setShiftHeld] = createSignal(false);

  onMount(() => {
    const onKeyDown = (e) => {
      if (e.key === "Shift") setShiftHeld(true);
    };
    const onKeyUp = (e) => {
      if (e.key === "Shift") setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    onCleanup(() => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    });
  });

  const reactions = createMemo(() =>
    (props.quickReactions ?? "👍, ❤️, 😂, 🎉, 👎")
      .split(",")
      .map((emoji) => emoji.trim())
      .filter(Boolean),
  );

  return (
    <div class="message_actions x">
      <Show
        when={!shiftHeld()}
        fallback={
          <>
            <Show when={props.canEdit}>
              <button
                data-tooltip="Edit"
                onClick={() => props.onEdit?.()}
              >
                <HiOutlinePencil />
              </button>
            </Show>
            <Show when={props.canDelete}>
              <button
                data-tooltip="Delete"
                class="danger"
                onClick={() => props.onDelete?.()}
              >
                <HiOutlineTrash />
              </button>
            </Show>
          </>
        }
      >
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

        <button
          data-tooltip="Add Reaction"
          onClick={() => props.onReact?.()}
        >
          <HiOutlineFaceSmile />
        </button>

        <Show when={props.canEdit}>
          <button
            data-tooltip="Edit"
            onClick={() => props.onEdit?.()}
          >
            <HiOutlinePencil />
          </button>
        </Show>
      </Show>

      <button
        data-tooltip="Reply"
        onClick={() => props.onReply?.()}
      >
        <HiOutlineArrowUturnLeft />
      </button>

      <Show when={!shiftHeld()}>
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
              e.currentTarget.closest('[data-context="message"]') ??
                e.currentTarget,
            );
          }}
        >
          <HiOutlineEllipsisVertical />
        </button>
      </Show>
    </div>
  );
}
