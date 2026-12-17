import { createSignal, createEffect, onMount, For } from "solid-js";
import { Message } from "../messages/message";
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
      setMessages(event.val ?? []);
    }
  });

  return (
    <div class="pinned_messages_list pane_message_list y">
      <For each={messages()}>
        {(msg, i) => (
          <Message
            onClick={()=>{
              tempState.virtMsgList.jumpToMessage(msg.id)
            }}
            username={msg.user}
            content={msg.content}
            attachments={msg.attachments}
            avatar={`https://avatars.rotur.dev/${msg.user}`}
            reactions={msg.reactions}
            reply={msg.reply}
            time={new Date(msg.timestamp).toLocaleTimeString()}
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
