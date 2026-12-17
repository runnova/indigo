import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { Show } from "solid-js";
import { tempState, state } from "../../../App";
import {
  hasUserCosmetics,
  getUserTypingText,
  getUserDisplayName,
  fetchUserCosmetics,
} from "../../../core/cosmetics";

export default function Typing() {
  const [typingUsers, setTypingUsers] = createSignal([]);
  const timers = new Map();

  const removeUser = user => {
    clearTimeout(timers.get(user));
    timers.delete(user);
    setTypingUsers(users => users.filter(u => u !== user));
  };

  createEffect(() => {
    const event = tempState?.conn.lastEvent();

    if (!event || event.channel !== state.current.channel) return;

    if (event.cmd === "typing") {
      const val = event.val ?? event;
      const user = val.user?.username ?? val.user;
      const duration = val.duration ?? 3000;

      if (user && !hasUserCosmetics(user)) {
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
    const me = tempState?.conn.me()?.username;
    const users = typingUsers().filter(user => user !== me);

    if (users.length === 0) return "";

    const getDisplayName = (username) => getUserDisplayName(username);

    if (users.length === 1) {
      const customTypingText = getUserTypingText(users[0]);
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
