import { x25519 } from "@noble/curves/ed25519.js";
import { e2ee as oce5 } from "rotur-sdk";
import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { tempState } from "../App";
import { argon2id } from "hash-wasm";
import { getItem, setItem } from "./storage/kv.js";

const API = "https://api.rotur.dev";
const ENCRYPTED_HOSTS = ["dms.mistium.com", "dms.originchats.com"];
const ME_KEY = "oce5.me";
const TRUST_KEY = "oce5.trust";
const SEEN_KEY = "oce5.seen";
const MAX_SEEN = 5000;
const MAX_SKEW_MS = 10 * 60 * 1000;

const read = async (key, fallback) => {
  try {
    const raw = await getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const write = (key, value) => {
  try {
    setItem(key, JSON.stringify(value));
  } catch {}
};

const hostOf = (url) => {
  if (!url) return "";
  try {
    const str = String(url);
    if (!str.includes("://")) {
      return str.split("/")[0].split(":")[0].toLowerCase();
    }
    return new URL(str.replace(/^ws/, "http")).hostname.toLowerCase();
  } catch {
    return "";
  }
};

// The address you connected to, never the signing_url: a server could change that to look like one
// that doesn't encrypt.
const serverUrl = () => tempState?.conn?.serverInfo()?.src ?? "";

export const isEncryptedServer = (src) => {
  const target = src || serverUrl();
  return ENCRYPTED_HOSTS.includes(hostOf(target));
};

export const isSealedMessage = (message) =>
  typeof message?.content === "string" && oce5.isSealed(message.content);

const BACKUP = `${API}/v2/me/encryption-backup`;
const authHeader = () => ({ Authorization: `Bearer ${tempState.rotur.token}` });
const aes = (key) => crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt", "decrypt"]);
const norm = (text) => text.trim().normalize("NFC");

const ask = async (text) => {
  const answer = await window.ask(text);
  if (answer === null) throw new Error("Cancelled");
  return answer;
};

const choosePass = async () => {
  const pass = norm(await ask("Choose an encryption passphrase (8+ characters, not only digits)"));
  if (pass.length < 8 || /^\d+$/.test(pass)) throw new Error("Passphrase too weak");
  if (norm(await ask("Type it again")) !== pass) throw new Error("Passphrases differ");
  return pass;
};

const vaultKey = (pass, header) =>
  argon2id({
    password: norm(pass),
    salt: oce5.b64decode(header.salt),
    parallelism: 1,
    iterations: header.passes,
    memorySize: header.memoryKiB,
    hashLength: 32,
    outputType: "binary",
  });

async function readVault() {
  const res = await fetch(BACKUP, { headers: authHeader(), cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (res.status === 404 && json?.code === "no_backup") return null;
  if (!res.ok) throw new Error("Rotur couldn't read the backup");
  const v = json.backup;
  const ok =
    v?.v === 1 && v.lanes === 1 &&
    Number.isInteger(v.memoryKiB) && v.memoryKiB >= 65536 && v.memoryKiB <= 262144 &&
    Number.isInteger(v.passes) && v.passes >= 3 && v.passes <= 10;
  if (!ok) throw new Error("Not a backup to open");
  return { vault: v, etag: json.etag };
}

async function lock(key, header, backup) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(backup));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(key), plain));
  return {
    v: 1,
    memoryKiB: header.memoryKiB,
    passes: header.passes,
    lanes: 1,
    salt: header.salt,
    iv: oce5.b64encode(iv),
    data: oce5.b64encode(data),
  };
}

const unlock = async (key, vault) => {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: oce5.b64decode(vault.iv) },
      await aes(key),
      oce5.b64decode(vault.data),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error("Wrong passphrase, or another device chose a new one");
  }
};

const localKeys = async () => {
  const me = await read(ME_KEY, null);
  return me && me.userId === tempState.rotur.user?.id ? [me, ...(me.extra ?? [])] : [];
};

