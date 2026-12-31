import { For, Show, onCleanup, createSignal, createEffect, batch } from "solid-js";
import {
  HiOutlineHashtag,
  HiOutlineSpeakerWave,
  HiOutlineMegaphone,
  HiOutlineChatBubbleLeftRight,
  HiOutlineMusicalNote,
  HiOutlinePuzzlePiece,
  HiOutlinePaintBrush,
  HiOutlinePhoto,
  HiOutlineCodeBracket,
  HiOutlineUserGroup,
  HiOutlineShieldCheck,
  HiOutlineQuestionMarkCircle,
  HiOutlineWrenchScrewdriver,
  HiOutlineCheckCircle,
  HiOutlineScale,
  HiOutlineCpuChip,
  HiOutlineSignal,
  HiOutlineBeaker,
  HiOutlineCalculator,
  HiOutlineHome,
  HiOutlineCodeBracketSquare,
  HiOutlineCog6Tooth,
  HiOutlineArrowDownRight,
  HiOutlineArrowTurnDownRight,
  HiOutlineChevronRight,
  HiOutlineMicrophone,
  HiOutlineSpeakerXMark,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineGlobeAlt,
  HiOutlinePencil,
  HiOutlineMapPin
} from "solid-icons/hi";

import { createHoverPreloadHandlers } from "../useHoverPreload";
import { state, conn, unreads, setState } from "../../App";
import { getConnectionView } from "../../core/server_connection.jsx";
import { isChannelPinned } from "../../state.js";
import { avatarUrl } from "../../core/avatars.js";
import { channelDragProps } from "../../layout/layoutStore.js";

const channelIcons = {
  text: HiOutlineHashtag,
  voice: HiOutlineSpeakerWave,
  announcement: HiOutlineMegaphone,
  forum: HiOutlineChatBubbleLeftRight,
  link: HiOutlineGlobeAlt
};

const iconRules = [
  [/\b(general|lobby|chat)\b/i, HiOutlineHome],
  [/\b(voice|vc|call)\b/i, HiOutlineSpeakerWave],
  [/\b(announce|announcement|news|update)\b/i, HiOutlineMegaphone],
  [/\b(forum|discussion|thread)\b/i, HiOutlineChatBubbleLeftRight],
  [/\b(music|songs|playlist)\b/i, HiOutlineMusicalNote],
  [/\b(game|gaming)\b/i, HiOutlinePuzzlePiece],
  [/\b(art|design)\b/i, HiOutlinePaintBrush],
  [/\b(photo|media|gallery)\b/i, HiOutlinePhoto],
  [/\b(code|dev|development|programming)\b/i, HiOutlineCodeBracket],
  [/\b(commit|commits|git|github|pushes)\b/i, HiOutlineCodeBracketSquare],
  [/\b(help|support|questions)\b/i, HiOutlineQuestionMarkCircle],
  [/\b(staff|admin|admins|moderator|mods)\b/i, HiOutlineShieldCheck],
  [/\b(rule|rules|guidelines)\b/i, HiOutlineScale],
  [/\b(bot|bots|ai|assistant|agents)\b/i, HiOutlineCpuChip],
  [/\b(status|uptime|health)\b/i, HiOutlineSignal],
  [/\b(test|testing|sandbox)\b/i, HiOutlineBeaker],
  [/\b(count|counting)\b/i, HiOutlineCalculator],
  [/\b(team|community|members|people)\b/i, HiOutlineUserGroup],
  [/\b(automation|tools)\b/i, HiOutlineWrenchScrewdriver],
  [/\b(done|completed|verified)\b/i, HiOutlineCheckCircle]
];

function getChannelIcon(channel) {
  const typeIcon = channelIcons[channel.type];

  if (typeIcon && channel.type !== "text") {
    return typeIcon;
  }

  const text = `${channel.name} ${channel.display_name ?? ""}`;

  for (const [pattern, Icon] of iconRules) {
    if (pattern.test(text)) {
      return Icon;
    }
  }

  return HiOutlineHashtag;
}

function isImageSrc(src) {
  return typeof src === "string" && src.trim().length > 0;
}

const RECENT_WINDOW_MS = 3 * 60 * 1000;
const MAX_TALKER_AVATARS = 3;

const [recentTalkers, setRecentTalkers] = createSignal({});
const [nowTick, setNowTick] = createSignal(Date.now());

setInterval(() => setNowTick(Date.now()), 15000);

function talkerKey(serverSrc, channelName) {
  return `${serverSrc}|${channelName}`;
}

function recordTalker(key, message) {
  const id = message?.author_id;
  if (!id) return;

  const ts = Date.now();

  setRecentTalkers((prev) => {
    const rest = (prev[key] ?? []).filter(
      (t) => t.id !== id && ts - t.ts < RECENT_WINDOW_MS,
    );

    return {
      ...prev,
      [key]: [{ id, user: message.user, ts }, ...rest].slice(
        0,
        MAX_TALKER_AVATARS,
      ),
    };
  });
}

