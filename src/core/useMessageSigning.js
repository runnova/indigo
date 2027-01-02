import { tempState, state } from "../App";
import { executeHook } from "./addons/AddonsSystem.jsx";
import { getConnectionView } from "./server_connection.jsx";
import { isEncryptedServer, sealOutgoing, withPlainUploads } from "./e2ee.js";
import { uploadFile } from "../components/compose/attachmentStore.js";
import { isHomeserverAccount } from "./avatars.js";

const SIGNING_URL_WAIT_MS = 8000;
const SKEW_LIMIT_S = 300;
const verifyCache = new Map();

let clockOffset = 0;
let serverAnchor = null;
let monotonicAnchor = null;
let lastRtt = null;

// Indigo used to sign and seal under this rewritten form of signing_url. The protocol wants it
// exactly as the server sent it, so this is only for reading what older versions sent.
function legacySigningUrl(url) {
  url = url.replace(/^ws(s?):\/\//, "http$1://");
  if (!/^https?:\/\//.test(url)) url = "https://" + url;
  return url.replace(/\/$/, "");
}

export const getSigningUrl = () =>
  tempState?.conn?.serverInfo()?.signing_url || null;

export function initializeServerClock(serverTime) {
  serverAnchor = Number(serverTime);
  monotonicAnchor = performance.now();
  clockOffset = 0;
}

export function updateClockOffset(serverTime, roundTripStart) {
  const now = performance.now();
  const roundTripTime = now - roundTripStart;
  if (roundTripTime < 0 || roundTripTime > 10000 || serverAnchor === null) return;

  const estimatedServerNow = Number(serverTime) + roundTripTime / 2000;
  const localEstimatedServerNow = serverAnchor + (now - monotonicAnchor) / 1000 + clockOffset;
  const alpha = 0.3;

  clockOffset = clockOffset * (1 - alpha) + (estimatedServerNow - localEstimatedServerNow) * alpha;
  lastRtt = roundTripTime;
}

export function getServerTime() {
  if (serverAnchor === null) return Date.now() / 1000;
  return serverAnchor + (performance.now() - monotonicAnchor) / 1000 + clockOffset;
}

export const getLastRtt = () => lastRtt;

/** The connection for a server, which needn't be the one in front. */
const viewFor = (src) =>
  (src ? getConnectionView(src) : null) ?? (src === currentSrc() ? tempState?.conn : null);

const hasCapability = (name, src = currentSrc()) =>
  !!viewFor(src)?.serverInfo()?.capabilities?.includes(name);

const signingUrlFor = (src) =>
  src ? getConnectionView(src)?.serverInfo()?.signing_url || null : getSigningUrl();

export function sendPing() {
  if (!hasCapability("ping") && tempState?.conn?.status?.() !== "ready") return;
  const sentAt = Date.now();
  tempState.conn.send({ cmd: "ping", sent_at: sentAt / 1000 });
  return sentAt;
}

const currentSrc = () => tempState?.conn?.serverInfo()?.src;

/**
 * Sealing, prompts and signing all take time: the connection it started on has to still be there.
 * It needn't be the one in front, since a split pane can send to a server you aren't looking at.
 */
function checkStillOn(src) {
  if (!src) return;
  const view = viewFor(src);
  if (!view || view.status?.() !== "ready") {
    throw new Error("That server was disconnected before it was sent");
  }
}

/**
 * Seals what goes to an encrypted server. `mustSeal` is for edits of messages already sealed. Only
 * a message you're sending (`isNew`) has its sealed files uploaded again as they are when it goes
 * out unencrypted: an edit's files are the server's to name. Files that don't fit in one sealed
 * message are given to `onSplit`, to go in another.
 */
async function protect(payload, src, { thread, replyTo, mustSeal = false, isNew = false, onSplit, continued = false }) {
  const attachments = payload.attachments ?? [];
  const asPlain = async () => {
    checkStillOn(src);
    return {
      ...payload,
      attachments: isNew
        ? await withPlainUploads(attachments, (file) => uploadFile(file, src, payload.channel))
        : attachments.map(({ _file, ...a }) => a),
    };
  };

  checkStillOn(src);
  if (!mustSeal && !isEncryptedServer(src)) return asPlain();

  let sealed;
  try {
    const files = attachments.map((a) => a._file);
    if (files.some((f) => !f)) throw new Error("a file was uploaded without encryption");
    sealed = await sealOutgoing(
      payload.content,
      { server: signingUrlFor(src) ?? src, channel: payload.channel, thread, replyTo },
      files,
      { canSplit: !!onSplit, continued, conn: viewFor(src) },
    );
  } catch (error) {
    if (error.cancelled) throw error;
    checkStillOn(src);
    if (mustSeal || error.tooLong || error.locked) {
      window.alert(`This message couldn't be encrypted: ${error.message}`);
      throw Object.assign(new Error("Couldn't be encrypted, so it wasn't sent"), { cancelled: true });
    }
    const proceed = await window.confirm(
      `This message couldn't be encrypted: ${error.message}\n\nSend it unencrypted?`,
    );
    if (!proceed) throw Object.assign(new Error("Cancelled"), { cancelled: true });
    return asPlain();
  }

  const { content, embeds, count } = sealed;
  if (count < attachments.length) onSplit(attachments.slice(0, count), attachments.slice(count));
  return {
    ...payload,
    content,
    embeds,
    attachments: attachments.slice(0, count).map(({ _file, ...a }) => a),
  };
}

const normalizeContent = (m) => (typeof m.content === "string" ? m.content : "");
const normalizeAttachments = (m) => (Array.isArray(m.attachments) ? m.attachments : []);

function getChannelSigningId(channelName, serverSrc) {
  const conn = serverSrc ? getConnectionView(serverSrc) : tempState?.conn;
  const channel = conn?.channels?.().find((c) => c.name === channelName);
  return channel?.signing_id || channelName;
}

function buildMessageData(channelName, threadId, message, signingUrl, serverSrc) {
  return [
    "originchats.message.v2",
    message.author_id,
    normalizeContent(message),
    normalizeAttachments(message),
    message.signed_at,
    signingUrl,
    getChannelSigningId(channelName, serverSrc),
    threadId ?? "",
    message.reply_to?.id ?? message.reply?.id ?? "",
    message.id,
  ];
}

const sign = (build) => tempState.rotur.signing.sign(build);

export async function signMessageNew(payload, signedAt, signingUrl, serverSrc) {
  const id = payload.id ?? crypto.randomUUID();
  const proof = await sign((authorId) =>
    buildMessageData(
      payload.channel,
      payload.thread_id,
      {
        id,
        author_id: authorId,
        content: payload.content,
        attachments: payload.attachments,
        signed_at: signedAt,
        reply_to: payload.reply_to ? { id: payload.reply_to } : null,
      },
      signingUrl,
      serverSrc,
    ),
  );
  return { ...payload, signed_id: id, timestamp: signedAt, ...proof };
}

export async function signMessageEdit(payload, signedAt, signingUrl, context = {}) {
  const proof = await sign((authorId) =>
    buildMessageData(
      payload.channel,
      context.threadId,
      {
        id: payload.id,
        author_id: authorId,
        content: payload.content,
        attachments: payload.attachments,
        signed_at: signedAt,
        reply_to: context.replyToId ? { id: context.replyToId } : null,
      },
      signingUrl,
      context.serverSrc,
    ),
  );
  return { ...payload, timestamp: signedAt, ...proof };
}

export async function signSlashCall(payload, timestamp, signingUrl, serverSrc) {
  const nonce = crypto.randomUUID();
  const proof = await sign((authorId) => [
    "originchats.slash.v2",
    authorId,
    payload.command,
    payload.args,
    timestamp,
    signingUrl,
    nonce,
    getChannelSigningId(payload.channel, serverSrc),
    payload.threadId ?? "",
    payload.commander ?? "",
  ]);
  return { ...payload, timestamp, nonce, ...proof };
}

// Only tokens tied to a registered Rotur app may register a signing certificate, so a plain
// account token fails here. Say so once instead of quietly sending everything unsigned.
let warnedSigning = null;

function warnNoSigningPermission(error) {
  const code = error?.code ?? error?.data?.code;
  const permission = error?.permission;
  const refused =
    code === "app_required" ||
    (error?.status === 403 && !code) ||
    (typeof permission === "string" && permission.startsWith("signing"));
  if (!refused) return;
  const token = tempState.rotur?.token;
  if (warnedSigning === token) return;
  warnedSigning = token;
  tempState.notify?.({
    icon: "warning",
    text: "Your Rotur token can't sign. Sign in with Rotur again or use a token from the app's sign-in so your messages and commands get signatures.",
  });
}

/**
 * Only Rotur accounts sign. Accounts from other home servers (and server-local
 * accounts) are marked `cracked`: the server ignores proof fields for them and
 * stores what they send as unsigned, so don't try to sign for them.
 */
export function canSign(src = currentSrc(), kind = "message") {
  const me = viewFor(src)?.me?.();
  if (!me || me.cracked || isHomeserverAccount(me.username)) return false;
  return (
    hasCapability(`${kind}_signatures_v2`, src) ||
    hasCapability(`${kind}_signatures_v1`, src)
  );
}

async function dispatch(payload, kind, signFn, src = currentSrc()) {
  checkStillOn(src);
  if (canSign(src, kind)) {
    try {
      payload = await signFn(getServerTime(), signingUrlFor(src));
    } catch (error) {
      console.error(`Failed to sign ${kind}:`, error);
      warnNoSigningPermission(error);
      // An encrypted message without a signature is hidden from whoever gets it.
      if (kind === "message" && isEncryptedServer(src)) throw error;
    }
  }
  checkStillOn(src);
  (viewFor(src) ?? tempState.conn).send(payload);
}

export function normalizeMessageAlias(alias) {
  if (!alias || typeof alias !== "object") return null;
  const name = typeof alias.name === "string" ? alias.name.trim() : "";
  if (!name) return null;

  const out = { name: name.slice(0, 80) };
  if (typeof alias.avatar === "string" && alias.avatar.trim()) {
    out.avatar = alias.avatar.trim().slice(0, 2048);
  }
  const color = alias.usercolor ?? alias.color;
  if (typeof color === "string" && color.trim()) out.usercolor = color.trim();
  return out;
}

export async function sendMessage(content, attachments = [], onPayload, options = {}) {
  const channel = options.channel ?? state.current.channel;
  const threadId = options.threadId === undefined ? state.current.thread?.id : options.threadId;
  const src = options.src ?? currentSrc();

  const replyTo = options.replyTo ?? null;
  const alias = normalizeMessageAlias(options.alias);

  let basePayload = {
    cmd: "message_new",
    channel,
    ...(threadId && { thread_id: threadId }),
    content,
    attachments,
    ...(replyTo && { reply_to: replyTo }),
    ...(alias && { alias }),
  };

  try {
    const hooked = await executeHook("message:before-send", basePayload);
    if (hooked && typeof hooked === "object") basePayload = hooked;
  } catch (error) {
    console.error("message:before-send hook failed:", error);
  }

  let rest = [];
  const outgoing = await protect(basePayload, src, {
    thread: threadId,
    replyTo,
    isNew: true,
    continued: options.continued,
    onSplit: options.onSplit ?? ((_, left) => (rest = left)),
  });
  if (!outgoing) throw Object.assign(new Error("Cancelled"), { cancelled: true });
  onPayload?.(outgoing);

  await dispatch(outgoing, "message", (t, url) => signMessageNew(outgoing, t, url, src), src);

  if (rest.length) {
    await sendMessage("", rest, onPayload, { ...options, src, channel, threadId: threadId ?? null, replyTo: null, continued: true });
  }
}

export function sendSlashCall(
  command,
  args,
  channel = state.current.channel,
  src = currentSrc(),
  threadId = state.current.thread?.id ?? "",
) {
  const basePayload = {
    cmd: "slash_call",
    command: command.name,
    channel,
    args,
    ...(command.registeredBy && { username: command.registeredBy }),
  };
  return dispatch(
    basePayload,
    "slash",
    (t, url) =>
      signSlashCall(
        {
          ...basePayload,
          threadId: threadId ?? "",
          commander: command.registeredBy ?? "",
        },
        t,
        url,
        src,
      ),
    src,
  );
}

/** Sends an edit. False when it wasn't sent. */
export async function sendMessageEdit(id, edit, current) {
  // What's shown for one that didn't open, or isn't trusted, is a notice and not its text.
  if (current.sealed && current.e2ee?.state !== "ok") return false;

  const src = current.serverSrc ?? currentSrc();
  const threadId = current.threadId || undefined;
  const basePayload = await executeHook("message:edit:before-send", {
    cmd: "message_edit",
    id,
    channel: current.channel ?? state.current.channel,
    ...(threadId && { thread_id: threadId }),
    content: edit.content ?? current.content,
    attachments: edit.attachments ?? current.attachments ?? [],
  });

  try {
    const outgoing = await protect(basePayload, src, {
      thread: threadId,
      replyTo: current.reply?.id,
      mustSeal: !!current.sealed,
    });
    if (!outgoing) return false;

    await dispatch(outgoing, "message", (t, url) =>
      signMessageEdit(outgoing, t, url, {
        threadId,
        replyToId: current.reply?.id,
        serverSrc: src,
      }),
      src,
    );
  } catch (error) {
    if (error.cancelled) return false;
    tempState.notify?.({ icon: "error", text: `Couldn't send this edit: ${error.message}` });
    return false;
  }
  return true;
}

async function waitForSigningUrl(serverSrc) {
  if (!serverSrc) return getSigningUrl();

  const deadline = Date.now() + SIGNING_URL_WAIT_MS;
  while (Date.now() < deadline) {
    const info = getConnectionView(serverSrc)?.serverInfo();
    if (info) return info.signing_url || null;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return null;
}

/** The names a server's messages may be signed or sealed under, the current one first. */
export async function signingUrlsFor(serverSrc) {
  const url = await waitForSigningUrl(serverSrc);
  return url ? [...new Set([url, legacySigningUrl(url)])] : [];
}

export const serverSignsMessages = (serverSrc) => {
  const capabilities = getConnectionView(serverSrc)?.serverInfo()?.capabilities ?? [];
  return ["message_signatures_v1", "message_signatures_v2"].some((c) => capabilities.includes(c));
};

const appOf = (result) => {
  const identity = result?.identity;
  if (!identity) return null;
  return {
    id: identity.app_id,
    name: identity.app_name,
    official: !!identity.official,
    revocation: result.revocation,
    algorithm: identity.device_alg ?? "Ed25519+ML-DSA-44",
  };
};

async function verifyMessageUncached(message, serverSrc, channelName, threadId) {
  if (!message?.signature && !message?.certificate) return { status: "unsigned", app: null };

  const urls = await signingUrlsFor(serverSrc);
  if (!urls.length) return { status: "unavailable", app: null };

  let result = { status: "invalid", app: null };
  for (const url of urls) {
    result = await verifyUnder(url, message, serverSrc, channelName, threadId);
    if (result.status !== "invalid") break;
  }
  return result;
}

async function verifyUnder(signingUrl, message, serverSrc, channelName, threadId) {
  const signing = tempState.rotur.signing;
  const received = message.edited_at ?? message.timestamp;

  if (message.certificate) {
    if (
      !Number.isFinite(received) ||
      !Number.isFinite(message.signed_at) ||
      Math.abs(received - message.signed_at) > SKEW_LIMIT_S
    ) {
      return { status: "invalid", app: null };
    }

    const result = await signing
      ?.check(
        message,
        buildMessageData(
          channelName ?? message.channel,
          threadId ?? message.thread_id,
          message,
          signingUrl,
          serverSrc,
        ),
        { signedAt: received * 1000 },
      )
      .catch(() => undefined);

    const app = appOf(result);
    if (result === undefined || result?.revocation === "unknown") {
      return { status: "unavailable", app };
    }
    return {
      status: result?.username.toLowerCase() === message.user.toLowerCase() ? "verified" : "invalid",
      app,
    };
  }

  if (!message.author_id || !message.key_id || message.signed_at === undefined) {
    return { status: "unsigned", app: null };
  }
  if (!message.key_id.startsWith("rotur_sk_") || !signing?.verify) {
    return { status: "invalid", app: null };
  }

  try {
    const valid = await signing.verify(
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
      { signedAt: received * 1000 },
    );
    return { status: valid ? "verified" : "invalid", app: null };
  } catch (error) {
    console.error("Failed to verify message:", error);
    return { status: "unavailable", app: null };
  }
}

function verifyDetail(message, serverSrc, channelName, threadId) {
  const channel = channelName ?? message?.channel ?? "";
  const thread = threadId ?? message?.thread_id ?? "";
  // Everything the answer depends on, so changed content never gets an earlier copy's answer.
  const key = JSON.stringify([
    serverSrc,
    channel,
    thread,
    message?.id,
    message?.user,
    message?.author_id,
    message?.key_id,
    message?.certificate,
    message?.signature,
    message?.signed_at,
    message?.edited_at ?? message?.timestamp,
    message?.reply_to?.id ?? message?.reply?.id,
    getChannelSigningId(channel, serverSrc),
    getConnectionView(serverSrc)?.serverInfo()?.signing_url,
    message?.content,
    message?.attachments,
  ]);
  const cached = verifyCache.get(key);
  if (cached) return cached;

  const promise = verifyMessageUncached(message, serverSrc, channelName, threadId).then((result) => {
    if (result.status === "unavailable") verifyCache.delete(key);
    return result;
  });

  verifyCache.set(key, promise);
  return promise;
}

export function verifyMessage(message, serverSrc, channelName, threadId) {
  return verifyDetail(message, serverSrc, channelName, threadId).then((result) => result.status);
}

export function inspectMessageSignature(message, serverSrc, channelName, threadId) {
  return verifyDetail(message, serverSrc, channelName, threadId);
}

export const signingServerUrl = (src) =>
  signingUrlFor(src) ?? (src ? `https://${src}` : "");
