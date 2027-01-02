import {
  Show,
  For,
  createEffect,
  onMount,
  onCleanup,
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
  HiOutlinePhone,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlineArrowRightOnRectangle,
} from "solid-icons/hi";

import { Workspace, TabBarToggle } from "./layout/Workspace.jsx";

import FavoritesSidebar from "./components/favorites/FavoritesSidebar.jsx";
import { isFavorite, openFavorites, toggleFavorite } from "./core/favorites.js";

const appIcon = `${import.meta.env.BASE_URL}icon.svg`;

import MemberPopout from "./components/rightSidebar/memberList/MemberPopout.jsx";
import {
  cacheKey,
  preload,
  applyEventToCache,
  PAGE_SIZE,
} from "./components/channelCache.js";
import ServerBar from "./components/serverSidebar/ServerBar.jsx";
import UserDisplay from "./components/serverSidebar/UserDisplay.jsx";
import ServerSidebar from "./components/serverSidebar/ServerSidebar.jsx";
import MessageComposer from "./components/compose/MessageComposer.jsx";

import "./styles/reducedMotion.css";
import "./styles/wild.css";

import RightSidebar from "./components/rightSidebar/RightSidebar.jsx";
import { openSearchPanel } from "./components/rightSidebar/SearchResultsList.jsx";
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
import { syncPushNotifications } from "./core/pushNotifications.js";
import { setItem } from "./core/storage/kv.js";
import { pruneServerCaches } from "./core/storage/serverCache.js";
import { pruneStoredChannels } from "./core/storage/channelStore.js";
import { applyRichPresence } from "./core/richPresence.js";
import { setContrastFix } from "./core/contrastFix.js";

import { Rotur } from "rotur-sdk";
import "./styles/fun.css";

import Home from "./components/home/Home.jsx";
import Shop from "./components/shop/Shop.jsx";

import { VoiceChannelView } from "./components/voiceChannel/VoiceChannelView.jsx";
import { openVoiceChat } from "./components/voiceChannel/voiceChat.js";
import {
  deleteGroup,
  isGroupChannel,
  leaveChannel,
  ownsGroup,
  promptAddMember,
  promptRenameGroup,
} from "./core/dmActions.js";

import ContextMenu from "./components/Contextmenu.jsx";
import { AnimatedPanel } from "./components/AnimatedPanel.jsx";

import "./core/ContextMenuDefs.jsx";
import "./core/Hotkeys.jsx";
import "./components/utility/dialogs/dialogs.jsx"

import Spotlight from "./components/spotlight/Spotlight.jsx";
import HotkeysDialog from "./components/utility/hotkeysDialog/HotkeysDialog.jsx";
import { updateClockOffset } from "./core/useMessageSigning.js";
import { isEncryptedServer } from "./core/e2ee.js";
import DmLockAlert from "./components/utility/DmLockAlert.jsx";
import ServerJoinDialog from "./components/dialogs/ServerJoinDialog.jsx";
import OnboardingDialog from "./components/onboardingDialog/OnboardingDialog.jsx";
import { onboardingOpen, closeOnboarding, openOnboarding, shouldOnboard } from "./components/onboardingDialog/onboarding.js";
import ServerBrowser from "./components/serverSidebar/discovery/ServerBrowser.jsx";
import ManageServers from "./components/serverSidebar/manage/ManageServers.jsx";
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
  isDmsServer,
  getServerUnreadTotal,
  getServerPingTotal,
  getTotalUnreadCount,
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
  recordRecentChannel,
  connectFailed,
  thirdBarCollapsed,
  setThirdBarCollapsed,
  urlDeepLinkActive,
  setUrlDeepLinkActive,
  pendingServerJoin,
  setPendingServerJoin,
  sidebarOwner,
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
import { updateFaviconUnread } from "./core/faviconBadge.js";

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
  isDmsServer,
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

const THIRD_BAR_CONTEXTS = [
  { id: "selfroles", icon: HiOutlineUserCircle, title: "Self roles" },
  { id: "inbox", icon: HiOutlineInbox, title: "Inbox" },
  { id: "pinned", icon: HiOutlineMapPin, title: "Pinned messages" },
  { id: "members", icon: HiOutlineUsers, title: "Members" },
  { id: "search", icon: HiOutlineMagnifyingGlass, title: "Search" },
];

