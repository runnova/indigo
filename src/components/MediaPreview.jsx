
import { createSignal, createMemo, onCleanup, onMount, For, Show } from "solid-js";
import {
  HiOutlineMagnifyingGlassPlus,
  HiOutlineMagnifyingGlassMinus,
  HiOutlineArrowsPointingOut,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineArrowDownTray,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineLink,
  HiOutlineXMark,
} from "solid-icons/hi";

export default function MediaPreview(props) {
  let viewport;
  let transitionElement;
  let mediaElement;
  let animation;
  let closing = false;
  let opened = false;
  let navigated = false;

  const [scale, setScale] = createSignal(1);
  const [offset, setOffset] = createSignal({ x: 0, y: 0 });

  const gallery = createMemo(() => {
    const list = props.items;
    if (Array.isArray(list) && list.length) return list;
    return [{ url: props.src, mime_type: props.type }];
  });

  const [current, setCurrent] = createSignal(
    Math.min(Math.max(props.index ?? 0, 0), Math.max(gallery().length - 1, 0)),
  );

  const item = createMemo(() => gallery()[current()] ?? gallery()[0] ?? {});
  const currentSrc = () => item().url ?? props.src;
  const currentType = () => item().mime_type ?? item().type ?? props.type;
  const hasMultiple = () => gallery().length > 1;

  const isVideo = createMemo(() => currentType()?.startsWith("video/"));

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

  function select(index) {
    const list = gallery();
    if (index < 0 || index >= list.length || index === current()) return;

    navigated = true;
    animation?.cancel();
    dragging = false;
    reset();
    setCurrent(index);
  }

  function go(delta) {
    const list = gallery();
    if (list.length < 2) return;
    select((current() + delta + list.length) % list.length);
  }

  function getTransitionGeometry() {
    if (navigated || !transitionElement || !props.rect) return null;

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

  function key(e) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closePreview();
    }
  }

  onMount(() => {
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", key);

    if (isVideo()) {
      if (mediaElement?.readyState >= 1) {
        handleMediaReady();
      }
    } else if (mediaElement?.complete && mediaElement?.naturalWidth > 0) {
      handleMediaReady();
    }
  });

  onCleanup(() => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    window.removeEventListener("keydown", key);
    animation?.cancel();
  });

  async function copyLink() {
    await navigator.clipboard.writeText(currentSrc());
  }

  return (
    <div
      class="media_preview"
      onClick={(e) => {
        if (
          !e.target.closest(".media_actions") &&
          !e.target.closest(".media_content") &&
          !e.target.closest(".media_nav") &&
          !e.target.closest(".media_strip")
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

        <a href={currentSrc()} target="_blank" rel="noopener noreferrer">
          <HiOutlineArrowTopRightOnSquare />
        </a>

        <a href={currentSrc()} download={item().name || undefined}>
          <HiOutlineArrowDownTray />
        </a>

        <button onClick={copyLink}>
          <HiOutlineLink />
        </button>

        <button onClick={closePreview}>
          <HiOutlineXMark />
        </button>
      </div>

      <Show when={hasMultiple()}>
        <button
          class="media_nav prev"
          aria-label="Previous media"
          onClick={(e) => {
            e.stopPropagation();
            go(-1);
          }}
        >
          <HiOutlineChevronLeft />
        </button>

        <button
          class="media_nav next"
          aria-label="Next media"
          onClick={(e) => {
            e.stopPropagation();
            go(1);
          }}
        >
          <HiOutlineChevronRight />
        </button>
      </Show>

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
                src={currentSrc()}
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
              src={currentSrc()}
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

      <Show when={hasMultiple()}>
        <div class="media_strip" onClick={(e) => e.stopPropagation()}>
          <For each={gallery()}>
            {(entry, i) => (
              <button
                type="button"
                classList={{ active: i() === current() }}
                onClick={() => select(i())}
              >
                <Show
                  when={entry.mime_type?.startsWith("video/")}
                  fallback={<img src={entry.url} alt="" draggable={false} />}
                >
                  <video src={entry.url} muted preload="metadata" />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
