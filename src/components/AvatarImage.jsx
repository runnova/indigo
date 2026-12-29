import { createEffect, onCleanup, onMount } from "solid-js";
import { state } from "../App.jsx";
import { stillAvatarUrl } from "../core/avatars.js";
import { watchAvatar } from "../core/avatarAnimations.js";

export default function AvatarImage(props) {
  let img;
  let control = null;

  const setting = () =>
    (props.kind === "overlay"
      ? state.settings.animatedOverlays
      : state.settings.animatedAvatars) ?? "hover";
  const still = () => (props.kind === "overlay" ? null : stillAvatarUrl(props.src));
  const mode = () => (setting() === "off" && still() ? "still" : setting());

  createEffect(() => {
    const next = mode();
    control?.setMode(next);
  });

  onMount(() => {
    control = watchAvatar(
      img,
      mode(),
      props.row === undefined ? ".member_item, .message_single" : props.row
    );
    onCleanup(() => control?.dispose());
  });

  return (
    <img
      ref={img}
      src={mode() === "still" ? still() : props.src}
      alt=""
      class={props.class}
      loading="lazy"
      decoding="async"
      onError={props.onError}
    />
  );
}
