import { createSignal, onMount, onCleanup, Show, For } from "solid-js";
import {
  getAccounts,
  syncCurrentAccount,
  switchAccount,
  removeAccount,
  addAccountWithSignIn,
  addAccountWithToken,
} from "../../../core/accounts";
import { tempState, logout } from "../../../state";
import "./yousettings.css";
import { HiOutlineArrowsRightLeft, HiOutlineXMark } from "solid-icons/hi";

export function YouSettings() {
  const [accounts, setAccounts] = createSignal(getAccounts());
  const [showTokenInput, setShowTokenInput] = createSignal(false);
  const [tokenInput, setTokenInput] = createSignal("");
  const [roturUser, setRoturUser] = createSignal(tempState.rotur?.user ?? null);
  const [activeToken, setActiveToken] = createSignal(
    tempState.rotur?.token ?? null,
  );

  onMount(() => {
    setAccounts(syncCurrentAccount());
    const unsub = tempState.rotur?.onChange?.((user) => {
      setRoturUser(user);
      setActiveToken(tempState.rotur?.token ?? null);
      setAccounts(syncCurrentAccount());
    });
    onCleanup(() => unsub?.());
  });

  const currentUsername = () =>
    tempState.conn?.me?.()?.username || roturUser()?.username;
  const currentToken = () => activeToken();

  return (
    <>
      <div class="you-header">
        <Show when={currentUsername()}>
          <img
            src={
              tempState.conn?.me?.()?.pfp ||
              `https://avatars.rotur.dev/${currentUsername()}`
            }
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
                    src={
                      account.pfp ||
                      `https://avatars.rotur.dev/${account.username}`
                    }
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
    </>
  );
}
