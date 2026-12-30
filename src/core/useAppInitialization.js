import { startServerListSync } from "./serverListSync.js";
import { setSocketReady, applyRoomState, applyStatusUpdate, applyProfileUpdate, applyMemberJoin } from "../App";
import { isSwitchingAccount, syncActiveAccountData } from "./accounts";
import { lockDMs } from "./e2ee.js";
import { fetchBlockedUsers } from "./blocked";
import { ROTUR_APP, ROTUR_PERMISSIONS } from "./server_connection";
import { restoreAddons } from "./addons/AddonsSystem.jsx";
import { refreshUserCosmetics } from "./cosmetics.js";
import { initPushNotifications } from "./pushNotifications.js";
import { loadProfileNotes, syncProfileNotes } from "./profileNotes.js";
import { removeItem } from "./storage/kv.js";
import { connectUntilReady } from "../state.js";
import { getLatestVersion } from "../components/serverSidebar/settings/VersionUpdate.jsx";

export default async function (conn, setState, state, Rotur, setLoadingProgress) {
  Object.assign(tempState, {
    conn
  });

  const server =
    state.servers.find((s) => s.src === state.current.server?.src) ??
    state.servers[0];
  if (!server) return;
  setState("current", "server", server);
  setLoadingProgress(20);

  if (!state.settings.version) {
    const latest = await getLatestVersion();
    if (latest) setState("settings", "version", latest);
  }

  removeItem("settings");
  setLoadingProgress(35);

  tempState.rotur = new Rotur({ app: ROTUR_APP, permissions: ROTUR_PERMISSIONS });
  if (tempState.rotur.token && !tempState.rotur.user) {
    await tempState.rotur.useToken(tempState.rotur.token, false);
  }

  const accountId = tempState.rotur.user?.id;
  tempState.rotur.onChange((user) => {
    if (user?.id !== accountId || !tempState.rotur.session.current?.scope?.split(" ").includes("encryption:keys")) lockDMs();
    if (isSwitchingAccount()) return;
    syncActiveAccountData();
    void initPushNotifications();
    if (user?.id !== accountId) location.reload();
  });
  void initPushNotifications();
  if (tempState.rotur.token) {
    fetchBlockedUsers();
    loadProfileNotes();
  }
  connectUntilReady(server).then((connected) => {
    if (connected && connected.src !== server.src) {
      setState("current", "channel", null);
      setState("current", "thread", null);
    }
  });

  const getHostname = (src) =>
    new URL(src.includes("://") ? src : `https://${src}`).hostname;

  if (!state.settings.reducedMotion) {
      setState("settings", "reducedMotion", window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  }

  setLoadingProgress(50);
  void startServerListSync(tempState.rotur);
  await tempState.rotur.connectSocket();
  setLoadingProgress(80);

  tempState.rotur.socket.onKeyChange((key, value) => {
    if (key === "sys.notes") syncProfileNotes(value);
  });
  tempState.rotur.socket.on("room_state", applyRoomState);
  tempState.rotur.socket.on("watch_ok", applyRoomState);
  tempState.rotur.socket.on("member_join", applyMemberJoin);
  tempState.rotur.socket.on("status_update", applyStatusUpdate);
  tempState.rotur.socket.on("profile_update", (msg) => {
    applyProfileUpdate(msg);
    if (
      msg?.username &&
      (msg.key === "sys.overlay" || msg.key === "sys.banner")
    ) {
      refreshUserCosmetics(msg.username);
    }
  });
  setSocketReady(true);

  await tempState.rotur.socket.join(
    state.servers.map(({ src }) => `originChats:${getHostname(src)}`)
  );
  setLoadingProgress(100);
  await restoreAddons();
}
