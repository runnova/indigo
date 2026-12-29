import { createSignal, createEffect, onMount, For } from "solid-js";
import { Message } from "../messages/message";
import { formatTime } from "../../core/formatTimestamp.js";
import { avatarUrl } from "../../core/avatars.js";
import { tempState } from "../../App";

export default function PinnedList(props) {
  const [messages, setMessages] = createSignal([]);
  let requestedChannel = null;

  createEffect(() => {
    const channel = props.state.current.channel;

    if (!channel) return;

    requestedChannel = channel;
    setMessages([]);

    props.conn.send({
      cmd: "messages_pinned",
      channel,
    });
  });

  createEffect(() => {
    const event = props.conn.lastEvent();

    if (!event) return;

    if (event.cmd !== "messages_pinned") return;
    if (event.channel !== requestedChannel) return;

    const msgs = Array.isArray(event.messages)
      ? event.messages
      : Array.isArray(event.val)
        ? event.val
        : [];
    setMessages(msgs);
  });

  return (
    <div class="pinned_messages_list pane_message_list y">
      <For each={messages()}>
        {(msg, i) => (
          <Message
            onClick={()=>{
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
            attachments={msg.attachments}
            avatar={avatarUrl(msg.user, { serverSrc: props.conn?.src })}
            reactions={msg.reactions}
            reply={msg.reply}
            time={formatTime(msg.timestamp)}
            grouped={
              i() > 0 &&
              messages()[i() - 1]?.user === msg.user
            }
          />
        )}
      </For>
    </div>
  );
}
