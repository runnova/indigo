import { createSignal, createEffect, onCleanup, Show } from "solid-js";
import { isMobile } from "../state.js";

export function AnimatedPanel(props) {
  const { when, children, animation = "right", className = "", style = {} } = props;
  const [isVisible, setIsVisible] = createSignal(false);
  const [isExiting, setIsExiting] = createSignal(false);
  let animationTimeout;

  createEffect(() => {
    const shouldShow = when();
    if (shouldShow && !isVisible()) {
      setIsExiting(false);
      setIsVisible(true);
    } else if (!shouldShow && isVisible() && !isExiting()) {
      setIsExiting(true);
      if (animationTimeout) clearTimeout(animationTimeout);
      animationTimeout = setTimeout(() => {
        setIsVisible(false);
        setIsExiting(false);
      }, 250);
    }
  });

  onCleanup(() => {
    if (animationTimeout) clearTimeout(animationTimeout);
  });

  const animationClass = isExiting()
    ? `animate-${animation === "left" ? "slideOutLeft" : "slideOutRight"}`
    : `animate-${animation === "left" ? "slideInLeft" : "slideInRight"}`;

  const mobile = isMobile();

  if (!mobile) {
    return <Show when={when()}>{children}</Show>;
  }

  return (
    <Show when={isVisible()}>
      <div
        class={`${animationClass} ${className}`}
        style={{
          animationDuration: "250ms",
          animationTimingFunction: "cubic-bezier(0.16, 1, 0.3, 1)",
          animationFillMode: "both",
          ...style,
        }}
      >
        {children}
      </div>
    </Show>
  );
}
