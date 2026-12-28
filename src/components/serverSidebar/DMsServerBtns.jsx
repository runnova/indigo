import { Show } from "solid-js";
import {
  HiOutlineHome,
  HiOutlineChatBubbleLeftRight,
  HiOutlineUserGroup,
} from "solid-icons/hi";
import { setState, state } from "../../App";
import { promptNewDm, promptNewGroup } from "../../core/dmActions.js";

export default function DMsServerBtns() {
  return (
    <Show when={state.settings.dmsServer == state.current?.server?.src}>
      <div
        className="channelList_button"
        onClick={() => {
          setState("current", "channel_type", "dms_home");
        }}
      >
        <HiOutlineHome />
        Home
      </div>
      <div className="channelList_actions">
        <button
          className="channelList_button"
          title="New DM"
          aria-label="New DM"
          onClick={promptNewDm}
        >
          <HiOutlineChatBubbleLeftRight />
        </button>
        <button
          className="channelList_button"
          title="New group"
          aria-label="New group"
          onClick={promptNewGroup}
        >
          <HiOutlineUserGroup />
        </button>
      </div>
      <hr class="channel_separator" />
    </Show>
  );
}
