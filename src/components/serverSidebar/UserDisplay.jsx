import {
  Show,
  For,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import { Dynamic, Portal } from "solid-js/web";
import { conn, tempState } from "../../App";
import { presenceStore } from "../../state.js";
import { avatarUrl, overlayUrl } from "../../core/avatars.js";
import AvatarImage from "../AvatarImage.jsx";

import {
  HiOutlineArrowsRightLeft,
  HiOutlineCheck,
  HiOutlineXMark,
  HiOutlineSignal,
  HiOutlineMoon,
  HiOutlineMinusCircle,
  HiOutlineEyeSlash,
} from "solid-icons/hi";

import {
  getAccounts,
  switchAccount,
  removeAccount,
} from "../../core/accounts";
import {
  PRESENCE_OPTIONS,
  presenceColor,
  presenceLabel,
  setRoturStatus,
} from "../../core/roturStatus.js";
import {
  openPopout,
  closePopout,
  popout,
} from "../rightSidebar/memberList/popout.jsx";
import { notify } from "../utility/notifications/Notifications";

const PRESENCE_ICONS = {
  online: HiOutlineSignal,
  idle: HiOutlineMoon,
  dnd: HiOutlineMinusCircle,
  invisible: HiOutlineEyeSlash,
};

const presenceIcon = (presence) =>
  PRESENCE_ICONS[presence] ?? PRESENCE_ICONS.online;

// floating menu that lives outside the first bar, in the chat area
function FloatingMenu(props) {
  let menuEl;
  const [pos, setPos] = createSignal(null);

  const measure = () => {
    if (!menuEl || !props.side) return;

    const side = props.side.getBoundingClientRect();
    const anchor = props.anchor?.getBoundingClientRect() ?? side;
    const width = menuEl.offsetWidth;
    const height = menuEl.offsetHeight;
    const pad = 8;

    let left = side.right + pad;
    if (left + width > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - width - pad);
    }

    let top = anchor.bottom - height;
    if (top + height > window.innerHeight - pad) {
      top = window.innerHeight - height - pad;
    }
    if (top < pad) top = pad;

    setPos({ left, top });
  };

  onMount(() => {
    measure();

    const observer = new ResizeObserver(measure);
    if (menuEl) observer.observe(menuEl);

    window.addEventListener("resize", measure);
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    });
  });

  return (
    <Portal>
      <div
        ref={menuEl}
        class="user_menu"
        style={{
          position: "fixed",
          left: `${pos()?.left ?? 0}px`,
          top: `${pos()?.top ?? 0}px`,
          visibility: pos() ? "visible" : "hidden",
        }}
      >
        {props.children}
      </div>
    </Portal>
  );
}

