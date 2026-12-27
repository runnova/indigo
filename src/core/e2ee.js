import { x25519 } from "@noble/curves/ed25519.js";
import * as oce5 from "./oce5";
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
  return me ? [me, ...(me.extra ?? [])] : [];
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

async function restore({ vault }) {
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

  const { userId, keys: listed } = await keysOf(tempState.conn.me().username);
  const listedIds = new Set(await Promise.all(listed.map((k) => oce5.keyId(k))));
  const flags = await Promise.all(
    entries.map(async (k) => listedIds.has(await oce5.keyId(oce5.b64decode(k.publicKey)))),
  );
  const [main, ...extra] = entries.filter((_, i) => flags[i]).sort((a, b) => a.createdAt - b.createdAt);
  if (!main) return false;

  write(ME_KEY, { userId, ...main, acceptedKeys: extra.map((k) => k.publicKey), extra });
  return true;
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
  if (file.size + 16 > max) throw new Error("File too large");
  const plain = new Uint8Array(await file.arrayBuffer());
  const padded = new Uint8Array(Math.max(plain.length, Math.min(oce5.padme(plain.length, 256), max - 16)));
  padded.set(plain);
  const key = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  const bytes = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, padded));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const record = await upload(new File([bytes], "file", { type: "application/octet-stream" }));
  if (sealedUploads.has(record.url)) throw new Error("The server gave two files the same address");
  const bitmap = file.type.startsWith("image/") ? await createImageBitmap(file).catch(() => null) : null;
  const _file = {
    url: record.url,
    key,
    iv,
    hash,
    name: file.name,
    type: file.type || "application/octet-stream",
    size: plain.length,
    width: bitmap?.width ?? 0,
    height: bitmap?.height ?? 0,
  };
  bitmap?.close();
  rememberSealed(record.url, { file, key });
  return { ...record, _file };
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
  const bytes = oce5.concat(...chunks);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (oce5.b64encode(hash) !== oce5.b64encode(entry.hash)) throw new Error("File was changed on the server");
  const aes = await crypto.subtle.importKey("raw", entry.key, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: entry.iv }, aes, bytes));
  if (entry.size > plain.length) throw new Error("File entry is wrong");
  const type = safeType(entry.type);
  return { url: URL.createObjectURL(new Blob([plain.slice(0, entry.size)], { type })), type };
}

async function publishKey() {
  if (!tempState?.rotur?.token) throw new Error("Not signed in to Rotur");

  const privateKey = x25519.utils.randomSecretKey();
  const publicKey = x25519.getPublicKey(privateKey);

  const { user_id, created_at } = await tempState.rotur._http.request(
    "POST",
    "/me/encryption-keys",
    { public_key: oce5.b64encode(publicKey), name: "originChats web" },
  );

  write(ME_KEY, {
    userId: user_id,
    privateKey: oce5.b64encode(privateKey),
    publicKey: oce5.b64encode(publicKey),
    createdAt: created_at,
    acceptedKeys: [],
  });
}

const decode = (k) => ({ privateKey: oce5.b64decode(k.privateKey), publicKey: oce5.b64decode(k.publicKey) });

async function loadMe() {
  if (!(await read(ME_KEY, null))) {
    const current = await readVault();
    if (!(current && (await restore(current)))) {
      await publishKey();
      await backUp().catch(console.error);
    }
  }
  const stored = await read(ME_KEY, null);
  return {
    userId: stored.userId,
    ...decode(stored),
    createdAt: stored.createdAt,
    acceptedKeys: (stored.acceptedKeys ?? []).map((key) => oce5.b64decode(key)),
    keys: [stored, ...(stored.extra ?? [])].map(decode),
  };
}

let mePromise = null;

export function getMe() {
  mePromise ??= loadMe().catch((error) => {
    setTimeout(() => (mePromise = null), 30000);
    throw error;
  });
  return mePromise;
}
async function keysOf(username) {
  const res = await fetch(`${API}/v2/users/${encodeURIComponent(username)}/encryption-keys`);
  if (!res.ok) throw new Error(`Rotur couldn't list ${username}'s keys`);

  const list = await res.json();
  if (list.username.toLowerCase() !== username.toLowerCase()) throw new Error("Not who we asked for");

  const keys = [];
  for (const key of list.keys) {
    try {
      const publicKey = oce5.b64decode(key.public_key);
      if (oce5.usable(publicKey) && (await oce5.keyId(publicKey)) === key.key_id) keys.push(publicKey);
    } catch {}
  }
  return { userId: list.user_id, keys };
}

async function senderOf(content, user) {
  const id = oce5.senderKeyId(content);

  const res = await fetch(
    `${API}/v2/users/${encodeURIComponent(user)}/encryption-keys/${encodeURIComponent(id)}`
  );

  if (res.status === 410) {
    throw new Error("The key it was sent with was revoked");
  }

  if (!res.ok) {
    throw new Error("Rotur doesn't know the key it was sent with");
  }

  const key = await res.json();
  const publicKey = oce5.b64decode(key.public_key);

  if (
    (await oce5.keyId(publicKey)) !== id ||
    !key.user_id ||
    key.revoked_at ||
    !oce5.usable(publicKey)
  ) {
    throw new Error("Rotur's answer isn't the key it was sent with");
  }

  return {
    userId: key.user_id,
    username: key.username,
    publicKey
  };
}

