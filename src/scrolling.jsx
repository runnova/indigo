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
import { formatTime } from "./core/formatTimestamp.js";
import { tempState, state, setState, setEmojiPicker, unreads } from "./App.jsx";
import { verifyMessage } from "./core/useMessageSigning.js";
import { isEncryptedServer } from "./core/e2ee.js";
import { isMessagePing } from "./core/messagePings.js";
import { isDmsServer, replyKey, getReply, setReply } from "./state.js";
import { avatarUrl } from "./core/avatars.js";
import { createUnreadTracking } from "./core/UseUnreadTracking.jsx";
import { fetchCosmeticsForUsers } from "./core/cosmetics.js";

import {
  pendingMessages,
  resolvePendingIn,
  dismissPending,
  retryPending,
} from "./core/pendingQueue.js";

const [fakeMessages, setFakeMessages] = createSignal([]);
let fakeId = 0;

export function addFakeMessage(data) {
  const now = Math.floor(Date.now() / 1000);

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

const sameAlias = (a, b) =>
  (a?.name ?? "") === (b?.name ?? "") &&
  (a?.avatar ?? "") === (b?.avatar ?? "") &&
  (a?.usercolor ?? "") === (b?.usercolor ?? "");

function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function formatDateDivider(ms, nowMs) {
  if (!Number.isFinite(ms)) return "";
  const day = startOfDay(ms);
  const today = startOfDay(nowMs);
  const yesterdayDate = new Date(today);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  if (day === today) return "Today";
  if (day === yesterdayDate.getTime()) return "Yesterday";
  return new Date(ms).toLocaleDateString([], {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function clearFakeMessages() {
  setFakeMessages([]);
}

let activeLookup = () => undefined;
export function getMessageById(id) {
  return activeLookup(id);
}

export function createMessageLookup(messages) {
  return createMemo(() => {
    const map = new Map();
    for (const m of messages()) map.set(m.id, m);
    return map;
  });
}

const TEN_MINUTES_MS = 10 * 60 * 1000;
const LONG_PAUSE_MS = 6 * 60 * 60 * 1000;
const SCROLL_NEAR_TOP = 100;
const SCROLL_NEAR_BOTTOM = 80;
const SCROLL_LOAD_NEWER_PX = 400;
const SECTION_SIZE = 15;
const ESTIMATED_MSG_HEIGHT = 72;

export function VirtualMessageList(props) {
  let rootEl;
  let scrollEl;
  let innerEl;
  let topSpacerEl;
  let bottomSpacerEl;
  let resizeObserver;
  let spacerObserver;
  let resizeRaf = null;
  let shiftWindowRaf = null;
  let scrollToMessageTimeout;
  let hideTimer;
  let windowStart = 0;

  function getMaxSections() {
    if (!scrollEl) return 6;
    const viewportHeight = scrollEl.clientHeight;
    const sectionsForViewport = Math.ceil(viewportHeight / (SECTION_SIZE * ESTIMATED_MSG_HEIGHT));
    return Math.max(6, sectionsForViewport * 3);
  }

  // Only messages from an encrypted server are checked for made-up e2ee, sealed and signed fields.
  const encrypted = () => isEncryptedServer(props.serverSrc);
  const isActive = () => (props.active ? props.active() : true);
  const replyTarget = () => replyKey(props.serverSrc, props.channel, props.threadId);
  const replying = () => getReply(replyTarget());

  const [fetchedReplies, setFetchedReplies] = createSignal(new Map());
  const pendingReplyFetches = new Set();
  const getCachedReply = (id) => fetchedReplies().get(id);

  function requestReplyMessage(channel, id) {
    if (!id || pendingReplyFetches.has(id) || fetchedReplies().has(id)) return;
    pendingReplyFetches.add(id);
    props.conn.send({ cmd: "message_get", channel, id });
  }

  const unreadTracking = createUnreadTracking();

  const [scrollLocked, setScrollLocked] = createSignal(true);
  const [sectionList, setSectionList] = createSignal([]);
  const [showNewIndicator, setShowNewIndicator] = createSignal(false);
  const [hoveredMessage, setHoveredMessage] = createSignal(null);
  const [hoverRect, setHoverRect] = createSignal(null);
  const [showScrollButton, setShowScrollButton] = createSignal(false);
  const [unreadCount, setUnreadCount] = createSignal(0);
  const [mentionCount, setMentionCount] = createSignal(0);
  const [pendingJumpId, setPendingJumpId] = createSignal(null);
  const [pendingReadSnapshot, setPendingReadSnapshot] = createSignal(null);
  const [unreadDividerId, setUnreadDividerId] = createSignal(null);

  // Re-evaluate "Today"/"Yesterday" labels when the local day rolls over while
  // the channel is open, not only when a new message comes in.
  const [dayTick, setDayTick] = createSignal(Date.now());
  let dayTimer;
  function scheduleDayTick() {
    const now = Date.now();
    const next = new Date(now);
    next.setHours(24, 0, 1, 0);
    dayTimer = setTimeout(() => {
      setDayTick(Date.now());
      scheduleDayTick();
    }, Math.max(1000, next.getTime() - now));
  }
  scheduleDayTick();
  onCleanup(() => clearTimeout(dayTimer));

  function attachResizeObserver(el) {
    resizeObserver?.disconnect();
    resizeObserver = new ResizeObserver(() => {
      if (resizeRaf != null) return;
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = null;
        if (scrollLocked()) scrollToBottom(false);
      });
    });
    if (el) resizeObserver.observe(el);
    if (innerEl) resizeObserver.observe(innerEl);

    spacerObserver?.disconnect();
    if (el) {
      spacerObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            if (entry.target === topSpacerEl && windowStart === 0 && hasOlderMessages()) {
              loadOlder();
            } else if (
              entry.target === bottomSpacerEl &&
              windowAtEnd() &&
              hasNewerMessages()
            ) {
              loadNewer();
            }
          }
        },
        { root: el, rootMargin: "100px 0px" },
      );
      if (topSpacerEl) spacerObserver.observe(topSpacerEl);
      if (bottomSpacerEl) spacerObserver.observe(bottomSpacerEl);
    }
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

  onCleanup(() => {
    resizeObserver?.disconnect();
    spacerObserver?.disconnect();
    if (resizeRaf != null) cancelAnimationFrame(resizeRaf);
  });
  onCleanup(() => {
    if (shiftWindowRaf) cancelAnimationFrame(shiftWindowRaf);
  });

  function scrollToMessage(messageId, behavior = "smooth") {
    const el = scrollEl?.querySelector(`[data-id="${messageId}"]`);
    if (!el) return false;

    const container = scrollEl;
    const elRect = el.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const isInView = elRect.top >= containerRect.top && elRect.bottom <= containerRect.bottom;

    if (!isInView) {
      el.scrollIntoView({
        block: "center",
        behavior,
      });
    }

    if (scrollToMessageTimeout) clearTimeout(scrollToMessageTimeout);

    requestAnimationFrame(() => {
      const freshEl = scrollEl?.querySelector(`[data-id="${messageId}"]`);
      if (freshEl) {
        freshEl.classList.remove("message-highlight");
        void freshEl.offsetWidth;
        freshEl.classList.add("message-highlight");

        scrollToMessageTimeout = setTimeout(() => {
          freshEl?.classList.remove("message-highlight");
        }, 2000);
      }
    });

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
    loadingInitial,
    hasOlderMessages,
    hasNewerMessages,
    lastUpdate,
    loadOlder,
    loadNewer,
    jumpToMessage,
    removeMessage,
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
  const getLocalMessageById = (id) => messageMap().get(id);
  createEffect(() => {
    if (isActive()) activeLookup = getLocalMessageById;
  });

  const prevById = createMemo(() => {
    const map = new Map();
    const msgs = messages();
    for (let i = 1; i < msgs.length; i++) map.set(msgs[i].id, msgs[i - 1]);
    return map;
  });

  const visiblePending = createMemo(() =>
    pendingMessages.filter(
      (m) =>
        m.serverSrc === props.serverSrc &&
        m.channel === props.channel &&
        (m.threadId ?? null) === (props.threadId ?? null),
    ),
  );

  // The echo can turn up while this list is unmounted (settings open, another tab), and
  // then its lastUpdate is gone. Settle pending against whatever the list shows instead.
  createEffect(() => {
    resolvePendingIn(messages(), props.channel, props.serverSrc, props.threadId);
  });

  const getAllMessages = () => messages();

  function jumpTo(id) {
    if (scrollToMessage(id)) return;
    if (messages().some((m) => String(m.id) === String(id))) {
      setScrollLocked(false);
      rebuildSectionsFromMessages(false, id);
      setPendingJumpId(id);
    } else {
      jumpToMessage(id);
    }
  }

  props.onReady?.({
    scrollToMessage,
    scrollToBottom,
    jumpToMessage: jumpTo,
    getAllMessages,
    messages,
  });

  createEffect(() => {
    const update = lastUpdate();
    if (!update) return;

    const channel = props.channel;
    if (!channel) return;

    if (
      (update.type === "append" || update.type === "behind") &&
      !(scrollLocked() && isActive())
    ) {
      unreadTracking.addUnread(channel);
    }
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
    if (!snap?.channel) return;

    messages();

    requestAnimationFrame(() => {
      recomputeUnreadDivider(snap.channel);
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
        replying() ||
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
  }

  function createSection(messages) {
    const [sectionMessages, setSectionMessages] = createSignal(messages);

    return {
      id: messages[0]?.id,
      messages: sectionMessages,
      setMessages: setSectionMessages,
    };
  }

  function getAnchor() {
    if (!scrollEl) return null;
    const box = scrollEl.getBoundingClientRect();
    const items = scrollEl.querySelectorAll('[data-context="message"]');
    let first = null;
    let lastId = null;
    for (const el of items) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom <= box.top) continue;
      if (rect.top >= box.bottom) break;
      const id = el.getAttribute("data-id");
      if (!first) first = { id, offset: rect.top - box.top };
      lastId = id;
    }
    return first ? { ...first, lastId } : null;
  }

  function restoreAnchor(anchor) {
    if (!anchor || !scrollEl) return;
    const el = scrollEl.querySelector(
      `[data-context="message"][data-id="${anchor.id}"]`,
    );
    if (!el) return;
    const top = scrollEl.getBoundingClientRect().top;
    scrollEl.scrollTop += el.getBoundingClientRect().top - top - anchor.offset;
  }

  function windowAtEnd() {
    const list = sectionList();
    const msgs = messages();
    if (!list.length || !msgs.length) return true;
    const lastSection = list[list.length - 1].messages();
    return lastSection[lastSection.length - 1]?.id === msgs[msgs.length - 1].id;
  }

  function renderedCount() {
    let n = 0;
    for (const section of sectionList()) n += section.messages().length;
    return n;
  }

  function computeAlignedStart(centerId) {
    const msgs = messages();
    const maxSections = getMaxSections();
    const totalCap = SECTION_SIZE * maxSections;
    if (msgs.length <= totalCap) return 0;

    const maxStart =
      Math.ceil((msgs.length - totalCap) / SECTION_SIZE) * SECTION_SIZE;
    if (scrollLocked()) return maxStart;

    if (!centerId) return windowStart;

    const centerIdx = msgs.findIndex((m) => String(m.id) === String(centerId));
    if (centerIdx === -1) {
      return windowStart;
    }

    const raw =
      Math.floor((centerIdx - totalCap / 2) / SECTION_SIZE) * SECTION_SIZE;
    return Math.min(Math.max(0, raw), maxStart);
  }

  function sameMessageList(a, b) {
    return a.length === b.length && a.every((m, i) => m === b[i]);
  }

  function rebuildSectionsFromMessages(
    forceFresh = false,
    centerId = getAnchor()?.id,
  ) {
    const msgs = messages();
    const alignedStart = computeAlignedStart(centerId);
    windowStart = alignedStart;

    const windowed = msgs.slice(alignedStart);
    const maxSections = getMaxSections();
    const chunks = [];
    for (
      let i = 0;
      i < windowed.length && chunks.length < maxSections;
      i += SECTION_SIZE
    ) {
      chunks.push(windowed.slice(i, i + SECTION_SIZE));
    }

    const previous = forceFresh ? [] : sectionList();
    const used = new Set();
    const result = new Array(chunks.length);

    // A chunk that moved position but still holds the same messages (a page of
    // older messages was prepended) keeps its section, so its messages are not
    // thrown away and rebuilt.
    const byKey = new Map();
    for (const section of previous) {
      const list = section.messages();
      if (list.length) byKey.set(`${list[0].id}:${list.length}`, section);
    }

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const match = byKey.get(`${chunk[0]?.id}:${chunk.length}`);
      if (match && !used.has(match) && sameMessageList(match.messages(), chunk)) {
        used.add(match);
        result[i] = match;
      }
    }

    let spare = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (result[i]) continue;
      const chunk = chunks[i];
      while (spare < previous.length && used.has(previous[spare])) spare++;
      const oldSection = previous[spare];

      if (oldSection) {
        used.add(oldSection);
        oldSection.id = chunk[0]?.id;
        oldSection.setMessages(chunk);
        result[i] = oldSection;
      } else {
        result[i] = createSection(chunk);
      }
    }

    setSectionList(result);
  }

  function scheduleWindowShift() {
    if (shiftWindowRaf) return;
    shiftWindowRaf = requestAnimationFrame(() => {
      shiftWindowRaf = null;

      const msgs = messages();
      const maxSections = getMaxSections();
      if (msgs.length <= SECTION_SIZE * maxSections) return;

      const anchor = getAnchor();
      if (!anchor) return;

      const firstIdx = msgs.findIndex((m) => String(m.id) === String(anchor.id));
      const lastIdx = msgs.findIndex((m) => String(m.id) === String(anchor.lastId));
      if (firstIdx === -1 || lastIdx === -1) return;

      const windowEnd = windowStart + renderedCount() - 1;
      const needsUp = windowStart > 0 && firstIdx - windowStart < SECTION_SIZE;
      const needsDown = !windowAtEnd() && windowEnd - lastIdx < SECTION_SIZE;
      if (!needsUp && !needsDown) return;

      const centerId = msgs[Math.floor((firstIdx + lastIdx) / 2)]?.id;
      const nextStart = computeAlignedStart(centerId);
      if (nextStart === windowStart) return;

      rebuildSectionsFromMessages(false, centerId);
      restoreAnchor(anchor);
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
      const maxSections = getMaxSections();

      if (next.length > maxSections) {
        windowStart += SECTION_SIZE;
        return next.slice(next.length - maxSections);
      }
      return next;
    });
  }

  const smoothMessageActions = createMemo(
    () => !!state.settings.smoothMessageActions,
  );

  function scrollToBottom(instant = false) {
    scrollEl.scrollTo({
      top: scrollEl.scrollHeight,
      behavior: "instant",
    });
  }

  function isMissedPing(message) {
    if (!message) return false;
    if (isDmsServer(props.serverSrc)) return true;
    const me = props.conn?.me?.();
    return isMessagePing(message, me, props.conn?.roles?.());
  }

  function countMissed(message) {
    setUnreadCount((c) => c + 1);
    if (isMissedPing(message)) setMentionCount((c) => c + 1);
  }

  function onScroll() {
    if (!scrollEl) return;

    const atWindowEnd = windowAtEnd();
    const nearBottom =
      isNearBottom() && atWindowEnd && !hasNewerMessages();
    setScrollLocked(nearBottom);
    setShowScrollButton(!nearBottom);

    if (nearBottom) {
      setUnreadCount(0);
      setMentionCount(0);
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
    } else {
      scheduleWindowShift();
    }

    if (windowStart === 0 && scrollEl.scrollTop < SCROLL_NEAR_TOP) loadOlder();

    if (atWindowEnd && hasNewerMessages()) {
      const remaining =
        scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
      if (remaining < SCROLL_LOAD_NEWER_PX) loadNewer();
    }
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
      const m = getLocalMessageById(messageId);

      if (m && !m.ephemeral && !m.__fake && !m.deleted) {
        setReply(replyTarget(), {
          id: m.id,
          user: m.user,
          content: m.content,
        });

        const pane = scrollEl?.closest?.(".ws-content");
        (pane ?? document)
          .querySelector(".message_composer_input")
          ?.focus?.();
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
    on(fakeMessages, (msgs, prev) => {
      if (msgs.length <= (prev?.length ?? 0)) return;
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

  createEffect(() => {
    const id = pendingJumpId();
    if (!id) return;

    let attempts = 0;
    const maxAttempts = 200;

    const tryScroll = () => {
      const el = scrollEl?.querySelector(`[data-id="${id}"]`);

      if (!el) {
        if (attempts < maxAttempts) {
          attempts++;
          setTimeout(tryScroll, 16);
        }
        return;
      }
      scrollToMessage(id, "auto");
      setPendingJumpId(null);
    };

    queueMicrotask(tryScroll);
  });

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
        const combinedUsernames = Array.from(
          new Set([...chatUsernames, ...memberUsernames]),
        );
        if (combinedUsernames.length > 0) {
          fetchCosmeticsForUsers(combinedUsernames);
        }

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            scrollToBottom(false);
            stickToBottomThroughMediaLoad();

            if (windowAtEnd() && hasNewerMessages()) {
              loadNewer();
            } else if (windowAtEnd()) {
              loadNewer();
            }
          });
        });
        return;
      }

      if (update.type === "behind") {
        setShowScrollButton(true);
        countMissed(update.message);
        return;
      }

      if (update.type === "append") {
        setUnreadDividerId(null);

        if (scrollLocked()) {
          appendMessageToSections(update.message);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              scrollToBottom(false);
              stickToBottomThroughMediaLoad();
            });
          });
        } else {
          const anchor = getAnchor();
          rebuildSectionsFromMessages(false, anchor?.id);
          restoreAnchor(anchor);
          setShowScrollButton(true);
          countMissed(update.message);
        }
        return;
      }

      if (update.type === "newer") {
        const anchor = getAnchor();
        rebuildSectionsFromMessages(false, anchor?.id);
        restoreAnchor(anchor);
        requestAnimationFrame(() => {
          if (!scrollEl || !hasNewerMessages()) return;
          const remaining =
            scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
          if (remaining < SCROLL_LOAD_NEWER_PX) loadNewer();
        });
        return;
      }

      if (update.type === "jump") {
        setScrollLocked(false);
        rebuildSectionsFromMessages(false, update.targetId);
        setPendingJumpId(update.targetId);
        return;
      }

      if (update.type === "prepend" || update.type === "older") {
        const anchor = getAnchor();
        rebuildSectionsFromMessages(false, anchor?.id);
        restoreAnchor(anchor);
        return;
      }

      rebuildSectionsFromMessages(false);

      if (update.type === "reset") {
        requestAnimationFrame(() => scrollToBottom(true));
      }
    }),
  );

  const renderOverlay = state.settings.profileOverlays;

  function recomputeUnreadDivider(channel) {
    const snap = pendingReadSnapshot();

    const hasLocalRead = snap?.channel === channel && snap.id;

    if (hasLocalRead) {
      const msgs = messages();
      const unreadMessage = msgs.find(
        (msg) => toMs(msg.timestamp) > snap.timestamp,
      );
      setUnreadDividerId(unreadMessage?.id ?? null);
      setPendingReadSnapshot(null);
      return;
    }

    const serverCount = snap?.channel === channel ? snap.serverCount : 0;

    if (!serverCount || serverCount <= 0) {
      setUnreadDividerId(null);
      setPendingReadSnapshot(null);
      return;
    }

    const msgs = messages();
    const dividerIdx = Math.max(0, msgs.length - serverCount);
    const dividerId = msgs[dividerIdx]?.id ?? null;
    setUnreadDividerId(dividerId);
    setPendingReadSnapshot(null);
  }

  return (
    <>
      <div className="realchannelcontent" ref={rootEl}>
        <Show when={loadingInitial()}>
          <div class="chatloading"><div class="loader_spinner"></div></div>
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
              <span class="badge">
                {mentionCount() > 0 ? mentionCount() : unreadCount()}
              </span>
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
          <Show when={hasOlderMessages() && messages().length}>
            <div
              ref={(el) => {
                topSpacerEl = el;
                spacerObserver?.observe(el);
              }}
              class="vml-load-spacer vml-load-spacer--top"
              style={{
                height: "80px",
                "flex-shrink": 0,
                display: "flex",
                "align-items": "center",
                "justify-content": "center",
              }}
            >
              <div class="loader_spinner"></div>
            </div>
          </Show>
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
                          getLocalMessageById(replyId) ??
                          getCachedReply(replyId);

                        if (fullMessage) {
                          return {
                            ...m.reply_to,
                            ...fullMessage,
                            preview:
                              fullMessage.content ?? m.reply_to.preview ?? "",
                          };
                        }

                        requestReplyMessage(props.channel, replyId);

                        return m.reply_to;
                      });

                      const isUnreadDivider = () =>
                        message.id === unreadDividerId();

                      const dateLabel = createMemo(() => {
                        dayTick();
                        const prev = prevById().get(message.id);
                        if (prev) {
                          const prevTime = toMs(prev.timestamp);
                          if (
                            Number.isFinite(prevTime) &&
                            startOfDay(prevTime) === startOfDay(timestamp)
                          )
                            return "";
                        }
                        return formatDateDivider(timestamp, dayTick());
                      });

                      const pauseGap = createMemo(() => {
                        if (dateLabel()) return false;
                        const prev = prevById().get(message.id);
                        if (!prev) return false;
                        const prevTime = toMs(prev.timestamp);
                        if (!Number.isFinite(prevTime)) return false;
                        return timestamp - prevTime > LONG_PAUSE_MS;
                      });

                      const grouped = createMemo(() => {
                        const prev = prevById().get(message.id);
                        if (!prev) return false;
                        if (prev.user !== message.user) return false;
                        if (!sameAlias(prev.alias, message.alias)) return false;
                        if (isUnreadDivider()) return false;
                        if (dateLabel()) return false;
                        if (pauseGap()) return false;
                        return (
                          timestamp - toMs(prev.timestamp) <= TEN_MINUTES_MS
                        );
                      });

                      return (
                        <>
                          <Show when={dateLabel()}>
                            <div class="vml-date-divider">
                              <div class="vml-date-line" />
                              <span class="vml-date-label">
                                {dateLabel()}
                              </span>
                              <div class="vml-date-line" />
                            </div>
                          </Show>
                          <Show when={isUnreadDivider()}>
                            <div class="vml-unread-divider">
                              <div class="vml-unread-line" />
                              <span class="vml-unread-label">New</span>
                            </div>
                          </Show>
                          <Show when={pauseGap()}>
                            <div class="vml-pause-gap" />
                          </Show>
                          <div
                            attr:data-index={index()}
                            attr:data-id={msg()?.id}
                            data-context="message"
                            classList={{
                              "vml-item": true,
                              "is-grouped": grouped(),
                              "is-reply-target":
                                replying()?.id === msg()?.id,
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
                              avatar={avatarUrl(msg()?.user, {
                                pfp: msg()?.avatar,
                                serverSrc: props.serverSrc,
                              })}
                              timeRaw={timestamp}
                              time={
                                msg()?.time ??
                                formatTime(timestamp, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              }
                              content={msg()?.content}
                              sealed={encrypted() ? msg()?.sealed : undefined}
                              e2ee={encrypted() ? msg()?.e2ee : undefined}
                              id={msg().id}
                              renderOverlay={renderOverlay}
                              reactions={msg().reactions}
                              conn={props.conn}
                              channel={props.channel}
                              serverSrc={props.serverSrc}
                              threadId={props.threadId}
                              webhook={msg().webhook}
                              alias={msg().alias}
                              attachments={msg()?.attachments}
                              embeds={msg().embeds}
                              pings={msg()?.pings}
                              grouped={
                                grouped() && !replyMessage() && !interaction
                              }
                              interaction={interaction}
                              reply={replyMessage()}
                              fake={msg().__fake}
                              ephemeral={msg().ephemeral}
                              deleted={msg()?.deleted}
                              edited={msg()?.edited}
                              edited_at={msg()?.edited_at}
                              edited_by={msg()?.edited_by}
                              original={msg()?.original}
                              editing={state.editing?.id === msg()?.id}
                              signed={
                                msg().__fake
                                  ? "unsigned"
                                  : (encrypted() ? msg().signed : undefined) ?? verifyMessage(msg(), props.serverSrc, props.channel, props.threadId)
                              }
                              onDismiss={() => {
                                const id = msg().id;
                                removeMessage(id);
                                setFakeMessages((ms) =>
                                  ms.filter((m) => m.id !== id),
                                );
                                for (const section of sectionList()) {
                                  section.setMessages((ms) =>
                                    ms.filter((m) => m.id !== id),
                                  );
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
                const dateLabel = createMemo(() => {
                  dayTick();
                  const list = visiblePending();
                  const i = index();
                  const all = messages();
                  const prev = i > 0 ? list[i - 1] : all[all.length - 1];
                  const time = toMs(item.timestamp);
                  if (prev) {
                    const prevTime = toMs(prev.timestamp);
                    if (
                      Number.isFinite(prevTime) &&
                      startOfDay(prevTime) === startOfDay(time)
                    )
                      return "";
                  }
                  return formatDateDivider(time, dayTick());
                });

                const pauseGap = createMemo(() => {
                  if (dateLabel()) return false;
                  const list = visiblePending();
                  const i = index();
                  const all = messages();
                  const prev = i > 0 ? list[i - 1] : all[all.length - 1];
                  if (!prev) return false;
                  const prevTime = toMs(prev.timestamp);
                  if (!Number.isFinite(prevTime)) return false;
                  return toMs(item.timestamp) - prevTime > LONG_PAUSE_MS;
                });

                const grouped = createMemo(() => {
                  const list = visiblePending();
                  const i = index();
                  const all = messages();
                  const prev = i > 0 ? list[i - 1] : all[all.length - 1];
                  if (!prev) return false;
                  if (prev.user !== item.user) return false;
                  if (!sameAlias(prev.alias, item.alias)) return false;
                  if (dateLabel()) return false;
                  if (pauseGap()) return false;
                  return (
                    toMs(item.timestamp) - toMs(prev.timestamp) <=
                    TEN_MINUTES_MS
                  );
                });

                return (
                  <>
                    <Show when={dateLabel()}>
                      <div class="vml-date-divider">
                        <div class="vml-date-line" />
                        <span class="vml-date-label">{dateLabel()}</span>
                        <div class="vml-date-line" />
                      </div>
                    </Show>
                    <Show when={pauseGap()}>
                      <div class="vml-pause-gap" />
                    </Show>
                    <div
                      class="vml-item vml-pending"
                      classList={{
                        "is-grouped": grouped(),
                        "is-failed": item.status === "failed",
                      }}
                    >
                      <Message
                        username={item.user}
                        avatar={avatarUrl(item.user, {
                          serverSrc: props.serverSrc,
                        })}
                        timeRaw={toMs(item.timestamp)}
                        time={formatTime(toMs(item.timestamp), {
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
                          <span>{item.error ?? "Failed to send"}</span>
                          <button onClick={() => retryPending(item.id)}>
                            Retry
                          </button>
                          <button onClick={() => dismissPending(item.id)}>
                            Dismiss
                          </button>
                        </div>
                      </Show>
                    </div>
                  </>
                );
              }}
            </For>
          </div>
          <Show when={hasNewerMessages() && messages().length}>
            <div
              ref={(el) => {
                bottomSpacerEl = el;
                spacerObserver?.observe(el);
              }}
              class="vml-load-spacer vml-load-spacer--bottom"
              style={{
                height: "80px",
                "flex-shrink": 0,
                display: "flex",
                "align-items": "center",
                "justify-content": "center",
              }}
            >
              <div class="loader_spinner"></div>
            </div>
          </Show>
        </div>
        <Show when={hoveredMessage() && hoverRect()}>
          <div
            class="message-actions"
            classList={{
              rough: !smoothMessageActions(),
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
              messageId={hoveredMessage().id}
              content={hoveredMessage().content}
              channel={props.channel}
              canEdit={hoveredMessage().user === props.conn.me()?.username}
              canDelete={hoveredMessage().user === props.conn.me()?.username}
              onReply={() => {
                scrollToMessage(hoveredMessage().id);
                setReply(replyTarget(), {
                  id: hoveredMessage().id,
                  user: hoveredMessage().user,
                  content: hoveredMessage().content,
                });
              }}
              onEdit={() => {
                scrollToMessage(hoveredMessage().id);
                setState("editing", {
                  id: hoveredMessage().id,
                  user: hoveredMessage().user,
                  content: hoveredMessage().content,
                });
              }}
              onDelete={() =>
                props.conn.send({
                  cmd: "message_delete",
                  id: hoveredMessage().id,
                  channel: props.channel,
                  ...(props.threadId && { thread_id: props.threadId }),
                })
              }
              quickReactions={state.settings.quickReactions}
              onReact={() => {
                const messageId = hoveredMessage().id;

                setEmojiPicker({
                  open: true,
                  owner: props.groupId ?? null,
                  onSelect: (emoji) => {
                    props.conn.send({
                      cmd: "reaction_new",
                      channel: props.channel,
                      ...(props.threadId && { thread_id: props.threadId }),
                      id: messageId,
                      emoji,
                    });
                  },
                });
              }}
              onQuickReact={(emoji, messageId, channel) => {
                props.conn.send({
                  cmd: "reaction_new",
                  channel: channel ?? props.channel,
                  ...(props.threadId && { thread_id: props.threadId }),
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