export async function backUp(pass) {
  for (let i = 0; i < 5; i++) {
    const current = await readVault();
    const header = current?.vault ?? {
      salt: oce5.b64encode(crypto.getRandomValues(new Uint8Array(16))),
      memoryKiB: 65536,
      passes: 3,
    };
    pass ??= current ? await ask("Encryption passphrase") : await choosePass();
    const key = await vaultKey(pass, header);
    const backup = current ? await unlock(key, current.vault) : {};
    backup.keys ??= {};
    for (const k of await localKeys()) {
      backup.keys[k.publicKey] ??= { privateKey: k.privateKey, createdAt: k.createdAt };
    }
    const res = await fetch(BACKUP, {
      method: "PUT",
      headers: {
        ...authHeader(),
        "Content-Type": "application/json",
        ...(current ? { "If-Match": current.etag } : { "If-None-Match": "*" }),
      },
      body: JSON.stringify(await lock(key, header, backup)),
    });
    if (res.status !== 412) {
      if (!res.ok) throw new Error("Rotur couldn't keep the backup");
      return;
    }
  }
  throw new Error("The backup keeps changing: try again");
}

async function restore({ vault }, userId) {
  const pass = await ask("Encryption passphrase (only enter one you chose yourself)");
  const backup = await unlock(await vaultKey(pass, vault), vault);
  const entries = Object.entries(backup.keys ?? {}).flatMap(([publicKey, entry]) => {
    try {
      const valid =
        oce5.b64encode(x25519.getPublicKey(oce5.b64decode(entry.privateKey))) === publicKey &&
        Number.isSafeInteger(entry.createdAt);
      return valid ? [{ publicKey, privateKey: entry.privateKey, createdAt: entry.createdAt }] : [];
    } catch {
      return [];
    }
  });

  const { all } = await tempState.rotur.e2ee.keys(userId);
  const listedIds = new Set(all.filter((k) => k.revokedAt == null).map((k) => k.keyId));
  const flags = await Promise.all(
    entries.map(async (k) => listedIds.has(await oce5.keyId(oce5.b64decode(k.publicKey)))),
  );
  return entries.filter((_, i) => flags[i]);
}

window.e2eeBackup = backUp;

// Files encrypted and uploaded here, by where they went: shown without downloading them again, and
// uploaded readable if you choose to send the message unencrypted.
const sealedUploads = new Map();
const MAX_SEALED_UPLOADS = 50;
const MAX_SEALED_BYTES = 128 * 1024 * 1024;
let sealedBytes = 0;

/** Keeps the files sent this session in reach, newest last, within a count and a size. */
function rememberSealed(url, record) {
  sealedUploads.set(url, record);
  sealedBytes += record.file.size;
  for (const [key, old] of sealedUploads) {
    if (key === url) break;
    if (sealedUploads.size <= MAX_SEALED_UPLOADS && sealedBytes <= MAX_SEALED_BYTES) break;
    sealedUploads.delete(key);
    sealedBytes -= old.file.size;
  }
}

/** Encrypts a file and uploads that. The server is only told "file", and its padded size. */
export async function encryptFile(file, upload, max = Infinity) {
  const { ciphertext, details } = await oce5.encryptFile(file, { maxBytes: max });
  const record = await upload(new File([ciphertext], "file", { type: "application/octet-stream" }));
  if (sealedUploads.has(record.url)) throw new Error("The server gave two files the same address");
  rememberSealed(record.url, { file, key: details.key });
  return { ...record, _file: { ...details, url: record.url } };
}

/** A new message's attachments for sending unencrypted: sealed files are uploaded again as they are. */
export const withPlainUploads = (attachments, upload) =>
  Promise.all(
    attachments.map(({ _file, ...attachment }) => {
      if (!_file) return attachment;
      const sealed = sealedUploads.get(_file.url);
      if (!sealed || oce5.b64encode(sealed.key) !== oce5.b64encode(_file.key)) throw new Error(`${_file.name} has to be attached again`);
      return upload(sealed.file);
    }),
  );

const SAFE_TYPE = /^(image\/(png|jpeg|gif|webp|avif)|video\/(mp4|webm)|audio\/.+|text\/plain)$/;

const safeType = (type) => {
  const claimed = type.split(";")[0].trim().toLowerCase();
  return SAFE_TYPE.test(claimed) ? claimed : "application/octet-stream";
};

