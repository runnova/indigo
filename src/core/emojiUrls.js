import { serverEmojis, serverStickers } from "./server_connection.jsx";

const ROTUR_API_HOST = "api.rotur.dev";

function assetFor(list, id) {
  if (!list) return null;

  if (Array.isArray(list)) {
    return (
      list.find(
        (asset) => String(asset?.id ?? asset?.fileName ?? "") === String(id),
      ) ?? null
    );
  }

  const entry = list[id] ?? list[String(id)];
  if (entry) return entry;

  for (const asset of Object.values(list)) {
    if (String(asset?.id) === String(id)) return asset;
  }

  return null;
}

function fileNameFor(list, id) {
  return assetFor(list, id)?.fileName ?? null;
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

export function customEmojiName(host, id) {
  if (host === ROTUR_API_HOST) return null;
  return assetFor(serverEmojis[host], id)?.name ?? null;
}

export function customStickerName(host, id) {
  return assetFor(serverStickers[host], id)?.name ?? null;
}
