import {
  createSignal,
  createMemo,
  createEffect,
  onMount,
  onCleanup,
  For,
  Show
} from "solid-js";
import { Dynamic } from "solid-js/web";

import {
  HiOutlineMagnifyingGlass,
  HiOutlineHashtag,
  HiOutlineSpeakerWave,
  HiOutlineChatBubbleLeftRight,
  HiOutlineServerStack,
  HiOutlineCommandLine,
  HiOutlineCog6Tooth,
  HiOutlineStar,
  HiOutlineUser
} from "solid-icons/hi";

import { state, switchToChannel } from "../../App";
import { connections } from "../../core/server_connection.jsx";
import { openDm } from "../../core/dmActions.js";
import { openFavorites } from "../../core/favorites.js";
import { openSearchPanel } from "../rightSidebar/SearchResultsList.jsx";
import { openHotkeysDialog } from "../utility/hotkeysDialog/HotkeysDialog.jsx";
import "./style.css";
import { buildResults } from "./buildResults.jsx";

let openSpotlight = null;

export function showSpotlight(options) {
  openSpotlight?.(options);
}

export function fuzzyScore(query, target) {
  if (!query) return 0;
  if (typeof target !== "string" || !target) return -1;

  const q = String(query).toLowerCase();
  const t = target.toLowerCase();

  const idx = t.indexOf(q);
  if (idx !== -1) {
    return idx === 0 ? 0 : 10 + idx;
  }

  let ti = 0;
  let gaps = 0;
  let lastMatch = -1;

  for (let qi = 0; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti);
    if (found === -1) return -1;
    if (lastMatch !== -1 && found !== lastMatch + 1) gaps++;
    lastMatch = found;
    ti = found + 1;
  }

  return 100 + gaps;
}

function channelIcon(type) {
  if (type === "voice") return HiOutlineSpeakerWave;
  if (type === "forum") return HiOutlineChatBubbleLeftRight;
  return HiOutlineHashtag;
}

function resultInfo(result) {
  switch (result.kind) {
    case "action": {
      const icon =
        result.id === "hotkeys"
          ? HiOutlineCommandLine
          : result.id === "settings"
            ? HiOutlineCog6Tooth
            : result.id === "favorites"
              ? HiOutlineStar
              : HiOutlineMagnifyingGlass;
      return { icon, title: result.title, subtitle: result.subtitle };
    }
    case "setting":
      return {
        icon: HiOutlineCog6Tooth,
        title: result.title,
        subtitle: result.subtitle
      };
    case "dm":
      return {
        icon: HiOutlineChatBubbleLeftRight,
        title: result.channel.display_name || result.channel.name,
        subtitle: result.isGroup ? "Group direct message" : "Direct message"
      };
    case "person":
      return {
        icon: HiOutlineUser,
        title: result.user.display_name || result.user.username,
        subtitle: result.user.display_name
          ? `@${result.user.username}`
          : result.server.name || result.server.src
      };
    case "channel":
      return {
        icon: channelIcon(result.channel.type),
        title: result.channel.display_name || result.channel.name,
        subtitle: result.server.name || result.server.src
      };
    case "server":
      return {
        icon: HiOutlineServerStack,
        title: result.server.name || result.server.src,
        subtitle: result.server.src,
        avatar: result.server.icon || null
      };
    default:
      return { icon: HiOutlineMagnifyingGlass, title: "", subtitle: "" };
  }
}

export function collectServerEntries() {
  const bySrc = new Map();

  for (const s of state.servers) {
    bySrc.set(s.src, { src: s.src, name: s.name, icon: s.icon, connection: null });
  }

  for (const [src, connection] of connections.entries()) {
    const existing = bySrc.get(src);
    const info = connection.state.serverInfo;

    bySrc.set(src, {
      src,
      name: info?.name ?? existing?.name ?? src,
      icon: info?.icon ?? existing?.icon ?? null,
      connection
    });
  }

  return [...bySrc.values()];
}

