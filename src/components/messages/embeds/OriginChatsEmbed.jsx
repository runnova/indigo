
import { createResource, Show } from "solid-js";
import { Message } from "../message";

const MESSAGE_URL =
  /^https?:\/\/originchats\.com\/message\/([^/]+)\/([^/]+)\/([^/?#]+)\/?$/;

async function fetchMessage(server, channel, id) {
  const url = `https://${server}/messages/${encodeURIComponent(channel)}/${encodeURIComponent(id)}`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return response.json();
}

export function OriginChatsEmbed(props) {
  const match = () => props.url.match(MESSAGE_URL);

  const [message] = createResource(
    match,
    ([, server, channel, id]) => fetchMessage(server, channel, id),
  );

  return (
    <div class="originchats_embed">
      <Show
        when={message()}
        fallback={
          <div class="originchats_embed_loading">
            {message.loading
              ? "Loading message..."
              : message.error
                ? "Unable to load message."
                : ""}
          </div>
        }
      >
        {(msg) => (
          <div class="originchats_embed_message">
            <Message
              id={msg().id}
              username={msg().user}
              avatar={`https://avatars.rotur.dev/${msg().user}`}
              content={msg().content}
              timeRaw={msg().timestamp * 1000}
              time={new Date(msg().timestamp * 1000).toLocaleString()}
              grouped={false}
              signed="unavailable"
              embeds={[]}
              attachments={[]}
              reactions={{}}
              e2ee={null}
              renderOverlay={state.settings.profileOverlays}
              pings={{ users: [], roles: [] }}
            />
          </div>
        )}
      </Show>
    </div>
  );
}
