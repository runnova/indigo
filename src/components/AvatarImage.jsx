import { createEffect, onCleanup } from "solid-js";
import { state } from "../App.jsx";
import { stillAvatarUrl } from "../core/avatars.js";
import { watchAvatar } from "../core/avatarAnimations.js";

const SETTING_KEYS = {
  overlay: "animatedOverlays",
  nameplate: "animatedNameplates",
};

export default function AvatarImage(props) {
  let img;
  let control = null;

  const setting = () => {
    const key = SETTING_KEYS[props.kind] ?? "animatedAvatars";
    return state.settings[key] ?? "always";
  };
  const still = () =>
    props.still ?? (props.kind ? null : stillAvatarUrl(props.src));
  const mode = () => (setting() === "off" && still() ? "still" : setting());

  createEffect(() => {
    const next = mode();
    if (next === "always" || next === "still") {
      control?.dispose();
      control = null;
      return;
    }
    if (!img) return;
    if (control) {
      control.setMode(next);
      return;
    }
    control = watchAvatar(
      img,
      next,
      props.row === undefined ? ".member_item, .message_single" : props.row
    );
  });

  onCleanup(() => control?.dispose());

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