function ThirdBarSwitcher() {
  let switcherEl;

  const [highlight, setHighlight] = createSignal({ left: 0, width: 0 });
  const [animate, setAnimate] = createSignal(false);

  const syncHighlight = () => {
    const button = switcherEl?.querySelector(
      `button[data-context="${state.thirdBarContext}"]`,
    );

    if (!button) return;

    setHighlight({ left: button.offsetLeft, width: button.offsetWidth });
  };

  createEffect(syncHighlight);

  onMount(() => {
    // measure before turning transitions on, so it doesn't slide in on load
    requestAnimationFrame(() => {
      syncHighlight();
      requestAnimationFrame(() => setAnimate(true));
    });

    const observer = new ResizeObserver(syncHighlight);
    observer.observe(switcherEl);

    onCleanup(() => observer.disconnect());
  });

  return (
    <div class="stack-switcher x" ref={switcherEl}>
      <span
        class="stack-switcher-highlight"
        classList={{ animated: animate() }}
        aria-hidden="true"
        style={{
          width: `${highlight().width}px`,
          transform: `translateX(${highlight().left}px)`,
        }}
      />

      <For each={THIRD_BAR_CONTEXTS}>
        {(item) => {
          const Icon = item.icon;

          return (
            <button
              type="button"
              data-context={item.id}
              title={item.title}
              classList={{ active: state.thirdBarContext === item.id }}
              onClick={() => {
                if (isMobile()) {
                  setMobileView("thirdbar");
                }
                if (state.thirdBarContext === item.id && !thirdBarCollapsed()) {
                  setThirdBarCollapsed(true);
                } else {
                  setState("thirdBarContext", item.id);
                  setThirdBarCollapsed(false);
                }
              }}
            >
              <Icon />
            </button>
          );
        }}
      </For>
    </div>
  );
}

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

  createEffect(() => {
    if (showLoader()) return;
    shouldOnboard().then((open) => {
      if (open) openOnboarding();
    });
  });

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

  const dmCallAvailable = () =>
    isDmsServer(state.current.server?.src) &&
    !!currentChannel() &&
    (conn.serverInfo()?.capabilities ?? []).includes("voice_join");

  const dmChannel = createMemo(() =>
    isDmsServer(state.current.server?.src) && currentChannel()?.type === "chat"
      ? currentChannel()
      : null,
  );

  function openDmVoiceCall() {
    const server = state.current.server;
    const channel = currentChannel();
    if (!server || !channel) return;
    openVoiceChat(
      {
        src: server.src,
        serverName: conn.serverInfo()?.name ?? server.name ?? server.src,
        icon: conn.serverInfo()?.icon ?? server.icon ?? null,
        channel: channel.name,
        title: channel.display_name || channel.name,
      },
      { voice: true },
    );
  }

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

    document.title = `#${state.current?.channel} in ${state.current.server?.name} | Indigo`
    if (
      newUrl !==
      `${window.location.pathname}${window.location.search}${window.location.hash}`
    ) {
      window.history.replaceState(null, "", newUrl);
    }
  });
  useAppInitialization(conn, setState, state, Rotur, setLoadingProgress);
  function userStateKey() {
    const owner = sidebarOwner ?? tempState.rotur?.user?.id;
    if (owner != null && owner !== "") return `indigo_user_state:${owner}`;
    const token = tempState.rotur?.token;
    return token ? `indigo_user_state:${token}` : null;
  }
  function getPersistedState() {
    return {
      ...(userStateKey()
        ? {}
        : {
            servers: state.servers,
            serverGroups: state.serverGroups,
            current: state.current,
          }),
      serverChannels: state.serverChannels,
      theme: state.theme,
      settings: state.settings,
      validators: state.validators,
      channelNicknames: state.channelNicknames,
      pinnedChannels: state.pinnedChannels,
      savedEmojis: state.savedEmojis,
      recentChannels: state.recentChannels,
    };
  }
  createEffect(() => {
    setItem("state", JSON.stringify(getPersistedState()));
    const key = userStateKey();
    if (key) {
      setItem(
        key,
        JSON.stringify({
          servers: state.servers,
          serverGroups: state.serverGroups,
          current: state.current,
          profileNotes: state.profileNotes,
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
    // don't copy a previous connection's info onto the server we're switching to
    if (info.src && info.src !== current.src) return;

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
    setContrastFix(state.settings.autoContrast !== false);
  });

  createEffect(() => {
    // reduced Motion
    document.body.classList.toggle(
      "prefers_reduced_motion",
      state.settings.reducedMotion,
    );
  });

  createEffect(() => {
    // unread dot on the favicon
    updateFaviconUnread(getTotalUnreadCount());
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
    if (!unreads.servers?.[serverSrc]) {
      setUnreads("servers", serverSrc, {});
    }
    setUnreads("servers", serverSrc, channel, { count: 0, ping_count: 0 });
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
    if (loaded.done && conn.status() === "ready" && !state.current.channel) {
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
    const ready = loaded.done && !!state.current.channel;
    if (!ready && !connectFailed()) return;

    setFadeOut(true);
    if (ready && tempState.conn?.me() && !tempState.conn.me().friends)
      tempState.conn.me().friends = (
        await tempState?.rotur?.friends?.list()?.catch(() => null)
      )?.friends;

    setTimeout(() => {
      setShowLoader(false);
    }, 300);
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
    setState("current", "channel_type", "");
    if (state.current.server?.src === src && conn.status() === "ready") return;
    switchToChannel(server.src ? server : { ...server, src }, null);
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
      if (serverSrc) {
        setState("serverChannels", serverSrc, channelName);
        recordRecentChannel(serverSrc, channelName);
      }

      if (isMobile()) {
        setMobileView("chat");
      }
    });
  }
  const currentServerName = () =>
    conn.serverInfo()?.name ?? state.current.server?.name ?? "";

  const statusLabel = () =>
    ({
      idle: "Switching ...",
      connecting: "Connecting ...",
      handshake: "Handshaking ...",
      authenticating: "Authenticating ...",
      ready: "",
      error: `Error: ${conn?.error()}`,
      closed: "Disconnected",
    })[conn.status()] ?? "Switching ...";

  const serverReady = () => conn.status() === "ready" && !!state.current.server;
  // keep cached channels/members visible while a sleeping server reconnects
  const serverStarting = () =>
    ["connecting", "handshake", "authenticating"].includes(conn.status());
  const showServer = () =>
    serverReady() ||
    (serverStarting() &&
      !!state.current.server &&
      conn.channels().length > 0);

  const [activePage, setActivePage] = createSignal(null);

  function toggleSettingsPage(id = "general") {
    if (activePage() === "settings") {
      setActivePage(null);
      return;
    }
    if (openSettings(id)) {
      setActivePage("settings");
    }
  }

  function showSettingsPage(id = "general") {
    if (openSettings(id)) setActivePage("settings");
  }

  // turning the shop off while it's open sends you back to the DMs home
  createEffect(() => {
    if (
      state.settings.shopEnabled === false &&
      state.current?.channel_type === "dms_shop"
    ) {
      setState("current", "channel_type", "dms_home");
    }
  });

  function toggleFavoritesSpace() {
    if (state.current.inFavorites) {
      setState("current", "inFavorites", false);
      return;
    }
    openFavorites();
  }

  onMount(() => {
    const onHotkey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.target?.isContentEditable) return;

      const key = e.key.toLowerCase();

      if (key === "s") {
        e.preventDefault();
        toggleSettingsPage();
      } else if (key === "f") {
        e.preventDefault();
        setActivePage(null);
        if (e.shiftKey) toggleFavoritesSpace();
        else openSearchPanel();
      }
    };

    window.addEventListener("keydown", onHotkey);
    onCleanup(() => window.removeEventListener("keydown", onHotkey));

    if ("serviceWorker" in navigator) {
      const onSwMessage = (event) => {
        if (event.data?.type === "PUSH_SUBSCRIPTION_CHANGED") {
          void syncPushNotifications();
          return;
        }
        if (event.data?.type !== "NOTIFICATION_CLICK") return;
        const route = event.data.route;
        if (route?.server) {
          void switchToChannel(
            route.server,
            route.channel || null,
            route.thread || undefined,
          );
        }
      };
      navigator.serviceWorker.addEventListener("message", onSwMessage);
      onCleanup(() =>
        navigator.serviceWorker.removeEventListener("message", onSwMessage),
      );
    }
  });

  return (
    <div
      class="main x"
      style={`--third-bar-width: ${thirdBarWidth()}px; --first-bar-width: ${firstBarWidth()}px; --server-bar-width: ${serverBarWidth()}px`}
    >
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
              onOpenDm={(src, channel) => {
                setActivePage(null);
                switchToChannel(src, channel);
              }}
              onReorder={(servers) => setState("servers", servers)}
              onGroupsChange={(groups) => setState("serverGroups", groups)}
              expanded={serverBarWidth() > 150}
              onOpenDiscovery={() =>
                setActivePage((p) => (p === "discovery" ? null : "discovery"))
              }
              onOpenManage={() =>
                setActivePage((p) => (p === "manage" ? null : "manage"))
              }
              onOpenSettings={(id = "general") => toggleSettingsPage(id)}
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
                <Show when={showServer()}>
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
              <Show when={state.current?.channel_type === "dms_home"}>
                <Home />
              </Show>

              <Show
                when={
                  state.current?.channel_type === "dms_shop" &&
                  state.settings.shopEnabled !== false
                }
              >
                <Shop />
              </Show>

              <Show when={!state.current?.channel_type?.startsWith("dms_")}>
                <Show when={showServer()} fallback={
                  <div class="empty_state fill y">
                    <Show when={!connectFailed()}>
                      <span class="loader_spinner"></span>
                    </Show>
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
                      <Show when={dmCallAvailable()}>
                        <button
                          class="icon_button"
                          title="Open voice call"
                          aria-label="Open voice call"
                          onClick={openDmVoiceCall}
                        >
                          <HiOutlinePhone />
                        </button>
                      </Show>
                      <Show when={isGroupChannel(dmChannel())}>
                        <button
                          class="icon_button"
                          title="Add member"
                          aria-label="Add member"
                          onClick={() => promptAddMember(dmChannel())}
                        >
                          <HiOutlineUserPlus />
                        </button>
                      </Show>
                      <Show when={ownsGroup(dmChannel())}>
                        <button
                          class="icon_button"
                          title="Rename group"
                          aria-label="Rename group"
                          onClick={() => promptRenameGroup(dmChannel())}
                        >
                          <HiOutlinePencil />
                        </button>
                        <button
                          class="icon_button"
                          title="Delete group"
                          aria-label="Delete group"
                          onClick={() => deleteGroup(dmChannel())}
                        >
                          <HiOutlineTrash />
                        </button>
                      </Show>
                      <Show when={dmChannel() && !ownsGroup(dmChannel())}>
                        <button
                          class="icon_button"
                          title={isGroupChannel(dmChannel()) ? "Leave group" : "Leave DM"}
                          aria-label={isGroupChannel(dmChannel()) ? "Leave group" : "Leave DM"}
                          onClick={() => leaveChannel(dmChannel())}
                        >
                          <HiOutlineArrowRightOnRectangle />
                        </button>
                      </Show>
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
                      <ThirdBarSwitcher />
                    </div>
                    </Show>
                  </Show>
                </div>
                <DmLockAlert />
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
          <Show when={activePage() === "manage"}>
            <ManageServers />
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
      <Spotlight onOpenSettings={showSettingsPage} />
      <HotkeysDialog />
      <Tooltip />
      <Show when={onboardingOpen()}>
        <OnboardingDialog onClose={closeOnboarding} />
      </Show>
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
            <img
              src={state.settings.loaderImage || appIcon}
              alt="Indigo"
              class="logo"
            />
          </div>
          <div class="loaderBottom">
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