export default function UserDisplay() {
  const [menu, setMenu] = createSignal(null);
  const [accounts, setAccounts] = createSignal(getAccounts());
  const [roturUser, setRoturUser] = createSignal(tempState.rotur?.user ?? null);
  const [busyPresence, setBusyPresence] = createSignal(null);

  let displayEl;
  let accountsBtn;
  let presenceBtn;

  onMount(() => {
    setRoturUser(tempState.rotur?.user ?? null);
    const unsub = tempState.rotur?.onChange?.((user) => {
      setRoturUser(user);
    });
    onCleanup(() => unsub?.());

    const onPointerDown = (e) => {
      if (!menu()) return;
      if (e.target.closest(".user_menu")) return;
      if (e.target.closest(".user_display_actions")) return;
      setMenu(null);
    };

    const onKeyDown = (e) => {
      if (e.key === "Escape" && menu()) setMenu(null);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  const currentUsername = () =>
    tempState.conn?.me?.()?.username || roturUser()?.username;

  const live = () => {
    const username = currentUsername();
    return (username && presenceStore[username]) || {};
  };

  const myPresence = () => live().presence ?? "online";
  const myStatusText = () => live().status ?? "";
  const statusSummary = () => myStatusText() || presenceLabel(myPresence());

  const toggleMenu = (name) => {
    if (name === "accounts") setAccounts(getAccounts());
    setMenu(menu() === name ? null : name);
  };

  const openProfile = () => {
    const me = tempState.conn?.me?.();
    if (!me || !displayEl) return;

    setMenu(null);

    const current = popout();
    if (current?.editable && current.user?.username === me.username) {
      closePopout();
      return;
    }

    openPopout(me, displayEl, undefined, { editable: true });
  };

  const choosePresence = async (presence) => {
    if (busyPresence()) return;
    try {
      setBusyPresence(presence);
      await setRoturStatus({ presence });
      setMenu(null);
    } catch (error) {
      notify({
        icon: "error",
        text: `Failed to update presence: ${error.message}`,
      });
    } finally {
      setBusyPresence(null);
    }
  };

  return (
    <div class="user_display" ref={displayEl}>
      <div class="header x">
        <button
          type="button"
          class="user_display_me x"
          onClick={openProfile}
          title="View profile"
        >
          <div class="pfpWO">
            <AvatarImage
              src={avatarUrl(conn.me()?.username, { pfp: conn.me()?.pfp })}
              class="pfp"
              row={null}
            />
            <Show when={overlayUrl(conn.me()?.username)}>
              <AvatarImage
                src={overlayUrl(conn.me()?.username)}
                class="overlay"
                kind="overlay"
                row={null}
              />
            </Show>
            <span
              class="user_display_dot"
              style={{ "background-color": presenceColor(myPresence()) }}
              title={presenceLabel(myPresence())}
            />
          </div>

          <div class="data y fill">
            <span>{conn.me()?.username}</span>
            <small>{statusSummary()}</small>
          </div>
        </button>

        <div class="user_display_actions x">
          <button
            type="button"
            ref={accountsBtn}
            class="user_display_action"
            classList={{ active: menu() === "accounts" }}
            title="Switch account"
            aria-label="Switch account"
            onClick={() => toggleMenu("accounts")}
          >
            <HiOutlineArrowsRightLeft />
          </button>
          <button
            type="button"
            ref={presenceBtn}
            class="user_display_action"
            classList={{ active: menu() === "presence" }}
            title="Change presence"
            aria-label="Change presence"
            onClick={() => toggleMenu("presence")}
          >
            <Dynamic
              component={presenceIcon(myPresence())}
              class="user_presence_icon"
              style={{ color: presenceColor(myPresence()) }}
            />
          </button>
        </div>
      </div>

      <Show when={menu() === "accounts"}>
        <FloatingMenu side={displayEl} anchor={accountsBtn}>
          <div class="user_menu_list y">
            <For
              each={accounts()}
              fallback={<p class="you-empty">No saved accounts yet.</p>}
            >
              {(account) => {
                const isActive = () =>
                  currentUsername() &&
                  account.username === currentUsername();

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
                          type="button"
                          class="hl"
                          title="Switch to this account"
                          aria-label={`Switch to ${account.username}`}
                          onclick={async () => {
                            await switchAccount(account.data.access_token);
                            setAccounts(getAccounts());
                            setMenu(null);
                          }}
                        >
                          <HiOutlineArrowsRightLeft />
                        </button>
                      </Show>
                      <button
                        type="button"
                        title="Remove account"
                        aria-label={`Remove ${account.username}`}
                        onclick={() => {
                          setAccounts(removeAccount(account.data.access_token));
                        }}
                      >
                        <HiOutlineXMark />
                      </button>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </FloatingMenu>
      </Show>

      <Show when={menu() === "presence"}>
        <FloatingMenu side={displayEl} anchor={presenceBtn}>
          <div class="user_menu_list y">
            <For each={PRESENCE_OPTIONS}>
              {(option) => (
                <button
                  type="button"
                  class="user_presence_option"
                  classList={{ selected: myPresence() === option.id }}
                  disabled={!!busyPresence()}
                  onClick={() => choosePresence(option.id)}
                >
                  <Dynamic
                    component={presenceIcon(option.id)}
                    class="user_presence_icon"
                    style={{ color: option.color }}
                  />
                  <span>{option.label}</span>
                  <Show when={myPresence() === option.id}>
                    <HiOutlineCheck class="user_presence_check" />
                  </Show>
                </button>
              )}
            </For>
          </div>
        </FloatingMenu>
      </Show>
    </div>
  );
}
