
import {
  Show,
  createSignal,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { Portal } from "solid-js/web";
import { popout, closePopout } from "./popout";
import MemberProfile from "./MemberPopoutContent";
import { state, tempState } from "../../../App";

export default function MemberPopout() {
  let popupRef;
  let ro;
  let mutationObserver;
  let raf1;
  let raf2;

  const [position, setPosition] = createSignal({ left: 12, top: 12 });
  const [ready, setReady] = createSignal(false);

  function recalcPosition() {
    const current = popout();

    if (!current || !popupRef) return;

    const width = popupRef.offsetWidth;
    const height = popupRef.offsetHeight;

    if (!width || !height) return;

    const padding = 12;
    const minRightGap = (state?.settings?.thirdBarWidth || 0) + 20;

    const maxLeft = Math.max(
      padding,
      window.innerWidth - width - minRightGap
    );

    const maxTop = Math.max(
      padding,
      window.innerHeight - height - padding
    );

    const left = Math.max(
      padding,
      Math.min(current.x + padding, maxLeft)
    );

    const top = Math.max(
      padding,
      Math.min(current.y - 20, maxTop)
    );

    setPosition({ left, top });
    setReady(true);
  }

  function scheduleReposition() {
    cancelAnimationFrame(raf1);

    raf1 = requestAnimationFrame(recalcPosition);
  }

  function setPopupRef(el) {
    popupRef = el;

    ro?.disconnect();
    mutationObserver?.disconnect();

    if (!el) return;

    const content = el.querySelector(".member_popout");

    ro = new ResizeObserver(scheduleReposition);
    ro.observe(el);

    if (content) {
      ro.observe(content);

      mutationObserver = new MutationObserver(scheduleReposition);

      mutationObserver.observe(content, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }

    scheduleReposition();
  }

  createEffect(() => {
    const current = popout();

    setReady(false);

    cancelAnimationFrame(raf1);
    cancelAnimationFrame(raf2);

    if (!current) return;

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(recalcPosition);
    });
  });

  onMount(() => {
    window.addEventListener("resize", scheduleReposition);
    window.addEventListener("scroll", scheduleReposition, true);
    document.addEventListener("mousedown", handlePointerDown);
  });

  onCleanup(() => {
    cancelAnimationFrame(raf1);
    cancelAnimationFrame(raf2);

    ro?.disconnect();
    mutationObserver?.disconnect();

    window.removeEventListener("resize", scheduleReposition);
    window.removeEventListener("scroll", scheduleReposition, true);
    document.removeEventListener("mousedown", handlePointerDown);
  });

  function handlePointerDown(e) {
    if (!popout()) return;
    if (popupRef?.contains(e.target)) return;
    if (e.target.closest(".member_item")) return;
    if (e.target.closest(".user_display")) return;

    closePopout();
  }

  return (
    <Show when={popout()} keyed>
      {(data) => {
        const user =
          typeof data.user === "string"
            ? { username: data.user, roles: [], theme: {} }
            : data.user;
        const connMember = tempState.conn
          ?.members?.()
          ?.find((m) => m.username === user.username || m.name === user.username);
        const roles = connMember?.roles ?? user.roles ?? [];

        return (
          <Portal>
            <div
              ref={setPopupRef}
              style={{
                position: "fixed",
                left: `${position().left}px`,
                top: `${position().top}px`,
                visibility: ready() ? "visible" : "hidden",
                "--accent": user.theme?.accent,
                "--background": user.theme?.background,
                "--primary": user.theme?.primary,
                "--secondary": user.theme?.secondary,
                "--tertiary": user.theme?.tertiary,
                "--text": user.theme?.text,
                "z-index": "100",
                transition: ".3s cubic-bezier(0.34, 1.56, 0.64, 1)",
              }}
            >
              <MemberProfile
                username={user.username}
                member={connMember}
                conn={tempState.conn}
                serverSrc={tempState.conn?.src}
                status={data.status?.()}
                roles={roles}
                editable={!!data.editable}
              />
            </div>
          </Portal>
        );
      }}
    </Show>
  );
}
