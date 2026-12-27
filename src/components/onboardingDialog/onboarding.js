import { createSignal } from "solid-js";
import { getItem, removeItem, setItem } from "../../core/storage/kv.js";
import { tempState } from "../../state.js";

const ONBOARDED_KEY = "indigo_onboarded";

const [onboardingOpen, setOnboardingOpen] = createSignal(false);

export { onboardingOpen };

export function openOnboarding() {
  setOnboardingOpen(true);
}

export function closeOnboarding() {
  setOnboardingOpen(false);
}

export async function isOnboarded() {
  return (await getItem(ONBOARDED_KEY)) === "1";
}

export function markOnboarded() {
  setItem(ONBOARDED_KEY, "1");
}

export function resetOnboarding() {
  removeItem(ONBOARDED_KEY);
}

// Redo the setup from settings: forget the flag and open the dialog right away.
export function redoOnboarding() {
  resetOnboarding();
  openOnboarding();
}


export async function shouldOnboard() {
  if (await isOnboarded()) return false;
  if (!tempState.rotur?.token || !tempState.rotur?.user) return false;

  return true;
}
