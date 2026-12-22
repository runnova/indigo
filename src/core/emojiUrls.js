import { serverEmojis, serverStickers } from "./server_connection.jsx";

const ROTUR_API_HOST = "api.rotur.dev";

function fileNameFor(list, id) {
  if (!list) return null;

  if (Array.isArray(list)) {
    const hit = list.find(
      (asset) =>
        String(asset?.id ?? asset?.fileName ?? "") === String(id),
    );
    return hit?.fileName ?? null;
  }

  const entry = list[id] ?? list[String(id)];
  if (entry?.fileName) return entry.fileName;

  for (const asset of Object.values(list)) {
    if (String(asset?.id) === String(id)) return asset?.fileName ?? null;
  }

  return null;
}

export function customEmojiUrl(host, id, fileName) {
  if (host === ROTUR_API_HOST) {
    return `https://${ROTUR_API_HOST}/v2/emojis/${id}`;
  }

  const resolved = fileName || fileNameFor(serverEmojis[host], id) || id;
  return `https://${host}/emojis/${resolved}`;
}

export function customStickerUrl(host, id) {
  const fileName = fileNameFor(serverStickers[host], id) ?? id;
  return `https://${host}/stickers/${fileName}`;
}
