import { setSocketReady, applyRoomState, applyStatusUpdate } from "../App";
import { fetchBlockedUsers } from "./blocked";
import { ROTUR_APP, ROTUR_PERMISSIONS } from "./server_connection";

export default async function (conn, setState, state, Rotur, setLoadingProgress) {
  Object.assign(tempState, {
    conn
  });

  const server = state.current.server ?? state.servers[0];
  if (!server) return;
  setState("current", "server", server);
  setLoadingProgress(20);

  // Tokens from before the SDK kept the sign-in itself; those can't refresh.
  localStorage.removeItem("settings");
  setLoadingProgress(35);

  tempState.rotur = new Rotur({ app: ROTUR_APP, permissions: ROTUR_PERMISSIONS });
  // Signing in or out, in this tab or another, or the SDK signing someone
  // out because their sign-in ended: start again from the new state.
  const signedIn = !!tempState.rotur.user;
  tempState.rotur.onChange((user) => {
    if (!!user !== signedIn) location.reload();
  });
  if (tempState.rotur.token) {
    conn.connect(server, tempState.rotur.token);
    fetchBlockedUsers();
  } else {
    conn.connectCracked(server, { username: "guest", password: "guest" });
  }

  const getHostname = (src) =>
    new URL(src.includes("://") ? src : `https://${src}`).hostname;

  if (!state.settings.reducedMotion) {
      setState("settings", "reducedMotion", window.matchMedia("(prefers-reduced-motion: reduce)").matches)
  }

  setLoadingProgress(50);
  await tempState.rotur.connectSocket();
  setLoadingProgress(80);

  tempState.rotur.socket.on("room_state", applyRoomState);
  tempState.rotur.socket.on("status_update", applyStatusUpdate);
  setSocketReady(true);

  await tempState.rotur.socket.join(
    state.servers.map(({ src }) => `originChats:${getHostname(src)}`)
  );
  setLoadingProgress(100);
}
