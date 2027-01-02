import { For, Show, createMemo, createResource, createSignal, createEffect } from "solid-js";
import { timeAgo } from "../../Utility";
import SearchBox from "../../utility/SearchBox.jsx";
import "./style.css";

const PINNED_URL = "indigo.host.originchats.com";
const LIST_URLS = [
  "https://originchats.com/discovery.json",
  "https://discovery.host.originchats.com/discovery.json",
];
const LIST_CACHE_KEY = "indigo.discovery.list";
const LIST_CACHE_TTL = 5 * 60 * 1000;
const INFO_CACHE_KEY = "indigo.discovery.info";
const INFO_CACHE_TTL = 10 * 60 * 1000;
const INFO_FAIL_TTL = 60 * 1000;
const INFO_TIMEOUT = 6000;
const INFO_CONCURRENCY = 6;

const normalizeUrl = (url) =>
  (url ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "").toLowerCase();

function readCache(key) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function writeCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const infoCache = new Map();
const savedInfo = readCache(INFO_CACHE_KEY);
if (savedInfo && typeof savedInfo === "object") {
  for (const [url, entry] of Object.entries(savedInfo)) {
    if (entry && Date.now() - entry.at < INFO_CACHE_TTL) infoCache.set(url, entry);
  }
}

let activeInfo = 0;
const infoQueue = [];

function pumpInfoQueue() {
  while (activeInfo < INFO_CONCURRENCY && infoQueue.length > 0) {
    const job = infoQueue.shift();
    activeInfo++;
    job().finally(() => {
      activeInfo--;
      pumpInfoQueue();
    });
  }
}

function queueInfo(fn) {
  return new Promise((resolve) => {
    infoQueue.push(() => fn().then(resolve, () => resolve(null)));
    pumpInfoQueue();
  });
}

export function fetchServerInfo(url) {
  const key = normalizeUrl(url);
  if (!key) return Promise.resolve(null);
  const hit = infoCache.get(key);
  if (hit) {
    const ttl = hit.info ? INFO_CACHE_TTL : INFO_FAIL_TTL;
    if (Date.now() - hit.at < ttl) return Promise.resolve(hit.info);
  }

  return queueInfo(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), INFO_TIMEOUT);
    try {
      const res = await fetch(`https://${key}/info`, { signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }).then((info) => {
    infoCache.set(key, { at: Date.now(), info });
    if (info) {
      const persisted = {};
      for (const [cacheKey, entry] of infoCache) {
        if (entry.info && Date.now() - entry.at < INFO_CACHE_TTL) persisted[cacheKey] = entry;
      }
      writeCache(INFO_CACHE_KEY, persisted);
    }
    return info;
  });
}

export function cachedDiscoveryList() {
  const cache = readCache(LIST_CACHE_KEY);
  if (cache && Array.isArray(cache.items) && Date.now() - cache.at < LIST_CACHE_TTL) {
    return cache.items;
  }
  return null;
}

function listSignature(items) {
  return items
    .map((item) =>
      [
        normalizeUrl(item.url),
        item.name ?? "",
        item.owner ?? "",
        item.icon ?? "",
        item.banner ?? "",
        item.description ?? "",
        (item.tags ?? []).join(","),
      ].join("|")
    )
    .join("\n");
}

export async function fetchDiscoveryList() {
  const lists = await Promise.all(
    LIST_URLS.map(async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const json = await res.json();
        return Array.isArray(json) ? json : null;
      } catch {
        return null;
      }
    })
  );

  if (lists.every((list) => list === null)) {
    throw new Error("discovery list unavailable");
  }

  const merged = new Map();
  for (const list of lists) {
    for (const entry of list ?? []) {
      const key = normalizeUrl(entry?.url);
      if (!key) continue;
      const prev = merged.get(key) ?? {};
      const next = { ...prev };
      for (const [field, value] of Object.entries(entry)) {
        if (value === "" || value === null || value === undefined) continue;
        next[field] = value;
      }
      merged.set(key, next);
    }
  }

  const items = [...merged.values()];
  writeCache(LIST_CACHE_KEY, { at: Date.now(), items });
  return items;
}

export async function fetchServers() {
  const list = await fetchDiscoveryList();
  return Promise.all(
    list.map(async (entry) => ({ ...entry, info: await fetchServerInfo(entry.url) }))
  );
}

