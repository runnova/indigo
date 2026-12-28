import { tempState, presenceStore, setPresenceStore } from "../state.js";

export const PRESENCE_OPTIONS = [
  { id: "online", label: "Online", color: "#43b581" },
  { id: "idle", label: "Idle", color: "#faa61a" },
  { id: "dnd", label: "Do Not Disturb", color: "#f04747" },
  { id: "invisible", label: "Invisible", color: "#80848e" },
];

export const STATUS_MAX_LENGTH = 128;

export function presenceLabel(presence) {
  return (
    PRESENCE_OPTIONS.find((option) => option.id === presence)?.label ?? "Online"
  );
}

export function presenceColor(presence) {
  return (
    PRESENCE_OPTIONS.find((option) => option.id === presence)?.color ??
    "#80848e"
  );
}

export function activeUsername() {
  return (
    tempState.rotur?.user?.username ??
    tempState.conn?.me?.()?.username ??
    null
  );
}

export function ownLiveStatus() {
  const username = activeUsername();
  const live = username ? presenceStore[username] : null;
  return {
    status: live?.status ?? "",
    presence: live?.presence ?? "online",
  };
}

export async function setRoturStatus({ status, presence } = {}) {
  const rotur = tempState.rotur;
  if (!rotur?.token) throw new Error("Sign in to Rotur to change your status");

  const patch = {};
  if (typeof status === "string") patch.status = status.slice(0, STATUS_MAX_LENGTH);
  if (typeof presence === "string") patch.presence = presence;
  if (patch.status === undefined && patch.presence === undefined) return;

  if (rotur.socket?.connected) {
    rotur.socket.setStatus(patch.status, patch.presence);
  } else {
    await rotur.status.setLive(patch);
  }

  const username = activeUsername();
  if (username) {
    setPresenceStore(username, (prev) => ({
      ...prev,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.presence !== undefined ? { presence: patch.presence } : {}),
      _seenAt: Date.now(),
    }));
  }
}
