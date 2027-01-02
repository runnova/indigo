
import { state } from "../state";
import { fetchBlockedUsers } from "./blocked";
import { avatarUrl } from "./avatars.js";
import {
  setItem,
  removeItem,
  keys as storageKeys,
  flushStorage,
} from "./storage/kv.js";
import { takeBootItem } from "./storage/bootData.js";

const ACCOUNTS_KEY = "indigo_accounts";
const SDK_STORAGE_KEY = "rotur:app_8e2233f6e4b5a577";
const API_ORIGIN = "https://api.rotur.dev";

let switchingAccount = false;
let accountsCache = null;

export function isSwitchingAccount() {
  return switchingAccount;
}

export function getAccounts() {
  if (accountsCache === null) {
    accountsCache = parseAccounts(takeBootItem(ACCOUNTS_KEY));
  }
  return accountsCache;
}

function parseAccounts(raw) {
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function setAccounts(accounts) {
  accountsCache = accounts;
  setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function isGenericName(name) {
  return !name || name === "Unknown" || name === "Token Account";
}

function findAccountIndex(accounts, data) {
  const userId = data?.user?.id;
  if (userId != null) {
    const idx = accounts.findIndex(
      (a) => (a.userId ?? a.data?.user?.id) === userId,
    );
    if (idx >= 0) return idx;
  }

  const username = data?.user?.username?.toLowerCase();
  if (username && !isGenericName(username)) {
    const idx = accounts.findIndex(
      (a) => a.username?.toLowerCase() === username,
    );
    if (idx >= 0) return idx;
  }

  return accounts.findIndex(
    (a) =>
      (data?.access_token && a.data?.access_token === data.access_token) ||
      (data?.refresh_token && a.data?.refresh_token === data.refresh_token),
  );
}

export function getActiveAccountData() {
  try {
    const raw = localStorage.getItem(SDK_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setActiveAccountData(data) {
  if (data && typeof data === "object") {
    localStorage.setItem(SDK_STORAGE_KEY, JSON.stringify(data));
  } else {
    localStorage.removeItem(SDK_STORAGE_KEY);
  }
}

export function getActiveAccountToken() {
  return getActiveAccountData()?.access_token || null;
}

export function saveAccount({ username, pfp, data }) {
  if (!data?.access_token) return getAccounts();

  const cleanName = username || "Unknown";
  const normalizedName = cleanName.toLowerCase();

  const accounts = getAccounts();
  const existingIdx = accounts.findIndex(
    (a) =>
      a.data?.access_token === data.access_token ||
      (cleanName !== "Unknown" && a.username?.toLowerCase() === normalizedName),
  );

  const entry = {
    username: cleanName,
    pfp: avatarUrl(cleanName, { pfp }),
    userId:
      data?.user?.id ??
      (existingIdx >= 0 ? accounts[existingIdx].userId : undefined),
    data,
    addedAt:
      existingIdx >= 0
        ? accounts[existingIdx].addedAt || Date.now()
        : Date.now(),
  };

  if (existingIdx >= 0) {
    accounts[existingIdx] = entry;
  } else {
    accounts.push(entry);
  }

  const deduped = accounts.filter(
    (a) =>
      a === entry ||
      (a.data?.access_token !== data.access_token &&
        (cleanName === "Unknown" ||
          a.username?.toLowerCase() !== normalizedName)),
  );

  setAccounts(deduped);
  return deduped;
}

export function removeAccount(token) {
  const accounts = getAccounts();
  const removed = accounts.find((a) => a.data?.access_token === token);

  setAccounts(accounts.filter((a) => a.data?.access_token !== token));

  removeItem(`indigo_user_state:${token}`);
  for (const id of [removed?.userId, removed?.data?.user?.id]) {
    if (id != null) removeItem(`indigo_user_state:${id}`);
  }

  if (getActiveAccountToken() === token) {
    setActiveAccountData(null);
  }

  return getAccounts();
}

export async function cleanupOrphanedUserStates() {
  const owners = new Set();
  const addOwner = (value) => {
    if (value != null && value !== "") owners.add(String(value));
  };
  for (const account of getAccounts()) {
    addOwner(account?.data?.access_token);
    addOwner(account?.userId);
    addOwner(account?.data?.user?.id);
  }
  const active = getActiveAccountData();
  addOwner(active?.access_token);
  addOwner(active?.user?.id);

  const existing = await storageKeys();
  const toRemove = new Set();
  for (const key of existing) {
    if (key?.startsWith("indigo_user_state:")) {
      const owner = key.slice("indigo_user_state:".length);
      if (!owners.has(owner)) {
        toRemove.add(key);
      }
    }
  }

  // Once an account's state is stored under its stable user id, a leftover
  // state keyed by a now-refreshed token is redundant.
  for (const data of [
    ...getAccounts().map((account) => ({
      token: account?.data?.access_token,
      id: account?.userId ?? account?.data?.user?.id,
    })),
    { token: active?.access_token, id: active?.user?.id },
  ]) {
    if (data.id == null || !data.token || String(data.id) === data.token) continue;
    if (existing.includes(`indigo_user_state:${data.id}`)) {
      toRemove.add(`indigo_user_state:${data.token}`);
    }
  }

  for (const key of toRemove) {
    removeItem(key);
  }

  return toRemove.size;
}

export function patchAccountProfile({ oldUsername, username, pfp }) {
  if (!oldUsername) return getAccounts();

  const target = oldUsername.toLowerCase();
  const accounts = getAccounts();
  let changed = false;

  const next = accounts.map((account) => {
    if (account.username?.toLowerCase() !== target) return account;
    changed = true;
    return {
      ...account,
      ...(username ? { username } : {}),
      ...(pfp ? { pfp } : {}),
    };
  });

  if (changed) setAccounts(next);
  return next;
}

export function syncCurrentAccount() {
  const data = getActiveAccountData();
  if (!data?.access_token) return getAccounts();

  const roturUser = tempState.rotur?.user;
  const username = roturUser?.username;
  if (!username) return getAccounts();

  const pfp = avatarUrl(username, {
    pfp: roturUser?.pfp || roturUser?.avatar,
  });

  return saveAccount({ username, pfp, data });
}

export function syncActiveAccountData() {
  const data = getActiveAccountData();
  if (!data?.access_token) return getAccounts();

  const accounts = getAccounts();
  const idx = findAccountIndex(accounts, data);
  if (idx < 0) return accounts;

  const current = accounts[idx];
  const nextName =
    data.user?.username && isGenericName(current.username)
      ? data.user.username
      : current.username;
  const nextUserId = data.user?.id ?? current.userId;

  if (
    current.username === nextName &&
    current.userId === nextUserId &&
    JSON.stringify(current.data) === JSON.stringify(data)
  ) {
    return accounts;
  }

  accounts[idx] = {
    ...current,
    username: nextName,
    userId: nextUserId,
    data,
  };
  setAccounts(accounts);
  return accounts;
}

export async function switchAccount(token) {
  if (!token) return;
  console.log("SWITCHING ACCOUNT")

  syncActiveAccountData();

  const account = getAccounts().find(
    (a) => a.data?.access_token === token,
  );

  if (!account) return;

  switchingAccount = true;
  setActiveAccountData(account.data);
  tempState.conn?.close?.();
  await flushStorage();
  window.location.reload();
}

export async function addAccountWithSignIn() {
  if (!tempState.rotur) return null;

  const prevData = getActiveAccountData();
  switchingAccount = true;

  try {
    syncActiveAccountData();
    if (tempState.rotur.user) {
      await tempState.rotur.signOut();
    }

    const user = await tempState.rotur.signIn();
    const data = getActiveAccountData();

    if (data?.access_token) {
      saveAccount({
        username: user?.username || "Account",
        pfp: user?.pfp,
        data,
      });

      await switchAccount(data.access_token);
    }

    return user;
  } catch (err) {
    if (prevData) {
      setActiveAccountData(prevData);
      await flushStorage();
      window.location.reload();
    }

    throw err;
  } finally {
    setTimeout(() => {
      switchingAccount = false;
    }, 1000);
  }
}

export async function addAccountWithToken(rawToken) {
  const token = rawToken?.trim();
  if (!token) return;

  if (tempState.rotur?.useToken) {
    const prevData = getActiveAccountData();
    switchingAccount = true;
    try {
      syncActiveAccountData();
      await tempState.rotur.useToken(token, false);
      const data = getActiveAccountData();
      if (data?.access_token) {
        saveAccount({
          username: data.user?.username || "Token Account",
          pfp: data.user?.avatar,
          data,
        });
        await switchAccount(data.access_token);
      }
      return;
    } catch (err) {
      if (prevData) {
        setActiveAccountData(prevData);
        await flushStorage();
        window.location.reload();
      }
      throw err;
    } finally {
      setTimeout(() => {
        switchingAccount = false;
      }, 1000);
    }
  }

  const data = { access_token: token };

  saveAccount({
    username: "Token Account",
    data,
  });

  switchAccount(token);
}

function abortError() {
  const err = new Error("Cancelled");
  err.name = "AbortError";
  return err;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function startCodeLogin() {
  const rotur = tempState.rotur;
  if (!rotur?.clientId) throw new Error("Sign in with Rotur is unavailable");

  const params = new URLSearchParams({
    client_id: rotur.clientId,
    scope: rotur.scopeFor ? rotur.scopeFor([]) : rotur.permissions?.join(" ") || "",
  });
  const res = await fetch(`${API_ORIGIN}/v3/link/code?${params}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.code || !data?.secret) {
    throw new Error(
      data?.error_description ||
        data?.error ||
        `Couldn't get a sign-in code (${res.status})`,
    );
  }
  return data;
}

export async function waitForCodeLogin(code, secret, { signal, intervalMs = 3000 } = {}) {
  const params = new URLSearchParams({ code, secret });
  for (;;) {
    if (signal?.aborted) throw abortError();
    const res = await fetch(`${API_ORIGIN}/v3/link/user?${params}`, { signal });
    const data = await res.json().catch(() => null);

    if (res.ok && data?.linked && data?.access_token) {
      return {
        ...data,
        expires_at: Date.now() + (data.expires_in ?? 3600) * 1000,
      };
    }

    if (res.status === 404 && data?.code === "authorization_pending") {
      await sleep(intervalMs, signal);
      continue;
    }
    if (res.status === 404) throw new Error("The code expired, try again");
    if (res.status === 403 && data?.code === "access_denied") {
      throw new Error("Sign-in was denied");
    }
    if (res.status === 401) throw new Error("Rotur refused this sign-in");
    throw new Error(
      data?.error_description || data?.error || `Sign-in failed (${res.status})`,
    );
  }
}

export async function signInWithTokens(tokens) {
  if (!tempState.rotur || !tokens?.access_token) return null;

  const res = await fetch(`${API_ORIGIN}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const info = await res.json().catch(() => null);
  if (!res.ok || !info) throw new Error("Couldn't load the Rotur account");
  const user = {
    ...info,
    id: info.sub,
    name: info.name || info.username,
    avatar: info.picture,
  };

  await tempState.rotur.session.set({ ...tokens, user });

  const data = getActiveAccountData();
  if (data?.access_token) {
    saveAccount({
      username: user.username || data.user?.username || "Account",
      pfp: user.avatar || data.user?.avatar,
      data,
    });
  }

  return user;
}

export async function addAccountWithTokens(tokens) {
  if (!tempState.rotur || !tokens?.access_token) return null;

  const prevData = getActiveAccountData();
  switchingAccount = true;

  try {
    syncActiveAccountData();

    const user = await signInWithTokens(tokens);
    const data = getActiveAccountData();
    if (data?.access_token) {
      await switchAccount(data.access_token);
    }

    return user;
  } catch (err) {
    if (prevData) {
      setActiveAccountData(prevData);
      await flushStorage();
      window.location.reload();
    }
    throw err;
  } finally {
    setTimeout(() => {
      switchingAccount = false;
    }, 1000);
  }
}
