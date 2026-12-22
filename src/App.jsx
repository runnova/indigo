import {
  Show,
  createEffect,
  onMount,
  createMemo,
  createSignal,
  on,
  batch,
} from "solid-js";

import Tooltip from "./components/utility/tooltip/Tooltip.jsx";

import {
  HiOutlineHashtag,
  HiOutlineUsers,
  HiOutlineMapPin,
  HiOutlineMagnifyingGlass,
  HiOutlineInbox,
  HiOutlineUserCircle,
  HiOutlineArrowLeft,
  HiOutlineBars3,
  HiOutlineStar,
  HiOutlineChevronLeft,
  HiOutlineUserMinus,
  HiOutlineUserPlus,
} from "solid-icons/hi";

import { Workspace, TabBarToggle } from "./layout/Workspace.jsx";

import FavoritesSidebar from "./components/favorites/FavoritesSidebar.jsx";
import { isFavorite, toggleFavorite } from "./core/favorites.js";

const appIcon = `${import.meta.env.BASE_URL}icon.svg`;

import MemberPopout from "./components/rightSidebar/memberList/MemberPopout.jsx";
import {
  cacheKey,
  preload,
  applyEventToCache,
  invalidateServer,
  PAGE_SIZE,
} from "./components/channelCache.js";
import ServerBar from "./components/serverSidebar/ServerBar.jsx";
import UserDisplay from "./components/serverSidebar/UserDisplay.jsx";
import ServerSidebar from "./components/serverSidebar/ServerSidebar.jsx";
import MessageComposer from "./components/compose/MessageComposer.jsx";

import "./styles/reducedMotion.css";
import "./styles/wild.css";

import RightSidebar from "./components/rightSidebar/RightSidebar.jsx";
import {
  useServerConnection,
  ensureConnected,
  connections,
  serverEmojis,
  applyIdlePolicy,
  reconnectServer,
  removeToken,
} from "./core/server_connection.jsx";
import MediaPreview from "./components/MediaPreview";
import useAppInitialization from "./core/useAppInitialization.js";
import { setItem } from "./core/storage/kv.js";
import { pruneServerCaches } from "./core/storage/serverCache.js";
import { pruneStoredChannels } from "./core/storage/channelStore.js";
import { applyRichPresence } from "./core/richPresence.js";

import { Rotur } from "rotur-sdk";
import "./styles/fun.css";

import Home from "./components/home/Home.jsx";

import { VoiceChannelView } from "./components/voiceChannel/VoiceChannelView.jsx";

import ContextMenu from "./components/Contextmenu.jsx";
import { AnimatedPanel } from "./components/AnimatedPanel.jsx";

import "./core/ContextMenuDefs.jsx";
import "./core/Hotkeys.jsx";
import "./components/utility/dialogs/dialogs.jsx"

import Spotlight from "./components/spotlight/Spotlight.jsx";
import { updateClockOffset } from "./core/useMessageSigning.js";
import { isEncryptedServer } from "./core/e2ee.js";
import ServerJoinDialog from "./components/dialogs/ServerJoinDialog.jsx";
import ServerBrowser from "./components/serverSidebar/discovery/ServerBrowser.jsx";
import Settings, { openSettings } from "./components/serverSidebar/settings/Settings.jsx";

import {
  state,
  setState,
  tempState,
  unreads,
  setUnreads,
  preview,
  setPreview,
  loaded,
  setLoaded,
  getServerUnreadTotal,
  getServerPingTotal,
  previewServer,
  serverBarWidth,
  setServerBarWidth,
  firstBarWidth,
  setFirstBarWidth,
  thirdBarWidth,
  setThirdBarWidth,
  socketReady,
  setSocketReady,
  presenceStore,
  setPresenceStore,
  applyRoomState,
  applyStatusUpdate,
  applyProfileUpdate,
  applyMemberJoin,
  conn,
  setConn,
  openMessageLink,
  clearJoinUrl,
  switchToChannel,
  thirdBarCollapsed,
  setThirdBarCollapsed,
  urlDeepLinkActive,
  setUrlDeepLinkActive,
  pendingServerJoin,
  setPendingServerJoin,
  logout,
  emojiPicker,
  setEmojiPicker,
} from "./state.js";
import {
  isMobile,
  setIsMobile,
  mobileView,
  setMobileView,
} from "./state.js";
import {
  notify,
  NotificationContainer,
} from "./components/utility/notifications/Notifications.jsx";

