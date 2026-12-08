import { state } from "../state";
import { fetchBlockedUsers } from "./blocked";

const ACCOUNTS_KEY = "indigo_accounts";
const SDK_STORAGE_KEY = "rotur:app_8e2233f6e4b5a577";

let switchingAccount = false;
export function isSwitchingAccount() {
  return switchingAccount;
}

/**
 * Reads all saved accounts from localStorage.
 * @returns {Array<{ username: string, pfp?: string, token: string, addedAt?: number }>}
 */
export function getAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setAccounts(accounts) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

/**
 * Returns the currently active SDK access token from localStorage, if any.
 * @returns {string | null}
 */
export function getActiveAccountToken() {
  try {
    const raw = localStorage.getItem(SDK_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.access_token || null;
  } catch {
    return null;
  }
}

/**
 * Replaces the SDK's stored access_token in localStorage.
 * @param {string | null} token
 */
export function setActiveAccountToken(token) {
  if (token) {
    localStorage.setItem(
      SDK_STORAGE_KEY,
      JSON.stringify({ access_token: token }),
    );
  } else {
    localStorage.removeItem(SDK_STORAGE_KEY);
  }
}

/**
 * Adds or updates a saved account in localStorage.
 * @param {{ username: string, pfp?: string, token: string }} account
 */
export function saveAccount({ username, pfp, token }) {
  if (!token) return getAccounts();
  const accounts = getAccounts();
  const cleanName = username || "Unknown";
  const existingIdx = accounts.findIndex((a) => a.token === token);

  const entry = {
    username: cleanName,
    pfp: pfp || `https://avatars.rotur.dev/${cleanName}`,
    token,
    addedAt: existingIdx >= 0 ? accounts[existingIdx].addedAt || Date.now() : Date.now(),
  };

  if (existingIdx >= 0) {
    accounts[existingIdx] = entry;
  } else {
    accounts.push(entry);
  }

  setAccounts(accounts);
  return accounts;
}

/**
 * Removes a saved account by token.
 * @param {string} token
 */
export function removeAccount(token) {
  const accounts = getAccounts().filter((a) => a.token !== token);
  setAccounts(accounts);
  if (getActiveAccountToken() === token) {
    setActiveAccountToken(null);
  }
  return accounts;
}

/**
 * Syncs the currently signed-in SDK/connection user into the saved accounts list.
 */
export function syncCurrentAccount() {
  const token = tempState.rotur?.token;
  if (!token) return getAccounts();

  const roturUser = tempState.rotur?.user;
  const username = roturUser?.username;
  if (!username) return getAccounts();

  const pfp = roturUser?.pfp || roturUser?.avatar || `https://avatars.rotur.dev/${username}`;
  return saveAccount({ username, pfp, token });
}

/**
 * Swaps the active token in the SDK and reconnects without reloading.
 * @param {string} token
 */
export async function switchAccount(token) {
  if (!token) return;
  switchingAccount = true;
  setActiveAccountToken(token);
  tempState.conn?.close?.();
  window.location.reload();
}

/**
 * Prompts Rotur sign-in to add a new account and switches to it.
 */
export async function addAccountWithSignIn() {
  if (!tempState.rotur) return null;
  const prevToken = tempState.rotur.token;
  switchingAccount = true;
  try {
    if (tempState.rotur.user) {
      await tempState.rotur.signOut();
    }
    const user = await tempState.rotur.signIn();
    const token = tempState.rotur.token;
    if (token) {
      saveAccount({
        username: user?.username || "Account",
        pfp: user?.pfp,
        token,
      });
      await switchAccount(token);
    }
    return user;
  } catch (err) {
    if (prevToken) {
      await switchAccount(prevToken);
    }
    throw err;
  } finally {
    setTimeout(() => {
      switchingAccount = false;
    }, 1000);
  }
}

/**
 * Adds an account using a raw Rotur token and switches to it.
 * @param {string} rawToken
 */
export function addAccountWithToken(rawToken) {
  const token = rawToken?.trim();
  if (!token) return;
  saveAccount({
    username: "Token Account",
    token,
  });
  switchAccount(token);
}
