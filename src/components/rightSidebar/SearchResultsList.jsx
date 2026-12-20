import { createSignal, createEffect, createMemo, For, Show } from "solid-js";
import { Message } from "../messages/message";
import { formatTime } from "../../core/formatTimestamp.js";
import { HiOutlineMagnifyingGlass, HiOutlineXMark } from "solid-icons/hi";
import { setState, setThirdBarCollapsed } from "../../state";

const FILTER_KEYS = [
  { key: "from", hint: "user" },
  { key: "mentions", hint: "user" },
  { key: "mentions_role", hint: "role" },
  { key: "has", hint: "image, link, ..." },
  { key: "pinned", hint: "true | false" },
  { key: "edited", hint: "true | false" },
  { key: "pinged", hint: "true | false" },
  { key: "before", hint: "YYYY-MM-DD or unix" },
  { key: "after", hint: "YYYY-MM-DD or unix" },
];

const ARRAY_FILTERS = new Set(["from", "mentions", "mentions_role", "has"]);
const BOOL_FILTERS = new Set(["pinned", "edited", "pinged"]);
const TIME_FILTERS = new Set(["before", "after"]);
const VALID_FILTER_KEYS = new Set(FILTER_KEYS.map((f) => f.key));

const HAS_VALUES = [
  "attachment",
  "embed",
  "reaction",
  "reply",
  "edit",
  "poll",
  "image",
  "video",
  "audio",
  "link",
  "mention",
  "webhook",
  "command",
];

function parseFilterValue(key, raw) {
  const val = raw.trim();
  if (!val) return null;
  if (BOOL_FILTERS.has(key)) {
    if (val === "true") return true;
    if (val === "false") return false;
    return null;
  }
  if (TIME_FILTERS.has(key)) {
    const num = Number(val);
    if (!Number.isNaN(num) && val !== "") return num;
    const ms = Date.parse(val);
    if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
    return null;
  }
  return val;
}

function buildFiltersPayload(tags) {
  const filters = {};
  for (const tag of tags) {
    const parsed = parseFilterValue(tag.key, tag.value);
    if (parsed === null) continue;
    if (ARRAY_FILTERS.has(tag.key)) {
      if (!filters[tag.key]) filters[tag.key] = [];
      if (!filters[tag.key].includes(parsed)) {
        filters[tag.key].push(parsed);
      }
    } else {
      filters[tag.key] = parsed;
    }
  }
  return filters;
}

