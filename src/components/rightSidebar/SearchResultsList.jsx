import { createSignal, createEffect, For } from "solid-js";
import { Message } from "../messages/message";
import {
  HiOutlineMagnifyingGlass,
} from "solid-icons/hi";
import { setState, setThirdBarCollapsed } from "../../state";

export default function SearchResultsList(props) {
  const [messages, setMessages] = createSignal([]);

  createEffect(() => {
    const query = props.state.searchQuery;
    const channel = props.state.current.channel;

    if (!query?.trim() || !channel) {
      setMessages([]);
      return;
    }

    props.conn.send({
      cmd: "messages_get",
      channel,
      query,
      filters: {},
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
    <>
      <div class="searchbox">
        <input
          type="text"
          class="message_search_input"
          placeholder="Search messages..."
          onFocus={() => {
            setState("thirdBarContext", "search");
            setThirdBarCollapsed(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            setState("searchQuery", e.currentTarget.value);
            setState("thirdBarContext", "search");
            setThirdBarCollapsed(false);
          }}
        />
        <HiOutlineMagnifyingGlass />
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
              time={new Date(msg.timestamp).toLocaleTimeString()}
              grouped={i() > 0 && messages()[i() - 1]?.user === msg.user}
            />
          )}
        </For>
      </div>
    </>
  );
}