export async function openFile(entry) {
  const own = sealedUploads.get(entry.url);
  if (own && oce5.b64encode(own.key) === oce5.b64encode(entry.key)) {
    const type = safeType(entry.type);
    return { url: URL.createObjectURL(new Blob([own.file], { type })), type };
  }

  const limit = Math.min(oce5.padme(entry.size, 256) + 16, 2 ** 30);
  const res = await fetch(entry.url);
  if (!res.ok || Number(res.headers.get("content-length")) > limit) throw new Error("File unavailable");
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((total += value.length) > limit) {
      reader.cancel();
      throw new Error("File too large");
    }
    chunks.push(value);
  }
  const plain = await oce5.decryptFile(oce5.concat(...chunks), entry);
  const type = safeType(entry.type);
  return { url: URL.createObjectURL(new Blob([plain], { type })), type };
}

// Only old messages can need Indigo's pre-account device keys.
async function historyKeys({ userId, signal }) {
  let keys = await localKeys();
  if (!keys.length) {
    const current = await readVault();
    signal.throwIfAborted();
    if (current) keys = await restore(current, userId);
  }
  signal.throwIfAborted();
  return keys.map((k) => ({ privateKey: oce5.b64decode(k.privateKey), publicKey: oce5.b64decode(k.publicKey) }));
}

let mePromise = null;
let session = new AbortController();

// The alert in the top bar: shown once a locked message is found, until it's unlocked or dismissed.
export const [dmLockNotice, setDmLockNotice] = createStore({
  visible: false,
  dismissed: false,
  busy: false,
  error: null,
});
// When DMs were unlocked, so messages shown locked can open themselves.
export const [dmUnlockedAt, setDmUnlockedAt] = createSignal(0);

export function dismissDmLock() {
  setDmLockNotice({ visible: false, dismissed: true });
}

const lockedError = () =>
  Object.assign(new Error("Messages locked"), { locked: true, cancelled: true });

export function lockDMs() {
  mePromise = null;
  setDmUnlockedAt(0);
  setDmLockNotice({ visible: false, dismissed: false, busy: false, error: null });
  session.abort(Object.assign(new Error("Messages locked"), { cancelled: true }));
  session = new AbortController();
}

function unlockErrorMessage(error) {
  if (error?.name === "RoturPermissionError")
    return "Rotur didn't allow Indigo to read your encrypted messages.";
  if (error?.code === "popup_blocked")
    return "Your browser blocked Rotur's window: allow pop-ups for Indigo, then try again.";
  if (error?.code === "closed" || error?.code === "access_denied" || error?.code === "aborted")
    return "The Rotur window closed before Indigo was allowed in.";
  if (error?.message === "Sign in from the registered HTTPS app first")
    return "Rotur only unlocks encrypted DMs on the https site, not on localhost.";
  return error?.message || "Couldn't unlock your encrypted messages.";
}

async function keepMe(rotur, signal) {
  const me = await rotur.e2ee.unlock(signal);
  signal.addEventListener("abort", () => {
    me.privateKey.fill(0);
    me.pqSeed.fill(0);
    me.history?.then((keys) => keys.forEach((k) => k.privateKey.fill(0)), () => {});
  });
  return Object.assign(me, { signal });
}

/**
 * Asks Rotur for the account key that opens the encrypted DMs. Rotur answers in a window of its
 * own, so this has to be called from a click: the alert's unlock button.
 */
export async function unlockDMs() {
  const rotur = tempState.rotur;
  const id = rotur?.user?.id;
  if (!id || dmLockNotice.busy) return false;
  const { signal } = session;
  setDmLockNotice({ busy: true, error: null });
  try {
    let me;
    try {
      me = await keepMe(rotur, signal);
    } catch (error) {
      if (error?.name !== "RoturPermissionError") throw error;
      // Signed in before Indigo asked for the encryption permission: Rotur has to grant that first.
      await error.request();
      me = await keepMe(rotur, signal);
    }
    if (signal.aborted || rotur.user?.id !== id) throw lockedError();
    mePromise = Promise.resolve(me);
    setDmLockNotice({ visible: false, busy: false, error: null });
    setDmUnlockedAt(Date.now());
    return true;
  } catch (error) {
    setDmLockNotice({
      busy: false,
      error: signal.aborted ? null : unlockErrorMessage(error),
    });
    return false;
  }
}

