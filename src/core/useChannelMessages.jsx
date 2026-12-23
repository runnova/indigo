import { createSignal, createEffect, on, onCleanup, batch } from "solid-js";
import { produce } from "solid-js/store";
import { unreads, setUnreads, state, tempState } from "../App";
import { playPingSound } from "./pingSound.js";
import { verifyMessage, signingUrlsFor, serverSignsMessages } from "./useMessageSigning.js";
import { executeHook } from "./addons/AddonsSystem.jsx";
import { isEncryptedServer, isSealedMessage, openIncoming } from "./e2ee.js";
import {
  applyReactionToMessage,
  isReactionEvent,
  parseReactionEvent,
} from "./reactionEvents.js";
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

function handleUnreadEvent(event) {
  if (event.cmd === "unreads_get") {
    setUnreads(event.unreads);
  }

  if (event.cmd === "unreads_update") {
    setUnreads(
      event.channel,
      produce((channel) => {
        if (!channel) return;

        channel.last_read = event.last_read;
        channel.unread_count = 0;
      }),
    );
  }

  if (event.cmd === "unreads_ack") {
    setUnreads(
      event.channel,
      produce((channel) => {
        if (!channel) return;

        channel.last_read = event.message_id;
        channel.unread_count = 0;
      }),
    );
  }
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
  let pendingLoadTimer = null;
  let loadedKey = null;

  function clearPendingLoad() {
    if (pendingLoadTimer) clearTimeout(pendingLoadTimer);
    pendingLoadTimer = null;
    pendingDirection = null;
    pendingAnchorId = null;
    loadingOlderLock = false;
    loadingNewerLock = false;
    setLoadingOlder(false);
  }

  function armPendingLoadTimeout(direction) {
    if (pendingLoadTimer) clearTimeout(pendingLoadTimer);
    pendingLoadTimer = setTimeout(() => {
      if (pendingDirection !== direction) return;
      clearPendingLoad();
    }, LOAD_REQUEST_TIMEOUT_MS);
  }

  onCleanup(() => {
    if (pendingLoadTimer) clearTimeout(pendingLoadTimer);
  });

  function request(payload) {
    sendRequest({
      ...payload,
      channel: channel(),
      ...(threadId?.() && { thread_id: threadId() }),
    });
  }

  function oldestId() {
    const msgs = messages();
    return msgs.length ? msgs[0].id : null;
  }

  function fetchInitial() {
    setLoadingInitial(true);
    request({ cmd: "messages_get", limit: PAGE_SIZE });
  }

  const currentKey = () =>
    threadId?.() || isEncryptedServer(serverSrc())
      ? null
      : cacheKey(serverSrc(), channel());

  let lastLoadSig = null;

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
    clearPendingLoad();
    lastLoadTime = 0;
    lastNewerLoadTime = 0;
    setHasNewerMessages(false);

    const key = currentKey();
    loadedKey = key;

    const hit = getCached(key);
    if (hit) {
      applyCachedHit(hit);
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
        if (lastLoadSig !== sig) return;

        if (!stored) {
          fetchInitial();
          return;
        }

        const live = messages();
        if (live.length) {
          const map = new Map(stored.messages.map((m) => [m.id, m]));
          for (const m of live) map.set(m.id, m);
          applyCachedHit({
            messages: sortMessages([...map.values()]),
            hasOlder: stored.hasOlder,
          });
          return;
        }

        applyCachedHit(stored);
      });
  }

  function reload() {
    loadedKey = currentKey();
    clearPendingLoad();
    lastLoadTime = 0;
    lastNewerLoadTime = 0;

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
    if (loadingOlderLock || loadingNewerLock || pendingDirection || loadingOlder() || !hasOlderMessages()) return;

    const anchor = oldestId();
    if (!anchor) return;

    lastLoadTime = now;
    loadingOlderLock = true;
    pendingDirection = "older";
    pendingAnchorId = anchor;
    setLoadingOlder(true);
    armPendingLoadTimeout("older");

    request({
      cmd: "messages_get",
      start: String(anchor),
      limit: PAGE_SIZE,
    });
  }

  function newestId() {
    const msgs = messages();
    return msgs.length ? msgs[msgs.length - 1].id : null;
  }

  function loadNewer() {
    const now = Date.now();

    if (now - lastNewerLoadTime < LOAD_NEWER_COOLDOWN_MS) return;
    if (loadingNewerLock || loadingOlderLock || pendingDirection) return;
    if (!hasNewerMessages()) return;

    const anchor = newestId();
    if (!anchor) return;

    lastNewerLoadTime = now;
    loadingNewerLock = true;
    pendingDirection = "newer";
    pendingAnchorId = anchor;
    armPendingLoadTimeout("newer");

    request({
      cmd: "messages_get",
      around: anchor,
      bounds: {
        above: PAGE_SIZE,
        below: 0,
      },
    });
  }

  function jumpToMessage(id) {
    clearPendingLoad();
    pendingDirection = "jump";
    pendingAnchorId = id;
    armPendingLoadTimeout("jump");

    request({
      cmd: "messages_get",
      around: id,
      bounds: { above: 50, below: 50 },
    });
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

  function handleMessagesGet(event) {
    if (event.val && Array.isArray(event.val.results)) {
      return;
    }
    if (Array.isArray(event.val)) {
      return;
    }
    if (pendingDirection) {
      return handleMessagesAround(event);
    }
    const list = getMessageList(event);

    batch(() => {
      setMessages(sortMessages(list));
      const hasOlder = readFlag(event, "at_start") === false || list.length >= PAGE_SIZE;
      setHasOlderMessages(hasOlder);
      setLoadingInitial(false);
    });

    setLastUpdate({ type: "initial" });
  }

  function handleMessagesAround(event) {
    const incoming = sortMessages(getMessageList(event));
    const direction = pendingDirection;
    const targetId = pendingAnchorId;

    if (!direction) return;

    const anchor = targetId ? captureAnchorPosition(targetId) : null;
    const previousNewestId = newestId();

    if (pendingLoadTimer) clearTimeout(pendingLoadTimer);
    pendingLoadTimer = null;
    pendingDirection = null;
    pendingAnchorId = null;
    loadingOlderLock = false;
    loadingNewerLock = false;

    let reachedLiveEnd = false;

    batch(() => {
      setMessages((prev) => {
        if (direction === "jump") {
          return incoming;
        }

        const map = new Map(prev.map((m) => [m.id, m]));

        for (const m of incoming) {
          map.set(m.id, m);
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
    const myName = me();
    if (myName && incomingMessage.user !== myName) {
      const pingedUsers = incomingMessage.pings?.users ?? [];
      const content = incomingMessage.content;
      const contentMentioned =
        typeof content === "string" &&
        new RegExp(
          `(^|\\s)@${myName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[^a-zA-Z0-9_]|$)`,
          "i",
        ).test(content);
      if (pingedUsers.includes(myName) || contentMentioned) {
        playPingSound();
      }
    }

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
          ...message,
          attachments: incoming.attachments ?? message.attachments ?? [],
          embeds: incoming.embeds ?? message.embeds ?? [],
          edited: true,
          edited_at: incoming.edited_at ?? message.edited_at,
          edited_by: incoming.edited_by ?? null,
          author_id: incoming.author_id ?? null,
          key_id: incoming.key_id ?? null,
          certificate: incoming.certificate ?? null,
          signature: incoming.signature ?? null,
          signed_at: incoming.signed_at ?? null,
          content: incoming.content ?? message.content,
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

    if (
      event.cmd === "unreads_get" ||
      event.cmd === "unreads_update" ||
      event.cmd === "unreads_ack"
    ) {
      if (serverSrc() === state.current.server?.src) handleUnreadEvent(event);
      return;
    }

    if (event.channel !== channel()) return;

    if (event.cmd === "messages_get") return handleMessagesGet(event);
    if (event.cmd === "messages_around") return handleMessagesAround(event);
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
