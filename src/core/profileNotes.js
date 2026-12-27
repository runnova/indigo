import { state, setState } from "../state.js";

const noteKey = (username) => String(username ?? "").trim().toLowerCase();

export function getProfileNote(username) {
  const key = noteKey(username);
  if (!key) return "";
  return state.profileNotes?.[key] ?? "";
}

export function setProfileNote(username, text) {
  const key = noteKey(username);
  if (!key) return;
  const value = String(text ?? "").trim();
  setState("profileNotes", key, value || undefined);
}
