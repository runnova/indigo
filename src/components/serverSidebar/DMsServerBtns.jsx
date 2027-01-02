import { Show } from "solid-js";
import {
  HiOutlineHome,
  HiOutlineShoppingBag,
  HiOutlineChatBubbleLeftRight,
  HiOutlineUserGroup,
} from "solid-icons/hi";
import { setState, state } from "../../App";
import { isMobile, setMobileView } from "../../state.js";
import { promptNewDm, promptNewGroup } from "../../core/dmActions.js";

function openDmsPage(page) {
  setState("current", "channel_type", page);
  if (isMobile()) setMobileView("chat");
}

export default function DMsServerBtns() {
  return (
    <Show when={state.settings.dmsServer == state.current?.server?.src}>
      <div
        className="channelList_button"
        onClick={() => openDmsPage("dms_home")}
      >
        <HiOutlineHome />
        Home
      </div>
      <Show when={state.settings.shopEnabled !== false}>
        <div
          className="channelList_button"
          onClick={() => openDmsPage("dms_shop")}
        >
          <HiOutlineShoppingBag />
          Shop
        </div>
      </Show>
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
