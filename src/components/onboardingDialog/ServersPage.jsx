import { For, Show, createResource, createSignal, createMemo } from "solid-js";
import { HiOutlineCheck, HiOutlineMagnifyingGlass, HiOutlinePlus } from "solid-icons/hi";
import { fetchServers } from "../serverSidebar/discovery/ServerDiscovery.jsx";

const PINNED_URL = "indigo.host.originchats.com";

const normalizeUrl = (url) => (url ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");

export default function ServersPage(props) {
  const [search, setSearch] = createSignal("");
  const [servers] = createResource(fetchServers);

  const picked = (url) => props.picked().some((server) => server.url === url);

  const filtered = createMemo(() => {
    const query = search().trim().toLowerCase();
    const list = (servers() ?? []).filter((server) => {
      if (!query) return true;
      return [
        server.info?.server?.name ?? server.name,
        server.info?.server?.owner?.name ?? server.owner,
        server.url,
        ...(server.tags ?? []),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });

    const pinnedIndex = list.findIndex(
      (server) => normalizeUrl(server.url) === PINNED_URL,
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
    <div class="onboarding_servers y">
      <div class="searchbox onboarding_servers_search">
        <input
          type="text"
          placeholder="Search servers..."
          value={search()}
          onInput={(e) => setSearch(e.currentTarget.value)}
        />
        <HiOutlineMagnifyingGlass />
      </div>

      <Show
        when={!servers.loading}
        fallback={<p class="onboarding_servers_note">Loading servers…</p>}
      >
        <Show
          when={!servers.error}
          fallback={<p class="onboarding_servers_note">Couldn't load servers.</p>}
        >
          <Show
            when={filtered().length > 0}
            fallback={
              <p class="onboarding_servers_note">No servers match that search.</p>
            }
          >
            <div class="onboarding_servers_list y">
              <For each={filtered()}>
                {(server) => {
                  const [iconFailed, setIconFailed] = createSignal(false);
                  const name = () =>
                    server.info?.server?.name ?? server.name ?? server.url;
                  const icon = () => server.info?.server?.icon ?? server.icon;
                  const stats = () => server.info?.stats;
                  const added = () => picked(server.url);

                  return (
                    <button
                      type="button"
                      class="onboarding_server x"
                      classList={{ added: added() }}
                      onClick={() => props.onToggle(server)}
                    >
                      <Show
                        when={icon() && !iconFailed()}
                        fallback={
                          <div class="onboarding_server_icon_fallback">
                            {name().slice(0, 1).toUpperCase()}
                          </div>
                        }
                      >
                        <img
                          src={icon()}
                          alt=""
                          class="onboarding_server_icon"
                          loading="lazy"
                          onError={() => setIconFailed(true)}
                        />
                      </Show>

                      <div class="onboarding_server_info y fill">
                        <span class="onboarding_server_name">{name()}</span>
                        <small>{server.url}</small>
                        <Show when={stats()}>
                          <small>
                            {stats().connected_users} online &bull;{" "}
                            {stats().total_users} members
                          </small>
                        </Show>
                      </div>

                      <span class="onboarding_server_pill x">
                        <Show when={added()} fallback={<HiOutlinePlus />}>
                          <HiOutlineCheck />
                        </Show>
                        <span>{added() ? "Added" : "Add"}</span>
                      </span>
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}