const knownIds = async (userId) => (await read(TRUST_KEY, {}))[userId] ?? [];

async function remember(userId, ids) {
  const trust = await read(TRUST_KEY, {});
  trust[userId] = [...new Set([...(trust[userId] ?? []), ...ids])];
  write(TRUST_KEY, trust);
}

function channelParticipants(channelName, conn = tempState?.conn) {
  const myName = conn?.me?.()?.username?.toLowerCase();
  const channels = conn?.channels?.() ?? [];
  const channel = channels.find((c) => c.name === channelName);

  if (channel?.display_name) {
    const name = channel.display_name.trim();
    if (name.toLowerCase() !== myName) return [name];
  }

  return (conn?.members?.() ?? [])
    .map((member) => member.username)
    .filter((name) => name && name.toLowerCase() !== myName);
}

async function acceptOwnKeys(me) {
  const name = tempState?.conn?.me?.()?.username;
  if (!name) return me.acceptedKeys;
  const { keys } = await keysOf(name);
  const have = await Promise.all([me.publicKey, ...me.acceptedKeys].map((k) => oce5.keyId(k)));
  const ids = await Promise.all(keys.map((k) => oce5.keyId(k)));
  const fresh = keys.filter((_, i) => !have.includes(ids[i]));
  if (!fresh.length) return me.acceptedKeys;
  if (!await window.confirm(`Your account has ${fresh.length} other encryption key(s), such as another device. Are they all yours?`)) return me.acceptedKeys;
  const stored = await read(ME_KEY, {});
  stored.acceptedKeys = [...(stored.acceptedKeys ?? []), ...fresh.map((k) => oce5.b64encode(k))];
  write(ME_KEY, stored);
  mePromise = null;
  return [...me.acceptedKeys, ...fresh];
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
  const readers = [me.publicKey, ...(await acceptOwnKeys(me))];
  const changed = [];
  const accepted = [];

  for (const name of channelParticipants(where?.channel, conn)) {
    const { userId, keys } = await keysOf(name);
    if (keys.length === 0) throw new Error(`${name} hasn't turned on encryption`);

    const ids = await Promise.all(keys.map((key) => oce5.keyId(key)));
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
  for (const [userId, ids] of accepted) await remember(userId, ids);

  const sentAt = Date.now();
  let count = files.length;
  if (canSplit) {
    const readerCount = new Set(await Promise.all(readers.map((key) => oce5.keyId(key)))).size;
    count = filesThatFit(text, sentAt, files, readerCount);
    const next = files[count];
    if (next && ((continued && count === 0) || !filesThatFit("", sentAt, [next], readerCount))) {
      throw tooLong(`the details of ${next.name} are too long to encrypt`);
    }
  }

  const body = { text, sentAt, files: files.slice(0, count) };
  const context = { sender: me.userId, ...where };
  const content = await oce5.seal(body, me.privateKey, me.publicKey, readers, context);
  if ([...content].length > MAX_SEALED_LENGTH) throw tooLong("too long to encrypt, shorten or split it");
  return { content, count };
}

async function inspect(message, sender, nonce, body) {
  const warnings = [];

  const keyId = await oce5.keyId(sender.publicKey);
  const known = await knownIds(sender.userId);
  if (known.length > 0 && !known.includes(keyId)) {
    warnings.push("Sent with a key you haven't seen from this person before");
  }
  await remember(sender.userId, [keyId]);

  const nonceText = typeof nonce === "string" ? nonce : oce5.b64encode(nonce);
  const seen = await read(SEEN_KEY, {});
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
  if (Number.isFinite(serverMs) && Math.abs(body.sentAt - serverMs) > MAX_SKEW_MS) {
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
    const sender = await senderOf(sealed, message.author_id ?? message.user.toLowerCase());
    if (message.author_id && message.author_id !== sender.userId) {
      throw new Error("Sent with someone else's key");
    }

    let opened;
    let failure = new Error("not sealed for this key");
    for (const server of servers) {
      const context = { sender: sender.userId, server, ...where };
      for (const k of me.keys) {
        if (opened) break;
        try {
          opened = await oce5.open(sealed, k.privateKey, k.publicKey, sender.publicKey, context);
        } catch (error) {
          if (error.message !== "not sealed for this key") failure = error;
        }
      }
    }
    if (!opened) throw failure;
    const { body, nonce } = opened;
    const theirs = sender.username.toLowerCase() === message.user.toLowerCase();
    if (theirs && (signed === "verified" || signed === "not-needed")) {
      // Only a trusted message may add to the known keys and the replay log.
      const warnings = await inspect(message, sender, nonce, body);
      const byUrl = new Map(body.files.map((f) => [f.url, f]));
      const attachments = (message.attachments ?? [])
        .filter((a) => byUrl.has(a.url))
        .map((a) => ({ ...a, _file: byUrl.get(a.url) }));
      return { ...message, sealed, signed, attachments, embeds: [], content: body.text, e2ee: { state: "ok", warnings } };
    }
    const reason = theirs
      ? HIDDEN[signed] ?? HIDDEN.invalid
      : `its key is ${sender.username}'s, not ${message.user}'s as the server shows`;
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
    return {
      ...message,
      sealed,
      signed,
      attachments: [],
      embeds: [],
      content: `🔒 Can't decrypt this message: ${error.message}`,
      e2ee: { state: "failed", warnings: [] },
    };
  }
}