export function getMe() {
  if (mePromise) return mePromise;
  if (!dmLockNotice.visible && !dmLockNotice.dismissed) setDmLockNotice("visible", true);
  return Promise.reject(lockedError());
}

const knownIds = async (userId) => (await read(TRUST_KEY, {}))[userId] ?? [];

async function remember(userId, ids, signal) {
  const trust = await read(TRUST_KEY, {});
  signal.throwIfAborted();
  trust[userId] = [...new Set([...(trust[userId] ?? []), ...ids])];
  write(TRUST_KEY, trust);
}

function channelParticipants(channelName, conn = tempState?.conn) {
  const myName = conn?.me?.()?.username?.toLowerCase();
  const channels = conn?.channels?.() ?? [];
  const channel = channels.find((c) => c.name === channelName);

  const names = channel?.owner ? channel.members : [channel?.display_name];
  return (names ?? []).filter((name) => name && name.toLowerCase() !== myName);
}

const MAX_SEALED_LENGTH = 2000;

/** How many of these files, from the first, fit in one sealed message with this text. */
function filesThatFit(text, sentAt, files, readers) {
  const fits = (count) => {
    const body = oce5.encodeBody({ text, sentAt, files: files.slice(0, count) });
    return oce5.sealedLength(readers, body.length) <= MAX_SEALED_LENGTH;
  };
  let count = files.length;
  while (count > 0 && !fits(count)) count--;
  return count;
}

/** Shortening it is the way out, so this never leads to an offer to send it unencrypted. */
const tooLong = (message) => Object.assign(new Error(message), { tooLong: true });

/**
 * Seals a message for everyone in its conversation. With `canSplit`, files that don't fit are left
 * out: `count` is how many it carries, from the first. `continued` is for the files left out of
 * another, which has to carry at least one, or they'd never all be sent.
 */
export async function sealOutgoing(text, where, files = [], { canSplit = false, continued = false, conn = tempState?.conn } = {}) {
  const me = await getMe();
  const readers = [];
  const changed = [];
  const accepted = [];

  const to = channelParticipants(where?.channel, conn);
  if (!to.length) throw new Error("No DM recipients");
  for (const name of to) {
    const { userId, active: keys } = await tempState.rotur.e2ee.keys(name, { signal: me.signal });
    if (keys.length === 0) throw new Error(`${name} hasn't turned on encryption`);

    const ids = keys.map((key) => key.keyId);
    const known = await knownIds(userId);
    if (known.length > 0 && ids.some((id) => !known.includes(id))) changed.push(name);

    accepted.push([userId, ids]);
    readers.push(...keys);
  }

  if (changed.length > 0) {
    const proceed = await window.confirm(
      `${changed.join(", ")} ${changed.length > 1 ? "have" : "has"} new encryption keys, for example a new device.\n\nSend to the new keys anyway?`,
    );
    if (!proceed) {
      const error = new Error("Cancelled");
      error.cancelled = true;
      throw error;
    }
  }
  me.signal.throwIfAborted();
  for (const [userId, ids] of accepted) await remember(userId, ids, me.signal);

  const sentAt = Date.now();
  let count = files.length;
  const readerCount = new Set([me.keyId, ...readers.map((key) => key.keyId)]).size;
  if (canSplit) {
    count = filesThatFit(text, sentAt, files, readerCount);
    const next = files[count];
    if (next && ((continued && count === 0) || !filesThatFit("", sentAt, [next], readerCount))) {
      throw tooLong(`the details of ${next.name} are too long to encrypt`);
    }
  }

  const body = { text, sentAt, files: files.slice(0, count) };
  if (oce5.sealedLength(readerCount, oce5.encodeBody(body).length) > MAX_SEALED_LENGTH)
    throw tooLong("too long to encrypt, shorten or split it");
  me.signal.throwIfAborted();
  const { content, embeds } = await tempState.rotur.e2ee.encryptDM(me, { ...where, ...body, to, readers });
  me.signal.throwIfAborted();
  return { content, embeds, count };
}

