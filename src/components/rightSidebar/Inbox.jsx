import { createSignal, createEffect, For } from "solid-js";
import { Message } from "../messages/message";
import { formatTime } from "../../core/formatTimestamp.js";
import { avatarUrl } from "../../core/avatars.js";

export default function Inbox(props) {
  const [messages, setMessages] = createSignal([]);

  createEffect(() => {
    if (props.state.thirdBarContext !== "inbox") return;

    props.conn.send({
      cmd: "pings_get",
      limit: 20
    });
  });

  createEffect(() => {
    const event = props.conn.lastEvent();

    if (!event) return;

    if (event.cmd !== "pings_get") return;

    const msgs = Array.isArray(event.messages)
      ? event.messages
      : Array.isArray(event.val)
        ? event.val
        : Array.isArray(event.val?.messages)
          ? event.val.messages
          : [];

    setMessages(msgs);
  });

  return (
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
            content={msg.content}
            edited={msg.edited}
            edited_at={msg.edited_at}
            edited_by={msg.edited_by}
            original={msg.original}
            pings={msg.pings}
            attachments={msg.attachments}
            reactions={msg.reactions}
            reply={msg.reply_to}
            avatar={avatarUrl(msg.user, { serverSrc: props.conn?.src })}
            time={formatTime(msg.timestamp)}
            grouped={false}
          />
        )}
      </For>
    </div>
  );
}
