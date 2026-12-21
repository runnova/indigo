export const REACTION_ADD_CMDS = new Set([
  "reaction_new",
  "reaction_add",
  "message_react_add",
]);

export const REACTION_REMOVE_CMDS = new Set([
  "reaction_delete",
  "reaction_remove",
  "message_react_remove",
]);

export function isReactionEvent(cmd) {
  return REACTION_ADD_CMDS.has(cmd) || REACTION_REMOVE_CMDS.has(cmd);
}

const usernameOf = (user) =>
  typeof user === "string" ? user : user?.username ?? user?.name ?? null;

export function parseReactionEvent(event) {
  if (!event) return null;

  const payload =
    event.val && typeof event.val === "object" ? event.val : event;

  const id =
    payload.id ??
    event.id ??
    (typeof event.val === "string" ? event.val : undefined);
  const emoji = payload.emoji ?? event.emoji;
  if (id == null || !emoji) return null;

  const username =
    usernameOf(payload.user) ??
    usernameOf(event.user) ??
    usernameOf(event.from) ??
    payload.username ??
    event.username ??
    "you";

  return {
    id,
    emoji,
    username,
    total: payload.total,
    reactions: payload.reactions,
  };
}

export function applyReactionToMessage(message, event) {
  const parsed = parseReactionEvent(event);
  if (!parsed || String(message?.id) !== String(parsed.id)) return message;

  if (
    REACTION_REMOVE_CMDS.has(event.cmd) &&
    parsed.reactions &&
    typeof parsed.reactions === "object"
  ) {
    return { ...message, reactions: parsed.reactions };
  }

  const reactions = { ...(message.reactions ?? {}) };
  const users = [...(reactions[parsed.emoji] ?? [])];

  if (REACTION_REMOVE_CMDS.has(event.cmd)) {
    const next = users.filter((user) => usernameOf(user) !== parsed.username);
    if (next.length) reactions[parsed.emoji] = next;
    else delete reactions[parsed.emoji];
  } else if (!users.some((user) => usernameOf(user) === parsed.username)) {
    users.push(parsed.username);
    reactions[parsed.emoji] = users;
  }

  return { ...message, reactions };
}
