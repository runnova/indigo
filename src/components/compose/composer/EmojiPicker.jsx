import {
  createSignal,
  createMemo,
  For,
  Show,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import "./../emojiPicker.css";
import {
  HiOutlineBookmark,
  HiOutlineMagnifyingGlass,
  HiOutlineSparkles,
  HiOutlineTrash,
} from "solid-icons/hi";

import emojis from "emoji-picker-element-data/en/emojibase/data.json";
import { tempState, state, setState, emojiPicker, setEmojiPicker } from "../../../App.jsx";
import { twemojiUrl } from "../../messages/twemoji.js";

import {
  serverEmojis,
  serverStickers,
} from "../../../core/server_connection.jsx";
import { customEmojiUrl } from "../../../core/emojiUrls.js";
import {
  clearSavedEmojis,
  saveServerEmojis,
  savedEmojiKey,
} from "../../../core/savedEmojis.js";
import { openEmojiContextMenu } from "../../../core/emojiContextMenu.js";
import SystemContextMenu from "../../../components/Systemcontextmenu.js";
import Pagination from "../../Pagination.jsx";
import GifGrid, { GIF_GAP, GIF_MIN_COL } from "./GifGrid.jsx";

let searchInput;

const GROUP_ICONS = {
  0: "😎",
  1: "👌",
  2: "?",
  3: "🐈",
  4: "🍓",
  5: "✈️",
  6: "💡",
  7: "👓",
  8: "⚠️",
  9: "🏴",
};

const GROUPS = [...new Set(emojis.map((e) => e.group))].sort((a, b) => a - b);

const GROUP_NAMES = {
  0: "Smileys & Emotion",
  1: "People & Body",
  2: "Component",
  3: "Animals & Nature",
  4: "Food & Drink",
  5: "Travel & Places",
  6: "Activities",
  7: "Objects",
  8: "Symbols",
  9: "Flags",
};

const TARGET_TILE = 40;
const GAP = 4;
const HEADER_H = 26;
const SECTION_PAD = 10;
const OVERSCAN = 140;

function EmojiTile(props) {
  const emoji = () => props.emoji;

  return (
    <button
      type="button"
      class={`emoji_tile ${emoji().custom ? "custom_emoji" : "unicode_emoji"}${emoji().saved ? " saved_emoji" : ""}`}
      title={emoji().custom ? emoji().name : emoji().annotation}
      onClick={() => props.onSelect(emoji())}
      on:contextmenu={(e) => props.onContextMenu?.(e, emoji())}
    >
      <Show
        when={emoji().custom}
        fallback={
          state.settings.twemoji ? (
            <img
              class="twemoji"
              src={twemojiUrl(emoji().emoji)}
              alt={emoji().emoji}
              draggable={false}
              loading="lazy"
            />
          ) : (
            emoji().emoji
          )
        }
      >
        <img
          src={customEmojiUrl(emoji().src, emoji().id, emoji().fileName)}
          alt={emoji().name}
        />
      </Show>
    </button>
  );
}

function EmojiBrowser(props) {
  let scrollEl;
  const [view, setView] = createSignal({ w: 320, h: 240 });
  const [scrollTop, setScrollTop] = createSignal(0);

  const measure = () => {
    if (!scrollEl) return;
    setView({ w: scrollEl.clientWidth, h: scrollEl.clientHeight });
  };

  onMount(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (scrollEl) ro.observe(scrollEl);
    onCleanup(() => ro.disconnect());
  });

  createEffect(() => {
    props.sections();
    scrollEl?.scrollTo({ top: 0 });
    setScrollTop(0);
  });

  const cols = createMemo(() =>
    Math.max(1, Math.floor((view().w + GAP) / (TARGET_TILE + GAP))),
  );

  const tile = createMemo(() => {
    const c = cols();
    const t = Math.floor((view().w - GAP * (c - 1)) / c);
    return Math.max(24, Math.min(64, t));
  });

  const rowH = () => tile() + GAP;

  const layout = createMemo(() => {
    const c = cols();
    const rh = rowH();
    let y = 0;
    const sections = props.sections().map((sec) => {
      const rows = [];
      for (let i = 0; i < sec.items.length; i += c) {
        rows.push({
          y: HEADER_H + rows.length * rh,
          items: sec.items.slice(i, i + c),
        });
      }
      const height = HEADER_H + rows.length * rh + SECTION_PAD;
      const s = { ...sec, top: y, height, rows };
      y += height;
      return s;
    });
    return { sections, total: y };
  });

  const inView = (top, bottom) =>
    bottom >= scrollTop() - OVERSCAN &&
    top <= scrollTop() + view().h + OVERSCAN;

  const activeKey = () => {
    const y = scrollTop() + HEADER_H;
    let cur = layout().sections[0]?.key ?? null;
    for (const s of layout().sections) {
      if (s.top <= y) cur = s.key;
    }
    return cur;
  };

  const jumpTo = (s) => scrollEl?.scrollTo({ top: s.top, behavior: "smooth" });

  return (
    <div class="x fill emoji_browser">
      <Show when={props.showNav?.()}>
        <div class="emoji_categories y">
          <For each={layout().sections}>
            {(s) => (
              <button
                type="button"
                class="emoji_category"
                classList={{ active: activeKey() === s.key }}
                title={s.title}
                onClick={() => jumpTo(s)}
                on:contextmenu={(e) => props.onCategoryContextMenu?.(e, s)}
              >
                <Show
                  when={s.icon}
                  fallback={
                    <span class="emoji_category_badge">{s.badge ?? "?"}</span>
                  }
                >
                  <img src={s.icon} alt="" />
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>

      <div
        class="emoji_scroll"
        ref={scrollEl}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        <div
          class="emoji_scroll_inner"
          style={{ height: `${layout().total}px` }}
        >
          <For each={layout().sections}>
            {(s) => (
              <div class="emoji_section" style={{ height: `${s.height}px` }}>
                <div
                  class="emoji_section_header"
                  style={{ height: `${HEADER_H}px` }}
                  on:contextmenu={(e) => props.onCategoryContextMenu?.(e, s)}
                >
                  <Show
                    when={s.icon}
                    fallback={
                      <span class="emoji_section_badge">{s.badge ?? "?"}</span>
                    }
                  >
                    <img src={s.icon} alt="" />
                  </Show>
                  <span class="emoji_section_title">{s.title}</span>
                </div>

                <For each={s.rows}>
                  {(row) => (
                    <Show when={inView(s.top + row.y, s.top + row.y + rowH())}>
                      <div
                        class="emoji_row"
                        style={{
                          top: `${row.y}px`,
                          height: `${tile()}px`,
                          gap: `${GAP}px`,
                          "--emoji-tile": `${tile() - 2}px`,
                        }}
                      >
                        <For each={row.items}>
                          {(emoji) => (
                            <EmojiTile
                              emoji={emoji}
                              onSelect={props.onSelect}
                              onContextMenu={props.onEmojiContextMenu}
                            />
                          )}
                        </For>
                      </div>
                    </Show>
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

export default function EmojiPicker(props) {
  let pickerEl;
  let resizeCleanup = null;
  const [pickerSize, setPickerSize] = createSignal({ w: 375, h: 360 });
  const [query, setQuery] = createSignal("");
  const [tab, setTab] = createSignal("emoji");
  const [gifs, setGifs] = createSignal([]);
  const [gifLoading, setGifLoading] = createSignal(false);
  const [gifPage, setGifPage] = createSignal(1);
  const [gifTotal, setGifTotal] = createSignal(0);
  const [sort, setSort] = createSignal("newest");
  const [tags, setTags] = createSignal([]);
  const [selectedTag, setSelectedTag] = createSignal("");

  const pickerStyle = () => {
    const style = {};
    if (emojiPicker.width) {
      style.width = `${emojiPicker.width}px`;
      style["max-width"] = "none";
    }
    if (emojiPicker.height) {
      style.height = `${emojiPicker.height}px`;
      style["max-height"] = "none";
    }
    return style;
  };

  const startResize = (e, edge) => {
    if (e.pointerType === "touch") return;
    if (e.button != null && e.button !== 0) return;

    const rect = pickerEl.getBoundingClientRect();
    const wrapper = pickerEl.closest(".text_box_wrapper");
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = rect.width;
    const startH = rect.height;
    const minW = 260;
    const minH = 300;
    const maxW = Math.max(
      minW,
      (wrapper ? wrapper.getBoundingClientRect().width : rect.right) - 16,
    );
    const maxH = Math.max(minH, rect.bottom - 16);

    const onMove = (ev) => {
      if (edge === "top") {
        const next = Math.min(
          maxH,
          Math.max(minH, startH - (ev.clientY - startY)),
        );
        setEmojiPicker("height", Math.round(next));
      } else {
        const next = Math.min(
          maxW,
          Math.max(minW, startW - (ev.clientX - startX)),
        );
        setEmojiPicker("width", Math.round(next));
      }
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", cleanup);
      window.removeEventListener("pointercancel", cleanup);
      if (resizeCleanup === cleanup) resizeCleanup = null;
    };

    resizeCleanup?.();
    resizeCleanup = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", cleanup);
    window.addEventListener("pointercancel", cleanup);
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const measurePicker = () => {
    if (!pickerEl) return;
    const rect = pickerEl.getBoundingClientRect();
    setPickerSize({ w: rect.width, h: rect.height });
  };

  onCleanup(() => resizeCleanup?.());

  const gifLimit = createMemo(() => {
    const { w, h } = pickerSize();
    const innerW = Math.max(140, w - 24);
    const innerH = Math.max(120, h - 150);
    const cols = Math.max(
      1,
      Math.floor((innerW + GIF_GAP) / (GIF_MIN_COL + GIF_GAP)),
    );
    const tileW = (innerW - GIF_GAP * (cols - 1)) / cols;
    const rows = Math.max(2, Math.ceil(innerH / (tileW * 0.8 + GIF_GAP)));
    return Math.max(8, Math.min(60, cols * rows));
  });

  const gifTotalPages = createMemo(() =>
    Math.max(1, Math.ceil(gifTotal() / gifLimit())),
  );

  createEffect(async () => {
    if (tab() !== "gif") return;
    if (tags().length) return;

    const res = await fetch(
      "https://gifs.originchats.com/api/gifs/tags?limit=50",
    );

    const data = await res.json();

    setTags(data.tags ?? []);
  });
  onMount(() => {
    searchInput?.focus();
    measurePicker();
    const ro = new ResizeObserver(measurePicker);
    if (pickerEl) ro.observe(pickerEl);
    onCleanup(() => ro.disconnect());
  });

  createEffect(() => {
    query();
    sort();
    selectedTag();
    gifLimit();

    setGifPage(1);
  });

  let gifRequestSeq = 0;

  createEffect(async () => {
    if (tab() !== "gif") {
      setGifLoading(false);
      return;
    }

    const seq = ++gifRequestSeq;
    const controller = new AbortController();
    onCleanup(() => controller.abort());

    setGifLoading(true);

    const q = query().trim();
    const pageNum = gifPage();

    const url = new URL("https://gifs.originchats.com/api/gifs");

    url.searchParams.set("limit", String(gifLimit()));
    url.searchParams.set("offset", String((pageNum - 1) * gifLimit()));
    const tag = selectedTag();

    if (tag) {
      url.searchParams.set("tags", tag);
    }

    if (q) {
      url.searchParams.set("q", q);
    }

    url.searchParams.set("sort", sort());

    try {
      const res = await fetch(url, { signal: controller.signal });
      const data = await res.json();

      if (seq !== gifRequestSeq) return;

      setGifs(data.gifs ?? []);
      if (typeof data.total === "number") setGifTotal(data.total);
    } catch (err) {
      if (err?.name !== "AbortError") console.error(err);
    }

    if (seq === gifRequestSeq) setGifLoading(false);
  });

  const emojiServers = createMemo(() => {
    return state.servers.map((server) => ({
      src: server.src,
      name: server.name ?? server.src,
      icon: server.icon ?? null,
    }));
  });

  const customEmojisFor = (src) => {
    const list = serverEmojis[src] ?? tempState.serverEmojis?.[src];
    if (!list) return [];

    if (!list) return [];

    if (Array.isArray(list)) {
      return list.map((emoji) => ({
        custom: true,
        src,
        id: emoji.id,
        name: emoji.name,
        fileName: emoji.fileName,
      }));
    }

    return Object.entries(list).map(([id, emoji]) => ({
      custom: true,
      src,
      id,
      ...emoji,
    }));
  };

  const savedEmojiItems = createMemo(() =>
    (state.savedEmojis ?? []).map((entry) => {
      if (entry.type === "native") {
        return {
          custom: false,
          emoji: entry.char,
          annotation: entry.char,
          saved: true,
          key: savedEmojiKey(entry),
        };
      }

      return {
        custom: true,
        src: entry.host,
        id: entry.id,
        name: entry.name,
        fileName: entry.fileName,
        saved: true,
        key: savedEmojiKey(entry),
      };
    }),
  );

  const [stickerServer, setStickerServer] = createSignal(null);

  const activeStickerServer = createMemo(
    () =>
      stickerServer() ??
      state.current.server?.src ??
      emojiServers()[0]?.src ??
      null,
  );

  const stickersFor = (src) =>
    Object.entries(serverStickers[src] ?? {}).map(([id, s]) => ({
      id,
      src,
      name: s.name,
      description: s.description ?? "",
      fileName: s.fileName,
    }));

  const stickerUrl = (s) => `https://${s.src}/stickers/${s.fileName}`;

  const stickerResults = createMemo(() => {
    const q = query().trim().toLowerCase();

    if (!q) return stickersFor(activeStickerServer());

    return emojiServers().flatMap((server) =>
      stickersFor(server.src).filter((s) =>
        `${s.name ?? ""} ${s.description}`.toLowerCase().includes(q),
      ),
    );
  });

  const grouped = createMemo(() => {
    const map = new Map();

    for (const emoji of emojis) {
      if (!map.has(emoji.group)) {
        map.set(emoji.group, []);
      }

      map.get(emoji.group).push(emoji);
    }

    return map;
  });

  const results = createMemo(() => {
    const q = query().trim().toLowerCase();

    if (!q) return [];

    const unicodeMatches = emojis.filter((emoji) => {
      const searchable = [
        emoji.annotation,
        ...(emoji.tags ?? []),
        ...(emoji.shortcodes ?? []),
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(q);
    });

    const savedMatches = savedEmojiItems().filter((emoji) =>
      emoji.custom
        ? (emoji.name ?? "").toLowerCase().includes(q)
        : (emoji.emoji ?? "").toLowerCase().includes(q),
    );

    const customMatches = emojiServers().flatMap((server) =>
      customEmojisFor(server.src).filter((e) =>
        (e.name ?? "").toLowerCase().includes(q),
      ),
    );

    return [...savedMatches, ...customMatches, ...unicodeMatches];
  });

  const sections = createMemo(() => {
    if (query().trim()) {
      return [{ key: "search", title: "Results", badge: "🔎", items: results() }];
    }

    const out = [];

    const saved = savedEmojiItems();
    if (saved.length) {
      out.push({
        key: "saved",
        title: "Saved Emojis",
        badge: "",
        items: saved,
      });
    }

    for (const server of emojiServers()) {
      const items = customEmojisFor(server.src);
      if (!items.length) continue;
      out.push({
        key: `custom:${server.src}`,
        title: server.name,
        icon: server.icon,
        badge: server.name?.[0] ?? "?",
        items,
      });
    }

    for (const id of GROUPS) {
      const items = grouped().get(id);
      if (!items?.length) continue;
      out.push({
        key: `group:${id}`,
        title: GROUP_NAMES[id] ?? `Group ${id}`,
        badge: GROUP_ICONS[id] ?? "❓",
        items,
      });
    }

    return out;
  });

  const saveAllFromServer = (src) => {
    const added = saveServerEmojis(src);
    tempState.notify?.({
      text: added
        ? `Saved ${added} emoji${added === 1 ? "" : "s"} from ${src}`
        : "All emojis from that server are already saved.",
    });
  };

  const openSaveServerMenu = (e, src) => {
    if (!src) return;
    e.preventDefault();
    e.stopPropagation();
    SystemContextMenu.instance.openAt(
      [
        {
          label: "Save all server emojis",
          icon: HiOutlineBookmark,
          fn: () => saveAllFromServer(src),
        },
      ],
      e.clientX,
      e.clientY,
      e.currentTarget,
    );
  };

  const handleEmojiContextMenu = (e, emoji) => {
    openEmojiContextMenu(e, emoji);
  };

  const handleCategoryContextMenu = (e, section) => {
    const key = section?.key ?? "";

    if (key === "saved") {
      e.preventDefault();
      e.stopPropagation();
      SystemContextMenu.instance.openAt(
        [
          {
            label: "Clear all saved emojis",
            icon: HiOutlineTrash,
            color: "#ff99a3",
            fn: () => clearSavedEmojis(),
          },
        ],
        e.clientX,
        e.clientY,
        e.currentTarget,
      );
      return;
    }

    if (key.startsWith("custom:")) {
      openSaveServerMenu(e, key.slice("custom:".length));
    }
  };

  return (
    <div class="emoji_picker" ref={pickerEl} style={pickerStyle()}>
      <div
        class="emoji_resize_handle emoji_resize_top"
        on:pointerdown={(e) => startResize(e, "top")}
      />
      <div
        class="emoji_resize_handle emoji_resize_left"
        on:pointerdown={(e) => startResize(e, "left")}
      />
      <div class="picker_tabs">
        <button
          classList={{ active: tab() === "emoji" }}
          onClick={() => setTab("emoji")}
        >
          Emoji
        </button>

        <button
          classList={{ active: tab() === "gif" }}
          onClick={() => setTab("gif")}
        >
          GIF
        </button>
        <button
          classList={{ active: tab() === "sticker" }}
          onClick={() => setTab("sticker")}
        >
          Stickers
        </button>
      </div>

      <div className="searchbox">
        <input
          ref={searchInput}
          type="text"
          placeholder={
            tab() === "emoji"
              ? "Search emojis..."
              : tab() === "gif"
                ? "Search GIFs..."
                : "Search stickers..."
          }
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
        <Show when={tab() === "gif"}>
          <HiOutlineSparkles
            title="I'm feeling lucky"
            onClick={async () => {
              try {
                const res = await fetch(
                  "https://gifs.originchats.com/api/gifs/random",
                );
                const { gif } = await res.json();

                if (gif?.url) {
                  props.onSelect("https://gifs.originchats.com" + gif.url);
                }
              } catch (err) {
                console.error(err);
              }
            }}
          />
        </Show>
        <HiOutlineMagnifyingGlass />
      </div>

      <Show
        when={tab() === "emoji"}
        fallback={
          <>
            <Show
              when={tab() === "gif"}
              fallback={
                <div class="x fill">
                  <Show when={!query().trim()}>
                    <div class="emoji_categories y">
                      <For each={emojiServers()}>
                        {(server) => (
                          <button
                            type="button"
                            class="emoji_category"
                            classList={{
                              active: activeStickerServer() === server.src,
                            }}
                            title={server.name}
                            onClick={() => setStickerServer(server.src)}
                            on:contextmenu={(e) =>
                              openSaveServerMenu(e, server.src)
                            }
                          >
                            <Show
                              when={server.icon}
                              fallback={server.name?.[0] ?? "?"}
                            >
                              <img src={server.icon} alt="" />
                            </Show>
                          </button>
                        )}
                      </For>
                    </div>
                  </Show>

                  <div class={(stickerResults()) ? "sticker_grid" : ""}>
                    <For
                      each={stickerResults()}
                      fallback={<p class="empty_state">No stickers found.</p>}
                    >
                      {(sticker) => (
                        <button
                          type="button"
                          class="sticker_button"
                          title={
                            sticker.description
                              ? `${sticker.name} – ${sticker.description}`
                              : sticker.name
                          }
                          onClick={() =>
                            (props.onSelectSticker ?? props.onSelect)?.(
                              stickerUrl(sticker),
                              sticker,
                            )
                          }
                        >
                          <img
                            src={stickerUrl(sticker)}
                            alt={sticker.name}
                            loading="lazy"
                          />
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              }
            >
              <div class="gif_toolbar x">
                <div class="gif_tags">
                  <button
                    classList={{ active: selectedTag() === "" }}
                    onClick={() => setSelectedTag("")}
                  >
                    All
                  </button>

                  <For each={tags()}>
                    {(tag) => (
                      <button
                        classList={{
                          active: selectedTag() === tag.tag,
                        }}
                        onClick={() => setSelectedTag(tag.tag)}
                      >
                        {tag.tag}
                      </button>
                    )}
                  </For>
                </div>

                <select
                  value={sort()}
                  onInput={(e) => setSort(e.currentTarget.value)}
                >
                  <option value="newest">Newest</option>
                  <option value="views">Most Viewed</option>
                  <option value="likes">Most Liked</option>
                </select>
              </div>

              <div class="gif_pane y">
                <GifGrid
                  gifs={gifs()}
                  loading={gifLoading()}
                  onSelect={props.onSelect}
                />

                <Pagination
                  page={gifPage()}
                  totalPages={gifTotalPages()}
                  onChange={setGifPage}
                />
              </div>
            </Show>
          </>
        }
      >
        <EmojiBrowser
          sections={sections}
          showNav={() => !query().trim()}
          onSelect={(emoji) =>
            props.onSelect(
              emoji.custom ? `<emoji:${emoji.src}/${emoji.id}>` : emoji.emoji,
            )
          }
          onEmojiContextMenu={handleEmojiContextMenu}
          onCategoryContextMenu={handleCategoryContextMenu}
        />
      </Show>
    </div>
  );
}
