// Avatar URLs for Rotur accounts and accounts from other home servers.
//
// Rotur accounts have bare usernames and use avatars.rotur.dev. An account
// from another home server is named `<username>~<host>`; the chat server puts
// its avatar URL in `pfp` (from the home server's `.well-known/originchats`
// `avatar` template, or the chat server's own `/avatar/<username>` redirect
// until that document has been fetched). Its overlays, banners and video
// backgrounds don't exist, so those helpers return null for those accounts.

export const ROTUR_AVATAR_BASE = "https://avatars.rotur.dev";

const USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function looksLikeUserId(value) {
  return typeof value === "string" && USER_ID.test(value.trim());
}

function roturName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || USER_ID.test(name)) return null;
  return name;
}

const HTTP_URL = /^https?:\/\//i;

export function isHttpUrl(value) {
  return typeof value === "string" && HTTP_URL.test(value);
}

export function normalizeHost(value) {
  if (typeof value !== "string") return null;
  const host = value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "")
    .toLowerCase();
  if (!host) return null;
  return host.replace(/:443$/, "");
}

// Splits `<part>~<host>` into { local, host }, or null for a bare username.
export function splitHomeserverUsername(username) {
  if (typeof username !== "string") return null;
  const index = username.lastIndexOf("~");
  if (index <= 0 || index === username.length - 1) return null;
  return {
    local: username.slice(0, index),
    host: username.slice(index + 1),
  };
}

export function usernameOf(userOrName) {
  if (typeof userOrName === "string") return userOrName;
  if (!userOrName || typeof userOrName !== "object") return "";
  return userOrName.username ?? userOrName.user ?? userOrName.name ?? "";
}

// The home server host for a non-Rotur account, or null for a Rotur one.
export function homeServerHost(userOrName) {
  return splitHomeserverUsername(usernameOf(userOrName))?.host ?? null;
}

export function isHomeserverAccount(userOrName) {
  return homeServerHost(userOrName) !== null;
}

// The account's id on its home server. The chat server's user `id` is
// `<id>~<host>`; the local part of the username is only a fallback.
export function homeLocalId(userOrName) {
  if (userOrName && typeof userOrName === "object") {
    const cooked = splitHomeserverUsername(userOrName.id);
    if (cooked) return cooked.local;
  }
  return splitHomeserverUsername(usernameOf(userOrName))?.local ?? null;
}

let activeServerSrc = () => null;

// Registered by state.js so a missing `serverSrc` falls back to the open
// server (its `/avatar/<username>` endpoint serves home-server accounts).
export function setActiveServerSrcResolver(fn) {
  activeServerSrc = typeof fn === "function" ? fn : () => null;
}

export function resolveServerSrc(serverSrc) {
  return normalizeHost(serverSrc) ?? normalizeHost(activeServerSrc());
}

export function withPfpVersion(url, version) {
  if (!url || version == null || version === "") return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`;
}

export function roturAvatarUrl(username) {
  const name = roturName(username);
  if (!name) return null;
  return `${ROTUR_AVATAR_BASE}/${encodeURIComponent(name)}`;
}

export function stillAvatarUrl(url) {
  if (!isHttpUrl(url)) return null;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname !== new URL(ROTUR_AVATAR_BASE).hostname) return null;
  // Overlays, banners and the other cosmetic renders have no still version.
  if (!/^\/[^/.][^/]*$/.test(parsed.pathname)) return null;
  parsed.searchParams.set("no_animate", "1");
  return parsed.href;
}

export function serverAvatarUrl(username, serverSrc) {
  if (!username) return null;
  const src = resolveServerSrc(serverSrc);
  if (!src) return null;
  return `https://${src}/avatar/${encodeURIComponent(username)}`;
}

// Resolves an avatar for a user/member object, a message-ish object or a bare
// username. opts: { serverSrc, pfp, username, version }.
export function avatarUrl(input, opts = {}) {
  const user = input && typeof input === "object" ? input : null;
  const username = opts.username ?? usernameOf(input);
  const rawPfp = opts.pfp ?? (user ? (user.pfp ?? user.avatar) : undefined);

  let url = null;
  if (isHttpUrl(rawPfp)) {
    url = rawPfp;
  } else if (typeof rawPfp === "string" && rawPfp.startsWith("/")) {
    const src = resolveServerSrc(opts.serverSrc);
    if (src) url = `https://${src}${rawPfp}`;
  }

  if (!url) {
    url = isHomeserverAccount(username)
      ? serverAvatarUrl(username, opts.serverSrc)
      : roturAvatarUrl(username);
  }

  return withPfpVersion(url, opts.version ?? opts.pfpVersion);
}

export function overlayUrl(username, overlay) {
  if (isHttpUrl(overlay)) return overlay;
  const name = roturName(username);
  if (!name || isHomeserverAccount(name)) return null;
  return `${ROTUR_AVATAR_BASE}/.overlay/${encodeURIComponent(name)}`;
}

export function roturBannerUrl(username) {
  const name = roturName(username);
  if (!name || isHomeserverAccount(name)) return null;
  return `${ROTUR_AVATAR_BASE}/.banners/${encodeURIComponent(name)}`;
}

export function roturBackgroundUrl(username) {
  const name = roturName(username);
  if (!name || isHomeserverAccount(name)) return null;
  return `${ROTUR_AVATAR_BASE}/.backgrounds/${encodeURIComponent(name)}`;
}
