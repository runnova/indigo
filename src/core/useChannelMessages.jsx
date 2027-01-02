import { createSignal, createEffect, on, onCleanup, batch } from "solid-js";
import { state, tempState } from "../App";
import { playPingSound } from "./pingSound.js";
import { isMessagePing } from "./messagePings.js";
import { notifyForMessage } from "./osNotifications.js";
import { isDmsServer } from "../state.js";
import { verifyMessage, signingUrlsFor, serverSignsMessages } from "./useMessageSigning.js";
import { executeHook } from "./addons/AddonsSystem.jsx";
import { isEncryptedServer, isSealedMessage, openIncoming, dmUnlockedAt } from "./e2ee.js";
import {
  applyReactionToMessage,
  isReactionEvent,
  parseReactionEvent,
} from "./reactionEvents.js";
import { applyMessageEdit } from "./messageEdits.js";
import {
  cacheKey,
  getCached,
  getCachedAsync,
  setCached,
  invalidate,
  PAGE_SIZE,
  sortMessages,
} from "../components/channelCache.js";

const LOAD_OLDER_COOLDOWN_MS = 500;
const LOAD_NEWER_COOLDOWN_MS = 500;
const LOAD_REQUEST_TIMEOUT_MS = 10000;
const SIGNATURE_TIMEOUT_MS = 5000;
const SIGNATURE_RETRIES_MS = [5000, 20000, 60000];

const MAX_MESSAGES = 200;
const TRIM_TO = 150;

function normalizeMessage(m) {
  return {
    ...m,
    id: m.id ?? `system-${m.timestamp}-${m.user}`,
  };
}

function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

// The same message can come back in two pages. Keep the object that is already
// on screen when nothing about it changed, so <For> does not rebuild its DOM.
function sameMessage(a, b) {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => sameValue(a[key], b[key]));
}

function reuseExistingMessages(list, prev) {
  if (!prev.length) return list;
  const byId = new Map(prev.map((m) => [m.id, m]));
  return list.map((m) => {
    const existing = byId.get(m.id);
    return existing && sameMessage(existing, m) ? existing : m;
  });
}

function getMessageList(event) {
  if (Array.isArray(event.val)) return event.val;
  if (Array.isArray(event.messages)) return event.messages;
  if (Array.isArray(event.results)) return event.results;
  if (event.val && Array.isArray(event.val.messages)) return event.val.messages;
  return [];
}

function getThreadList(event) {
  if (Array.isArray(event.threads)) return event.threads;
  if (Array.isArray(event.val)) return event.val;
  if (event.val && Array.isArray(event.val.threads)) return event.val.threads;
  return [];
}

function readFlag(event, key) {
  if (event?.[key] !== undefined) return event[key];
  return event?.val?.[key];
}

export function createForumThreads({ channel, wsEvent, sendRequest }) {
  const [threads, setThreads] = createSignal([]);
  const [loading, setLoading] = createSignal(false);
  const [hasMore, setHasMore] = createSignal(true);

  function request(payload) {
    sendRequest({ ...payload, channel: channel() });
  }

  function fetchInitial() {
    setLoading(true);
    request({
      cmd: "threads_get",
      limit: 20,
    });
  }

  function handleThreadsGet(event) {
    const list = getThreadList(event);

    setThreads(list);
    const hasMore =
      readFlag(event, "has_more") === true ||
      readFlag(event, "at_end") === false ||
      list.length >= PAGE_SIZE;
    setHasMore(hasMore);
    setLoading(false);
  }

  function handleThreadNew(event) {
    if (!event.thread) return;

    setThreads((prev) => [event.thread, ...prev]);
  }

  function handleEvent(event) {
    if (!event) return;
    if (event.cmd?.startsWith("unreads_")) return;

    if (event.cmd === "threads_get") handleThreadsGet(event);
    if (event.cmd === "thread_new") handleThreadNew(event);
  }

  createEffect(
    on(channel, () => {
      setThreads([]);
      setHasMore(true);
      fetchInitial();
    }),
  );

  createEffect(() => {
    handleEvent(wsEvent());
  });

  return {
    threads,
    loading,
    hasMore,
  };
}

