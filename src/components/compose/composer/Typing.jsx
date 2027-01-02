import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { Show } from "solid-js";
import { tempState, state } from "../../../App";
import {
  hasUserCosmetics,
  getUserTypingText,
  getUserDisplayName,
  fetchUserCosmetics,
} from "../../../core/cosmetics";

export default function Typing(props) {
  const [typingUsers, setTypingUsers] = createSignal([]);
  const timers = new Map();
  const conn = () => props.conn ?? tempState?.conn;
  const channel = () => props.channel ?? state.current.channel;
  let lastEvent = null;

  const removeUser = user => {
    clearTimeout(timers.get(user));
    timers.delete(user);
    setTypingUsers(users => users.filter(u => u !== user));
  };

  const clearAll = () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    setTypingUsers([]);
  };

  // switching this pane to another channel shouldn't carry over its typers
  createEffect(on(channel, () => clearAll(), { defer: true }));

  createEffect(() => {
    const event = conn()?.lastEvent();

    if (!event || event === lastEvent) return;
    lastEvent = event;

    if (event.channel !== channel()) return;

    if (event.cmd === "typing") {
      const val = event.val ?? event;
      const user = val.user?.username ?? val.user;
      const duration = val.duration ?? 3000;

      if (event._ts != null && Date.now() - event._ts > duration) return;

      if (
        user &&
        state.settings.typingCosmetics !== false &&
        !hasUserCosmetics(user)
      ) {
        fetchUserCosmetics(user);
      }

      setTypingUsers(users =>
        users.includes(user) ? users : [...users, user]
      );

      clearTimeout(timers.get(user));

      timers.set(
        user,
        setTimeout(() => removeUser(user), duration)
      );
    }

    if (event.cmd === "message_new" && event.message?.user) {
      removeUser(event.message.user);
    }
  });

  onCleanup(() => {
    for (const timer of timers.values()) clearTimeout(timer);
  });

  const text = createMemo(() => {
    const me = conn()?.me?.()?.username;
    const users = typingUsers().filter(user => user !== me);

    if (users.length === 0) return "";

    const getDisplayName = (username) => getUserDisplayName(username);

    if (users.length === 1) {
      const customTypingText =
        state.settings.typingCosmetics === false
          ? null
          : getUserTypingText(users[0]);
      const displayName = getDisplayName(users[0]);
      if (customTypingText) {
        return `${displayName} ${customTypingText}`;
      }
      return `${displayName} is typing`;
    }

    if (users.length === 2) {
      return `${getDisplayName(users[0])} and ${getDisplayName(users[1])} are typing`;
    }

    return `${getDisplayName(users[0])}, ${getDisplayName(users[1])} and ${users.length - 2} others are typing`;
  });

  return (
    <div className="typing_text x">
      <Show when={text()}>
        <span class="loader"></span> {text()}...
      </Show>
    </div>
  );
}
