import { createSignal, createMemo, For, Show, onMount, onCleanup } from "solid-js";

export const GIF_GAP = 8;
export const GIF_MIN_COL = 118;
const MAX_COLS = 8;

export default function GifGrid(props) {
  let el;
  const [width, setWidth] = createSignal(320);

  const measure = () => {
    if (!el) return;
    setWidth(el.clientWidth);
  };

  onMount(() => {
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  });

  const columns = createMemo(() => {
    const count = Math.max(
      1,
      Math.min(
        MAX_COLS,
        Math.floor((width() + GIF_GAP) / (GIF_MIN_COL + GIF_GAP)),
      ),
    );
    const cols = Array.from({ length: count }, () => ({
      items: [],
      height: 0,
    }));

    for (const gif of props.gifs ?? []) {
      const ratio = gif.width && gif.height ? gif.height / gif.width : 1;
      let target = cols[0];
      for (const col of cols) {
        if (col.height < target.height) target = col;
      }
      target.items.push(gif);
      target.height += ratio;
    }

    return cols;
  });

  return (
    <div class="gif_masonry" ref={el}>
      <Show
        when={!props.loading}
        fallback={<div class="loader_spinner"></div>}
      >
        <For each={columns()}>
          {(column) => (
            <div class="gif_masonry_column" style={{ gap: `${GIF_GAP}px` }}>
              <For each={column.items}>
                {(gif) => (
                  <button
                    type="button"
                    class="gif_button"
                    onClick={() =>
                      props.onSelect("https://gifs.originchats.com" + gif.url)
                    }
                  >
                    <img
                      src={"https://gifs.originchats.com" + gif.url}
                      alt={gif.title}
                      loading="lazy"
                      style={
                        gif.width && gif.height
                          ? { "aspect-ratio": `${gif.width} / ${gif.height}` }
                          : undefined
                      }
                    />
                  </button>
                )}
              </For>
            </div>
          )}
        </For>
      </Show>
    </div>
  );
}