async function inspect(message, { senderUserId, senderKeyId, sentAt }, signal) {
  const warnings = [];
  const known = await knownIds(senderUserId);
  if (known.length > 0 && !known.includes(senderKeyId)) {
    warnings.push("Sent with a key you haven't seen from this person before");
  }
  await remember(senderUserId, [senderKeyId], signal);

  // The oce5 envelope carries the 12-byte nonce just after its version and sender reference.
  const nonceText = oce5.b64encode(oce5.parse(message.content).subarray(13, 25));
  const seen = await read(SEEN_KEY, {});
  signal.throwIfAborted();
  if (seen[nonceText] && seen[nonceText] !== String(message.id)) {
    warnings.push("This is a replay of another message");
  } else {
    seen[nonceText] = String(message.id);
    const names = Object.keys(seen);
    for (const name of names.slice(0, Math.max(0, names.length - MAX_SEEN))) delete seen[name];
    write(SEEN_KEY, seen);
  }

  const raw = Number(message.edited_at ?? message.timestamp);
  const serverMs = raw < 1e12 ? raw * 1000 : raw;
  if (Number.isFinite(serverMs) && Math.abs(sentAt - serverMs) > MAX_SKEW_MS) {
    warnings.push("Its sent time is far from the server's time");
  }

  return warnings;
}

const HIDDEN = {
  unsigned: "it isn't signed, so it may not be from who the server says",
  invalid: "its signature doesn't match, so it may not be from who the server says",
  unavailable: "its signature couldn't be checked just now",
};

/**
 * Opens a sealed message. `servers` are the names it may have been sealed under, and `signed` is
 * what checking its signature gave: "verified", "unsigned", "invalid", "unavailable", or
 * "not-needed" where the server doesn't take signatures.
 */
export async function openIncoming(message, { servers, ...where }, signed) {
  const sealed = message.content;

  try {
    const me = await getMe();
    const { decryptDM } = tempState.rotur.e2ee;
    let body, failure;
    for (const server of servers) {
      const context = { sender: message.user, signal: me.signal, server, ...where };
      try {
        body = await decryptDM(me, message, context);
      } catch (error) {
        if (error.message !== "Not encrypted for this reader" || message._pq || message.embeds?.some((e) => e?.metadata?.oce6)) {
          failure = error;
          continue;
        }
        me.signal.throwIfAborted();
        me.history ??= historyKeys(me).catch((err) => { me.history = null; throw err; });
        body = await decryptDM(await me.history, message, context).catch((err) => { failure = err; });
      }
      if (body) break;
    }
    me.signal.throwIfAborted();
    if (!body) throw failure;
    if (signed === "verified" || signed === "not-needed") {
      // Only a trusted message may add to the known keys and the replay log.
      const warnings = await inspect(message, body, me.signal);
      me.signal.throwIfAborted();
      const byUrl = new Map(body.files.map((f) => [f.url, f]));
      const attachments = (message.attachments ?? [])
        .filter((a) => byUrl.has(a.url))
        .map((a) => ({ ...a, _file: byUrl.get(a.url) }));
      return { ...message, sealed, signed, attachments, embeds: [], content: body.text, e2ee: { state: "ok", warnings } };
    }
    const reason = HIDDEN[signed] ?? HIDDEN.invalid;
    return {
      ...message,
      sealed,
      signed,
      attachments: [],
      embeds: [],
      content: `🔒 Hidden: ${reason}`,
      e2ee: { state: "untrusted", reveal: body.text, warnings: [] },
    };
  } catch (error) {
    const locked = !!error.locked;
    return {
      ...message,
      sealed,
      signed,
      attachments: [],
      embeds: [],
      content: `🔒 Can't decrypt this message: ${error.message}`,
      e2ee: {
        state: "failed",
        warnings: [],
        locked,
        // What opening it again after unlocking needs, since the message shown here has none of it.
        ...(locked && { source: { attachments: message.attachments ?? [], embeds: message.embeds ?? [] } }),
      },
    };
  }
}
