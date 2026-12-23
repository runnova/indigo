import { createStore } from "solid-js/store";
import { sendMessage } from "./useMessageSigning";

const [pending, setPending] = createStore([]);
export const pendingMessages = pending;

const ACK_TIMEOUT_MS = 20000;
let counter = 0;
let flushing = false;
let lastCanSend = null;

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
function splitPending(id, kept, rest) {
  const { serverSrc, channel, threadId, user } = pending.find((m) => m.id === id);
  const next = newItem({ serverSrc, channel, threadId, user, content: "", attachments: rest, replyTo: null });
  updatePending(id, { attachments: kept });
  setPending((list) => list.flatMap((m) => (m.id === id ? [m, next] : [m])));
}

export function removePending(id) {
  setPending((list) => list.filter((m) => m.id !== id));
}

export function updatePending(id, patch) {
  setPending((m) => m.id === id, patch);
}

export function resolvePending(message, channel) {
  if (!message) return;
  const match = pending.find(
    (p) =>
      p.status !== "queued" &&
      p.channel === channel &&
      p.user === message.user &&
      (p.sentContent ?? p.content) === (message.sealed ?? message.content),
  );
  if (match) removePending(match.id);
}

export function retryPending(id) {
  setPending((m) => m.id === id, "status", "queued");
  if (lastCanSend) flushQueue(lastCanSend);
}

function armTimeout(id) {
  setTimeout(() => {
    const item = pending.find((m) => m.id === id);
    if (item?.status === "sending") {
      setPending((m) => m.id === id, "status", "failed");
    }
  }, ACK_TIMEOUT_MS);
}

export async function flushQueue(canSend) {
  lastCanSend = canSend;
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const next = pending.find((m) => m.status === "queued" && canSend(m));
      if (!next) break;

      setPending((m) => m.id === next.id, "status", "sending");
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
            onSplit: (kept, rest) => splitPending(next.id, kept, rest),
          },
        );
        armTimeout(next.id);
      } catch (err) {
        console.error("send failed", err);
        setPending((m) => m.id === next.id, "status", "failed");
      }
    }
  } finally {
    flushing = false;
  }
}
