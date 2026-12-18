
import { createResource, Show } from "solid-js";
import { Message } from "../message";
import { state } from "../../../App";

const MESSAGE_URL =
  /^https?:\/\/originchats\.com\/message\/([^/]+)\/([^/]+)\/([^/?#]+)\/?$/;

async function fetchMessage(server, channel, id) {
  const url = `https://${server}/messages/${encodeURIComponent(channel)}/${encodeURIComponent(id)}`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  console.log("[OriginChatsEmbed] Fetched message:", data);
  return data;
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
                ? `Unable to load message: ${message.error?.message ?? "Unknown error"}`
                : ""}
          </div>
        }
      >
        {(msg) => {
          const m = msg();
          console.log("[OriginChatsEmbed] Rendering message:", m);
          
          // Handle different possible response formats
          const messageId = m?.id ?? m?._id ?? m?.message_id;
          const username = m?.user ?? m?.author?.username ?? m?.author?.user ?? "Unknown";
          const content = m?.content ?? m?.text ?? "";
          const timestamp = m?.timestamp ?? m?.created_at ?? m?.date ?? Date.now() / 1000;
          const avatar = m?.avatar ?? `https://avatars.rotur.dev/${username}`;
          
          return (
            <div class="originchats_embed_message">
              <Message
                id={messageId}
                username={username}
                avatar={avatar}
                content={content}
                timeRaw={timestamp * 1000}
                time={new Date(timestamp * 1000).toLocaleString()}
                grouped={false}
                signed="unavailable"
                embeds={m?.embeds ?? []}
                attachments={m?.attachments ?? []}
                reactions={m?.reactions ?? {} }
                e2ee={null}
                renderOverlay={state.settings.profileOverlays}
                pings={{ users: [], roles: [] }}
              />
            </div>
          );
        }}
      </Show>
    </div>
  );
}
