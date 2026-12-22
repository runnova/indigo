import { HiOutlineBookmark, HiOutlineTrash } from "solid-icons/hi";
import SystemContextMenu from "../components/Systemcontextmenu.js";
import {
  addSavedEmoji,
  removeSavedEmoji,
  isEmojiSaved,
  customSavedEmoji,
  nativeSavedEmoji,
  savedEmojiKey,
} from "./savedEmojis.js";

export function savedEmojiFromEmoji(emoji) {
  if (!emoji) return null;
  if (emoji.type === "native" || emoji.custom !== true) {
    const char = emoji.char ?? emoji.emoji;
    return char ? nativeSavedEmoji(char) : null;
  }
  const host = emoji.host ?? emoji.src;
  if (!host || !emoji.id) return null;
  return customSavedEmoji(host, emoji.id, {
    name: emoji.name,
    fileName: emoji.fileName,
  });
}

export function openEmojiContextMenu(e, emoji, entryOverride = null) {
  const entry = entryOverride ?? savedEmojiFromEmoji(emoji);
  if (!entry) return;

  e.preventDefault();
  e.stopPropagation();

  const key = savedEmojiKey(entry);
  const saved = isEmojiSaved(entry);

  const actions = saved
    ? [
        {
          label: "Remove from saved emojis",
          icon: HiOutlineTrash,
          color: "#ff99a3",
          fn: () => removeSavedEmoji(key),
        },
      ]
    : [
        {
          label: "Add to saved emojis",
          icon: HiOutlineBookmark,
          fn: () => addSavedEmoji(entry),
        },
      ];

  SystemContextMenu.instance.openAt(actions, e.clientX, e.clientY, e.currentTarget);
}
