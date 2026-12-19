import { tempState, state, setState } from "../App";
import { executeHook } from "./addons/AddonsSystem.jsx";
import { getConnectionView } from "./server_connection.jsx";
import { isEncryptedServer, sealOutgoing } from "./e2ee.js";

function normalizeSigningUrl(url) {
  if (!url) return null;

  let normalized = url;

  if (normalized.startsWith("ws://")) {
    normalized = "http://" + normalized.slice(5);
  } else if (normalized.startsWith("wss://")) {
    normalized = "https://" + normalized.slice(6);
  }

  if (!normalized.startsWith("http://") && !normalized.startsWith("https://")) {
    normalized = "https://" + normalized;
  }

  if (normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }

  return normalized;
}

export function getSigningUrl() {
  return normalizeSigningUrl(tempState?.conn?.serverInfo()?.signing_url);
}

const SIGNING_URL_WAIT_MS = 8000;
const verifyCache = new Map();

let clockOffset = 0;

let serverAnchor = null;
let monotonicAnchor = null;
let lastRtt = null;

let smoothedRtt = null;

export function initializeServerClock(serverTime) {
  serverAnchor = Number(serverTime);
  monotonicAnchor = performance.now();
  clockOffset = 0;
}

export function updateClockOffset(serverTime, roundTripStart) {
  const now = performance.now();
  const roundTripTime = now - roundTripStart;

  if (roundTripTime < 0 || roundTripTime > 10000) return;
  if (serverAnchor === null || monotonicAnchor === null) return;

  const estimatedServerNow = Number(serverTime) + roundTripTime / 2000;

  const localEstimatedServerNow =
    serverAnchor + (now - monotonicAnchor) / 1000 + clockOffset;

  const newOffset = estimatedServerNow - localEstimatedServerNow;

  const alpha = 0.3;

  smoothedRtt =
    smoothedRtt === null
      ? roundTripTime
      : smoothedRtt * (1 - alpha) + roundTripTime * alpha;

  clockOffset = clockOffset * (1 - alpha) + newOffset * alpha;

  lastRtt = roundTripTime;
}

export function getServerTime() {
  if (serverAnchor === null || monotonicAnchor === null) {
    return Date.now() / 1000;
  }

  return (
    serverAnchor +
    (performance.now() - monotonicAnchor) / 1000 +
    clockOffset
  );
}

export function getLastRtt() {
  return lastRtt;
}

export function sendPing() {
  if (!hasCapability("ping") && tempState?.conn?.status?.() !== "ready") return;
  const sentAt = Date.now();
  tempState.conn.send({ cmd: "ping", sent_at: sentAt / 1000 });
  return sentAt;
}

function hasCapability(name) {
  return !!tempState?.conn?.serverInfo()?.capabilities?.includes(name);
}

async function protect(payload, { thread, replyTo }) {
  if (!isEncryptedServer()) return payload;

  const attachments = payload.attachments ?? [];
  try {
    const files = attachments.map((a) => a._file);
    if (files.some((f) => !f)) throw new Error("a file was uploaded without encryption");
    const content = await sealOutgoing(
      payload.content,
      { server: getSigningUrl(), channel: payload.channel, thread, replyTo },
      files,
    );
    return { ...payload, content, attachments: attachments.map(({ _file, ...a }) => a) };
  } catch (error) {
    if (error.cancelled) return null;
    if (attachments.some((a) => a._file)) {
      window.alert(`This message couldn't be encrypted: ${error.message}`);
      return null;
    }
    const proceed = await window.confirm(
      `This message couldn't be encrypted: ${error.message}\n\nSend it unencrypted?`,
    );
    return proceed ? payload : null;
  }
}

const normalizeContent = (payload) =>
  typeof payload.content === "string" ? payload.content : "";

const normalizeAttachments = (payload) =>
  Array.isArray(payload.attachments) ? payload.attachments : [];

let signingSkipped = false;

function askToSign(error) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "rotur-login-prompt";
    dialog.innerHTML = `
      <form method="dialog">
        <h1>Your messages aren't signed</h1>
        <p>Indigo needs your Rotur signing key so people can check your messages are really from you. In the Rotur window, turn on “Read your account's private signing key”.</p>
        <button class="rotur-signin-button" value="allow">Turn on signing</button>
        <button value="skip">Send unsigned</button>
      </form>
    `;
    dialog.querySelector('[value="allow"]').addEventListener("click", (event) => {
      event.preventDefault();
      resolve(error.request().then(() => true, () => false));
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(false);
    });
    document.body.appendChild(dialog);
    dialog.showModal();
  });
}