function DiscoveryCard(props) {
  const server = () => props.server;
  const [info] = createResource(() => server().url, fetchServerInfo);
  const [bannerFailed, setBannerFailed] = createSignal(false);
  const [iconFailed, setIconFailed] = createSignal(false);

  const name = () =>
    server().name || info()?.server?.name || normalizeUrl(server().url);
  const owner = () => server().owner || info()?.server?.owner?.name;
  const banner = () => server().banner || info()?.server?.banner;
  const icon = () => server().icon || info()?.server?.icon;
  const description = () => server().description ?? "";
  const stats = () => info()?.stats;
  const failed = () => !info.loading && info() === null;

  return (
    <article class="discovery_card">
      <Show when={banner() && !bannerFailed()}>
        <img
          src={banner()}
          alt=""
          class="discovery_card_banner"
          loading="lazy"
          decoding="async"
          onError={() => setBannerFailed(true)}
        />
      </Show>

      <div class="discovery_card_body">
        <Show
          when={icon() && !iconFailed()}
          fallback={
            <div class="discovery_card_icon_fallback">
              {name().slice(0, 1).toUpperCase()}
            </div>
          }
        >
          <img
            src={icon()}
            alt=""
            class="discovery_card_icon"
            loading="lazy"
            decoding="async"
            onError={() => setIconFailed(true)}
          />
        </Show>

        <div class="discovery_card_content">
          <div class="discovery_card_head">
            <h3 title={name()}>{name()}</h3>
            <button
              type="button"
              class="discovery_join"
              onClick={() => props.onJoin?.(server())}
            >
              Join
            </button>
          </div>

          <small class="discovery_url" title={server().url}>
            {normalizeUrl(server().url)}
          </small>

          <Show when={description()}>
            <p class="discovery_desc">{description()}</p>
          </Show>

          <div class="discovery_meta">
            <Show when={owner()}>
              <span>by {owner()}</span>
            </Show>
            <Show when={server().created_at}>
              <span>created {timeAgo(server().created_at)}</span>
            </Show>
          </div>

          <div class="discovery_stats">
            <Show
              when={stats()}
              fallback={
                <span class="discovery_stat_dim">
                  {failed() ? "Not responding" : "…"}
                </span>
              }
            >
              <span>{stats().connected_users} online</span>
              <span>{stats().total_users} members</span>
            </Show>
          </div>

          <Show when={(server().tags ?? []).length > 0}>
            <div class="discovery_tags">
              <For each={server().tags}>
                {(tag) => <span class="discovery_tag">{tag}</span>}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </article>
  );
}

export default function ServerDiscovery(props) {
  const [search, setSearch] = createSignal("");
  const [servers, setServers] = createSignal(cachedDiscoveryList());
  const [failed, setFailed] = createSignal(false);
  let requested = false;

  const refresh = async () => {
    try {
      const list = await fetchDiscoveryList();
      setServers((prev) =>
        prev && listSignature(prev) === listSignature(list) ? prev : list
      );
      setFailed(false);
    } catch {
      if (servers() === null) setFailed(true);
    }
  };

  createEffect(() => {
    if (!props.opened || requested) return;
    requested = true;
    refresh();
  });

  const filteredServers = createMemo(() => {
    const query = search().trim().toLowerCase();
    const all = servers() ?? [];

    const list = !query
      ? all
      : all.filter((server) =>
          [
            server.name,
            server.owner,
            server.url,
            server.description ?? "",
            ...(server.tags ?? []),
          ]
            .join(" ")
            .toLowerCase()
            .includes(query)
        );

    const pinnedIndex = list.findIndex(
      (server) => normalizeUrl(server.url) === PINNED_URL
    );

    if (pinnedIndex > 0) {
      const copy = [...list];
      const [pinned] = copy.splice(pinnedIndex, 1);
      copy.unshift(pinned);
      return copy;
    }

    return list;
  });

  return (
    <div class="discovery">
      <div class="member_section_label">Explore public servers</div>
      <SearchBox
        placeholder="Search servers..."
        value={search()}
        onInput={(e) => setSearch(e.currentTarget.value)}
      />

      <Show
        when={servers() !== null}
        fallback={<p class="discovery_note">Loading servers...</p>}
      >
        <Show
          when={!failed()}
          fallback={<p class="discovery_note">Failed to load servers.</p>}
        >
          <Show
            when={filteredServers().length > 0}
            fallback={<p class="discovery_note">No servers match that search.</p>}
          >
            <div class="discovery_grid">
              <For each={filteredServers()}>
                {(server) => (
                  <DiscoveryCard server={server} onJoin={props.onJoin} />
                )}
              </For>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