export {
  state,
  setState,
  tempState,
  unreads,
  setUnreads,
  preview,
  setPreview,
  loaded,
  setLoaded,
  getServerUnreadTotal,
  getServerPingTotal,
  previewServer,
  serverBarWidth,
  setServerBarWidth,
  firstBarWidth,
  setFirstBarWidth,
  thirdBarWidth,
  setThirdBarWidth,
  socketReady,
  setSocketReady,
  presenceStore,
  setPresenceStore,
  applyRoomState,
  applyStatusUpdate,
  applyProfileUpdate,
  applyMemberJoin,
  conn,
  openMessageLink,
  clearJoinUrl,
  switchToChannel,
  thirdBarCollapsed,
  setThirdBarCollapsed,
  urlDeepLinkActive,
  setUrlDeepLinkActive,
  pendingServerJoin,
  setPendingServerJoin,
  logout,
  emojiPicker,
  setEmojiPicker,
};

function preloadChannelMessages(channelName) {
  const src = state.current.server?.src;
  if (isEncryptedServer(src)) return Promise.resolve([]);
  return preload(cacheKey(src, channelName), () =>
    conn.send({ cmd: "messages_get", channel: channelName, limit: PAGE_SIZE }),
  );
}

function App() {
  const activeConn = useServerConnection();
  setConn(activeConn);

  tempState.conn = activeConn;
  tempState.notify = notify;

  const [showLoader, setShowLoader] = createSignal(true);

  onMount(async () => {
    const params = new URLSearchParams(window.location.search);
    const serverSrc = params.get("s");
    const channel = params.get("c");
    const thread = params.get("t");
    const messageId = params.get("m") || params.get("message");

    if (!serverSrc) return;

    setUrlDeepLinkActive(true);

    const alreadyJoined = state.servers.some((s) => s.src === serverSrc);

    if (alreadyJoined) {
      await switchToChannel(serverSrc, channel || null, thread || undefined, messageId || undefined);
      setUrlDeepLinkActive(false);
      return;
    }

    try {
      const info = await previewServer(serverSrc);
      setPendingServerJoin({
        src: serverSrc,
        channel: channel || null,
        thread: thread || null,
        messageId: messageId || null,
        info,
      });
    } catch (error) {
      console.error("Failed to preview server:", error);
      setUrlDeepLinkActive(false);
    }
  });

  createEffect(() => {
    const e = conn.lastEvent();
    if (!e?.channel || conn.status() !== "ready") return;
    const src = state.current.server?.src;
    if (!src || e.channel === state.current.channel) return;
    if (isEncryptedServer(src)) return;
    applyEventToCache(cacheKey(src, e.channel), e, {
      messageLogger: state.settings.messageLogger,
    });
  });

  createEffect(
    on(
      () => state.current.server?.src,
      (_src, prevSrc) => invalidateServer(prevSrc),
      { defer: true },
    ),
  );
  createEffect(
    on(
      () => conn.status(),
      (status) => {
        if (status !== "ready") invalidateServer(state.current.server?.src);
      },
      { defer: true },
    ),
  );

  createEffect(() => {
    state.settings.idleConnections;
    state.settings.dmsServer;
    applyIdlePolicy();
  });

  let deepLinkThreadApplied = false;
  createEffect(() => {
    if (deepLinkThreadApplied) return;
    if (conn.status() !== "ready") return;

    const params = new URLSearchParams(window.location.search);
    const t = params.get("t");
    if (!t) {
      deepLinkThreadApplied = true;
      return;
    }

    const channels = conn.channels();
    if (!channels.length) return;

    const parentChannel = channels.find(
      (ch) => ch.name === state.current.channel,
    );
    const thread = parentChannel?.threads?.find((th) => th.id === t);

    if (thread) {
      setState("current", "thread", thread);
      deepLinkThreadApplied = true;
    }
  });

  const [loadingProgress, setLoadingProgress] = createSignal(0);
  const currentChannel = createMemo(() =>
    conn.channels().find((channel) => channel.name === state.current.channel),
  );
  const currentChannelPingCount = createMemo(() => {
    const src = state.current.server?.src;
    const channelName = state.current.channel;
    if (!src || !channelName) return 0;
    return unreads.servers?.[src]?.[channelName]?.ping_count ?? 0;
  });

  createEffect(() => {
    if (urlDeepLinkActive()) return;

    const src = state.current.server?.src;
    const channel = state.current.channel;
    const thread = state.current.thread?.id;

    const params = new URLSearchParams();
    if (src) params.set("s", src);
    if (channel) params.set("c", channel);
    if (thread) params.set("t", thread);

    const query = params.toString();
    const newUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;

    if (
      newUrl !==
      `${window.location.pathname}${window.location.search}${window.location.hash}`
    ) {
      window.history.replaceState(null, "", newUrl);
    }
  });
  useAppInitialization(conn, setState, state, Rotur, setLoadingProgress);
  function getPersistedState() {
    return {
      servers: state.servers,
      serverGroups: state.serverGroups,
      current: state.current,
      serverChannels: state.serverChannels,
      theme: state.theme,
      settings: state.settings,
      validators: state.validators,
      channelNicknames: state.channelNicknames,
      pinnedChannels: state.pinnedChannels,
      savedEmojis: state.savedEmojis,
    };
  }
  createEffect(() => {
    setItem("state", JSON.stringify(getPersistedState()));
    const token = tempState.rotur?.token;
    if (token) {
      setItem(
        `indigo_user_state:${token}`,
        JSON.stringify({
          servers: state.servers,
          serverGroups: state.serverGroups,
        }),
      );
    }
  });

  createEffect(() => {
    // cleanup deleted servers
    const sources = state.servers.map((s) => s.src).filter(Boolean);
    sources.join("|");
    pruneServerCaches(sources).catch(() => {});
    pruneStoredChannels(sources).catch(() => {});
  });
  createEffect(() => {
    const info = conn.serverInfo();
    const current = state.current.server;

    if (!info || !current?.src) return;

    setState("servers", (s) => s.src === current.src, {
      icon: info.icon,
      name: info.name,
    });
  });
  let restoreTimeout;

  createEffect(() => {
    clearTimeout(restoreTimeout);
    if (conn.status() !== "ready") return;

    if (urlDeepLinkActive()) return;

    const channels = conn.channels();
    if (!channels.length) return;

    const serverSrc = state.current.server?.src;
    if (!serverSrc) return;

    const savedChannel = state.serverChannels[serverSrc];
    if (!savedChannel) return;

    if (
      state.current.channel !== savedChannel &&
      channels.some((c) => c.name === savedChannel)
    ) {
      restoreTimeout = setTimeout(() => {
        setState("current", "channel", savedChannel);
        setState("current", "thread", null);
      }, 500);
    }
  });

  createEffect(() => {
    applyRichPresence(!!state.settings.richPresence);
  });

  createEffect(() => {
    // reduced Motion
    document.body.classList.toggle(
      "prefers_reduced_motion",
      state.settings.reducedMotion,
    );
  });

  createEffect((prev) => {
    // get unreads
    const ready = conn.status() === "ready";

    if (ready && !prev) {
      conn.send({
        cmd: "unreads_get",
      });
    }

    return ready;
  }, false);

  createEffect(() => {
    const src = state.current?.server?.src;
    if (src) {
      conn?.hydrateEmojiData?.(src);
    }
  });

  createEffect(() => {
    // mark as read
    if (conn.status() !== "ready") return;
    const channel = state.current.channel;
    const serverSrc = state.current.server?.src;
    if (!channel || !serverSrc) return;

    const key = `${serverSrc}:${channel}`;
    if (!(key in tempState.preAckUnreadCounts)) {
      tempState.preAckUnreadCounts[key] =
        unreads.servers?.[serverSrc]?.[channel]?.count ?? 0;
    }

    conn.send({ cmd: "unreads_ack", channel });
    setUnreads("servers", serverSrc, (s) => ({ ...s, [channel]: { count: 0, ping_count: 0 } }));
  });
  createEffect(() => {
    console.log(
      "Opening",
      state.current.server?.name,
      state.current.channel || "",
      state.current.thread?.name || "",
    );
  });

  createEffect(() => {
    if (conn.status() !== "ready") return;

    const channel = state.current.channel;
    const thread = state.current.thread;

    if (!channel || !thread) return;

    tempState.virtMsgList?.openThread?.(thread);
  });

  createEffect(() => {
    // idle servers
    for (const server of state.servers) {
      if (server.src === state.current.server?.src) {
        continue;
      }

      ensureConnected(
        server,
        tempState.rotur?.token
          ? {
              roturToken: tempState.rotur.token,
            }
          : {
              crackedUser: {
                username: "guest",
                password: "guest",
              },
            },
      );
    }
  });
  const [fadeOut, setFadeOut] = createSignal(false);
  createEffect(() => {
    if (loaded.done && !state.current.channel) {
      const serverSrc = state.current.server?.src;
      const saved = serverSrc ? state.serverChannels?.[serverSrc] : null;
      const first = (conn.channels?.() ?? []).find(
        (c) => c.type !== "separator" && c.type !== "link",
      )?.name;
      const fallback = saved || first;
      if (fallback) {
        setState("current", "channel", fallback);
        if (serverSrc) {
          setState("serverChannels", serverSrc, fallback);
        }
      }
    }
  });
  createEffect(async () => {
    if (loaded.done && state.current.channel) {
      setFadeOut(true);
      if (tempState.conn?.me())
        tempState.conn.me().friends = (
          await tempState?.rotur?.friends?.list()
        )?.friends;

      setTimeout(() => {
        setShowLoader(false);
      }, 300);
    }
  });

  createEffect(() => {
    // collect emojis from all connections
    const emojiMap = {};

    for (const [src, connection] of connections.entries()) {
      emojiMap[src] = serverEmojis[src] ?? connection.state.emojis ?? [];
    }

    tempState.serverEmojis = emojiMap;
  });

  function selectServer(server) {
    const src = server.src || server.url;
    setState("current", "inFavorites", false);
    if (state.current.server?.src === src && conn.status() === "ready") return;
    setState("current", {
      server: server.src ? server : { ...server, src },
      channel: null,
      channel_type: "",
      thread: null,
    });
    const token = tempState.rotur?.token;
    token
      ? conn.connect(server.src ? server : { ...server, src }, token)
      : conn.connectCracked(server.src ? server : { ...server, src }, { username: "guest", password: "guest" });
  }

  createEffect(() => {
    if (conn.status() !== "ready") return;

    const handshake = conn.serverInfo();
    if (handshake?.server_time) {
      updateClockOffset(handshake.server_time * 1000, Date.now());
    }
  });

  function selectChannel(channelName) {
    batch(() => {
      setState("current", "channel", channelName);
      setState("current", "channel_type", "");
      setState("current", "thread", null);

      const serverSrc = state.current.server?.src;
      if (serverSrc) setState("serverChannels", serverSrc, channelName);

      if (isMobile()) {
        setMobileView("chat");
      }
    });
  }
  const currentServerName = () =>
    conn.serverInfo()?.name ?? state.current.server?.name ?? "";

  const statusLabel = () =>
    ({
      idle: "Switching…",
      connecting: "Connecting…",
      handshake: "Handshaking…",
      authenticating: "Authenticating…",
      ready: "",
      error: `Error: ${conn?.error()}`,
      closed: "Disconnected",
    })[conn.status()] ?? "Switching…";

  const serverReady = () => conn.status() === "ready" && !!state.current.server;

  const [activePage, setActivePage] = createSignal(null);

  return (
    <div class="main x">
      <AnimatedPanel when={() => !isMobile() || mobileView() === "channels"} animation="left">
        <div
          class="first_bar_container"
          onTouchStart={(e) => {
            if (!isMobile() || e.touches.length !== 1) return;
            e.currentTarget._swipeStartX = e.touches[0].clientX;
            e.currentTarget._swipeStartY = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            const startX = e.currentTarget._swipeStartX;
            const startY = e.currentTarget._swipeStartY;
            e.currentTarget._swipeStartX = null;
            if (!isMobile() || startX == null) return;
            const dx = e.changedTouches[0].clientX - startX;
            const dy = e.changedTouches[0].clientY - startY;
            if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
              setMobileView("chat");
            }
          }}
          onTouchCancel={(e) => {
            e.currentTarget._swipeStartX = null;
          }}
        >
          <div
            class="server_bar_wrapper"
            style={{
              width: `${serverBarWidth()}px`,
              "min-width": `${serverBarWidth()}px`,
              "max-width": `${serverBarWidth()}px`,
            }}
          >
            <ServerBar
              servers={state.servers}
              groups={state.serverGroups}
              currentServer={state.current.server}
              unreadTotal={getServerUnreadTotal}
              pingTotal={getServerPingTotal}
              unreads={unreads}
              onSelect={(server) => {
                setActivePage(null);
                selectServer(server);
              }}
              onReorder={(servers) => setState("servers", servers)}
              onGroupsChange={(groups) => setState("serverGroups", groups)}
              expanded={serverBarWidth() > 150}
              onOpenDiscovery={() =>
                setActivePage((p) => (p === "discovery" ? null : "discovery"))
              }
              onOpenSettings={(id = "general") => {
                if (activePage() === "settings") {
                  setActivePage(null);
                  return;
                }
                if (openSettings(id)) {
                  setActivePage("settings");
                }
              }}
            />
          </div>
          <div
            class="resize_handle server_bar_resize"
            onMouseDown={(e) => {
              const start = e.clientX;
              const startWidth = serverBarWidth();

              const move = (ev) => {
                setServerBarWidth(
                  Math.max(56, startWidth + ev.clientX - start),
                );
              };

              const up = () => {
                window.removeEventListener("mousemove", move);
                window.removeEventListener("mouseup", up);
              };

              window.addEventListener("mousemove", move);
              window.addEventListener("mouseup", up);
            }}
          />
          <Show when={!activePage()}>
            <div
              class="first_bar bar y"
              style={{
                width: `${firstBarWidth()}px`,
                "min-width": `${firstBarWidth()}px`,
                "max-width": `${firstBarWidth()}px`,
              }}
            >
            <Show
              when={state.current.inFavorites}
              fallback={
                <Show when={conn.status() === "ready"}>
                  <ServerSidebar
                    server={state.current.server}
                    serverInfo={conn.serverInfo()}
                    channels={conn.channels()}
                    currentChannel={state.current.channel}
                    unreads={unreads}
                    serverSrc={state.current.server?.src}
                    onSelectChannel={selectChannel}
                    preloadChannel={preloadChannelMessages}
                  />
                </Show>
              }
            >
              <FavoritesSidebar />
            </Show>
            <UserDisplay></UserDisplay>
          </div>
          <div
            class="resize_handle"
            onMouseDown={(e) => {
              const start = e.clientX;
              const startWidth = firstBarWidth();

              const move = (ev) => {
                setFirstBarWidth(
                  Math.max(180, Math.min(500, startWidth + ev.clientX - start)),
                );
              };

              const up = () => {
                window.removeEventListener("mousemove", move);
                window.removeEventListener("mouseup", up);
              };

              window.addEventListener("mousemove", move);
              window.addEventListener("mouseup", up);
            }}
          />
          </Show>
        </div>
      </AnimatedPanel>
      <Show
        when={activePage()}
        fallback={
          <AnimatedPanel when={() => !isMobile() || mobileView() === "chat" || mobileView() === "thirdbar"} animation="right">
        <div class="server_content x fill">
          <div class="fill y">
            <div
              className="actual_real_servercontent fill y"
              style={{ height: "0" }}
            >
              {/*
                <Show when={state.current?.channel_type === "dms_shop"}>
                  <iframe
                    src="https://rotur.dev/embed/shop"
                    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-storage-access-by-user-activation"
                    allow="storage-access"
                    frameborder="0"
                    className="fill"
                  ></iframe>
                  </Show> */}
              <Show when={state.current?.channel_type === "dms_home"}>
                <Home />
              </Show>

              <Show when={!state.current?.channel_type?.startsWith("dms_")}>
                <Show when={serverReady()} fallback={
                  <div class="empty_state fill y">
                    <span class="loader_spinner"></span>
                    <span class="loaderText">
                      {currentServerName() || state.current.server?.src}
                      {statusLabel() ? `: ${statusLabel()}` : ""}
                    </span>
                  </div>
                }>
                  <div class="topbar">
                    <div class="channelbar x">
                      <Show
                        when={state.current.channel}
                        fallback={currentServerName()}
                      >
                        <div className="channel_data fill x">
                          <Show when={isMobile() && (mobileView() === "chat" || mobileView() === "thirdbar")}>
                            <button
                              class="icon_button mobile_only"
                              onClick={() => setMobileView("channels")}
                              title="Back to channels"
                            >
                              <HiOutlineArrowLeft />
                            </button>
                          </Show>
                          <Show
                            when={state.current.thread && currentChannel()?.type === "forum"}
                            fallback={null}
                          >
                        <div
                          class="thread_bar"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5em",
                            marginRight: "0.5em",
                          }}
                        >
                          <button
                            class="forum-back-btn"
                            style={{ display: "flex", alignItems: "center", gap: "0.5em" }}
                            onClick={() => setState("current", "thread", null)}
                            title="Back to threads"
                          >
                            <HiOutlineChevronLeft /> Back
                          </button>
                          {state.current.thread.participants.includes(
                            conn.me()?.username
                          ) ? (
                            <button
                              class="forum-back-btn"
                              style={{ display: "flex", alignItems: "center", gap: "0.5em" }}
                              onClick={() => {
                                conn.send({
                                  cmd: "thread_leave",
                                  thread_id: state.current.thread.id,
                                });
                              }}
                              title="Leave thread"
                            >
                              <HiOutlineUserMinus /> Leave
                            </button>
                          ) : (
                            <button
                              class="forum-back-btn"
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.5em",
                                color: "var(--peace)",
                              }}
                              onClick={() => {
                                conn.send({
                                  cmd: "thread_join",
                                  thread_id: state.current.thread.id,
                                });
                              }}
                              title="Join thread"
                            >
                              <HiOutlineUserPlus /> Join
                            </button>
                          )}
                        </div>
                      </Show>
                      <HiOutlineHashtag
                        style={{ transform: "translateY(-1px)" }}
                      />{" "}
                      <span>
                        {state.channelNicknames[state.current.server?.src]?.[state.current.channel] ||
                          currentChannel()?.display_name ||
                          currentChannel()?.name}
                      </span>
                      <Show when={currentChannelPingCount() > 0}>
                        <span
                          class="channel_badge channel_badge--ping channelbar_ping_badge"
                          title={`${currentChannelPingCount()} mention(s)`}
                        >
                          @{currentChannelPingCount()}
                        </span>
                      </Show>
                      &bull;
                      <div className="channel_desc">
                        {currentChannel()?.description ||
                          state.current?.thread?.name ||
                          ""}
                      </div>
                      <div className="mobile_only">
                        <button
                          class="icon_button"
                          onClick={() => {
                            if (isMobile()) {
                              setMobileView("thirdbar");
                            } else {
                              document
                                .querySelector(".third_bar")
                                ?.scrollIntoView({
                                  behavior: "smooth",
                                  block: "start",
                                });
                            }
                          }}
                          title="Open sidebar"
                        >
                          <HiOutlineBars3 />
                        </button>
                      </div>
                    </div>
                    <Show when={!isMobile()}>
                    <div class="inpgrp x">
                      <TabBarToggle />
                      <button
                        class={
                          isFavorite(
                            state.current.server?.src,
                            state.current.channel,
                          )
                            ? "active"
                            : ""
                        }
                        title="Toggle favorite"
                        onClick={() =>
                          toggleFavorite(
                            {
                              src: state.current.server?.src,
                              name:
                                conn.serverInfo()?.name ??
                                state.current.server?.name,
                              icon:
                                conn.serverInfo()?.icon ??
                                state.current.server?.icon,
                            },
                            currentChannel(),
                          )
                        }
                      >
                        <HiOutlineStar />
                      </button>
                      <button
                        className={
                          state.thirdBarContext === "selfroles" ? "active" : ""
                        }
                        onClick={() => {
                          if (isMobile()) {
                            setMobileView("thirdbar");
                          }
                          if (
                            state.thirdBarContext === "selfroles" &&
                            !thirdBarCollapsed()
                          ) {
                            setThirdBarCollapsed(true);
                          } else {
                            setState("thirdBarContext", "selfroles");
                            setThirdBarCollapsed(false);
                          }
                        }}
                      >
                        <HiOutlineUserCircle />
                      </button>

                      <button
                        className={
                          state.thirdBarContext === "inbox" ? "active" : ""
                        }
                        onClick={() => {
                          if (isMobile()) {
                            setMobileView("thirdbar");
                          }
                          if (
                            state.thirdBarContext === "inbox" &&
                            !thirdBarCollapsed()
                          ) {
                            setThirdBarCollapsed(true);
                          } else {
                            setState("thirdBarContext", "inbox");
                            setThirdBarCollapsed(false);
                          }
                        }}
                      >
                        <HiOutlineInbox />
                      </button>

                      <button
                        className={
                          state.thirdBarContext === "pinned" ? "active" : ""
                        }
                        onClick={() => {
                          if (isMobile()) {
                            setMobileView("thirdbar");
                          }
                          if (
                            state.thirdBarContext === "pinned" &&
                            !thirdBarCollapsed()
                          ) {
                            setThirdBarCollapsed(true);
                          } else {
                            setState("thirdBarContext", "pinned");
                            setThirdBarCollapsed(false);
                          }
                        }}
                      >
                        <HiOutlineMapPin />
                      </button>

                      <button
                        className={
                          state.thirdBarContext === "members" ? "active" : ""
                        }
                        onClick={() => {
                          if (isMobile()) {
                            setMobileView("thirdbar");
                          }
                          if (
                            state.thirdBarContext === "members" &&
                            !thirdBarCollapsed()
                          ) {
                            setThirdBarCollapsed(true);
                          } else {
                            setState("thirdBarContext", "members");
                            setThirdBarCollapsed(false);
                          }
                        }}
                      >
                        <HiOutlineUsers />
                      </button>

                      <button
                        className={
                          state.thirdBarContext === "search" ? "active" : ""
                        }
                        onClick={() => {
                          if (isMobile()) {
                            setMobileView("thirdbar");
                          }
                          if (
                            state.thirdBarContext === "search" &&
                            !thirdBarCollapsed()
                          ) {
                            setThirdBarCollapsed(true);
                          } else {
                            setState("thirdBarContext", "search");
                            setThirdBarCollapsed(false);
                          }
                        }}
                      >
                        <HiOutlineMagnifyingGlass />
                      </button>
                    </div>
                    </Show>
                  </Show>
                </div>
              </div>
              <div class="x fill server_content_box">
                <Workspace />

                <div
                  class="resize_handle left"
                  onMouseDown={(e) => {
                    const start = e.clientX;
                    const startWidth = thirdBarWidth();

                    const move = (ev) => {
                      setThirdBarWidth(
                        Math.max(
                          220,
                          Math.min(500, startWidth - (ev.clientX - start)),
                        ),
                      );
                    };

                    const up = () => {
                      window.removeEventListener("mousemove", move);
                      window.removeEventListener("mouseup", up);
                    };

                    window.addEventListener("mousemove", move);
                    window.addEventListener("mouseup", up);
                  }}
                />
                <RightSidebar
                  state={state}
                  conn={conn}
                  type={currentChannel()?.type === "chat" ? "chat" : undefined}
                  username={currentChannel()?.display_name}
                />
              </div>
            </Show>
          </Show>
        </div>
      </div>
    </div>
  </AnimatedPanel>
        }
      >
        <div class="page_view fill y">
          <Show when={activePage() === "discovery"}>
            <ServerBrowser
              servers={state.servers}
              onJoin={(server) => {
                selectServer(server);
                setActivePage(null);
              }}
            />
          </Show>
          <Show when={activePage() === "settings"}>
            <Settings />
          </Show>
        </div>
      </Show>
      <MemberPopout />
      <Show when={preview()}>
        {(p) => (
          <MediaPreview
            src={p().file?.url ?? p().src}
            type={p().file?.mime_type ?? p().type}
            items={p().items}
            index={p().index}
            rect={p().rect}
            onClose={() => setPreview(null)}
          />
        )}
      </Show>
      <ContextMenu />
      <Spotlight />
      <Tooltip />
      <NotificationContainer />
      <ServerJoinDialog
        join={pendingServerJoin()}
        onCancel={() => {
          setPendingServerJoin(null);
          setUrlDeepLinkActive(false);
          clearJoinUrl();
        }}
        onJoin={async () => {
          const join = pendingServerJoin();

          if (!join) return;

          setPendingServerJoin(null);

          await switchToChannel(
            join.src,
            join.channel,
            join.thread || undefined,
            join.messageId || undefined,
          );

          setUrlDeepLinkActive(false);
        }}
      />
      <Show when={showLoader()}>
        <div class={`appLoader ${fadeOut() ? "fade-out" : ""}`}>
          <div class="logoLoader">
            <img src={appIcon} alt="Indigo" class="logo" />

            <div class="loaderProgress">
              <div
                class="loaderProgressFill"
                style={{
                  width: `${loadingProgress()}%`,
                }}
              />
            </div>

            <span class="loaderText">{loadingProgress()}%</span>
          </div>
          <a
            href="#"
            class="loaderSignOut"
            style={{
              position: "absolute",
              bottom: "16px",
              right: "20px",
              opacity: "0.7",
              "font-size": "13px",
            }}
            onClick={(e) => {
              e.preventDefault();
              removeToken();
            }}
          >
            Sign out
          </a>
        </div>
      </Show>
    </div>
  );
}

export default App;

// :3
