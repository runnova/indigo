
import { createSignal, createMemo, onCleanup, onMount, Show } from "solid-js";
import {
  HiOutlineMagnifyingGlassPlus,
  HiOutlineMagnifyingGlassMinus,
  HiOutlineArrowsPointingOut,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineArrowDownTray,
  HiOutlineLink,
  HiOutlineXMark,
} from "solid-icons/hi";

export default function MediaPreview(props) {
  console.log(props)
  let viewport;
  let transitionElement;
  let mediaElement;
  let animation;
  let closing = false;
  let opened = false;

  const [scale, setScale] = createSignal(1);
  const [offset, setOffset] = createSignal({ x: 0, y: 0 });

  const isVideo = createMemo(() => props.type?.startsWith("video/"));

  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  function reset() {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }

  function zoom(delta) {
    setScale((s) => Math.max(0.2, Math.min(8, s + delta)));
  }

  function zoomTo(value) {
    setScale(Math.max(0.2, Math.min(8, value)));
  }

  function getTransitionGeometry() {
    if (!transitionElement || !props.rect) return null;

    const end = transitionElement.getBoundingClientRect();
    const start = props.rect;

    if (!end.width || !end.height || !start.width || !start.height) {
      return null;
    }

    return {
      dx: start.x - end.x,
      dy: start.y - end.y,
      sx: start.width / end.width,
      sy: start.height / end.height,
    };
  }

  function animateOpen() {
    if (opened || closing) return;

    const geometry = getTransitionGeometry();

    if (!geometry) {
      opened = true;
      return;
    }

    opened = true;

    animation?.cancel();

    animation = transitionElement.animate(
      [
        {
          transform: `translate(${geometry.dx}px, ${geometry.dy}px) scale(${geometry.sx}, ${geometry.sy})`,
          borderRadius: "6px",
        },
        {
          transform: "translate(0, 0) scale(1, 1)",
          borderRadius: "0px",
        },
      ],
      {
        duration: 350,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      }
    );
  }

  function closePreview() {
    if (closing) return;

    closing = true;
    reset();

    const geometry = getTransitionGeometry();

    animation?.cancel();

    if (geometry) {
      animation = transitionElement.animate(
        [
          {
            transform: "translate(0, 0) scale(1, 1)",
            borderRadius: "0px",
          },
          {
            transform: `translate(${geometry.dx}px, ${geometry.dy}px) scale(${geometry.sx}, ${geometry.sy})`,
            borderRadius: "6px",
          },
        ],
        {
          duration: 150,
          easing: "cubic-bezier(0.3, 0, 0.8, 0.15)",
          fill: "forwards",
        }
      );
    }

    viewport.closest(".media_preview").animate(
      [
        {
          opacity: 1,
        },
        {
          opacity: 0,
        },
      ],
      {
        duration: 150,
        easing: "ease-out",
        fill: "forwards",
      }
    ).onfinish = () => props.onClose?.();
  }

  function wheel(e) {
    e.preventDefault();

    if (!mediaElement) return;

    const rect = mediaElement.getBoundingClientRect();

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const old = scale();
    const next = Math.max(
      0.2,
      Math.min(8, old * (e.deltaY < 0 ? 1.1 : 0.9))
    );

    const ratio = next / old;

    setOffset((o) => ({
      x: o.x - mx * (ratio - 1),
      y: o.y - my * (ratio - 1),
    }));

    setScale(next);
  }

  function down(e) {
    if (e.button !== 0 || e.target.closest("video")) return;

    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  }

  function move(e) {
    if (!dragging) return;

    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;

    lastX = e.clientX;
    lastY = e.clientY;

    setOffset((o) => ({
      x: o.x + dx,
      y: o.y + dy,
    }));
  }

  function up() {
    dragging = false;
  }

  function handleMediaReady() {
    requestAnimationFrame(animateOpen);
  }

  onMount(() => {
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);

    if (isVideo()) {
      if (mediaElement.readyState >= 1) {
        handleMediaReady();
      }
    } else if (mediaElement.complete && mediaElement.naturalWidth > 0) {
      handleMediaReady();
    }
  });

  onCleanup(() => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    animation?.cancel();
  });

  async function copyLink() {
    await navigator.clipboard.writeText(props.src);
  }

  return (
    <div
      class="media_preview"
      onClick={(e) => {
        if (
          !e.target.closest(".media_actions") &&
          !e.target.closest(".media_content")
        ) {
          closePreview();
        }
      }}
    >
      <div class="media_actions" onClick={(e) => e.stopPropagation()}>
        <button onClick={() => zoom(0.2)}>
          <HiOutlineMagnifyingGlassPlus />
        </button>

        <button onClick={() => zoom(-0.2)}>
          <HiOutlineMagnifyingGlassMinus />
        </button>

        <button onClick={reset}>
          <HiOutlineArrowsPointingOut />
        </button>

        <a href={props.src} target="_blank" rel="noopener noreferrer">
          <HiOutlineArrowTopRightOnSquare />
        </a>

        <a href={props.src} download>
          <HiOutlineArrowDownTray />
        </a>

        <button onClick={copyLink}>
          <HiOutlineLink />
        </button>

        <button onClick={closePreview}>
          <HiOutlineXMark />
        </button>
      </div>

      <div
        ref={viewport}
        class="media_viewport"
        onWheel={wheel}
        onMouseDown={down}
        onDblClick={() => (scale() === 1 ? zoomTo(2) : reset())}
      >
        <div ref={transitionElement} class="media_transition">
          <Show
            when={isVideo()}
            fallback={
              <img
                ref={mediaElement}
                class="media_content"
                src={props.src}
                draggable={false}
                onLoad={handleMediaReady}
                onError={(e) =>
                  console.error("Image failed:", e.currentTarget.currentSrc)
                }
                style={{
                  transform: `translate(${offset().x}px, ${offset().y}px) scale(${scale()})`,
                }}
              />
            }
          >
            <video
              ref={mediaElement}
              class="media_content"
              src={props.src}
              controls
              draggable={false}
              onLoadedMetadata={handleMediaReady}
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `translate(${offset().x}px, ${offset().y}px) scale(${scale()})`,
              }}
            />
          </Show>
        </div>
      </div>
    </div>
  );
}