export default function Spotlight(props) {
  const [open, setOpen] = createSignal(false);
  const [query, setQuery] = createSignal("");
  const [activeIndex, setActiveIndex] = createSignal(0);
  let customSelect = null;
  let inputRef;
  let listRef;

  function close() {
    setOpen(false);
    setQuery("");
    setActiveIndex(0);
    customSelect = null;
  }

  function show(opts) {
    customSelect = typeof opts === "function" ? opts : (opts?.onSelect ?? null);
    setOpen(true);
    setActiveIndex(0);
    queueMicrotask(() => inputRef?.focus());
  }

  openSpotlight = show;

  onCleanup(() => {
    if (openSpotlight === show) openSpotlight = null;
  });

  onMount(() => {
    const handler = (e) => {
      const isCombo = (e.ctrlKey || e.metaKey) && e.key === "/";

      if (isCombo) {
        e.preventDefault();
        open() ? close() : show();
        return;
      }

      if (e.key === "Escape" && open()) {
        e.preventDefault();
        close();
      }
    };

    window.addEventListener("keydown", handler);
    onCleanup(() => window.removeEventListener("keydown", handler));
  });

  const results = createMemo(() => buildResults(query().trim()));

  const sections = createMemo(() => {
    const r = results();
    const currentName =
      state.current.server?.name || state.current.server?.src || "current server";
    return [
      { title: "Actions", items: r.actionResults },
      { title: "Recent channels", items: r.recentChannelResults },
      {
        title: `Channels in ${currentName}`,
        items: r.currentChannelResults,
      },
      {
        title: "Servers and channels",
        items: [...r.serverResults, ...r.channelResults],
      },
      { title: "Direct messages", items: r.dmResults },
      { title: "People", items: r.peopleResults },
      { title: "Settings", items: r.settingResults },
    ].filter((section) => section.items.length > 0);
  });

  const flatResults = createMemo(() =>
    sections().flatMap((section) => section.items),
  );

  createEffect(() => {
    flatResults();
    setActiveIndex(0);
  });

  function runAction(id) {
    if (id === "hotkeys") {
      openHotkeysDialog();
    } else if (id === "settings") {
      props.onOpenSettings?.("general");
    } else if (id === "search") {
      openSearchPanel();
    } else if (id === "favorites") {
      openFavorites();
    }
  }

  function selectResult(result) {
    if (!result) return;

    if (customSelect) {
      customSelect(result);
      close();
      return;
    }

    close();

    switch (result.kind) {
      case "action":
        runAction(result.id);
        break;
      case "setting":
        props.onOpenSettings?.(result.page);
        break;
      case "dm":
        switchToChannel(result.server.src, result.channel.name);
        break;
      case "person":
        void openDm(result.user.username);
        break;
      case "server":
        switchToChannel(result.server.src, null);
        break;
      default:
        if (result.channel) {
          switchToChannel(result.server.src, result.channel.name);
        } else {
          switchToChannel(result.server.src, null);
        }
        break;
    }
  }

  function onKeyDown(e) {
    const items = flatResults();

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      selectResult(items[activeIndex()]);
    }
  }

  createEffect(() => {
    const idx = activeIndex();
    const el = listRef?.querySelector(`[data-index="${idx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  });

  function ResultRow(rowProps) {
    const result = () => rowProps.result;
    const index = () => flatResults().indexOf(result());
    const info = () => resultInfo(result());

    return (
      <button
        class={`spotlight_result ${activeIndex() === index() ? "active" : ""}`}
        data-index={index()}
        onMouseEnter={() => setActiveIndex(index())}
        onClick={() => selectResult(result())}
      >
        <Show
          when={info().avatar}
          fallback={
            <Dynamic component={info().icon} class="spotlight_result_icon" />
          }
        >
          <img src={info().avatar} alt="" class="spotlight_result_avatar" />
        </Show>
        <div class="spotlight_result_text">
          <span class="spotlight_result_title">{info().title}</span>
          <Show when={info().subtitle}>
            <span class="spotlight_result_sub">{info().subtitle}</span>
          </Show>
        </div>
      </button>
    );
  }

  return (
    <Show when={open()}>
      <div class="spotlight_overlay" onClick={close}>
        <div
          class="spotlight_panel"
          onClick={(e) => e.stopPropagation()}
        >
          <div class="spotlight_inputrow">
            <HiOutlineMagnifyingGlass class="spotlight_searchicon" />
            <input
              ref={inputRef}
              type="text"
              class="spotlight_input"
              placeholder="Search servers, channels, people and settings ..."
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
              onKeyDown={onKeyDown}
            />
            <kbd class="spotlight_hint">Esc</kbd>
          </div>

          <div class="spotlight_results" ref={listRef}>
            <Show
              when={flatResults().length > 0}
              fallback={
                <div class="spotlight_empty">
                  <Show when={query().trim()} fallback="Start typing to search ...">
                    No matches for "{query()}"
                  </Show>
                </div>
              }
            >
              <For each={sections()}>
                {(section) => (
                  <>
                    <div class="spotlight_sectionlabel">{section.title}</div>
                    <For each={section.items}>
                      {(result) => <ResultRow result={result} />}
                    </For>
                  </>
                )}
              </For>
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
}
