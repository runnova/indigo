import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";

// Slash commands each server last told us about, so things outside a
// composer (the member context menu) can list an app's commands.
const [commandsByServer, setCommandsByServer] = createStore({});

export function setServerSlashCommands(src, list) {
  if (!src) return;
  setCommandsByServer(src, Array.isArray(list) ? list : []);
}

export function addServerSlashCommands(src, added) {
  if (!src || !Array.isArray(added)) return;
  const prev = commandsByServer[src] ?? [];
  const next = prev.filter(
    (c) => !added.some((n) => n.name === c.name && n.registeredBy === c.registeredBy),
  );
  setCommandsByServer(src, [...next, ...added]);
}

export function removeServerSlashCommands(src, removed) {
  if (!src || !Array.isArray(removed)) return;
  const gone = new Set(removed.map((c) => `${c.registeredBy ?? ""}:${c.name}`));
  setCommandsByServer(
    src,
    (commandsByServer[src] ?? []).filter(
      (c) => !gone.has(`${c.registeredBy ?? ""}:${c.name}`),
    ),
  );
}

export function getServerSlashCommands(src) {
  return (src && commandsByServer[src]) || [];
}

// A command picked outside the composer (from the user context menu), with
// the argument values to prefill. Applied by the composer it names.
const [slashRequest, setSlashRequest] = createSignal(null);
let nextRequestId = 1;

export { slashRequest };

export function requestSlashCommand(request) {
  setSlashRequest({ ...request, id: nextRequestId++ });
}

export function clearSlashRequest(id) {
  setSlashRequest((current) => (current?.id === id ? null : current));
}
