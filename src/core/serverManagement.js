import {
  state,
  setState,
  unreads,
  setUnreads,
  switchToChannel,
  tempState,
} from "../App.jsx";
import {
  connectForAction,
  leaveServer,
  dropServerConnection,
  ackAllUnreads,
} from "./server_connection.jsx";

function currentCredentials() {
  const token = tempState.rotur?.token ?? null;
  return token
    ? { roturToken: token }
    : { crackedUser: { username: "guest", password: "guest" } };
}

// removes servers from the local list, groups, unreads and live connections.
// leaves the server on the server side alone (that's "silent leave").
export async function forgetServers(srcs) {
  const removing = new Set(srcs);
  if (!removing.size) return;

  for (const src of removing) dropServerConnection(src);

  const wasCurrent = removing.has(state.current.server?.src);

  setState("servers", (servers) =>
    servers.filter((server) => !removing.has(server.src)),
  );
  setState("serverGroups", (groups) =>
    (groups ?? [])
      .map((group) => ({
        ...group,
        servers: (group.servers ?? []).filter((src) => !removing.has(src)),
      }))
      .filter((group) => (group.servers ?? []).length > 0),
  );
  setUnreads("servers", (servers) => {
    if (!servers) return servers;
    const next = { ...servers };
    for (const src of removing) delete next[src];
    return next;
  });

  if (wasCurrent) {
    const next = state.servers[0];
    if (next) {
      await switchToChannel(next.src, null);
    } else {
      tempState.conn?.disconnect?.();
      setState("current", { server: null, channel: null, thread: null });
    }
  }
}

// actually leaves the servers (waking sleeping ones first) and forgets the
// ones that worked. resolves with one result per server.
export async function leaveServers(srcs, { deleteMessages = false } = {}) {
  const results = [];

  for (const src of srcs) {
    const server = state.servers.find((s) => s.src === src) ?? { src };
    const name = server.name ?? src;

    try {
      await connectForAction(server, currentCredentials());
      const val = await leaveServer(src, { deleteMessages });
      results.push({
        src,
        name,
        ok: true,
        deleted: val?.messages_deleted ?? 0,
      });
    } catch (err) {
      results.push({
        src,
        name,
        ok: false,
        error: err?.message ?? String(err),
      });
    }
  }

  await forgetServers(results.filter((result) => result.ok).map((result) => result.src));

  return results;
}

// clears unread badges locally and acks the channels on any server we have a
// socket to, so the counts don't come back on the next reconnect.
export function markServersRead(srcs) {
  for (const src of srcs) {
    ackAllUnreads(src);

    const serverUnreads = unreads.servers?.[src];
    if (!serverUnreads) continue;

    for (const channel of Object.keys(serverUnreads)) {
      if (channel === "online") continue;
      const entry = serverUnreads[channel];
      if (!(entry?.count > 0 || entry?.ping_count > 0)) continue;
      setUnreads("servers", src, channel, { count: 0, ping_count: 0 });
    }
  }
}
