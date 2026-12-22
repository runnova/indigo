import { For, Show, createMemo } from "solid-js";

export default function Pagination(props) {
  const page = () => props.page ?? 1;
  const totalPages = () => Math.max(1, props.totalPages ?? 1);

  const paginationItems = createMemo(() => {
    const tp = totalPages();
    const cur = page();
    if (tp <= 1) return [];

    const items = [];
    items.push(1);
    if (cur > 3) items.push("...");
    const start = Math.max(2, cur - 1);
    const end = Math.min(tp - 1, cur + 1);
    for (let p = start; p <= end; p++) {
      items.push(p);
    }
    if (cur < tp - 2) items.push("...");
    if (tp > 1) items.push(tp);
    return items;
  });

  const go = (next) => {
    if (next < 1 || next > totalPages() || next === page()) return;
    props.onChange?.(next);
  };

  return (
    <Show when={totalPages() > 1}>
      <div class="search_pagination">
        <a
          href="#"
          class={`search_page_link${page() <= 1 ? " disabled" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            go(page() - 1);
          }}
        >
          &lt;&lt;
        </a>
        <For each={paginationItems()}>
          {(item) =>
            item === "..." ? (
              <span class="search_page_ellipsis">...</span>
            ) : (
              <a
                href="#"
                class={`search_page_link${page() === item ? " active" : ""}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(item);
                }}
              >
                {item}
              </a>
            )
          }
        </For>
        <a
          href="#"
          class={`search_page_link${page() >= totalPages() ? " disabled" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            go(page() + 1);
          }}
        >
          &gt;&gt;
        </a>
      </div>
    </Show>
  );
}
