import {
  createSignal,
  createEffect,
  createMemo,
  on,
  For,
  Show,
  onCleanup,
  untrack,
} from "solid-js";
import {
  HiOutlineChevronLeft,
  HiOutlineChevronDown,
  HiOutlineUserMinus,
  HiOutlineUserPlus,
} from "solid-icons/hi";
import { Message } from "./components/messages/message.jsx";
import { MessageActions } from "./components/messages/MessageActions.jsx";
import { createChannelMessages } from "./core/useChannelMessages.jsx";
import { tempState, state, setState, setEmojiPicker, unreads } from "./App.jsx";
import { verifyMessage } from "./core/useMessageSigning.js";
import { createUnreadTracking } from "./core/UseUnreadTracking.jsx";
import { fetchCosmeticsForUsers } from "./core/cosmetics.js";

import {
  pendingMessages,
  resolvePending,
  removePending,
  retryPending,
} from "./core/pendingQueue.js";

const [fakeMessages, setFakeMessages] = createSignal([]);
let fakeId = 0;

export function addFakeMessage(data) {
  const now = Math.floor(Date.now() / 1000);
  console.log(data);

  setFakeMessages((messages) => [
    ...messages,
    {
      id: `fake-${++fakeId}`,
      user: "Debug",
      content: "",
      timestamp: now,
      avatar: null,
      reactions: [],
      attachments: [],
      embeds: [],
      ...data,
      __fake: true,
    },
  ]);
}

function toMs(timestamp) {
  const n = Number(timestamp);
  return n > 1e12 ? n : n * 1000;
}

export function clearFakeMessages() {
  setFakeMessages([]);
}

const [fetchedReplies, setFetchedReplies] = createSignal(new Map());
const pendingReplyFetches = new Set();

function getCachedReply(id) {
  return fetchedReplies().get(id);
}

function requestReplyMessage(channel, id) {
  if (!id || pendingReplyFetches.has(id)) return;
  if (fetchedReplies().has(id)) return;
  if (!tempState?.conn?.send) return;

  pendingReplyFetches.add(id);
  tempState.conn.send({
    cmd: "message_get",
    channel,
    id,
  });
}

let getMessage = () => undefined;

let activeLookup = () => undefined;
export function getMessageById(id) { return activeLookup(id); }

export function createMessageLookup(messages) {
  return createMemo(() => {
    const map = new Map();
    for (const m of messages()) map.set(m.id, m);
    return map;
  });
}

const TEN_MINUTES_MS = 10 * 60 * 1000;
const SCROLL_NEAR_TOP = 100;
const SCROLL_NEAR_BOTTOM = 80;

