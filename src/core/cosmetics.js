import { tempState } from "../App.jsx";
import { patchConnectionMembers } from "./server_connection.jsx";

const pendingCosmeticsFetches = new Set();
const loadedCosmeticsAt = new Map();
const COSMETICS_TTL = 5 * 60 * 1000;
// what we last saw active for each user, so a member list that gets replaced
// (users_list / users_online / cache hydration) gets its cosmetics back
// without another network round trip
const knownCosmetics = new Map();

function isFresh(key) {
  const at = loadedCosmeticsAt.get(key);
  return at != null && Date.now() - at < COSMETICS_TTL;
}

export function hasUserCosmetics(username) {
  if (!username) return false;
  const membersList = tempState?.conn?.members?.() ?? [];
  const member = membersList.find(
    (m) =>
      m.username === username ||
      m.username?.toLowerCase() === username.toLowerCase()
  );
  return !!(member && member.cosmetics && Object.keys(member.cosmetics).length > 0);
}

export function getUserTypingText(username) {
  if (!username) return null;
  const membersList = tempState?.conn?.members?.() ?? [];
  const member = membersList.find(
    (m) =>
      m.username === username ||
      m.username?.toLowerCase() === username.toLowerCase()
  );
  return member?.cosmetics?.typing_indicator?.typing_text || null;
}

// the nameplate cosmetic image for a member, using the still thumb when
// the nameplate is not animated (or the full image when it is)
export function nameplateFor(member) {
  if (!member || member.cracked || !member.cosmetics) return null;
  const plate = member.cosmetics.nameplate;
  if (!plate) return null;
  const isHttps = (value) =>
    typeof value === "string" && value.startsWith("https://");
  const still = isHttps(plate.thumb_url) ? plate.thumb_url : undefined;
  const full = isHttps(plate.image_url) ? plate.image_url : undefined;
  const src = plate.animated === false ? still || full : full || still;
  return src ? { src, still } : null;
}

export function getUserDisplayName(username) {
  if (!username) return null;
  const membersList = tempState?.conn?.members?.() ?? [];
  const member = membersList.find(
    (m) =>
      m.username === username ||
      m.username?.toLowerCase() === username.toLowerCase()
  );
  return member?.nickname || member?.display_name || username;
}

function extractCosmetics(activeCosmetics) {
  if (!activeCosmetics || typeof activeCosmetics !== "object") return null;
  const result = {};
  for (const [key, cosmetic] of Object.entries(activeCosmetics)) {
    if (!cosmetic) continue;
    const filtered = {
      id: cosmetic.id,
      name: cosmetic.name,
      cosmetic_type: cosmetic.cosmetic_type,
      image_url: cosmetic.image_url,
      tier: cosmetic.tier,
    };
    if (cosmetic.raw_url !== undefined) {
      filtered.raw_url = cosmetic.raw_url;
    }
    if (cosmetic.poster_url !== undefined) {
      filtered.poster_url = cosmetic.poster_url;
    }
    if (cosmetic.typing_text !== undefined) {
      filtered.typing_text = cosmetic.typing_text;
    }
    if (cosmetic.thumb_url !== undefined) {
      filtered.thumb_url = cosmetic.thumb_url;
    }
    if (cosmetic.animated !== undefined) {
      filtered.animated = cosmetic.animated;
    }
    result[key] = filtered;
  }
  return result;
}

function mergeCosmetics(existing, extracted) {
  const result = { ...(existing || {}) };
  for (const [key, val] of Object.entries(extracted)) {
    result[key] = {
      ...(result[key] || {}),
      ...val,
    };
  }
  return result;
}

function sameValue(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  return aKeys.every((key) => sameValue(a[key], b[key]));
}

function patchCosmetics(username, extracted) {
  patchConnectionMembers(username, (member) => {
    const merged = mergeCosmetics(member.cosmetics, extracted);
    // returning nothing keeps patchConnectionMembers from creating a new
    // member object (and a new members array) when nothing actually changed
    if (sameValue(member.cosmetics, merged)) return null;
    return { cosmetics: merged };
  });
}

function applyCosmetics(username, activeCosmetics) {
  const extracted = extractCosmetics(activeCosmetics);
  if (!extracted) return;
  knownCosmetics.set(username.toLowerCase(), extracted);
  patchCosmetics(username, extracted);
}

// puts the cosmetics we already know about back on a member, for when the
// server sent a fresh member list without them
function applyKnownCosmetics(username) {
  if (!username) return;
  const extracted = knownCosmetics.get(username.toLowerCase());
  if (extracted) patchCosmetics(username, extracted);
}

export async function fetchUserCosmetics(username, { force = false } = {}) {
  if (!username) return;
  const key = username.toLowerCase();
  if (pendingCosmeticsFetches.has(key)) return;
  if (!force && isFresh(key)) {
    applyKnownCosmetics(username);
    return;
  }
  pendingCosmeticsFetches.add(key);

  try {
    const res = await fetch(
      `https://api.rotur.dev/v3/users/${encodeURIComponent(username)}/cosmetics`
    );
    if (!res.ok) return;

    const data = await res.json();
    if (!data || typeof data !== "object") return;

    const activeCosmetics =
      data.active_cosmetics ||
      data[username]?.active_cosmetics ||
      data[key]?.active_cosmetics;

    loadedCosmeticsAt.set(key, Date.now());
    if (!activeCosmetics) return;

    applyCosmetics(username, activeCosmetics);
  } catch (err) {
    console.error("Failed to fetch user cosmetics:", err);
  } finally {
    pendingCosmeticsFetches.delete(key);
  }
}

export function refreshUserCosmetics(username) {
  if (!username) return;
  const key = username.toLowerCase();
  loadedCosmeticsAt.delete(key);
  fetchUserCosmetics(username, { force: true });
}

export async function fetchCosmeticsForUsers(usernames) {
  if (!usernames || usernames.length === 0) return;

  const needed = [];
  const keys = [];
  for (const name of usernames) {
    if (!name) continue;
    const key = name.toLowerCase();
    if (pendingCosmeticsFetches.has(key)) continue;
    if (isFresh(key)) {
      // already fetched: put the known cosmetics back on the member (a fresh
      // member list from the server comes without them)
      applyKnownCosmetics(name);
      continue;
    }
    pendingCosmeticsFetches.add(key);
    needed.push(name);
    keys.push(key);
  }
  if (needed.length === 0) return;

  try {
    const CHUNK = 100;
    for (let i = 0; i < needed.length; i += CHUNK) {
      const res = await fetch("https://api.rotur.dev/v3/users/cosmetics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ usernames: needed.slice(i, i + CHUNK) }),
      });

      if (!res.ok) continue;

      const data = await res.json();
      if (!data || typeof data !== "object") continue;

      const now = Date.now();
      for (const key of keys.slice(i, i + CHUNK)) {
        loadedCosmeticsAt.set(key, now);
      }

      for (const [key, val] of Object.entries(data)) {
        if (!val) continue;
        const uname = val.username || key;
        const activeCosmetics =
          val.active_cosmetics ||
          val[uname]?.active_cosmetics ||
          val[key.toLowerCase()]?.active_cosmetics;

        if (activeCosmetics) applyCosmetics(uname, activeCosmetics);
      }
    }
  } catch (err) {
    console.error("Failed to fetch cosmetics:", err);
  } finally {
    for (const key of keys) pendingCosmeticsFetches.delete(key);
  }
}
