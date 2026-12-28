import { createSignal } from "solid-js";

export const [popout, setPopout] = createSignal(null);

export function openPopout(user, element, status, options = {}) {
  const rect = element.getBoundingClientRect();

  setPopout({
    user,
    x: rect.right + 8,
    y: rect.top,
    status,
    ...options,
  });
}

export function closePopout() {
  setPopout(null);
}