export default function SearchResultsList(props) {
  const [messages, setMessages] = createSignal([]);
  const [filterTags, setFilterTags] = createSignal([]);
  const [inputText, setInputText] = createSignal("");
  const [committedQuery, setCommittedQuery] = createSignal("");
  const [page, setPage] = createSignal(1);
  const [total, setTotal] = createSignal(0);
  const [limit, setLimit] = createSignal(30);
  const [focused, setFocused] = createSignal(false);

  let inputRef;

  const totalPages = createMemo(() => Math.max(1, Math.ceil(total() / limit())));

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

  const suggestions = createMemo(() => {
    if (!focused()) return [];
    const text = inputText();
    const colonIdx = text.indexOf(":");
    if (colonIdx === -1) {
      const lower = text.trim().toLowerCase();
      return FILTER_KEYS.filter((f) => !lower || f.key.startsWith(lower)).map((f) => ({
        label: `${f.key}:`,
        hint: f.hint,
        type: "key",
        key: f.key,
      }));
    }
    const key = text.slice(0, colonIdx).trim().toLowerCase();
    const valPart = text.slice(colonIdx + 1).trim().toLowerCase();
    if (key === "has") {
      return HAS_VALUES.filter((v) => !valPart || v.startsWith(valPart)).map((v) => ({
        label: `${key}:${v}`,
        hint: "",
        type: "complete",
        key,
        value: v,
      }));
    }
    if (BOOL_FILTERS.has(key)) {
      return ["true", "false"]
        .filter((v) => !valPart || v.startsWith(valPart))
        .map((v) => ({
          label: `${key}:${v}`,
          hint: "",
          type: "complete",
          key,
          value: v,
        }));
    }
    return [];
  });

  function commitTokenIfFilter(token) {
    const colonIdx = token.indexOf(":");
    if (colonIdx <= 0) return false;
    const key = token.slice(0, colonIdx).toLowerCase();
    const value = token.slice(colonIdx + 1);
    if (!VALID_FILTER_KEYS.has(key) || !value) return false;
    if (parseFilterValue(key, value) === null) return false;

    setFilterTags((prev) => {
      if (!ARRAY_FILTERS.has(key)) {
        return [...prev.filter((t) => t.key !== key), { key, value }];
      }
      if (prev.some((t) => t.key === key && t.value === value)) return prev;
      return [...prev, { key, value }];
    });
    return true;
  }

  function extractInlineFilters(rawText) {
    const parts = rawText.split(/\s+/);
    const remaining = [];
    for (const part of parts) {
      if (!part) continue;
      if (!commitTokenIfFilter(part)) {
        remaining.push(part);
      }
    }
    return remaining.join(" ");
  }

  function runSearch(targetPage = 1) {
    const remaining = extractInlineFilters(inputText());
    setInputText(remaining);
    setCommittedQuery(remaining);
    setState("searchQuery", remaining);
    setPage(targetPage);
    setState("thirdBarContext", "search");
    setThirdBarCollapsed(false);
  }

  createEffect(() => {
    const query = committedQuery().trim();
    const filters = buildFiltersPayload(filterTags());
    const channel = props.state.current.channel;
    const currentPage = page();
    const currentLimit = limit();

    if ((!query && Object.keys(filters).length === 0) || !channel) {
      setMessages([]);
      setTotal(0);
      return;
    }

    const payload = {
      cmd: "messages_get",
      channel,
      offset: (currentPage - 1) * currentLimit,
      limit: currentLimit,
    };
    if (query) payload.query = query.slice(0, 200);
    if (Object.keys(filters).length > 0) payload.filters = filters;

    props.conn.send(payload);
  });

  createEffect(() => {
    const event = props.conn.lastEvent();
    if (!event || event.cmd !== "messages_get") return;

    if (event.val && Array.isArray(event.val.results)) {
      setMessages(event.val.results);
      if (typeof event.val.total === "number") setTotal(event.val.total);
      if (typeof event.val.limit === "number" && event.val.limit > 0) {
        setLimit(event.val.limit);
      }
    }
  });

  return (
    <>
      <div class="search_input_wrapper">
        <div
          class="searchbox rich_searchbox"
          onClick={() => inputRef?.focus()}
        >
          <For each={filterTags()}>
            {(tag, idx) => (
              <span class="search_filter_tag">
                <span class="search_filter_key">{tag.key}:</span>
                <span class="search_filter_val">{tag.value}</span>
                <button
                  type="button"
                  class="search_filter_remove"
                  aria-label={`Remove ${tag.key}:${tag.value}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setFilterTags((prev) => prev.filter((_, i) => i !== idx()));
                    setPage(1);
                  }}
                >
                  <HiOutlineXMark />
                </button>
              </span>
            )}
          </For>
          <input
            ref={inputRef}
            type="text"
            class="message_search_input"
            placeholder={filterTags().length ? "Add text or filter..." : "Search messages..."}
            value={inputText()}
            onFocus={() => {
              setFocused(true);
              setState("thirdBarContext", "search");
              setThirdBarCollapsed(false);
            }}
            onBlur={() => {
              setTimeout(() => setFocused(false), 150);
            }}
            onInput={(e) => {
              const val = e.currentTarget.value;
              if (val.endsWith(" ")) {
                const trimmed = val.slice(0, -1);
                const lastSpace = trimmed.lastIndexOf(" ");
                const token = lastSpace === -1 ? trimmed : trimmed.slice(lastSpace + 1);
                if (commitTokenIfFilter(token)) {
                  const prefix = lastSpace === -1 ? "" : trimmed.slice(0, lastSpace + 1);
                  setInputText(prefix);
                  return;
                }
              }
              setInputText(val);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !inputText() && filterTags().length > 0) {
                setFilterTags((prev) => prev.slice(0, -1));
                setPage(1);
                return;
              }
              if (e.key === "Enter") {
                e.preventDefault();
                runSearch(1);
              }
            }}
          />
          <HiOutlineMagnifyingGlass />
        </div>

        <Show when={suggestions().length > 0}>
          <div class="search_suggestions">
            <For each={suggestions()}>
              {(item) => (
                <button
                  type="button"
                  class="search_suggestion_item"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    if (item.type === "key") {
                      setInputText(`${item.key}:`);
                    } else if (item.type === "complete") {
                      commitTokenIfFilter(`${item.key}:${item.value}`);
                      setInputText("");
                      setPage(1);
                    }
                    inputRef?.focus();
                  }}
                >
                  <span class="search_suggestion_label">{item.label}</span>
                  <Show when={item.hint}>
                    <span class="search_suggestion_hint">{item.hint}</span>
                  </Show>
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>

      <div class="search_results_list pane_message_list y">
        <For each={messages()}>
          {(msg, i) => (
            <Message
              onClick={() => {
                const vml = tempState.virtMsgList;
                if (vml?.jumpToMessage) {
                  vml.jumpToMessage(msg.id);
                }
              }}
              username={msg.user}
              avatar={`https://avatars.rotur.dev/${msg.user}`}
              content={msg.content}
              attachments={msg.attachments}
              reactions={msg.reactions}
              reply={msg.reply}
              time={formatTime(msg.timestamp)}
              grouped={false}
            />
          )}
        </For>
      </div>

      <Show when={totalPages() > 1}>
        <div class="search_pagination">
          <a
            href="#"
            class={`search_page_link${page() <= 1 ? " disabled" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              if (page() > 1) setPage(page() - 1);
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
                    if (page() !== item) setPage(item);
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
              if (page() < totalPages()) setPage(page() + 1);
            }}
          >
            &gt;&gt;
          </a>
        </div>
      </Show>
    </>
  );
}
