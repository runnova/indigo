import { createSignal, createEffect, onMount, For } from "solid-js";
import { Message } from "../messages/message";
import { formatTime } from "../../core/formatTimestamp.js";
import { tempState } from "../../App";

export default function PinnedList(props) {
  const [messages, setMessages] = createSignal([]);

  createEffect(() => {
    const channel = props.state.current.channel;

    if (!channel) return;

    setMessages([]);

    props.conn.send({
      cmd: "messages_get",
      channel,
      pinned: true,
    });
  });

  createEffect(() => {
    const event = props.conn.lastEvent();

    if (!event) return;

    if (event.cmd === "messages_get") {
      let msgs;
      if (Array.isArray(event.val)) msgs = event.val;
      else if (Array.isArray(event.messages)) msgs = event.messages;
      else if (Array.isArray(event.results)) msgs = event.results;
      else if (event.val && Array.isArray(event.val.messages)) msgs = event.val.messages;
      else msgs = [];
      setMessages(msgs);
    }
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
            attachments={msg.attachments}
            avatar={`https://avatars.rotur.dev/${msg.user}`}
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
