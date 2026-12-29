import { Show } from "solid-js";
import {
  HiOutlineComputerDesktop,
  HiOutlineSpeakerWave,
  HiOutlineSpeakerXMark,
  HiOutlineVideoCamera,
} from "solid-icons/hi";
import { setUserMuted, setUserVolume } from "../../core/voiceClient";
import { avatarUrl, overlayUrl } from "../../core/avatars.js";
import { StatusDot } from "./VoiceChannelView";
import AvatarImage from "../AvatarImage.jsx";

export function Participant(props) {
  const p = () => props.participant ?? {};
  const username = () => p().username ?? props.username ?? "Unknown";
  const speaking = () => !!p().speaking;
  const muted = () => !!p().muted;
  const locallyMuted = () => !!p().locallyMuted;
  const volume = () => p().localVolume ?? 1;
  const connection = () => p().connection ?? "connected";
  const stream = () => props.stream ?? null;
  const streamLabel = () =>
    (props.isSelf ? "Your" : `${username()}'s`) +
    (stream()?.kind === "screen" ? " screen share" : " camera");

  return (
    <div
      class={
        "voice_channel_participant y" +
        (speaking() ? " speaking" : "") +
        (props.isSelf ? " self" : "") +
        (stream() ? " streaming clickable" : "") +
        (stream()?.focused ? " focused_stream" : "")
      }
      tabIndex={stream() ? 0 : undefined}
      title={
        stream()
          ? stream()?.focused
            ? "Stop watching"
            : `Watch ${streamLabel()}`
          : undefined
      }
      onClick={() => stream() && props.onStreamClick?.(stream())}
      onKeyDown={(e) => {
        if (!stream() || e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          props.onStreamClick?.(stream());
        }
      }}
    >
      <div class="voice_participant_card y">
        <div class="pfpWO">
          <AvatarImage
            src={avatarUrl(username())}
            class={"pfp " + (!props.renderOverlay ? "overlayless" : "")}
            row={null}
          />
          <Show when={props.renderOverlay && overlayUrl(username())}>
            <AvatarImage
              src={overlayUrl(username())}
              class="overlay"
              kind="overlay"
              row={null}
            />
          </Show>
        </div>

        <div class="voice_participant_name">{username()}</div>
      </div>

      <Show when={!props.isSelf && p().peer_id}>
        <div
          class="voice_channel_participant_controls x"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            class="voice_channel_btn_icon small"
            aria-pressed={locallyMuted()}
            title={locallyMuted() ? "Unmute for me" : "Mute for me"}
            onClick={() => setUserMuted(p().peer_id, !locallyMuted())}
          >
            {locallyMuted() ? (
              <HiOutlineSpeakerXMark />
            ) : (
              <HiOutlineSpeakerWave />
            )}
          </button>
          <input
            type="range"
            min="0"
            max="2"
            step="0.05"
            value={volume()}
            title={`Volume ${Math.round(volume() * 100)}%`}
            onInput={(e) =>
              setUserVolume(p().peer_id, parseFloat(e.currentTarget.value))
            }
          />
        </div>
      </Show>

      <div class="voice_participant_flags x">
        <Show when={!props.isSelf}>
          <StatusDot state={connection()} />
        </Show>
        <Show when={props.isSelf}>
          <span class="voice_participant_you">you</span>
        </Show>
        <Show when={stream()}>
          <span class="voice_participant_stream_badge x" title={streamLabel()}>
            <Show
              when={stream()?.kind === "screen"}
              fallback={<HiOutlineVideoCamera />}
            >
              <HiOutlineComputerDesktop />
            </Show>
            {stream()?.kind === "screen" ? "screen" : "camera"}
          </span>
        </Show>
        <Show when={muted()}>
          <span class="voice_participant_muted" title="Muted">
            <HiOutlineSpeakerXMark />
          </span>
        </Show>
      </div>
    </div>
  );
}
