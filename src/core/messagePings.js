/**
 * Whether a message pinged this user, the same way the official client decides it. A current
 * server answers with `pings.you`, true or false, and that answer is final: the lists name
 * everyone the message mentions, including its author and members it never reached. Older
 * servers don't send it, so fall back to reading the lists from this side.
 */
export function isMessagePing(message, me, serverRoles) {
  if (!message || !me?.username) return false;

  const username = me.username.toLowerCase();
  const pings = message.pings;
  const mentioned = (user) =>
    typeof user === "string" && user.toLowerCase() === username;

  if (pings?.you === false) return false;
  if (message.user?.toLowerCase() === username) return false;

  if (pings?.you === true) return true;

  if (pings?.users?.some(mentioned)) return true;
  if (pings?.replies?.some(mentioned)) return true;
  if (message.ping !== false && mentioned(message.reply_to?.user)) return true;

  if (pings?.roles?.length) {
    const myRoleIds = new Set();
    for (const role of me.roles ?? []) {
      if (typeof role !== "string") {
        if (role?.id) myRoleIds.add(role.id);
        continue;
      }
      const entry = serverRoles?.[role] ?? serverRoles?.[role.toLowerCase()];
      if (entry?.id) myRoleIds.add(entry.id);
      else if (serverRoles?.[role]) myRoleIds.add(role);
    }
    if (pings.roles.some((id) => myRoleIds.has(id))) return true;
  }

  return false;
}
