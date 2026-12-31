import {
  Show,
  For,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  onMount,
} from "solid-js";
import {
  HiOutlineMicrophone,
  HiOutlineSpeakerWave,
  HiOutlineSpeakerXMark,
  HiOutlineComputerDesktop,
  HiOutlineVideoCamera,
  HiOutlinePhoneXMark,
  HiOutlinePhone,
  HiOutlineCog6Tooth,
  HiOutlineXMark,
  HiOutlineArrowsPointingOut,
  HiOutlineChatBubbleLeftRight,
} from "solid-icons/hi";
import { state } from "../../state.js";
import {
  voice,
  voiceMeta,
  joinVoiceChannel,
  leaveVoiceChannel,
  toggleVoiceMute,
  toggleVoiceDeafen,
  toggleScreenShare,
  toggleCamera,
  focusStream,
  stopWatching,
  syncFocusedStream,
  setStreamMuted,
  setStreamVolume,
  refreshDevices,
  setDefaultMicId,
  setDefaultCamId,
  resumeAudio,
  dismissError,
} from "../../core/voiceClient.js";
import "./voicechannel.css";
import { Participant } from "./Participant.jsx";
import { openVoiceChat } from "./voiceChat.js";
import { avatarUrl, overlayUrl } from "../../core/avatars.js";
import AvatarImage from "../AvatarImage.jsx";

function StreamVideo(props) {
  let videoEl;

  createEffect(
    on(
      () => props.stream,
      (stream) => {
        const el = videoEl;
        if (!el) return;
        el.srcObject = stream ?? null;
        if (!stream) return;
        const play = () => void el.play?.().catch(() => {});
        stream.addEventListener?.("addtrack", play);
        if ((stream.getVideoTracks?.().length ?? 0) > 0) play();
        onCleanup(() => stream.removeEventListener?.("addtrack", play));
      },
    ),
  );

  return (
    <video ref={(el) => (videoEl = el)} autoplay playsinline muted />
  );
}

