import { For, Show, onMount } from "solid-js";
import {
  HiOutlineHashtag,
  HiOutlineArrowPath,
  HiOutlineChevronDown,
  HiOutlineChevronRight,
  HiOutlineChatBubbleLeft,
  HiOutlineChatBubbleLeftRight,
  HiOutlineUserGroup,
} from "solid-icons/hi";
import SearchBox from "../utility/SearchBox.jsx";
import DmLockAlert from "../utility/DmLockAlert.jsx";

import RightSidebar from "../rightSidebar/RightSidebar.jsx";
import { state, conn, tempState } from "../../state.js";
import {
  friends,
  loading,
  error,
  query,
  setQuery,
  collapsed,
  loadFriends,
  onlineFriends,
  offlineFriends,
  totalOnline,
  toggleSection,
  getAvatar,
  getPresence,
  statusLabel,
  openDm,
} from "./home.js";

import { promptNewDm, promptNewGroup } from "../../core/dmActions.js";

import "./home.css";

function FriendRow(props) {
  const presence = () => getPresence(props.friend.username);

  return (
    <div
      class="home_friend x"
      classList={{ home_friend_offline: !presence().online }}
      onDblClick={() => openDm(props.friend.username)}
    >
      <div class="home_friend_avatar">
        <img
          src={getAvatar(props.friend.username)}
          alt=""
          loading="lazy"
          width="36"
          height="36"
        />
        <span class={`home_status_dot home_status_${presence().status}`} />
      </div>
      <div class="home_friend_info y fill">
        <span class="home_friend_name">{props.friend.username}</span>
        <span class="home_friend_status">
          {presence().text || statusLabel(presence().status)}
        </span>
      </div>
      <button
        class="home_friend_action"
        title={`Message ${props.friend.username}`}
        onClick={() => openDm(props.friend.username)}
      >
        <HiOutlineChatBubbleLeft />
      </button>
    </div>
  );
}

function FriendSection(props) {
  const isCollapsed = () => collapsed()[props.id];

  return (
    <Show when={props.list().length > 0}>
      <section class="home_section y">
        <button
          class="home_section_header x"
          aria-expanded={!isCollapsed()}
          onClick={() => toggleSection(props.id)}
        >
          <Show when={isCollapsed()} fallback={<HiOutlineChevronDown />}>
            <HiOutlineChevronRight />
          </Show>
          <span>{props.title}</span>
          <span class="home_section_count">{props.list().length}</span>
        </button>
        <Show when={!isCollapsed()}>
          <div class="home_section_list y">
            <For each={props.list()}>
              {(friend) => <FriendRow friend={friend} />}
            </For>
          </div>
        </Show>
      </section>
    </Show>
  );
}

export default function Home() {
  onMount(loadFriends);

  const nothingToShow = () =>
    onlineFriends().length === 0 && offlineFriends().length === 0;

  return (
    <>
      <div class="topbar">
        <div class="channelbar x">
          <HiOutlineHashtag style={{ transform: "translateY(-1px)" }} />
          <span>Home</span>
          <div class="inpgrp x fill">
            <SearchBox
              class="fill"
              inputClass="message_search_input"
              placeholder="Search friends..."
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
            <button
              title="New DM"
              aria-label="New DM"
              onClick={() => promptNewDm()}
            >
              <HiOutlineChatBubbleLeftRight />
            </button>
            <button
              title="New group"
              aria-label="New group"
              onClick={() => promptNewGroup()}
            >
              <HiOutlineUserGroup />
            </button>
            <button
              title="Refresh friends"
              disabled={loading()}
              onClick={loadFriends}
            >
              <HiOutlineArrowPath classList={{ home_spin: loading() }} />
            </button>
          </div>
        </div>
        <DmLockAlert />
      </div>
      <div class="x fill server_content_box dmshome">
        <div class="home_friends y fill">
          <div class="home_friends_summary">
            <h1>Hey { tempState.conn?.me()?.display_name || tempState.conn?.me()?.username }!</h1>
            {totalOnline()} of {friends().length} friends online
          </div>

          <Show when={error()}>
            <div class="home_notice home_notice_error">{error()}</div>
          </Show>

          <FriendSection id="online" title="Online" list={onlineFriends} />
          <FriendSection id="offline" title="Offline" list={offlineFriends} />

          <Show when={!loading() && !error() && nothingToShow()}>
            <div class="home_notice">
              <Show
                when={query().trim()}
                fallback="No friends yet. Add friends on Rotur and they'll show up here."
              >
                No friends match "{query().trim()}".
              </Show>
            </div>
          </Show>
        </div>
      </div>
    </>
  );
}
