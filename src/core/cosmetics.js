import { tempState } from "../App.jsx";

const pendingCosmeticsFetches = new Set();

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
    result[key] = filtered;
  }
  return result;
}

function enrichMemberCosmetics(member, activeCosmetics) {
  const extracted = extractCosmetics(activeCosmetics);
  if (!extracted) return false;
  if (!member.cosmetics) {
    member.cosmetics = {};
  }
  for (const [key, val] of Object.entries(extracted)) {
    member.cosmetics[key] = {
      ...(member.cosmetics[key] || {}),
      ...val,
    };
  }
  return true;
}

export async function fetchUserCosmetics(username) {
  if (!username || pendingCosmeticsFetches.has(username)) return;
  pendingCosmeticsFetches.add(username);

  try {
    const res = await fetch(
      `https://api.rotur.dev/v3/users/${encodeURIComponent(username)}/cosmetics`
    );
    if (!res.ok) {
      pendingCosmeticsFetches.delete(username);
      return;
    }

    const data = await res.json();
    if (!data || typeof data !== "object") return;

    const activeCosmetics =
      data.active_cosmetics ||
      data[username]?.active_cosmetics ||
      data[username.toLowerCase()]?.active_cosmetics;

    if (!activeCosmetics) return;

    let membersList = tempState?.conn?.members?.() ?? [];
    let updated = false;

    let member = membersList.find(
      (m) =>
        m.username === username ||
        m.username?.toLowerCase() === username.toLowerCase()
    );

    if (!member) {
      member = { username, cosmetics: {} };
      membersList.push(member);
      updated = true;
    }

    if (enrichMemberCosmetics(member, activeCosmetics)) {
      updated = true;
    }

    if (updated) {
      if (typeof tempState?.conn?.setMembers === "function") {
        tempState.conn.setMembers([...membersList]);
      } else if (tempState?.conn?._setMembers) {
        tempState.conn._setMembers([...membersList]);
      }
    }
  } catch (err) {
    pendingCosmeticsFetches.delete(username);
    console.error("Failed to fetch user cosmetics:", err);
  }
}

export async function fetchCosmeticsForUsers(usernames) {
  if (!usernames || usernames.length === 0) return;

  const needed = usernames.filter(
    (name) => name && !pendingCosmeticsFetches.has(name)
  );
  if (needed.length === 0) return;

  for (const name of needed) {
    pendingCosmeticsFetches.add(name);
  }

  try {
    const res = await fetch("https://api.rotur.dev/v3/users/cosmetics", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ usernames: needed }),
    });

    if (!res.ok) {
      for (const name of needed) {
        pendingCosmeticsFetches.delete(name);
      }
      return;
    }

    const data = await res.json();
    if (!data || typeof data !== "object") return;

    let membersList = tempState?.conn?.members?.() ?? [];
    let updated = false;

    for (const [key, val] of Object.entries(data)) {
      if (!val) continue;
      const uname = val.username || key;
      let member = membersList.find(
        (m) =>
          m.username === uname ||
          m.username?.toLowerCase() === uname.toLowerCase()
      );
      if (!member) {
        member = { username: uname, cosmetics: {} };
        membersList.push(member);
        updated = true;
      }
    }

    for (const member of membersList) {
      const userData =
        data[member.username] ||
        (member.username ? data[member.username.toLowerCase()] : null);

      if (userData?.active_cosmetics) {
        if (enrichMemberCosmetics(member, userData.active_cosmetics)) {
          updated = true;
        }
      }
    }

    if (updated) {
      if (typeof tempState?.conn?.setMembers === "function") {
        tempState.conn.setMembers([...membersList]);
      } else if (tempState?.conn?._setMembers) {
        tempState.conn._setMembers([...membersList]);
      }
    }
  } catch (err) {
    for (const name of needed) {
      pendingCosmeticsFetches.delete(name);
    }
    console.error("Failed to fetch cosmetics:", err);
  }
}