export function createChannelMessages({
  channel,
  wsEvent,
  sendRequest,
  getScrollElement,
  isNearBottom,
  threadId,
  serverSrc = () => state.current.server?.src,
  me = () => tempState?.conn?.me?.()?.username,
}) {
  const [messages, setMessages] = createSignal([]);
  const [loadingOlder, setLoadingOlder] = createSignal(false);
  const [loadingInitial, setLoadingInitial] = createSignal(true);
  const [hasOlderMessages, setHasOlderMessages] = createSignal(true);
  const [hasNewerMessages, setHasNewerMessages] = createSignal(false);
  const [lastUpdate, setLastUpdate] = createSignal(null);

  let loadingOlderLock = false;
  let loadingNewerLock = false;
  let lastLoadTime = 0;
  let lastNewerLoadTime = 0;
  let pendingDirection = null;
  let pendingAnchorId = null;
  let loadedKey = null;

  // A newest page is on its way for the list on screen.
  let awaitingPage = true;
  // The list on screen is cached and may not reach the newest message yet.
  let staleView = false;
  let loadGen = 0;
  let requestSeq = 0;
  // messages_get requests still waiting on a reply, so a reply is only used for
  // the request it answers.
  const messageRequests = new Map();
  // Live messages held back while the newest page is on its way.
  const deferredLive = new Map();

  function trackRequest(kind, payload, timeoutMs = 0) {
    const listener = `indigo-${++requestSeq}`;
    const entry = { listener, kind, gen: loadGen, anchorId: pendingAnchorId };
    if (timeoutMs > 0) {
      entry.timer = setTimeout(() => {
        if (messageRequests.get(listener) !== entry) return;
        finishRequest(listener);
        dropActiveRequest(entry);
      }, timeoutMs);
    }
    messageRequests.set(listener, entry);
    sendRequest({
      ...payload,
      channel: channel(),
      ...(threadId?.() && { thread_id: threadId() }),
      listener,
    });
    return entry;
  }

  function finishRequest(listener) {
    const entry = messageRequests.get(listener);
    if (!entry) return null;
    if (entry.timer) clearTimeout(entry.timer);
    messageRequests.delete(listener);
    return entry;
  }

  function dropRequests(...kinds) {
    for (const [listener, entry] of [...messageRequests]) {
      if (kinds.length && !kinds.includes(entry.kind)) continue;
      if (entry.timer) clearTimeout(entry.timer);
      messageRequests.delete(listener);
    }
  }

  // A request failed or was never answered: let go of what it was waiting for.
  function dropActiveRequest(entry) {
    if (entry.gen !== loadGen) return;
    if (entry.kind === "latest") {
      // Keep the cached page; the next live message asks for the newest page again.
      awaitingPage = false;
      return;
    }
    if (pendingDirection === entry.kind) {
      clearPendingLoad();
      if (entry.kind === "jump") awaitingPage = false;
    }
  }

  function clearPendingLoad() {
    pendingDirection = null;
    pendingAnchorId = null;
    loadingOlderLock = false;
    loadingNewerLock = false;
    setLoadingOlder(false);
    dropRequests("older", "newer", "jump");
  }

  onCleanup(() => {
    dropRequests();
  });

  function oldestId() {
    const msgs = messages();
    return msgs.length ? msgs[0].id : null;
  }

  function fetchInitial() {
    setLoadingInitial(true);
    awaitingPage = true;
    trackRequest("latest", { cmd: "messages_get", limit: PAGE_SIZE });
  }

  // Shows the cached page at once, then asks for the newest messages to replace it.
  function refreshLatest() {
    staleView = true;
    awaitingPage = true;
    trackRequest(
      "latest",
      { cmd: "messages_get", limit: PAGE_SIZE },
      LOAD_REQUEST_TIMEOUT_MS,
    );
  }

  const currentKey = () =>
    threadId?.() || isEncryptedServer(serverSrc())
      ? null
      : cacheKey(serverSrc(), channel());

  let lastLoadSig = null;

  function startLoad() {
    loadGen++;
    dropRequests();
    deferredLive.clear();
    staleView = false;
    awaitingPage = true;
    lastLoadTime = 0;
    lastNewerLoadTime = 0;
    setHasNewerMessages(false);
  }

  function applyCachedHit(hit) {
    batch(() => {
      setMessages(hit.messages);
      setHasOlderMessages(hit.hasOlder);
      setHasNewerMessages(false);
      setLoadingOlder(false);
      setLoadingInitial(false);
      setLastUpdate({ type: "initial" });
    });
  }

  function loadChannel() {
    const sig = `${serverSrc()}|${channel()}|${threadId?.() ?? ""}`;
    if (sig === lastLoadSig) return;
    lastLoadSig = sig;
    const gen = loadGen + 1;
    clearPendingLoad();
    startLoad();

    const key = currentKey();
    loadedKey = key;

    const hit = getCached(key);
    if (hit) {
      applyCachedHit(hit);
      refreshLatest();
      return;
    }

    batch(() => {
      setMessages([]);
      setHasOlderMessages(true);
      setHasNewerMessages(false);
      setLastUpdate(null);
    });

    if (!key) {
      fetchInitial();
      return;
    }

    setLoadingInitial(true);
    getCachedAsync(key)
      .catch(() => null)
      .then((stored) => {
        if (lastLoadSig !== sig || loadGen !== gen) return;

        if (!stored) {
          fetchInitial();
          return;
        }

        applyCachedHit(stored);
        refreshLatest();
      });
  }

  function reload() {
    loadedKey = currentKey();
    clearPendingLoad();
    startLoad();

    batch(() => {
      setMessages([]);
      setHasOlderMessages(true);
      setHasNewerMessages(false);
      setLoadingOlder(false);
      setLastUpdate(null);
    });

    fetchInitial();
  }

  function loadOlder() {
    const now = Date.now();

    if (now - lastLoadTime < LOAD_OLDER_COOLDOWN_MS) return;
    if (awaitingPage) return;
    if (loadingOlderLock || loadingNewerLock || pendingDirection || loadingOlder() || !hasOlderMessages()) return;

    const anchor = oldestId();
    if (!anchor) return;

    lastLoadTime = now;
    loadingOlderLock = true;
    pendingDirection = "older";
    pendingAnchorId = anchor;
    setLoadingOlder(true);

    trackRequest(
      "older",
      {
        cmd: "messages_get",
        start: String(anchor),
        limit: PAGE_SIZE,
      },
      LOAD_REQUEST_TIMEOUT_MS,
    );
  }

  function newestId() {
    const msgs = messages();
    return msgs.length ? msgs[msgs.length - 1].id : null;
  }

  function loadNewer() {
    const now = Date.now();

    if (now - lastNewerLoadTime < LOAD_NEWER_COOLDOWN_MS) return;
    if (loadingNewerLock || loadingOlderLock || pendingDirection) return;
    if (awaitingPage) return;
    if (!hasNewerMessages()) return;

    const anchor = newestId();
    if (!anchor) return;

    lastNewerLoadTime = now;
    loadingNewerLock = true;
    pendingDirection = "newer";
    pendingAnchorId = anchor;

    trackRequest(
      "newer",
      {
        cmd: "messages_get",
        around: anchor,
        bounds: {
          above: PAGE_SIZE,
          below: 0,
        },
      },
      LOAD_REQUEST_TIMEOUT_MS,
    );
  }

  function jumpToMessage(id) {
    clearPendingLoad();
    dropRequests("latest");
    awaitingPage = true;
    pendingDirection = "jump";
    pendingAnchorId = id;

    trackRequest(
      "jump",
      {
        cmd: "messages_get",
        around: id,
        bounds: { above: 50, below: 50 },
      },
      LOAD_REQUEST_TIMEOUT_MS,
    );
  }

  function captureAnchorPosition(id) {
    const el = getScrollElement?.()?.querySelector(`[data-id="${id}"]`);
    if (!el) return null;

    const container = getScrollElement();
    return {
      id,
      offset:
        el.getBoundingClientRect().top - container.getBoundingClientRect().top,
    };
  }

  function restoreAnchorPosition(anchor) {
    if (!anchor) return;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const container = getScrollElement?.();
        const el = container?.querySelector(`[data-id="${anchor.id}"]`);

        if (!el || !container) return;

        const newOffset =
          el.getBoundingClientRect().top -
          container.getBoundingClientRect().top;

        container.scrollTop += newOffset - anchor.offset;
      });
    });
  }

  function handleLatestPage(event) {
    const list = getMessageList(event);
    let fresh = sortMessages(list);

    // What arrived while the newest page was on its way belongs after it.
    if (deferredLive.size) {
      const map = new Map(fresh.map((m) => [m.id, m]));
      for (const m of deferredLive.values()) {
        if (!map.has(m.id)) map.set(m.id, m);
      }
      fresh = sortMessages([...map.values()]);
      deferredLive.clear();
    }

    // The list is being replaced outright, so nothing pending against it counts.
    clearPendingLoad();
    awaitingPage = false;
    staleView = false;

    fresh = reuseExistingMessages(fresh, messages());

    batch(() => {
      setMessages(fresh);
      const hasOlder =
        readFlag(event, "at_start") === false || list.length >= PAGE_SIZE;
      setHasOlderMessages(hasOlder);
      setHasNewerMessages(false);
      setLoadingInitial(false);
    });

    setLastUpdate({ type: "initial" });
  }

  function handleMessagesResponse(event) {
    if (event.val && Array.isArray(event.val.results)) {
      return;
    }
    if (Array.isArray(event.val)) {
      return;
    }

    let kind;
    let targetId = null;

    if (event.listener != null) {
      const entry = finishRequest(event.listener);
      if (!entry || entry.gen !== loadGen) return;
      kind = entry.kind;
      targetId = entry.anchorId ?? null;
    } else {
      // Servers that don't send the listener back: guess from the last ask.
      kind =
        event.cmd === "messages_around"
          ? (pendingDirection ?? "jump")
          : (pendingDirection ?? "latest");
      targetId = pendingAnchorId;
    }

    if (kind === "latest") return handleLatestPage(event);
    return handleMessagesAround(event, kind, targetId);
  }

  function handleMessagesAround(event, direction, targetId = null) {
    const incoming = sortMessages(getMessageList(event));

    if (!direction) return;

    const anchor = targetId ? captureAnchorPosition(targetId) : null;
    const previousNewestId = newestId();

    pendingDirection = null;
    pendingAnchorId = null;
    loadingOlderLock = false;
    loadingNewerLock = false;
    awaitingPage = false;

    if (direction === "jump") {
      staleView = false;
      deferredLive.clear();
    }

    let reachedLiveEnd = false;

    batch(() => {
      setMessages((prev) => {
        if (direction === "jump") {
          return reuseExistingMessages(incoming, prev);
        }

        const map = new Map(prev.map((m) => [m.id, m]));

        for (const m of incoming) {
          const existing = map.get(m.id);
          map.set(m.id, existing && sameMessage(existing, m) ? existing : m);
        }

        const merged = [...map.values()].sort((a, b) => {
          const ta = Number(a.timestamp);
          const tb = Number(b.timestamp);

          if (ta !== tb) return ta - tb;
          return String(a.id).localeCompare(String(b.id));
        });

        if (direction === "newer") {
          const previousNewestIndex = merged.findIndex(
            (m) => m.id === previousNewestId,
          );
          reachedLiveEnd =
            previousNewestIndex === -1 ||
            previousNewestIndex === merged.length - 1;
        }

        return merged;
      });

      if (direction === "older") {
        const hasOlder =
          readFlag(event, "at_start") === false ||
          incoming.length >= PAGE_SIZE;
        setHasOlderMessages(hasOlder);
        setLoadingOlder(false);
      } else if (direction === "jump") {
        setHasNewerMessages(true);
      } else if (direction === "newer") {
        const hasNewer =
          readFlag(event, "at_end") === false && !reachedLiveEnd;
        setHasNewerMessages(hasNewer);
      }
    });

    restoreAnchorPosition(anchor);

    if (direction === "jump") {
      setLastUpdate({
        type: "jump",
        targetId,
      });
    } else if (direction === "older") {
      setLastUpdate({
        type: "prepend",
      });
    } else if (direction === "newer") {
      setLastUpdate({
        type: "newer",
      });
    }
  }

  function handleMessageNew(event) {
    const incomingMessage = event.message ?? event.val ?? event.data ?? null;

    if (!incomingMessage || incomingMessage.id == null) return;

    const myName = me();
    const myMe = myName
      ? { ...tempState?.conn?.me?.(), username: myName }
      : null;
    const pinged = !!(
      myMe && isMessagePing(incomingMessage, myMe, tempState?.conn?.roles?.())
    );
    if (pinged) playPingSound();

    // The channel is open but the window is in the background.
    const src = serverSrc();
    if (document.hidden && (pinged || isDmsServer(src))) {
      notifyForMessage(incomingMessage, {
        src,
        channel: channel(),
        me: myMe,
        roles: tempState?.conn?.roles?.(),
        channels: tempState?.conn?.channels?.(),
      });
    }

    // The newest page on its way carries this message, in its own place.
    if (awaitingPage) {
      deferredLive.set(incomingMessage.id, incomingMessage);
      return;
    }

    // Cached messages whose newest end hasn't been checked: ask for the newest
    // page again rather than setting this down after an older page.
    if (staleView) {
      deferredLive.set(incomingMessage.id, incomingMessage);
      refreshLatest();
      return;
    }

    // The list doesn't reach the newest message, so a live one doesn't belong in it.
    if (hasNewerMessages()) {
      // Sending brings you back to the present to see it.
      if (myName && incomingMessage.user === myName) {
        reload();
        return;
      }

      setLastUpdate({
        type: "behind",
        id: incomingMessage.id,
        message: incomingMessage,
      });
      return;
    }

    let updateType = "append";

    setMessages((prev) => {
      const existingIndex = prev.findIndex((m) => m.id === incomingMessage.id);

      if (existingIndex !== -1) {
        const next = prev.slice();
        next[existingIndex] = incomingMessage;
        updateType = "update";
        return next;
      }

      let next = [...prev, incomingMessage];

      if (next.length > MAX_MESSAGES && isNearBottom?.()) {
        next = next.slice(-TRIM_TO);
        updateType = "reset";
      }

      return next;
    });

    if (updateType === "reset") {
      setLastUpdate({ type: "reset" });
    } else {
      setLastUpdate({
        type: updateType,
        id: incomingMessage.id,
        message: incomingMessage,
      });
    }

    if (updateType === "append") {
      void executeHook("message:received", {
        message: incomingMessage,
        channel: event.channel ?? state.current?.channel ?? null,
        isSelf: Boolean(myName && incomingMessage.user === myName),
        currentUser: myName ?? null,
      });
    }
  }

  function removeMessage(id) {
    setMessages((prev) => prev.filter((message) => message.id !== id));
  }

  function handleMessageDelete(event) {
    const id = event.id ?? event.val;
    if (id == null) return;

    if (state.settings.messageLogger) {
      setMessages((prev) =>
        prev.map((message) =>
          message.id === id
            ? {
                ...message,
                deleted: true,
              }
            : message,
        ),
      );

      setLastUpdate({
        type: "update",
        id,
      });

      return;
    }

    setMessages((prev) => prev.filter((message) => message.id !== id));

    setLastUpdate({
      type: "delete",
      id,
    });
  }

  function handleMessageEdit(event) {
    const incoming = event.message ?? event.val ?? event.data ?? {};
    const id = event.id ?? incoming.id;
    if (id == null) return;
    const hasContent = typeof incoming.content === "string";

    setMessages((prev) =>
      prev.map((message) => {
        if (message.id !== id) return message;

        return {
          ...applyMessageEdit(message, incoming),
          // new text comes with its own answers, even when that's none
          sealed: hasContent ? incoming.sealed : message.sealed,
          e2ee: hasContent ? incoming.e2ee : message.e2ee,
          signed: hasContent ? incoming.signed : message.signed,
        };
      }),
    );

    setLastUpdate({
      type: "update",
      id,
    });
  }

  function handleReactionEvent(event) {
    const parsed = parseReactionEvent(event);
    if (!parsed) return;

    setMessages((prev) =>
      prev.map((m) => applyReactionToMessage(m, event)),
    );

    setLastUpdate({
      type: "update",
      id: parsed.id,
    });
  }

  function handleEvent(event) {
    if (!event) return;

    if (event.cmd === "unreads_get" || event.cmd === "unreads_update" || event.cmd === "unreads_ack") {
      return;
    }

    if (event.cmd === "error" || event.cmd === "rate_limit") {
      const entry =
        event.listener != null ? finishRequest(event.listener) : null;
      if (entry) dropActiveRequest(entry);
      return;
    }

    if (event.channel !== channel()) return;

    if (event.cmd === "messages_get" || event.cmd === "messages_around") {
      return handleMessagesResponse(event);
    }
    if (event.cmd === "message_new") return handleMessageNew(event);
    if (event.cmd === "message_edit") return handleMessageEdit(event);
    if (isReactionEvent(event.cmd)) return handleReactionEvent(event);
    if (event.cmd === "message_delete") return handleMessageDelete(event);
  }

  createEffect(on(channel, loadChannel));

  createEffect(
    on(
      () => threadId?.(),
      (tid) => {
        if (tid) invalidate(cacheKey(serverSrc(), channel()));
        loadChannel();
      },
      { defer: true },
    ),
  );

  createEffect(() => {
    const msgs = messages();
    const key = currentKey();
    if (loadingInitial()) return;
    if (!key || key !== loadedKey) return;
    setCached(currentKey(), msgs, hasOlderMessages());
  });

  // These say what this client found out, so a server must not be able to send them.
  function withoutClientFields({ signed, sealed, e2ee, ...message }) {
    if (!Array.isArray(message.attachments)) return message;
    return {
      ...message,
      attachments: message.attachments.filter(Boolean).map(({ _file, ...file }) => file),
    };
  }

  async function checkSignature(message, src, where) {
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve("unavailable"), SIGNATURE_TIMEOUT_MS);
    });
    const status = await Promise.race([
      verifyMessage(message, src, where.channel, where.thread).catch(() => "unavailable"),
      timeout,
    ]);
    clearTimeout(timer);
    return status === "unsigned" && !serverSignsMessages(src) ? "not-needed" : status;
  }

  const retryTimers = new Set();
  onCleanup(() => retryTimers.forEach(clearTimeout));

  /** Opens a message again whose signature couldn't be checked, without holding up the others. */
  function retryLater(message, src, where, attempt) {
    const delay = SIGNATURE_RETRIES_MS[attempt];
    if (delay === undefined) return;

    const timer = setTimeout(async () => {
      retryTimers.delete(timer);
      const isHere = () =>
        serverSrc() === src && channel() === where.channel && (threadId?.() || undefined) === where.thread;
      const isSame = (m) => m.id === message.id && m.sealed === message.content && m.signed === "unavailable";

      if (!isHere() || !messages().some(isSame)) return;
      const { content, attachments, sealed, signed, e2ee } = await openOne(message, attempt + 1);
      if (signed === "unavailable" || !isHere() || !messages().some(isSame)) return;

      setMessages((prev) =>
        prev.map((m) => (isSame(m) ? { ...m, content, attachments, sealed, signed, e2ee } : m)),
      );
      setLastUpdate({ type: "update", id: message.id });
    }, delay);
    retryTimers.add(timer);
  }

  async function openOne(received, attempt = 0) {
    const message = withoutClientFields(received);
    if (!isSealedMessage(message)) return message;

    const src = serverSrc();
    const where = { channel: channel(), thread: threadId?.() || undefined };

    // The signature covers the message as it was sent, so check it before opening replaces that.
    const [signed, urls] = await Promise.all([
      checkSignature(message, src, where),
      signingUrlsFor(src),
    ]);
    if (signed === "unavailable") retryLater(message, src, where, attempt);
    const servers = urls.length ? urls : [src];
    return openIncoming(message, { ...where, servers, replyTo: message.reply_to?.id }, signed);
  }

  // Messages shown locked open themselves once DMs are unlocked from the top bar alert.
  const reopened = new Set();
  async function reopenLocked(message, src, where) {
    const source = message.e2ee?.source ?? {};
    const opened = await openOne({
      ...message,
      content: message.sealed,
      attachments: source.attachments ?? [],
      embeds: source.embeds ?? [],
    }).catch((error) => {
      console.error(error);
      return null;
    });
    const isHere = () =>
      serverSrc() === src &&
      channel() === where.channel &&
      (threadId?.() || undefined) === where.thread;
    const isSame = (m) => m.id === message.id && m.sealed === message.sealed && !!m.e2ee?.locked;
    if (!opened || !isHere() || !messages().some(isSame)) return;
    const { content, attachments, sealed, signed, e2ee } = opened;
    setMessages((prev) =>
      prev.map((m) => (isSame(m) ? { ...m, content, attachments, sealed, signed, e2ee } : m)),
    );
    setLastUpdate({ type: "update", id: message.id });
  }

  createEffect(() => {
    const at = dmUnlockedAt();
    if (!at) return;
    const src = serverSrc();
    const where = { channel: channel(), thread: threadId?.() || undefined };
    for (const message of messages()) {
      if (!message.e2ee?.locked || !message.sealed) continue;
      const key = `${at}:${message.id}:${message.sealed}`;
      if (reopened.has(key)) continue;
      reopened.add(key);
      reopenLocked(message, src, where);
    }
  });

  const messageKey = (event) => (event.message ? "message" : event.val ? "val" : "data");

  async function openEvent(event) {
    if (!event || event.channel !== channel() || !isEncryptedServer(serverSrc())) return event;

    if (event.cmd === "messages_get" || event.cmd === "messages_around") {
      const opened = await Promise.all(getMessageList(event).map((message) => openOne(message)));

      if (Array.isArray(event.val)) return { ...event, val: opened };
      if (Array.isArray(event.messages)) return { ...event, messages: opened };
      if (Array.isArray(event.results)) return { ...event, results: opened };
      if (event.val && Array.isArray(event.val.messages)) {
        return { ...event, val: { ...event.val, messages: opened } };
      }

      return event;
    }

    if (event.cmd === "message_new") {
      const key = messageKey(event);
      return event[key] ? { ...event, [key]: await openOne(event[key]) } : event;
    }

    if (event.cmd === "message_edit") {
      const key = messageKey(event);
      const incoming = event[key];
      if (!incoming || typeof incoming !== "object") return event;
      const id = event.id ?? incoming.id;
      const existing = messages().find((message) => message.id === id);
      if (!existing || typeof incoming.content !== "string") {
        // Nothing vouches for files or embeds added to a sealed message without new text.
        return existing?.sealed ? null : { ...event, [key]: withoutClientFields(incoming) };
      }

      // The edit is the whole message as it now is. The server leaves out an empty file list.
      const opened = await openOne({
        ...existing,
        ...incoming,
        // It stays its author's message, in its place: an edit can't move it to someone else.
        id: existing.id,
        user: existing.user,
        author_id: existing.author_id ?? incoming.author_id,
        timestamp: existing.timestamp,
        reply_to: existing.reply_to,
        attachments: incoming.attachments ?? [],
      });
      return {
        ...event,
        [key]: {
          ...withoutClientFields(incoming),
          author_id: opened.author_id,
          content: opened.content,
          attachments: opened.attachments,
          ...(opened.sealed && { embeds: [] }),
          sealed: opened.sealed,
          signed: opened.signed,
          e2ee: opened.e2ee,
        },
      };
    }

    return event;
  }

  let queue = Promise.resolve();

  createEffect(() => {
    const event = wsEvent();
    if (!event) return;
    queue = queue
      .then(() => openEvent(event))
      .then(handleEvent)
      .catch(console.error);
  });

  return {
    messages,
    loadingOlder,
    loadingInitial,
    hasOlderMessages,
    hasNewerMessages,
    lastUpdate,
    loadOlder,
    loadNewer,
    jumpToMessage,
    removeMessage,
    reload,
  };
}
