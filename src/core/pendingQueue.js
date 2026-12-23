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

export function resolvePending(message, channel) {
  if (!message) return;
  const match = pending.find(
    (p) =>
      p.status !== "queued" &&
      p.channel === channel &&
      p.user === message.user &&
      p.sentContent != null &&
      p.sentContent === (message.sealed ?? message.content),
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
      const next = pending.find((m) => m.status === "queued" && canSend(m) && !isWaiting(m));
      if (!next) break;

      const item = { ...next };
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
            continued: !!next.after,
            onSplit: (kept, rest) => splitPending(item, kept, rest),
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
