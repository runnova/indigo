import { createResource, Show } from "solid-js";
import { registerEmbedProvider } from "./registry.jsx";
import { switchToChannel } from "../../../state.js";

const ORIGINCHATS_INVITE_URL =
  /^https?:\/\/originchats\.com\/invite\/([a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+)(?:\/[a-zA-Z0-9_-]+)?\/?$/i;
const SERVER_INVITE_URL =
  /^https?:\/\/([a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+)\/invite\/[a-zA-Z0-9_-]+\/?$/i;

function parseInviteUrl(url) {
  if (!url) return null;

  let match = url.match(ORIGINCHATS_INVITE_URL);
  if (match) return { host: match[1], viaOriginChats: true };

  if (/^https?:\/\/(?:www\.)?originchats\.com(?::\d+)?\//i.test(url)) return null;

  match = url.match(SERVER_INVITE_URL);
  if (match) return { host: match[1], viaOriginChats: false };

  return null;
}

function ServerInviteEmbed(props) {
  const invite = () => parseInviteUrl(props.url);

  const [info] = createResource(invite, async ({ host }) => {
    try {
      const res = await fetch(`https://${host}/info`);
      if (!res.ok) return null;
      const data = await res.json();
      return data?.server ? data : null;
    } catch {
      return null;
    }
  });

  const join = () => {
    const host = invite()?.host;
    if (host) switchToChannel(host, null);
  };

  return (
    <Show
      when={info()}
      fallback={
        <Show
          when={!info.loading && !invite()?.viaOriginChats}
          fallback={
            <div class="embed_card server_invite x">
              <div class="col fill">
                <div class="embed_title">{invite()?.host ?? props.url}</div>
                <div class="embed_url">
                  {info.loading ? "Loading server..." : "This server may be down"}
                </div>
              </div>
              <button class="server_invite_join" onClick={join}>
                Join
              </button>
            </div>
          }
        >
          <a href={props.url} target="_blank" rel="noopener noreferrer">
            {props.url}
          </a>
        </Show>
      }
    >
      {(data) => {
        const server = data().server ?? {};
        const stats = data().stats ?? {};
        return (
          <div class="embed_card server_invite x">
            <Show when={server.icon}>
              <img src={server.icon} alt="" class="server_invite_icon" />
            </Show>
            <div class="col fill">
              <div class="embed_title">{server.name ?? invite()?.host}</div>
              <div class="embed_url">
                {stats.total_users ?? 0} members · {stats.connected_users ?? 0} online
              </div>
            </div>
            <button class="server_invite_join" onClick={join}>
              Join
            </button>
          </div>
        );
      }}
    </Show>
  );
}

registerEmbedProvider({
  test: (url) => !!parseInviteUrl(url),
  Component: ServerInviteEmbed,
});

export { ServerInviteEmbed };
