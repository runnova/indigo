import { createStore } from "solid-js/store";
import { sendMessage } from "./useMessageSigning";
import { getConnectionView } from "./server_connection.jsx";

const [pending, setPending] = createStore([]);
export const pendingMessages = pending;

const ACK_TIMEOUT_MS = 20000;
let counter = 0;
let flushing = false;

const newItem = (data) => ({
  id: `pending-${++counter}`,
  status: "queued",
  timestamp: Math.floor(Date.now() / 1000),
  reactions: [],
  attachments: [],
  embeds: [],
  ...data,
});

export function enqueue(data) {
  const item = newItem(data);
  setPending((list) => [...list, item]);
  return item.id;
}

/** Leaves a message the files that fit in it, and queues the rest as one of their own after it. */
function splitPending({ id, serverSrc, channel, threadId, user }, kept, rest) {
  const next = newItem({
    serverSrc,
    channel,
    threadId,
    user,
    content: "",
    attachments: rest,
    replyTo: null,
    after: id,
  });
  updatePending(id, { attachments: kept });
  setPending((list) =>
    list.some((m) => m.id === id) ? list.flatMap((m) => (m.id === id ? [m, next] : [m])) : [...list, next],
  );
}

export function removePending(id) {
  setPending((list) => list.filter((m) => m.id !== id));
}

/** Gives up on a message, with the files split from it that haven't gone out. */
export function dismissPending(id) {
  setPending((list) => list.filter((m) => m.id !== id && !(m.after === id && m.status === "queued")));
}

/** Files split from a message wait for it to go out, so they never land before it. */
const isWaiting = (item) =>
  pending.some((m) => m.id === item.after && (m.status === "queued" || m.status === "failed"));

export function updatePending(id, patch) {
  setPending((m) => m.id === id, patch);
}

/** A message goes out once the connection it was written for is ready, in whichever pane it was written. */
const connectionReady = (item) =>
  !!item.serverSrc && getConnectionView(item.serverSrc)?.status?.() === "ready";

/**
 * Settles pending messages that have shown up in a list, including one whose echo
 * turned up while the list wasn't mounted (settings open, another tab) and its lastUpdate was missed.
 */
export function resolvePendingIn(messages, channel, serverSrc, threadId) {
  if (!messages?.length || !pending.length) return;
  const done = [];
  for (const p of pending) {
    if (p.status === "queued" || p.sentContent == null) continue;
    if (serverSrc !== undefined && p.serverSrc !== serverSrc) continue;
    if (p.channel !== channel) continue;
    if ((p.threadId ?? null) !== (threadId ?? null)) continue;
    if (messages.some((m) => m.user === p.user && p.sentContent === (m.sealed ?? m.content))) {
      done.push(p.id);
    }
  }
  if (done.length) setPending((list) => list.filter((m) => !done.includes(m.id)));
}

export function retryPending(id) {
  updatePending(id, { status: "queued", error: null });
  flushQueue();
}

function armTimeout(id) {
  setTimeout(() => {
    const item = pending.find((m) => m.id === id);
    if (item?.status === "sending") {
      setPending((m) => m.id === id, "status", "failed");
    }
  }, ACK_TIMEOUT_MS);
}

export async function flushQueue() {
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const next = pending.find(
        (m) => m.status === "queued" && connectionReady(m) && !isWaiting(m),
      );
      if (!next) break;

      const item = { ...next };
      updatePending(next.id, { status: "sending", error: null });
      try {
        await sendMessage(
          next.content,
          next.attachments,
          (payload) => updatePending(next.id, { sentContent: payload.content }),
          {
            src: next.serverSrc,
            channel: next.channel,
            threadId: next.threadId,
            replyTo: next.replyTo,
            continued: !!next.after,
            onSplit: (kept, rest) => splitPending(item, kept, rest),
          },
        );
        armTimeout(next.id);
      } catch (err) {
        // A message someone chose not to send says why instead of looking like a failure.
        if (err?.cancelled) {
          updatePending(next.id, { status: "failed", error: err.message || "Not sent" });
        } else {
          console.error("send failed", err);
          updatePending(next.id, { status: "failed", error: err?.message || null });
        }
      }
    }
  } finally {
    flushing = false;
  }
}