async function signOrAsk(sign) {
  try {
    return await sign();
  } catch (error) {
    if (error?.name !== "RoturPermissionError" || signingSkipped) throw error;
    if (!(await askToSign(error))) {
      signingSkipped = true;
      throw error;
    }
    return await sign();
  }
}

function getChannelSigningId(channelName, serverSrc) {
  const conn = serverSrc ? getConnectionView(serverSrc) : tempState?.conn;
  const channels = conn?.channels?.() ?? [];
  const ch = channels.find((c) => c.name === channelName);
  return ch?.signing_id || channelName;
}

function buildMessageData(channelName, threadId, message, signingUrl, serverSrc) {
  const channelSigningId = getChannelSigningId(channelName, serverSrc);
  return [
    "originchats.message.v2",
    message.author_id,
    normalizeContent(message),
    normalizeAttachments(message),
    message.signed_at,
    signingUrl,
    channelSigningId,
    threadId ?? "",
    message.reply_to?.id ?? message.reply?.id ?? "",
    message.id,
  ];
}

export async function signMessageNew(payload, signedAt, signingUrl) {
  const authorId = tempState.rotur?.user?.id;
  const id = payload.id ?? crypto.randomUUID();
  const data = buildMessageData(
    payload.channel,
    payload.thread_id ?? "",
    {
      id,
      author_id: authorId,
      content: payload.content,
      attachments: payload.attachments,
      signed_at: signedAt,
      reply_to: payload.reply_to ? { id: payload.reply_to } : null,
    },
    signingUrl,
  );

  const proof = await tempState.rotur.signing.sign(data);

  return { ...payload, signed_id: id, timestamp: signedAt, ...proof };
}

export async function signMessageEdit(payload, signedAt, signingUrl, context = {}) {
  const authorId = tempState.rotur?.user?.id;
  const data = buildMessageData(
    payload.channel,
    context.threadId ?? "",
    {
      id: payload.id,
      author_id: authorId,
      content: payload.content,
      attachments: payload.attachments,
      signed_at: signedAt,
      reply_to: context.replyToId ? { id: context.replyToId } : null,
    },
    signingUrl,
  );

  const proof = await tempState.rotur.signing.sign(data);

  return { ...payload, timestamp: signedAt, ...proof };
}

export async function signSlashCall(payload, timestamp, signingUrl) {
  const nonce = crypto.randomUUID();
  const authorId = tempState.rotur?.user?.id;
  const channelSigningId = getChannelSigningId(payload.channel);
  const proof = await tempState.rotur.signing.sign([
    "originchats.slash.v2",
    authorId,
    payload.command,
    payload.args,
    timestamp,
    signingUrl,
    nonce,
    channelSigningId,
    payload.threadId ?? "",
    payload.commander ?? "",
  ]);
  return { ...payload, timestamp, nonce, ...proof };
}

export async function sendMessage(content, attachments = [], onPayload, options = {}) {
  const targetChannel = options.channel ?? state.current.channel;
  const targetThreadId = options.threadId ?? state.current.thread?.id;
  const targetReplyTo = options.replyTo ?? state.replying?.id;

  let basePayload = {
    cmd: "message_new",
    channel: targetChannel,
    ...(targetThreadId && { thread_id: targetThreadId }),
    content,
    attachments,
    ...(targetReplyTo && { reply_to: targetReplyTo }),
  };

  try {
    const hooked = await executeHook("message:before-send", basePayload);
    if (hooked && typeof hooked === "object") basePayload = hooked;
  } catch (error) {
    console.error("message:before-send hook failed:", error);
  }

  onPayload?.(basePayload);
  const outgoing = await protect(basePayload, {
    thread: targetThreadId,
    replyTo: targetReplyTo,
  });
  if (!outgoing) return;

  if (hasCapability("message_signatures_v2") || hasCapability("message_signatures_v1")) {
    const timestamp = getServerTime();
    const signingUrl = getSigningUrl();
    try {
      const signed = await signOrAsk(() => signMessageNew(outgoing, timestamp, signingUrl));
      tempState.conn.send(signed);
    } catch (error) {
      console.error("Failed to sign message:", error);
      tempState.conn.send(outgoing);
    }
  } else {
    tempState.conn.send(outgoing);
  }
  if (!options.replyTo && state.replying) {
    setState("replying", null);
  }
}