function getRecentTalkers(key) {
  const now = nowTick();

  return (recentTalkers()[key] ?? [])
    .filter((t) => now - t.ts < RECENT_WINDOW_MS)
    .sort((a, b) => a.ts - b.ts);
}

function talkerName(talker, serverSrc) {
  if (talker.user) return talker.user;
  const view = getConnectionView(serverSrc) ?? conn;
  for (const list of [view?.members?.(), view?.membersOnline?.()]) {
    const found = (Array.isArray(list) ? list : []).find(
      (m) => m?.id === talker.id && m?.username,
    );
    if (found) return found.username;
  }
  return null;
}

export default function ChannelList(props) {
  const [collapsedChannels, setCollapsedChannels] = createSignal(new Set());

  function isCollapsed(channelName) {
    return collapsedChannels().has(channelName);
  }

  function toggleCollapsed(channelName, evt) {
    evt?.stopPropagation();

    setCollapsedChannels(prev => {
      const next = new Set(prev);
      if (next.has(channelName)) {
        next.delete(channelName);
      } else {
        next.add(channelName);
      }
      return next;
    });
  }

  createEffect(() => {
    const packet = conn.lastEvent();

    if (!packet || packet.cmd !== "message_new") return;

    const channelName = packet.channel;
    if (!channelName) return;

    const serverSrc = props.serverSrc ?? state.current.server?.src;

    if (!serverSrc) {
      console.warn("[ChannelList] no serverSrc, can't bump unread for", channelName);
      return;
    }

    const message = packet.message ?? packet.val ?? packet.data ?? {};

    recordTalker(talkerKey(serverSrc, channelName), message);
  });

  function handleHoverPreload(channelName) {
    if (!channelName) return;
    if (channelName === props.currentChannel) return;
    if (state.settings.channelPreload === false) return;

    props.preloadChannel(channelName);
  }

  function handleSelect(channelName) {
    document.getElementById("interactive_section")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

    props.onSelect(channelName);
  }

  function getLiveChannel(channelName) {
    const channels = conn.channels?.() ?? [];
    return channels.find(c => c.name === channelName);
  }

  const sortedChannels = () => {
    const serverSrc = props.serverSrc ?? state.current.server?.src;
    const list = props.channels ?? [];
    if (!serverSrc) return list;
    const pinned = [];
    const rest = [];
    for (const ch of list) {
      if (ch.type !== "separator" && ch.type !== "link" && isChannelPinned(serverSrc, ch.name)) {
        pinned.push(ch);
      } else {
        rest.push(ch);
      }
    }
    return [...pinned, ...rest];
  };

  return (
    <div class="channel_list fill y">
      <For each={sortedChannels()}>
        {(ch) => {
          if (ch.type === "separator") {
            return <hr class="channel_separator" />;
          }

          if (ch.type === "link") {
            const Icon = channelIcons.link;

            return (
              <a
                class="x channel_item channel_link_item link_that_doesnt_look_like_one"
                href={ch.url}
                target="_blank"
                rel="noopener noreferrer"
                data-name={ch.name}
                title={ch.url}
                onClick={(e) => e.stopPropagation()}
              >
                <span class="channel_icon">
                  <Show when={isImageSrc(ch.icon)} fallback={<Icon />}>
                    <img
                      src={ch.icon}
                      alt=""
                      class="channel_icon_image"
                    />
                  </Show>
                </span>

                <div class="y channel_name">
                  {ch.display_name || ch.name}
                </div>

                <span class="channel_link_external">
                  <HiOutlineArrowTopRightOnSquare></HiOutlineArrowTopRightOnSquare>
                </span>
              </a>
            );
          }

          const Icon = getChannelIcon(ch);

          const hover = createHoverPreloadHandlers(
            () => handleHoverPreload(ch.name),
            500
          );
          onCleanup(hover.cleanup);

          const unreadEntry = () => {
            const serverSrc = props.serverSrc ?? state.current.server?.src;
            return serverSrc ? unreads.servers?.[serverSrc]?.[ch.name] : undefined;
          };

          const unreadCount = () => unreadEntry()?.count ?? 0;
          const pingCount = () => unreadEntry()?.ping_count ?? 0;
          const hasDraft = () => Boolean(unreadEntry()?.draft?.trim());
          const isPinned = () => {
            const serverSrc = props.serverSrc ?? state.current.server?.src;
            return isChannelPinned(serverSrc, ch.name);
          };

          const hasThreads = () => (ch.threads?.length ?? 0) > 0;

          const voiceMembers = () => {
            if (ch.type !== "voice") return [];
            return getLiveChannel(ch.name)?.voice_state ?? [];
          };

          const talkers = () =>
            getRecentTalkers(
              talkerKey(
                props.serverSrc ?? state.current.server?.src,
                ch.name,
              ),
            );

          return (
            <>
              <div
                class={`x channel_item${
                  props.currentChannel === ch.name ? " channel_item--active" : ""
                }`}
                channelType={ch.type}
                data-context={ch.type === "chat" ? "type_chat" : "channel"}
                data-name={ch.name}
                onClick={() => handleSelect(ch.name)}
                onMouseEnter={hover.onMouseEnter}
                onMouseLeave={hover.onMouseLeave}
                {...channelDragProps(
                  props.server ?? state.current.server ?? { src: props.serverSrc ?? state.current.server?.src },
                  ch
                )}
              >
                <Show when={hasThreads()}>
                  <span
                    class={`channel_collapse_chevron${
                      isCollapsed(ch.name) ? " channel_collapse_chevron--collapsed" : ""
                    }`}
                    onClick={(e) => toggleCollapsed(ch.name, e)}
                  >
                    <HiOutlineChevronRight />
                  </span>
                </Show>

                <span class="channel_icon">
                  <Show
                    when={isImageSrc(ch.icon)}
                    fallback={<Icon />}
                  >
                    <img
                      src={ch.icon}
                      alt=""
                      class="channel_icon_image"
                    />
                  </Show>
                </span>

                <div class="y channel_name">
                  {(ch.display_name &&
                    state.settings.displayChannelName &&
                    ch.display_name !== ch.name) && (
                    <small style={{ opacity: ".5" }}>{ch.name}</small>
                  )}
                                   {state.channelNicknames[props.serverSrc ?? state.current.server?.src]?.[ch.name] || ch.display_name || ch.name}
                </div>

                <Show when={talkers().length > 0}>
                  <span class="channel_yappers">
                    <For each={talkers()}>
                      {(t) => (
                        <Show
                          when={talkerName(
                            t,
                            props.serverSrc ?? state.current.server?.src,
                          )}
                        >
                          {(name) => (
                            <img
                              class="channel_yapper_avatar"
                              src={avatarUrl(name(), {
                                serverSrc:
                                  props.serverSrc ?? state.current.server?.src,
                              })}
                              title={name()}
                              alt=""
                            />
                          )}
                        </Show>
                      )}
                    </For>
                  </span>
                </Show>

                <Show when={hasDraft()}>
                  <span class="channel_draft_icon" title="Draft" style={{ opacity: "0.7", display: "inline-flex", "align-items": "center", "margin-right": "4px" }}>
                    <HiOutlinePencil />
                  </span>
                </Show>

                <Show when={isPinned()}>
                  <span class="channel_pin_icon" title="Pinned" style={{ opacity: "0.7", display: "inline-flex", "align-items": "center", "margin-right": "4px" }}>
                    <HiOutlineMapPin />
                  </span>
                </Show>

                <Show when={pingCount() > 0}>
                  <span class="channel_badge channel_badge--ping">
                    {pingCount()}
                  </span>
                </Show>

                <Show when={pingCount() === 0 && unreadCount() > 0}>
                  {(() => {
                    const count = unreadCount();
                    if (!count) return null;

                    const showAmount = state.settings.showUnreadAmounts;

                    return (
                      <div class={`channel_badge ${showAmount ? "" : "dot"}`}>
                        {showAmount ? count : null}
                      </div>
                    );
                  })()}
                </Show>
              </div>

              <Show when={ch.type === "voice"}>
                <For each={voiceMembers()}>
                  {(user) => (
                    <div
                      class="x channel_thread_item"
                      data-username={user.username}
                    >
                      <span class="channel_icon">
                        <img
                          className="channel_icon_image"
                          src={avatarUrl(user, {
                            serverSrc: props.serverSrc ?? state.current.server?.src,
                          })}
                          alt=""
                        />
                      </span>
                      <div class="y channel_name channel_voice_user_name fill">
                        {user.username}
                      </div>
                      <span class="channel_voice_user_mic">
                        <Show when={user.muted} fallback={<HiOutlineMicrophone />}>
                          <HiOutlineSpeakerXMark />
                        </Show>
                      </span>
                    </div>
                  )}
                </For>
              </Show>

              <Show when={!hasThreads() || !isCollapsed(ch.name)}>
                <For each={ch.threads ?? []}>
                  {(thread) => (
                    <div
                      class="x channel_thread_item"
                      data-thread={thread.id}
                      onClick={() => {
                        batch(() => {
                          props.onSelect(ch.name);
                          setState("current", "thread", thread);
                        });
                      }}
                      {...channelDragProps(
                        props.server ?? state.current.server ?? { src: props.serverSrc ?? state.current.server?.src },
                        ch,
                        thread.id
                      )}
                    >
                      <span class="channel_icon">
                        <HiOutlineArrowTurnDownRight />
                      </span>
                      <div class="y channel_name">{thread.name}</div>
                    </div>
                  )}
                </For>
              </Show>
            </>
          );
        }}
      </For>
    </div>
  );
}