export function VoiceChannelView(props) {
  const [showDevices, setShowDevices] = createSignal(false);
  let stageEl;

  const norm = (v) => (v == null ? "" : String(v).trim());

  const channelMatches = () => norm(voice.currentChannel) === norm(props.channel);
  const serverMatches = () =>
    norm(voiceMeta.serverSrc ?? "") === norm(props.server?.src ?? "");
  const inThisChannel = () => channelMatches() && serverMatches();
  const inOtherChannel = () =>
    norm(voice.currentChannel) !== "" && !inThisChannel();
  const sameChannelOtherServer = () => channelMatches() && !serverMatches();

  const channelInfo = () =>
    (props.conn?.channels?.() ?? []).find((c) => c.name === props.channel);

  const channelVoiceState = () => channelInfo()?.voice_state ?? [];
  const channelTitle = () =>
    channelInfo()?.display_name || channelInfo()?.name || props.channel;

  const meName = () => props.conn?.me?.()?.username ?? "You";
  const participants = () => voice.participants ?? [];
  const isSelfParticipant = (p) =>
    (!!voiceMeta.myPeerId && p.peer_id === voiceMeta.myPeerId) ||
    (!!props.conn?.me?.()?.username &&
      p.username === props.conn?.me?.()?.username);

  const streams = createMemo(() => {
    const list = [];
    if (voice.isCameraOn && voice.localCameraStream) {
      list.push({
        key: "local:camera",
        kind: "camera",
        local: true,
        username: meName(),
        stream: voice.localCameraStream,
      });
    }
    if (voice.isScreenSharing && voice.localScreenStream) {
      list.push({
        key: "local:screen",
        kind: "screen",
        local: true,
        username: meName(),
        stream: voice.localScreenStream,
      });
    }
    for (const p of participants()) {
      if (!p.peer_id || p.peer_id === voiceMeta.myPeerId) continue;
      const screen = voice.screenStreams?.[p.peer_id];
      const cam = voice.cameraStreams?.[p.peer_id];
      if (cam) {
        list.push({
          key: `${p.peer_id}:camera`,
          kind: "camera",
          peerId: p.peer_id,
          username: p.username,
          stream: cam,
        });
      }
      if (screen) {
        list.push({
          key: `${p.peer_id}:screen`,
          kind: "screen",
          peerId: p.peer_id,
          username: p.username,
          stream: screen,
        });
      }
    }
    return list;
  });

  const focused = () =>
    streams().find((s) => s.key === voiceMeta.focusedStream) ?? null;

  const streamMap = createMemo(() => {
    const map = {};
    if (voice.isCameraOn && voice.localCameraStream) {
      map.local = { key: "local:camera", kind: "camera" };
    } else if (voice.isScreenSharing && voice.localScreenStream) {
      map.local = { key: "local:screen", kind: "screen" };
    }
    for (const p of participants()) {
      if (!p.peer_id || p.peer_id === voiceMeta.myPeerId) continue;
      const screen = voice.screenStreams?.[p.peer_id];
      const cam = voice.cameraStreams?.[p.peer_id];
      if (cam) {
        map[p.peer_id] = { key: `${p.peer_id}:camera`, kind: "camera" };
      } else if (screen) {
        map[p.peer_id] = { key: `${p.peer_id}:screen`, kind: "screen" };
      }
    }
    return map;
  });

  const streamFor = (p) => {
    const s = streamMap()[isSelfParticipant(p) ? "local" : p.peer_id];
    return s ? { ...s, focused: voiceMeta.focusedStream === s.key } : null;
  };

  function handleStreamClick(stream) {
    focusStream(stream.key);
  }

  createEffect(
    on(
      () => streams().map((s) => s.key).join("|"),
      () => {
        if (!inThisChannel()) return;
        syncFocusedStream(streams().map((s) => s.key));
      },
    ),
  );

  onMount(() => {
    props.conn?.send?.({ cmd: "voice_state", channel: props.channel });
    void refreshDevices();
  });

  const joining = () => voiceMeta.status === "joining";

  async function handleJoinLeave() {
    if (inThisChannel()) {
      leaveVoiceChannel();
      return;
    }
    if (joining()) return;
    await joinVoiceChannel(props.conn, props.channel, props.server?.src);
  }

  function handleOpenChat() {
    openVoiceChat(
      {
        src: props.server?.src ?? props.conn?.src,
        serverName:
          props.conn?.serverInfo?.()?.name ??
          props.server?.name ??
          props.server?.src,
        icon: props.conn?.serverInfo?.()?.icon ?? props.server?.icon ?? null,
        channel: props.channel,
        title: channelTitle(),
      },
      { voice: !!props.voiceTab },
    );
  }

  const streamMuted = (peerId) => !!voice.streamMutes?.[peerId];
  const streamVolume = (peerId) => voice.streamVolumes?.[peerId] ?? 1;

  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else stageEl?.requestFullscreen?.();
    } catch {
    }
  }

  return (
    <div
      class="voice_channel_view y fill"
      classList={{ voice_in_call_view: inThisChannel() }}
    >
      <img class="immersive_background" src={tempState.conn?.serverInfo()?.banner} alt="" />

      <div class="voice_channel_view_body y fill">
        <div class="voice_channel_header x">
          <div class="y">
            <span class="voice_channel_title">{channelTitle()}</span>
            <span class="voice_channel_subtitle">
              {inThisChannel()
                ? `${participants().length} in call`
                : channelVoiceState().length
                  ? `${channelVoiceState().length} in voice`
                  : "No one in voice"}
            </span>
          </div>
          <Show when={inThisChannel()}>
            <span class="voice_channel_conn_status x">
              <StatusDot state="connected" />
            </span>
          </Show>
        </div>

        <Show when={voiceMeta.error}>
          <div class="voice_channel_error x">
            <span>{voiceMeta.error}</span>
            <button type="button" onClick={resumeAudio}>
              Fix audio
            </button>
            <button type="button" onClick={dismissError}>
              Dismiss
            </button>
          </div>
        </Show>

        <Show when={inThisChannel() && voice.micDenied}>
          <div class="voice_channel_note x">
            Microphone access was denied, so you joined muted. Allow the mic
            and rejoin to speak.
          </div>
        </Show>

        <Show
          when={inThisChannel()}
          fallback={
            <div class="voice_channel_lobby y fill">
              <Show
                when={inOtherChannel()}
                fallback={
                  <p class="voice_channel_lobby_hint">
                    {channelVoiceState().length
                      ? "Someone's in voice. Join to talk and watch streams."
                      : "Nobody's here yet."}
                  </p>
                }
              >
                <p class="voice_channel_lobby_hint">
                  You're in <b>{voice.currentChannel}</b>
                  {sameChannelOtherServer() ? " on another server" : ""}. Joining
                  this channel will move you over.
                </p>
              </Show>

              <Show when={channelVoiceState().length > 0}>
                <div class="voice_lobby_avatars x">
                  <For each={channelVoiceState()}>
                    {(u) => (
                      <div class="voice_lobby_avatar y" title={u.username}>
                        <div class="pfpWO">
                          <AvatarImage
                            src={avatarUrl(u.username, {
                              serverSrc: props.server?.src ?? props.conn?.src,
                            })}
                            class={
                              "pfp " +
                              (!state.settings.profileOverlays
                                ? "overlayless"
                                : "")
                            }
                            row={null}
                          />
                          <Show
                            when={
                              state.settings.profileOverlays &&
                              overlayUrl(u.username)
                            }
                          >
                            <AvatarImage
                              src={overlayUrl(u.username)}
                              class="overlay"
                              kind="overlay"
                              row={null}
                            />
                          </Show>
                        </div>
                        <span>{u.username}</span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          }
        >
          <div
            class="voice_in_call y fill"
            classList={{ has_stage: !!focused() }}
          >
            <Show when={focused()}>
              {(s) => (
                <div class="voice_stream_stage y" ref={el => (stageEl = el)}>
                  <div class="voice_stream_video_wrap">
                    <StreamVideo stream={s().stream} />
                    <div class="voice_stream_stage_overlay x">
                      <span class="voice_stream_stage_label x">
                        <Show
                          when={s().kind === "screen"}
                          fallback={<HiOutlineVideoCamera />}
                        >
                          <HiOutlineComputerDesktop />
                        </Show>
                        {s().local ? "Your" : `${s().username}'s`}{" "}
                        {s().kind === "screen" ? "screen share" : "camera"}
                      </span>
                      <div class="voice_stream_stage_actions x">
                        <Show when={!s().local && s().peerId}>
                          <button
                            type="button"
                            class="voice_channel_btn_icon small"
                            aria-pressed={streamMuted(s().peerId)}
                            title={
                              streamMuted(s().peerId)
                                ? "Unmute stream for me"
                                : "Mute stream for me"
                            }
                            onClick={() =>
                              setStreamMuted(
                                s().peerId,
                                !streamMuted(s().peerId),
                              )
                            }
                          >
                            {streamMuted(s().peerId) ? (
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
                            value={streamVolume(s().peerId)}
                            title="Stream volume"
                            onInput={(e) =>
                              setStreamVolume(
                                s().peerId,
                                parseFloat(e.currentTarget.value),
                              )
                            }
                          />
                        </Show>
                        <button
                          type="button"
                          class="voice_channel_btn_icon small"
                          title="Fullscreen"
                          onClick={toggleFullscreen}
                        >
                          <HiOutlineArrowsPointingOut />
                        </button>
                        <button
                          type="button"
                          class="voice_channel_btn_icon small"
                          title="Stop watching"
                          onClick={stopWatching}
                        >
                          <HiOutlineXMark />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </Show>

            <div class="voice_channel_participants">
              <For each={participants()}>
                {(p) => (
                  <Participant
                    participant={p}
                    isSelf={isSelfParticipant(p)}
                    renderOverlay={state.settings.profileOverlays}
                    stream={streamFor(p)}
                    onStreamClick={handleStreamClick}
                  />
                )}
              </For>
            </div>
          </div>
        </Show>
      </div>

      <Show when={showDevices()}>
        <div class="voice_device_panel y">
          <div class="voice_device_row y">
            <label for="voice_mic_select">Microphone</label>
            <select
              id="voice_mic_select"
              value={voiceMeta.selectedMicId ?? ""}
              onChange={(e) => setDefaultMicId(e.currentTarget.value)}
            >
              <option value="">System default</option>
              <For each={voiceMeta.devices.audioinput}>
                {(d, i) => (
                  <option value={d.deviceId}>
                    {d.label || `Microphone ${i() + 1}`}
                  </option>
                )}
              </For>
            </select>
          </div>
          <div class="voice_device_row y">
            <label for="voice_cam_select">Camera</label>
            <select
              id="voice_cam_select"
              value={voiceMeta.selectedCamId ?? ""}
              onChange={(e) => setDefaultCamId(e.currentTarget.value)}
            >
              <option value="">System default</option>
              <For each={voiceMeta.devices.videoinput}>
                {(d, i) => (
                  <option value={d.deviceId}>
                    {d.label || `Camera ${i() + 1}`}
                  </option>
                )}
              </For>
            </select>
          </div>
          <small class="voice_device_hint">
            {inThisChannel()
              ? "Changing a device switches it immediately."
              : "These are used the next time you join."}
          </small>
        </div>
      </Show>

      <div class="voice_channel_controls x">
        <button
          type="button"
          class={
            "voice_channel_btn" + (inThisChannel() ? " danger" : " primary")
          }
          disabled={joining()}
          onClick={handleJoinLeave}
        >
          <Show when={inThisChannel()} fallback={<HiOutlinePhone />}>
            <HiOutlinePhoneXMark />
          </Show>
          <span>
            {inThisChannel()
              ? "Leave voice"
              : joining()
                ? "Joining ..."
                : inOtherChannel()
                  ? "Switch to this channel"
                  : "Join voice"}
          </span>
        </button>

        <button
          type="button"
          class="voice_channel_btn icon"
          title="Open chat"
          aria-label="Open chat"
          onClick={handleOpenChat}
        >
          <HiOutlineChatBubbleLeftRight />
        </button>

        <Show when={inThisChannel()}>
          <button
            type="button"
            class="voice_channel_btn icon"
            classList={{ active: voice.isMuted }}
            onClick={toggleVoiceMute}
            aria-pressed={voice.isMuted}
            title={voice.isMuted ? "Unmute microphone" : "Mute microphone"}
          >
            {voice.isMuted ? (
              <HiOutlineSpeakerXMark />
            ) : (
              <HiOutlineMicrophone />
            )}
          </button>
          <button
            type="button"
            class="voice_channel_btn icon"
            classList={{ active: voice.isDeafened }}
            onClick={toggleVoiceDeafen}
            aria-pressed={voice.isDeafened}
            title={voice.isDeafened ? "Undeafen" : "Deafen"}
          >
            {voice.isDeafened ? (
              <HiOutlineSpeakerXMark />
            ) : (
              <HiOutlineSpeakerWave />
            )}
          </button>
          <button
            type="button"
            class="voice_channel_btn icon"
            classList={{ active: voice.isScreenSharing }}
            onClick={toggleScreenShare}
            aria-pressed={voice.isScreenSharing}
            title={
              voice.isScreenSharing ? "Stop sharing screen" : "Share screen"
            }
          >
            <HiOutlineComputerDesktop />
          </button>
          <button
            type="button"
            class="voice_channel_btn icon"
            classList={{ active: voice.isCameraOn }}
            onClick={toggleCamera}
            aria-pressed={voice.isCameraOn}
            title={voice.isCameraOn ? "Turn camera off" : "Turn camera on"}
          >
            <HiOutlineVideoCamera />
          </button>
        </Show>

        <button
          type="button"
          class="voice_channel_btn icon"
          classList={{ active: showDevices() }}
          onClick={() => {
            setShowDevices((v) => !v);
            void refreshDevices();
          }}
          title="Devices"
        >
          <HiOutlineCog6Tooth />
        </button>
      </div>
    </div>
  );
}

export function StatusDot(props) {
  const color = () =>
    ({
      new: "#9aa1ac",
      connecting: "#e0a63e",
      connected: "#3ecf6e",
      reconnecting: "#e0a63e",
      disconnected: "#9aa1ac",
      failed: "#e05a3e",
      closed: "#9aa1ac",
    }[props.state] ?? "#9aa1ac");
  return (
    <span
      class="voice_channel_status_dot"
      style={{ background: color() }}
      aria-hidden="true"
    />
  );
}

export default VoiceChannelView;