export async function sendSlashCall(command, args) {
  const basePayload = {
    cmd: "slash_call",
    command: command.name,
    channel: state.current.channel,
    args,
  };
  if (hasCapability("slash_signatures_v2") || hasCapability("slash_signatures_v1")) {
    const timestamp = getServerTime();
    const signingUrl = getSigningUrl();
    try {
      const signed = await signOrAsk(() =>
        signSlashCall(
          {
            ...basePayload,
            threadId: state.current.thread?.id ?? "",
            commander: command.registeredBy ?? "",
          },
          timestamp,
          signingUrl,
        ),
      );
      tempState.conn.send(signed);
    } catch (error) {
      console.error("Failed to sign slash command:", error);
      tempState.conn.send(basePayload);
    }
  } else {
    tempState.conn.send(basePayload);
  }
}

const waitForSigningUrl = async (serverSrc) => {
  if (!serverSrc) return getSigningUrl();

  const deadline = Date.now() + SIGNING_URL_WAIT_MS;

  while (Date.now() < deadline) {
    const info = getConnectionView(serverSrc)?.serverInfo();

    if (info) return normalizeSigningUrl(info.signing_url);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  return null;
};

async function verifyMessageUncached(message, serverSrc) {
  if (!message?.signature && !message?.certificate) {
    return "unsigned";
  }

  const signingUrl = await waitForSigningUrl(serverSrc);

  if (!signingUrl) {
    return "unavailable";
  }

  if (message.certificate) {
    const received = message.edited_at ?? message.timestamp;
    if (
      !Number.isFinite(received) ||
      !Number.isFinite(message.signed_at) ||
      Math.abs(received - message.signed_at) > 300
    ) {
      return "invalid";
    }

    const expected = buildMessageData(
      message.channel,
      message.thread_id ?? "",
      message,
      signingUrl,
      serverSrc,
    );

    const result = await tempState.rotur.signing
      ?.check(message, expected, received * 1000)
      .catch(() => undefined);

    if (result === undefined || result?.revocation === "unknown") {
      return "unavailable";
    }
    if (!result || result.username.toLowerCase() !== message.user.toLowerCase()) {
      return "invalid";
    }

    return "verified";
  }

  if (
    !message?.author_id ||
    !message?.key_id ||
    !message?.signature ||
    message.signed_at === undefined
  ) {
    return "unsigned";
  }

  if (!message.key_id.startsWith("rotur_sk_") || !tempState.rotur.signing?.verify) {
    return "invalid";
  }

  try {
    const valid = await tempState.rotur.signing.verify(
      {
        author_id: message.author_id,
        key_id: message.key_id,
        signature: message.signature,
        username: message.user,
      },
      [
        "originchats.message.v1",
        message.author_id,
        normalizeContent(message),
        normalizeAttachments(message),
        message.signed_at,
        signingUrl,
      ],
      {
        signedAt: message.signed_at * 1000,
      },
    );

    return valid ? "verified" : "invalid";
  } catch (error) {
    console.error("Failed to verify message:", error);
    return "unavailable";
  }
}

export function verifyMessage(message, serverSrc) {
  const key = `${serverSrc}|${message?.id}|${message?.signature}`;
  const cached = verifyCache.get(key);
  if (cached) return cached;

  const promise = verifyMessageUncached(message, serverSrc).then((result) => {
    if (result === "unavailable") verifyCache.delete(key);
    return result;
  });

  verifyCache.set(key, promise);
  return promise;
}

export async function sendMessageEdit(id, edit, current) {
  const nextContent = edit.content ?? current.content;
  const nextAttachments = edit.attachments ?? current.attachments ?? [];

  let basePayload = {
    cmd: "message_edit",
    id,
    channel: state.current.channel,
    content: nextContent,
    attachments: nextAttachments,
  };
  basePayload = await executeHook("message:edit:before-send", basePayload);

  const outgoing = current.sealed
    ? await protect(basePayload, {
        thread: state.current.thread?.id,
        replyTo: current.reply?.id,
      })
    : basePayload;
  if (!outgoing) return;

  if (hasCapability("message_signatures_v2") || hasCapability("message_signatures_v1")) {
    const timestamp = getServerTime();
    const signingUrl = getSigningUrl();
    try {
      const signed = await signOrAsk(() =>
        signMessageEdit(outgoing, timestamp, signingUrl, {
          threadId: state.current.thread?.id,
          replyToId: current.reply?.id,
        }),
      );
      tempState.conn.send(signed);
    } catch (error) {
      console.error("Failed to sign message edit:", error);
      tempState.conn.send(outgoing);
    }
  } else {
    tempState.conn.send(outgoing);
  }
}
