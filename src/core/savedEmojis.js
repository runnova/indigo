import { state, setState } from "../state.js";
import { serverEmojis } from "./server_connection.jsx";

export function savedEmojiKey(emoji) {
  if (!emoji) return "";
  if (emoji.type === "native") return `native:${emoji.char}`;
  return `custom:${emoji.host}/${emoji.id}`;
}

function serverEmojiMeta(host, id) {
  const list = serverEmojis?.[host];
  if (!list) return null;

  if (Array.isArray(list)) {
    const hit = list.find(
      (emoji) =>
        String(emoji?.id ?? emoji?.fileName ?? "") === String(id) ||
        String(emoji?.fileName ?? "") === String(id),
    );
    if (!hit) return null;
    return { name: hit.name, fileName: hit.fileName };
  }

  const direct = list[id] ?? list[String(id)];
  if (direct) return { name: direct.name, fileName: direct.fileName };

  for (const emoji of Object.values(list)) {
    if (String(emoji?.id) === String(id)) {
      return { name: emoji.name, fileName: emoji.fileName };
    }
  }

  return null;
}

export function customSavedEmoji(host, id, meta = {}) {
  const known = serverEmojiMeta(host, id) ?? {};
  const name = meta.name ?? known.name ?? id;
  const fileName = meta.fileName ?? known.fileName ?? null;

  return {
    type: "custom",
    host,
    id,
    name,
    ...(fileName ? { fileName } : {}),
  };
}

export function nativeSavedEmoji(char) {
  return { type: "native", char };
}

export function isEmojiSaved(emoji) {
  const key = savedEmojiKey(emoji);
  if (!key) return false;
  return (state.savedEmojis ?? []).some((entry) => savedEmojiKey(entry) === key);
}

export function addSavedEmoji(emoji) {
  if (!emoji) return false;

  const key = savedEmojiKey(emoji);
  if (!key) return false;

  let added = false;
  setState("savedEmojis", (prev) => {
    const list = prev ?? [];
    if (list.some((entry) => savedEmojiKey(entry) === key)) return list;
    added = true;
    return [...list, emoji];
  });

  return added;
}

export function removeSavedEmoji(emoji) {
  const key = typeof emoji === "string" ? emoji : savedEmojiKey(emoji);
  if (!key) return;
  setState("savedEmojis", (prev) =>
    (prev ?? []).filter((entry) => savedEmojiKey(entry) !== key),
  );
}

export function clearSavedEmojis() {
  setState("savedEmojis", []);
}

function serverEmojiEntries(src) {
  const list = serverEmojis[src];
  if (!list) return [];

  if (Array.isArray(list)) {
    return list.flatMap((emoji) => {
      const id = emoji?.id ?? emoji?.fileName;
      if (!id) return [];
      return [
        customSavedEmoji(src, id, {
          name: emoji.name,
          fileName: emoji.fileName,
        }),
      ];
    });
  }

  return Object.entries(list).flatMap(([id, emoji]) => {
    const emojiId = emoji?.id ?? id;
    if (!emojiId) return [];
    return [
      customSavedEmoji(src, emojiId, {
        name: emoji.name,
        fileName: emoji.fileName,
      }),
    ];
  });
}

export function saveServerEmojis(src) {
  const entries = serverEmojiEntries(src);
  if (!entries.length) return 0;

  let added = 0;
  setState("savedEmojis", (prev) => {
    const list = prev ?? [];
    const seen = new Set(list.map(savedEmojiKey));
    const next = [...list];

    for (const entry of entries) {
      const key = savedEmojiKey(entry);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(entry);
      added++;
    }

    return added ? next : list;
  });

  return added;
}
