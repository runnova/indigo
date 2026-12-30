import { batch, createEffect, createRoot } from "solid-js";
import {
  sidebarOwner,
  state,
  setState,
  switchToChannel,
  isDmsServer,
} from "../state.js";
import { isSwitchingAccount } from "./accounts.js";
import { getItem, setItem } from "./storage/kv.js";
import { notify } from "../components/utility/notifications/Notifications.jsx";
import { GROUP_COLORS } from "../components/serverSidebar/groups.js";
import { portable, readLayout, syncLayout } from "./serverLayout.js";

export const serverListScope = "bucket:readwrite:originchats/servers";
const path = "/v3/kv/buckets/originchats/servers/key/layout";
export const canSync = (rotur) =>
  rotur.session.current?.scope?.split(" ").includes(serverListScope);
const shareable = (src) => !isDmsServer(src) && portable(src);

function local() {
  return readLayout({
    version: 1,
    servers: state.servers
      .filter((s) => shareable(s.src))
      .map((s) => ({ url: s.src })),
    folders: state.serverGroups.map((group) => ({
      id: group.id,
      name: group.name,
      color: GROUP_COLORS[group.color] ?? group.color,
      serverUrls: group.servers,
    })),
  });
}

function apply(layout) {
  const known = new Map(state.servers.map((s) => [s.src, s]));
  const previous = new Map(
    state.serverGroups.map((group) => [group.id, group]),
  );
  const servers = [
    ...state.servers.filter((s) => !shareable(s.src)),
    ...layout.servers.map(
      ({ url }) => known.get(url) ?? { src: url, name: url, icon: null },
    ),
  ];
  const groups = layout.folders.map(({ id, name, color, serverUrls }) => ({
    id,
    name,
    color:
      Object.keys(GROUP_COLORS).find((key) => GROUP_COLORS[key] === color) ??
      color,
    servers: serverUrls,
    collapsed: previous.get(id)?.collapsed ?? false,
  }));
  batch(() => {
    setState("servers", servers);
    setState("serverGroups", groups);
  });
  if (
    servers.length &&
    !servers.some((s) => s.src === state.current.server?.src)
  )
    void switchToChannel(servers[0]);
}

export async function startServerListSync(rotur) {
  const account = rotur.user?.id;
  const enabled = () =>
    account &&
    account === sidebarOwner &&
    account === rotur.user?.id &&
    !isSwitchingAccount() &&
    canSync(rotur);
  if (!enabled()) return;
  const key = "server-list-revision:" + account;
  const marker = await getItem(key);
  if (!enabled()) return;
  const sync = syncLayout({
    enabled,
    local,
    shareable,
    apply,
    marker,
    mark: (value) => setItem(key, value),
    importLocal: async (urls) =>
      window.confirm(
        "Add these local servers to your shared list? Cancel to pause sync.\n\n" +
          urls.join("\n"),
      ),
    confirm: async (urls) =>
      window.confirm(
        "Add these synced servers? Cancel to pause sync.\n\n" + urls.join("\n"),
      ),
    load: () => rotur._http.request("GET", path),
    save: (value, ifRevision) =>
      rotur._http.request("PUT", path, { value, ifRevision }),
    failed: (error) =>
      notify({
        icon: "warning",
        text:
          error.code === "storage_full"
            ? "Rotur storage is full. Free up space to resume server sync."
            : "Couldn't sync your server list. Your changes are still on this device.",
      }),
  });
  rotur.socket.on("ready", () => sync.refresh());
  rotur.socket.on("kv_update", ({ bucket, key, revision }) => {
    if (bucket === "originchats/servers" && (!key || key === "layout"))
      sync.refresh(revision);
  });
  createRoot(() => createEffect(() => sync.changed(local())));
}
