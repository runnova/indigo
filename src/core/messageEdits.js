/**
 * The message as it was before someone edited it, in the same shape the server
 * sends edit events' `original` field in.
 */
export function snapshotOriginal(message) {
  return {
    author_id: message.author_id ?? null,
    content: message.content ?? "",
    key_id: message.key_id ?? null,
    certificate: message.certificate ?? null,
    signature: message.signature ?? null,
    signed_at: message.signed_at ?? null,
    signed_payload: message.signed_payload ?? null,
  };
}

export function applyMessageEdit(message, incoming) {
  const hasContent = typeof incoming.content === "string";

  return {
    ...message,
    attachments: incoming.attachments ?? message.attachments ?? [],
    embeds: incoming.embeds ?? message.embeds ?? [],
    edited: true,
    edited_at: incoming.edited_at ?? message.edited_at,
    edited_by: incoming.edited_by ?? null,
    author_id: incoming.author_id ?? null,
    key_id: incoming.key_id ?? null,
    certificate: incoming.certificate ?? null,
    signature: incoming.signature ?? null,
    signed_at: incoming.signed_at ?? null,
    content: incoming.content ?? message.content,
    // what the message said before this edit, for the "show original" toggle
    original:
      incoming.original ??
      message.original ??
      (hasContent ? snapshotOriginal(message) : null),
  };
}

/** True when the edit was made by someone other than the message's author. */
export function isThirdPartyEdit(message, editedBy = message?.edited_by) {
  const author = message?.user;
  if (!author || !editedBy) return false;
  return editedBy.toLowerCase() !== author.toLowerCase();
}