export function VirtualMessageList(props) {
  let rootEl;
  let scrollEl;
  let resizeObserver;
  let shiftWindowRaf = null;

  const isActive = () => (props.active ? props.active() : true);

  const [fetchedReplies, setFetchedReplies] = createSignal(new Map());
  const pendingReplyFetches = new Set();
  const getCachedReply = (id) => fetchedReplies().get(id);

  function requestReplyMessage(channel, id) {
    if (!id || pendingReplyFetches.has(id) || fetchedReplies().has(id)) return;
    pendingReplyFetches.add(id);
    props.conn.send({ cmd: "message_get", channel, id });
  }

  const unreadTracking = createUnreadTracking();

  let innerEl;

  function attachResizeObserver(el) {
    resizeObserver?.disconnect();
    resizeObserver = new ResizeObserver(() => {
      if (scrollLocked()) scrollToBottom(false);
    });
    if (el) resizeObserver.observe(el);
    if (innerEl) resizeObserver.observe(innerEl);
  }

  createEffect(() => {
    const evt = props.conn.lastEvent();
    if (!evt || evt.cmd !== "message_get" || !evt.message) return;

    const msg = evt.message;
    if (!msg.id) return;

    setFetchedReplies((map) => {
      if (map.get(msg.id) === msg) return map;
      const next = new Map(map);
      next.set(msg.id, msg);
      return next;
    });

    pendingReplyFetches.delete(msg.id);
  });

  onCleanup(() => resizeObserver?.disconnect());
  onCleanup(() => {
    if (shiftWindowRaf) cancelAnimationFrame(shiftWindowRaf);
  });
  let scrollToMessageTimeout;

  function scrollToMessage(messageId, behavior = "smooth") {
    const el = scrollEl?.querySelector(`[data-id="${messageId}"]`);
    if (!el) return false;

    el.scrollIntoView({
      block: "center",
      behavior,
    });

    if (scrollToMessageTimeout) clearTimeout(scrollToMessageTimeout);

    el.classList.remove("message-highlight");
    void el.offsetWidth;
    el.classList.add("message-highlight");

    scrollToMessageTimeout = setTimeout(() => {
      el?.classList.remove("message-highlight");
    }, 2000);

    return true;
  }

  function isNearBottom() {
    if (!scrollEl) return true;
    return (
      scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight <
      SCROLL_NEAR_BOTTOM
    );
  }

  const {
    messages: realMessages,
    loadingOlder,
    loadingInitial,
    hasOlderMessages,
    lastUpdate,
    loadOlder,
    jumpToMessage,
    reload,
  } = createChannelMessages({
    channel: () => props.channel,
    wsEvent: () => props.wsMessages?.(),
    sendRequest: props.sendRequest,
    getScrollElement: () => scrollEl,
    isNearBottom,
    threadId: () => props.threadId,
    serverSrc: () => props.serverSrc,
    me: () => props.conn?.me?.()?.username,
  });

  const messages = createMemo(() => [...realMessages(), ...fakeMessages()]);
  const messageMap = createMessageLookup(messages);
  const getMessageById = (id) => messageMap().get(id);
  createEffect(() => { if (isActive()) activeLookup = getMessageById; });

  const prevById = createMemo(() => {
    const map = new Map();
    const msgs = messages();
    for (let i = 1; i < msgs.length; i++) map.set(msgs[i].id, msgs[i - 1]);
    return map;
  });

  const visiblePending = createMemo(() =>
    pendingMessages.filter(
      (m) =>
        m.channel === props.channel &&
        (m.threadId ?? null) === (props.threadId ?? null),
    ),
  );

  const getAllMessages = () => messages();

  props.onReady?.({
    scrollToMessage,
    scrollToBottom,
    jumpToMessage,
    getAllMessages,
    messages,
  });

  createEffect(() => {
    const update = lastUpdate();
    if (!update) return;

    const channel = props.channel;
    if (!channel) return;

    if (update.type === "append" && !(scrollLocked() && isActive())) { unreadTracking.addUnread(channel); }
  });

  createEffect(() => {
   if (!scrollLocked() || !isActive()) return;

    const channel = props.channel;
    if (!channel) return;

    const msgs = messages();
    if (msgs.length === 0) return;

    const lastMsg = msgs[msgs.length - 1];
    if (!lastMsg?.id) return;

    unreadTracking.markAsRead(channel, lastMsg.id, toMs(lastMsg.timestamp));
  });

  const [pendingReadSnapshot, setPendingReadSnapshot] = createSignal(null);

  createEffect(
    on(
      () => props.channel,
      (channel) => {
        setUnreadDividerId(null);
        if (channel) {
          const serverSrc = state.current.server?.src;
          const key = serverSrc ? `${serverSrc}:${channel}` : null;

          setPendingReadSnapshot({
            channel,
            id: unreadTracking.getLastReadId(channel),
            timestamp: unreadTracking.getLastReadTimestamp(channel),
            serverCount: key ? (tempState.preAckUnreadCounts?.[key] ?? 0) : 0,
          });
          unreadTracking.resetChannel(channel);
        }
      },
    ),
  );

  createEffect(() => {
    const snap = pendingReadSnapshot();
    if (!snap?.channel) {
      console.log("[Unread Effect] No snapshot, returning");
      return;
    }

    const msgs = messages();
    console.log("[Unread Effect] Snapshot changed. Channel:", snap.channel, "Messages loaded:", msgs.length, "Snapshot:", snap);

    requestAnimationFrame(() => {
      recomputeUnreadDivider(snap.channel);
      console.log("[Unread Effect] After recompute, dividerId:", unreadDividerId());
    });
  });

  createEffect(() => {
    const handleKeyDown = (e) => {
      const isInputFocused =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target?.contentEditable === "true";
      if (
        e.key !== "ArrowUp" ||
        isInputFocused ||
        state.replying ||
        state.editing
      ) {
        return;
      }
      if (!isActive()) return;
      e.preventDefault();
      const username = props.conn.me?.()?.username;
      const allMessages = messages();
      if (!username || !allMessages.length) return;
      const lastOwnMessage = allMessages
        .slice()
        .reverse()
        .find(
          (message) =>
            message.user === username && !message.deleted && !message.ephemeral,
        );
      if (!lastOwnMessage) return;
      scrollToMessage(lastOwnMessage.id);
      setState("editing", {
        id: lastOwnMessage.id,
        user: lastOwnMessage.user,
        content: lastOwnMessage.content,
      });
    };
    document.addEventListener("keydown", handleKeyDown);
    onCleanup(() => {
      document.removeEventListener("keydown", handleKeyDown);
    });
  });

  function stickToBottomThroughMediaLoad() {
    if (!scrollEl) return;
    const media = scrollEl.querySelectorAll("img, video");
    let scrollTimeout;

    media.forEach((el) => {
      const notReady = el.tagName === "IMG" ? !el.complete : el.readyState < 1;
      if (!notReady) return;

      const onLoad = () => {
        if (scrollLocked()) {
          scrollToBottom(false);
        }
        clearTimeout(scrollTimeout);
        scrollTimeout = setTimeout(() => {
          if (scrollLocked()) {
            scrollToBottom(false);
          }
        }, 50);

        el.removeEventListener("load", onLoad);
        el.removeEventListener("loadeddata", onLoad);
      };
      el.addEventListener("load", onLoad);
      el.addEventListener("loadeddata", onLoad);
    });

    onCleanup(() => clearTimeout(scrollTimeout));
  }

  const SECTION_SIZE = 15;
  const MAX_SECTIONS = 4;

  const [scrollLocked, setScrollLocked] = createSignal(true);
  const [sectionList, setSectionList] = createSignal([]);

  function createSection(messages) {
    const [sectionMessages, setSectionMessages] = createSignal(messages);

    return {
      id: messages[0]?.id,
      messages: sectionMessages,
      setMessages: setSectionMessages,
    };
  }

  function rebuildSectionsFromMessages(forceFresh = false) {
    const msgs = messages();
    const totalCap = SECTION_SIZE * MAX_SECTIONS;
    let alignedStart;

    if (msgs.length <= totalCap) {
      alignedStart = 0;
    } else if (scrollLocked()) {
      const overflow = msgs.length - totalCap;
      alignedStart = Math.ceil(overflow / SECTION_SIZE) * SECTION_SIZE;
    } else {
      const anchorId = oldestVisibleId();
      const anchorIdx = anchorId
        ? msgs.findIndex((m) => m.id === anchorId)
        : -1;

      if (anchorIdx === -1) {
        const overflow = msgs.length - totalCap;
        alignedStart = Math.ceil(overflow / SECTION_SIZE) * SECTION_SIZE;
      } else {
        const raw = anchorIdx - SECTION_SIZE;
        const maxStart = msgs.length - totalCap;

        alignedStart = Math.min(
          Math.max(0, Math.floor(raw / SECTION_SIZE) * SECTION_SIZE),
          Math.ceil(maxStart / SECTION_SIZE) * SECTION_SIZE,
        );
      }
    }

    const windowed = msgs.slice(alignedStart);
    const result = [];

    for (
      let i = 0;
      i < windowed.length && result.length < MAX_SECTIONS;
      i += SECTION_SIZE
    ) {
      const chunk = windowed.slice(i, i + SECTION_SIZE);
      const oldSection = sectionList()[result.length];

      if (!forceFresh && oldSection) {
        oldSection.setMessages(chunk);
        result.push(oldSection);
      } else {
        result.push(createSection(chunk));
      }
    }

    setSectionList(result);
  }

  function scheduleWindowShift() {
    if (shiftWindowRaf) return;
    shiftWindowRaf = requestAnimationFrame(() => {
      shiftWindowRaf = null;
      rebuildSectionsFromMessages(false);
    });
  }

  function appendMessageToSections(msg) {
    setSectionList((prev) => {
      const last = prev[prev.length - 1];

      if (last && last.messages().length < SECTION_SIZE) {
        last.setMessages((messages) => [...messages, msg]);
        return prev;
      }

      const next = [...prev, createSection([msg])];

      return next.length > MAX_SECTIONS
        ? next.slice(next.length - MAX_SECTIONS)
        : next;
    });
  }

  const [showNewIndicator, setShowNewIndicator] = createSignal(false);
  const [hoveredMessage, setHoveredMessage] = createSignal(null);
  const [hoverRect, setHoverRect] = createSignal(null);
  const [showScrollButton, setShowScrollButton] = createSignal(false);
  const [hasUnreadBelow, setHasUnreadBelow] = createSignal(false);
  const [unreadCount, setUnreadCount] = createSignal(0);
  const [pendingJumpId, setPendingJumpId] = createSignal(null);

  const smoothMessageActions = createMemo(
    () => !!state.settings.smoothMessageActions
  );

  let hideTimer;

  function scrollToBottom(instant = false) {
    scrollEl.scrollTo({
      top: scrollEl.scrollHeight,
      behavior: "instant",
    });
  }

  const [oldestVisibleId, setOldestVisibleId] = createSignal(null);

  function onScroll() {
    if (!scrollEl) return;

    const nearBottom = isNearBottom();
    setScrollLocked(nearBottom);
    setShowScrollButton(!nearBottom);
    if (nearBottom) {
      setUnreadCount(0);
      if (isActive()) {
        const msgs = messages();
        if (msgs.length > 0) {
          const lastMsg = msgs[msgs.length - 1];

          unreadTracking.markAsRead(
            props.channel,
            lastMsg.id,
            toMs(lastMsg.timestamp),
          );
        }
      }
    }

    const firstItem = scrollEl.querySelector('[data-context="message"]');
    if (firstItem) {
      const newOldest = firstItem.getAttribute("data-id");
      if (newOldest !== oldestVisibleId()) {
        setOldestVisibleId(newOldest);
        if (!nearBottom) scheduleWindowShift();
      }
    }

    if (scrollEl.scrollTop < SCROLL_NEAR_TOP) loadOlder();
  }

  function onVisibilityChange() {
    if (!document.hidden && scrollLocked()) {
      requestAnimationFrame(() => {
        scrollToBottom(false);
      });
    }
  }

  document.addEventListener("visibilitychange", onVisibilityChange);

  onCleanup(() => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (scrollToMessageTimeout) clearTimeout(scrollToMessageTimeout);
  });

  const SWIPE_LOCK_PX = 10;
  const SWIPE_REPLY_PX = 70;
  const SWIPE_SIDEBAR_PX = 90;
  let swipe = null;

  function resetSwipeVisual(item) {
    if (!item) return;
    item.style.transition = "transform 0.15s ease";
    item.style.transform = "";
    setTimeout(() => {
      item.style.transition = "";
    }, 160);
  }

  function onPointerDown(e) {
    if (e.pointerType !== "touch") return;

    if (e.target.closest("button, a, input, textarea, select, video, audio")) {
      return;
    }

    const item = e.target.closest('[data-context="message"]');

    swipe = {
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      locked: false,
      item,
      messageId: item?.getAttribute("data-id") ?? null,
    };
  }

  function onPointerMove(e) {
    if (!swipe || e.pointerId !== swipe.pointerId) return;

    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;

    if (!swipe.locked) {
      if (Math.abs(dx) < SWIPE_LOCK_PX && Math.abs(dy) < SWIPE_LOCK_PX) {
        return;
      }

      if (Math.abs(dy) > Math.abs(dx)) {
        swipe = null;
        return;
      }

      swipe.locked = true;
      scrollEl.setPointerCapture(e.pointerId);
      window.getSelection()?.removeAllRanges();
      scrollEl.classList.add("is-swiping");
    }

    swipe.dx = dx;

    if (swipe.item && dx < 0) {
      swipe.item.style.transition = "none";
      swipe.item.style.transform = `translateX(${Math.max(dx, -120)}px)`;
    }
  }

  function endSwipe(e, cancelled = false) {
    if (!swipe || e.pointerId !== swipe.pointerId) return;

    const { locked, dx, item, messageId } = swipe;
    swipe = null;

    if (!locked) return;

    scrollEl.classList.remove("is-swiping");

    try {
      scrollEl.releasePointerCapture(e.pointerId);
    } catch {}

    resetSwipeVisual(item);

    const swallow = (ev) => ev.stopPropagation();
    scrollEl.addEventListener("click", swallow, {
      capture: true,
      once: true,
    });

    setTimeout(() => scrollEl?.removeEventListener("click", swallow, true), 0);

    if (cancelled) return;

    if (dx <= -SWIPE_REPLY_PX && messageId) {
      const m = getMessageById(messageId);

      if (m && !m.ephemeral && !m.__fake && !m.deleted) {
        setState("replying", {
          id: m.id,
          user: m.user,
          content: m.content,
        });

        document.querySelector(".message_input, textarea")?.focus?.();
      }
    } else if (dx >= SWIPE_SIDEBAR_PX) {
      document.querySelector(".server_bar")?.scrollIntoView({
        behavior: "smooth",
        inline: "start",
        block: "nearest",
      });
    }
  }

  createEffect(
    on(fakeMessages, (msgs) => {
      const last = msgs[msgs.length - 1];
      if (!last) return;

      appendMessageToSections(last);

      if (scrollLocked()) {
        requestAnimationFrame(() => scrollToBottom(false));
      }
    }),
  );

  createEffect(
    on(
      () => visiblePending().length,
      (len, prev) => {
        if (len > (prev ?? 0)) {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => scrollToBottom(false)),
          );
        }
      },
    ),
  );

  createEffect(
    on(lastUpdate, (update) => {
      if (!update) return;

      if (update.type === "initial") {
        setShowNewIndicator(false);
        rebuildSectionsFromMessages(true);
        untrack(() => recomputeUnreadDivider(props.channel));

        const chatUsernames = messages()
          .map((m) => m?.user)
          .filter(Boolean);
        const memberUsernames = (tempState?.conn?.members?.() ?? [])
          .slice(0, 15)
          .map((m) => m?.username)
          .filter(Boolean);
        const combinedUsernames = Array.from(new Set([...chatUsernames, ...memberUsernames]));
        if (combinedUsernames.length > 0) {
          fetchCosmeticsForUsers(combinedUsernames);
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            scrollToBottom(false);
            stickToBottomThroughMediaLoad();
          });
        });
        return;
      }

      if (update.type === "append") {
        resolvePending(update.message, props.channel);
        appendMessageToSections(update.message);
        setUnreadDividerId(null);
        if (scrollLocked()) {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              scrollToBottom(false);
              stickToBottomThroughMediaLoad();
            });
          });
        } else {
          setShowScrollButton(true);
          setUnreadCount((c) => c + 1);
        }
        return;
      }

      rebuildSectionsFromMessages(false);

      if (update.type === "jump") {
        setPendingJumpId(update.targetId);
      }

      createEffect(() => {
        const id = pendingJumpId();
        if (!id) return;

        let attempts = 0;
        const maxAttempts = 50;

        const tryScroll = () => {
          const el = scrollEl?.querySelector(`[data-id="${id}"]`);

          if (!el) {
            if (attempts < maxAttempts) {
              attempts++;
              requestAnimationFrame(tryScroll);
            }
            return;
          }

          requestAnimationFrame(() => {
            scrollToMessage(id, "auto");
            setPendingJumpId(null);
          });
        };

        requestAnimationFrame(tryScroll);
      });

      if (update.type === "reset") {
        requestAnimationFrame(() => scrollToBottom(true));
      }
    }),
  );

  const renderOverlay = state.settings.profileOverlays;

  const [unreadDividerId, setUnreadDividerId] = createSignal(null);

  function recomputeUnreadDivider(channel) {
    const snap = pendingReadSnapshot();
    console.log("[recomputeUnreadDivider] Called for channel:", channel, "snap:", snap);

    const hasLocalRead = snap?.channel === channel && snap.id;

    if (hasLocalRead) {
      const msgs = messages();
      const unreadMessage = msgs.find(
        (msg) => toMs(msg.timestamp) > snap.timestamp,
      );
      console.log("[recomputeUnreadDivider] Using local read. Found unread message:", unreadMessage?.id);
      setUnreadDividerId(unreadMessage?.id ?? null);
      setPendingReadSnapshot(null);
      return;
    }

    const serverCount = snap?.channel === channel ? snap.serverCount : 0;
    console.log("[recomputeUnreadDivider] Using server count:", serverCount);

    if (!serverCount || serverCount <= 0) {
      console.log("[recomputeUnreadDivider] No unread count, clearing divider");
      setUnreadDividerId(null);
      setPendingReadSnapshot(null);
      return;
    }

    const msgs = messages();
    const dividerIdx = Math.max(0, msgs.length - serverCount);
    const dividerId = msgs[dividerIdx]?.id ?? null;
    console.log("[recomputeUnreadDivider] Setting divider. dividerIdx:", dividerIdx, 'dividerId:', dividerId, 'totalMsgs:', msgs.length);
    setUnreadDividerId(dividerId);
    setPendingReadSnapshot(null);
  }
  return (
    <>
      <Show when={props.onBack}>
        <div class="forum-thread-header x">
          <button class="forum-back-btn x" onClick={props.onBack}>
            <HiOutlineChevronLeft /> Back
          </button>

          {state.current.thread.participants.includes(
            props.conn.me().username,
          ) ? (
            <button class="forum-back-btn x" onClick={props.onLeave}>
              <HiOutlineUserMinus /> Leave
            </button>
          ) : (
            <button
              class="forum-back-btn x"
              onClick={props.onJoin}
              style={{ color: "var(--peace)" }}
            >
              <HiOutlineUserPlus /> Join
            </button>
          )}
        </div>
      </Show>
      <div className="realchannelcontent" ref={rootEl}>
      <Show when={loadingInitial()}>
        <div class="chatloading">Loading...</div>
      </Show>
        <Show when={showScrollButton()}>
          <button
            class="scroll-to-bottom-btn"
            onClick={() => {
              reload();
            }}
          >
            <HiOutlineChevronDown />
            <Show when={unreadCount() > 0}>
              <span class="badge">{unreadCount()}</span>
            </Show>
          </button>
        </Show>
        <div
          ref={(el) => {
            scrollEl = el;
            attachResizeObserver(el);
          }}
          class="vml-scroll"
          onScroll={onScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endSwipe(e)}
          onPointerCancel={(e) => endSwipe(e, true)}
        >
          <Show when={!hasOlderMessages() && messages().length}>
            <div class="vml-beginning">You've reached the beginning.</div>
          </Show>
          <div
            ref={(el) => {
              innerEl = el;
              if (resizeObserver && el) resizeObserver.observe(el);
            }}
            class="vml-inner"
          >
            <Show when={messages().length === 0 && !loadingInitial()}>
              <div class="vml-empty">There's nothing here. Send a message?</div>
            </Show>
            <For each={sectionList()}>
              {(section) => (
                <div>
                  <For each={section.messages()}>
                    {(message, index) => {
                      const msg = () => message;
                      const timestamp = toMs(message.timestamp);
                      const interaction = message.interaction;

                      const replyMessage = createMemo(() => {
                        const m = msg();
                        if (!m?.reply_to?.id) return null;

                        const replyId = m.reply_to.id;

                        const fullMessage =
                          getMessageById(replyId) ??
                          getCachedReply(replyId);

                        if (fullMessage) {
                          return {
                            ...m.reply_to,
                            ...fullMessage,
                            preview: fullMessage.content ?? m.reply_to.preview ?? "",
                          };
                        }

                        requestReplyMessage(props.channel, replyId);

                        return m.reply_to;
                      });

                      const isUnreadDivider = () => message.id === unreadDividerId();

                      const grouped = createMemo(() => {
                        const prev = prevById().get(message.id);
                        if (!prev) return false;
                        if (prev.user !== message.user) return false;
                        if (isUnreadDivider()) return false;
                        return timestamp - toMs(prev.timestamp) <= TEN_MINUTES_MS;
                      });
                      return (
                        <>
                          <Show when={isUnreadDivider()}>
                            <div class="vml-unread-divider">
                              <div class="vml-unread-line" />
                              <span class="vml-unread-label">New</span>
                            </div>
                          </Show>
                          <div
                            attr:data-index={index()}
                            attr:data-id={msg()?.id}
                            data-context="message"
                            classList={{
                              "vml-item": true,
                              "is-grouped": grouped(),
                              "is-reply-target":
                                state.replying?.id === msg()?.id,
                              "is-edit-target": state.editing?.id === msg()?.id,
                            }}
                            onMouseEnter={(e) => {
                              clearTimeout(hideTimer);
                              const message = msg();
                              if (!message) return;
                              const rect =
                                e.currentTarget.getBoundingClientRect();
                              setHoveredMessage(message);
                              setHoverRect(rect);
                            }}
                            onMouseLeave={() => {
                              hideTimer = setTimeout(() => {
                                setHoveredMessage(null);
                                setHoverRect(null);
                              }, 50);
                            }}
                          >
                            <Message
                              username={msg()?.user}
                              avatar={
                                msg()?.avatar ??
                                `https://avatars.rotur.dev/${msg()?.user}`
                              }
                              timeRaw={timestamp}
                              time={
                                msg()?.time ??
                                new Date(timestamp).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              }
                              content={msg()?.content}
                              id={msg().id}
                              renderOverlay={renderOverlay}
                              reactions={msg().reactions}
                              webhook={msg().webhook}
                              alias={msg().alias}
                              attachments={msg()?.attachments}
                              embeds={msg().embeds}
                              pings={msg()?.pings}
                              grouped={grouped() && !replyMessage() && !interaction}
                              interaction={interaction}
                              reply={replyMessage()}
                              fake={msg().__fake}
                              ephemeral={msg().ephemeral}
                              deleted={msg()?.deleted}
                              edited={msg()?.edited}
                              edited_at={msg()?.edited_at}
                              editing={state.editing?.id === msg()?.id}
                              signed={verifyMessage(msg())}
                              onDismiss={() => {
                                const id = msg().id;
                                setFakeMessages((ms) => ms.filter((m) => m.id !== id));
                                for (const section of sectionList()) {
                                  section.setMessages((ms) => ms.filter((m) => m.id !== id));
                                }
                              }}
                            />
                          </div>
                        </>
                      );
                    }}
                  </For>
                </div>
              )}
            </For>
            <For each={visiblePending()}>
              {(item, index) => {
                const grouped = createMemo(() => {
                  const list = visiblePending();
                  const i = index();
                  const all = messages();
                  const prev = i > 0 ? list[i - 1] : all[all.length - 1];
                  if (!prev) return false;
                  if (prev.user !== item.user) return false;
                  return toMs(item.timestamp) - toMs(prev.timestamp) <= TEN_MINUTES_MS;
                });

                return (
                  <div
                    class="vml-item vml-pending"
                    classList={{
                      "is-grouped": grouped(),
                      "is-failed": item.status === "failed",
                    }}
                  >
                    <Message
                      username={item.user}
                      avatar={`https://avatars.rotur.dev/${item.user}`}
                      timeRaw={toMs(item.timestamp)}
                      time={new Date(toMs(item.timestamp)).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      content={item.content}
                      id={item.id}
                      renderOverlay={renderOverlay}
                      reactions={[]}
                      attachments={item.attachments}
                      embeds={[]}
                      grouped={grouped()}
                      signed={false}
                    />
                    <Show when={item.status === "failed"}>
                      <div class="vml-pending-actions">
                        <span>Failed to send</span>
                        <button onClick={() => retryPending(item.id)}>Retry</button>
                        <button onClick={() => removePending(item.id)}>Dismiss</button>
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </div>
        <Show when={hoveredMessage() && hoverRect()}>
          <div
            class="message-actions"
            classList={{
              rough: !smoothMessageActions()
            }}
            onMouseEnter={() => clearTimeout(hideTimer)}
            onMouseLeave={() => {
                setHoveredMessage(null);
                setHoverRect(null);
            }}
            style={{
              position: "absolute",
              top: `${hoverRect().top - rootEl.getBoundingClientRect().top - 24}px`,
              right: `25px`,
            }}
          >
            <MessageActions
              content={hoveredMessage().content}
              channel={props.channel}
              canEdit={hoveredMessage().user === props.conn.me()?.username}
              canDelete={hoveredMessage().user === props.conn.me()?.username}
              onReply={() => { scrollToMessage(hoveredMessage().id); setState("replying", {
                id: hoveredMessage().id,
                user: hoveredMessage().user,
                content: hoveredMessage().content,
              }); }}
              onEdit={() => { scrollToMessage(hoveredMessage().id); setState("editing", {
                id: hoveredMessage().id,
                user: hoveredMessage().user,
                content: hoveredMessage().content,
              }); }}
              onDelete={() => props.conn.send({ cmd: "message_delete", id: hoveredMessage().id,
                channel: props.channel, ...(props.threadId && { thread_id: props.threadId }) })}
              quickReactions={state.settings.quickReactions}
              onReact={(e) => {
                console.log("send??", hoveredMessage());
                const rect = hoverRect();

                const messageId = hoveredMessage().id;

                setEmojiPicker({
                  open: true,
                  onSelect: (emoji) => {
                    props.conn.send({ cmd: "message_react_add", channel: props.channel, id: messageId, emoji });
                  },
                });
              }}
              onQuickReact={(emoji, messageId, channel) => {
                props.conn.send({
                  cmd: "message_react_add",
                  channel: channel ?? props.channel,
                  id: messageId ?? hoveredMessage()?.id,
                  emoji,
                });
              }}
            />
          </div>
        </Show>
      </div>
    </>
  );
}
