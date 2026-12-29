import { createSignal, onMount, onCleanup, Show, For } from "solid-js";
import {
  getAccounts,
  syncCurrentAccount,
  switchAccount,
  removeAccount,
  addAccountWithSignIn,
  addAccountWithToken,
  addAccountWithTokens,
  startCodeLogin,
  waitForCodeLogin,
} from "../../../core/accounts";
import { tempState, logout } from "../../../state";
import { avatarUrl } from "../../../core/avatars.js";
import "./yousettings.css";
import { HiOutlineArrowsRightLeft, HiOutlineXMark } from "solid-icons/hi";

export function YouSettings() {
  const [accounts, setAccounts] = createSignal(getAccounts());
  const [showTokenInput, setShowTokenInput] = createSignal(false);
  const [tokenInput, setTokenInput] = createSignal("");
  const [showCodeLogin, setShowCodeLogin] = createSignal(false);
  const [codeData, setCodeData] = createSignal(null);
  const [codeStarting, setCodeStarting] = createSignal(false);
  const [codeError, setCodeError] = createSignal(null);
  let codeController = null;
  const [roturUser, setRoturUser] = createSignal(tempState.rotur?.user ?? null);
  const [activeToken, setActiveToken] = createSignal(
    tempState.rotur?.token ?? null,
  );

  const cancelCodeLogin = () => {
    codeController?.abort();
    codeController = null;
  };

  const closeCodeLogin = () => {
    cancelCodeLogin();
    setShowCodeLogin(false);
    setCodeData(null);
    setCodeError(null);
    setCodeStarting(false);
  };

  const beginCodeLogin = async () => {
    cancelCodeLogin();
    setShowCodeLogin(true);
    setCodeData(null);
    setCodeError(null);
    setCodeStarting(true);

    const controller = new AbortController();
    codeController = controller;

    try {
      const started = await startCodeLogin();
      if (codeController !== controller) return;

      setCodeData(started);
      setCodeStarting(false);

      const tokens = await waitForCodeLogin(started.code, started.secret, {
        signal: controller.signal,
      });
      if (codeController !== controller) return;

      await addAccountWithTokens(tokens);
      setAccounts(getAccounts());
    } catch (err) {
      if (err?.name === "AbortError" || controller.signal.aborted) return;
      if (codeController !== controller) return;
      setCodeError(err?.message || "Code sign-in failed");
    } finally {
      if (codeController === controller) {
        codeController = null;
        setCodeStarting(false);
      }
    }
  };

  onMount(() => {
    setAccounts(syncCurrentAccount());
    const unsub = tempState.rotur?.onChange?.((user) => {
      setRoturUser(user);
      setActiveToken(tempState.rotur?.token ?? null);
      setAccounts(syncCurrentAccount());
    });
    onCleanup(() => {
      unsub?.();
      cancelCodeLogin();
    });
  });

  const currentUsername = () =>
    tempState.conn?.me?.()?.username || roturUser()?.username;
  const currentToken = () => activeToken();

  return (
    <>
      <div class="you-header">
        <Show when={currentUsername()}>
          <img
            src={avatarUrl(currentUsername(), {
              pfp: tempState.conn?.me?.()?.pfp,
            })}
            alt={currentUsername()}
            class="you-avatar"
          />
        </Show>
        <div>
          <p class="you-username">
            {currentUsername()
              ? `${currentUsername()}`
              : "Not logged in"}
          </p>
        </div>
      </div>

      <div class="theme-actions">
        <button
          onclick={() => {
            window.open("https://rotur.dev/me/profile", "_blank");
          }}
        >
          Edit Profile
        </button>
        <button
          class="hl"
          onclick={() => {
            logout();
          }}
        >
          Log Out
        </button>
      </div>

      <h2 class="settings_title you-section-title">
        Switch accounts
      </h2>

      <div class="you-account-list">
        <For
          each={accounts()}
          fallback={
            <p class="you-empty">No saved accounts yet.</p>
          }
        >
          {(account) => {
            const isActive = () =>
              currentToken()
                ? account.data.access_token === currentToken()
                : currentUsername() && account.username === currentUsername();

            return (
              <div class="you-account">
                <div class="you-account-info">
                  <img
                    src={avatarUrl(account.username, { pfp: account.pfp })}
                    alt={account.username}
                    class="you-account-avatar"
                  />
                  <div>
                    <div class="you-account-name">
                      {account.username}
                    </div>
                    <Show when={isActive()}>
                      <div class="you-active">Active</div>
                    </Show>
                  </div>
                </div>

                <div class="you-account-actions">
                  <Show when={!isActive()}>
                    <button
                      class="hl"
                      onclick={async () => {
                        await switchAccount(account.data.access_token);
                        setAccounts(getAccounts());
                      }}
                    >
                      <HiOutlineArrowsRightLeft></HiOutlineArrowsRightLeft>
                    </button>
                  </Show>
                  <button
                    onclick={() => {
                      setAccounts(removeAccount(account.data.access_token));
                    }}
                  >
                    <HiOutlineXMark></HiOutlineXMark>
                  </button>
                </div>
              </div>
            );
          }}
        </For>
      </div>

      <div class="theme-actions">
        <button
          class="hl"
          onclick={async () => {
            await addAccountWithSignIn();
            setAccounts(getAccounts());
          }}
        >
          Add Account
        </button>
        <button
          onclick={() => {
            setShowTokenInput((v) => !v);
          }}
        >
          {showTokenInput() ? "Cancel Token" : "Add by Token"}
        </button>
      </div>

      <Show when={showTokenInput()}>
        <div class="you-token-input theme-actions">
          <input
            class="settings_input"
            type="password"
            placeholder="Paste Rotur token..."
            value={tokenInput()}
            onInput={(e) => setTokenInput(e.currentTarget.value)}
          />
          <button
            class="hl"
            onclick={async () => {
              if (tokenInput().trim()) {
                await addAccountWithToken(tokenInput());
                setAccounts(getAccounts());
                setTokenInput("");
                setShowTokenInput(false);
              }
            }}
          >
            Save &amp; Switch
          </button>
        </div>
      </Show>

      <div class="theme-actions you-code-login-actions">
        <button
          onclick={() => {
            if (showCodeLogin()) closeCodeLogin();
            else void beginCodeLogin();
          }}
        >
          {showCodeLogin() ? "Cancel Login by Code" : "Login by Code"}
        </button>
      </div>

      <Show when={showCodeLogin()}>
        <div class="you-code-login">
          <Show when={codeStarting()}>
            <p class="you-code-status">Getting a code...</p>
          </Show>
          <Show when={codeData()}>
            {(data) => (
              <>
                <p class="you-code-hint">
                  Open{" "}
                  <a
                    href={
                      data().verification_uri_complete ||
                      data().verification_uri ||
                      "https://rotur.dev/link"
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    rotur.dev/link
                  </a>{" "}
                  and enter this code:
                </p>
                <div class="you-code">{data().code}</div>
                <p class="you-code-status">Waiting for approval...</p>
              </>
            )}
          </Show>
          <Show when={codeError()}>
            <p class="you-code-error">{codeError()}</p>
          </Show>
        </div>
      </Show>
    </>
  );
}
