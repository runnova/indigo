import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { conn, tempState } from "../../App";
import { Dynamic } from "solid-js/web";

import {
  HiOutlineChevronDown,
  HiOutlineChevronUp,
  HiOutlineArrowsRightLeft,
  HiOutlineXMark
} from "solid-icons/hi";

import { getAccounts, switchAccount, removeAccount, addAccountWithSignIn } from "../../core/accounts";

export default function UserDisplay(props) {
  const [expanded, setExpanded] = createSignal(false);
  const [accounts, setAccounts] = createSignal(getAccounts());
  const [roturUser, setRoturUser] = createSignal(tempState.rotur?.user ?? null);

  onMount(() => {
    setRoturUser(tempState.rotur?.user ?? null);
    const unsub = tempState.rotur?.onChange?.((user) => {
      setRoturUser(user);
    });
    onCleanup(() => unsub?.());
  });

  const toggle = () => {
    const value = !expanded();
    if (value) setAccounts(getAccounts());
    setExpanded(value);
    props.onExpand?.(value);
  };

  const currentUsername = () =>
    tempState.conn?.me?.()?.username || roturUser()?.username;

  return (
    <div
      class="user_display"
      classList={{ expanded: expanded() }}
    >
      <Show when={expanded()}>
        <div class="editor y">
          <div class="y" style={{ "gap": ".3em", "margin-bottom": ".3em" }}>
            <For
              each={accounts()}
              fallback={
                <p class="you-empty">No saved accounts yet.</p>
              }
            >
              {(account) => {
                const isActive = () =>
                  currentUsername() && account.username === currentUsername();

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

        </div>
      </Show>
      <div class="header x" onClick={toggle}>
        <div class="pfpWO">
          <img
            src={
              conn.me()?.pfp ||
              `https://avatars.rotur.dev/${conn.me()?.username}`
            }
            alt=""
            class="pfp"
            loading="lazy"
          />
          <img
            src={`https://avatars.rotur.dev/.overlay/${conn.me()?.username}`}
            alt=""
            class="overlay"
            loading="lazy"
          />
        </div>

        <div class="data y fill">
          <span>{conn.me()?.username}</span>
          <small>Online</small>
        </div>

        <Dynamic
          component={expanded() ? HiOutlineChevronDown : HiOutlineChevronUp}
          size={18}
        />
      </div>
    </div>
  );
}
