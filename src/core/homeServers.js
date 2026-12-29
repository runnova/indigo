// Profiles for accounts from home servers other than Rotur.
//
// The chat server puts the profile URL (built from the home server's
// `.well-known/originchats` `profile` template) on the user object as
// `profile`. The browser fetches it directly; it returns only display_name,
// bio, pronouns, created, pfp and banner.

import {
  homeLocalId,
  isHomeserverAccount,
  isHttpUrl,
  splitHomeserverUsername,
  usernameOf,
} from "./avatars.js";

const PROFILE_TTL_MS = 60_000;
const profileCache = new Map();

export function homeProfileUrl(userOrName, username) {
  const name = username ?? usernameOf(userOrName);
  const split = splitHomeserverUsername(name);
  if (!split) return null;

  const template =
    userOrName && typeof userOrName === "object" && typeof userOrName.profile === "string"
      ? userOrName.profile.trim()
      : "";
  if (!template) return null;

  const localId = homeLocalId(userOrName) ?? split.local;
  let url = template.replaceAll("%userid%", encodeURIComponent(localId));
  if (url.startsWith("/")) url = `https://${split.host}${url}`;
  return isHttpUrl(url) ? url : null;
}

export function normalizeHomeProfile(data) {
  if (!data || typeof data !== "object") return null;
  const str = (value) =>
    typeof value === "string" && value.trim() ? value : undefined;
  const num = (value) =>
    typeof value === "number" && Number.isFinite(value) ? value : undefined;

  let created = num(data.created);
  if (created != null && created < 1e12) created *= 1000;

  return {
    display_name: str(data.display_name),
    bio: str(data.bio),
    pronouns: str(data.pronouns),
    created,
    pfp: str(data.pfp),
    banner: str(data.banner),
  };
}

export function fetchHomeProfile(url) {
  if (!url) return Promise.resolve(null);

  const now = Date.now();
  const cached = profileCache.get(url);
  if (cached && cached.expires > now) return cached.promise;

  const promise = (async () => {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        mode: "cors",
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      return normalizeHomeProfile(data);
    } catch {
      return null;
    }
  })();

  profileCache.set(url, { expires: now + PROFILE_TTL_MS, promise });
  return promise;
}

export { isHomeserverAccount };
