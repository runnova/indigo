
import { For, createMemo, createSignal, createEffect, onMount, onCleanup } from "solid-js";
import MemberItem from "./memberItem/MemberItem";
import { HiOutlineArrowDown, HiOutlineArrowUp, HiOutlineMagnifyingGlass, HiOutlineXMark } from "solid-icons/hi";
import { state } from "../../../state.js";
import SearchBox from "../../utility/SearchBox.jsx";
import { fetchCosmeticsForUsers } from "../../../core/cosmetics.js";

const MEMBER_EVENT_TYPES = new Set([
  "user_join",
  "user_leave",
  "user_connect",
  "user_disconnect",
  "user_clients",
  "status_get",
  "user_update",
  "nickname_update",
  "nickname_remove",
  "user_kick",
  "user_roles_get",
  "user_cosmetics",
  "cosmetics_update",
  "user_cosmetics_update",
]);

export default function MemberList(props) {
  const [collapsedSections, setCollapsedSections] = createSignal(new Set());
  const [memberVersion, setMemberVersion] = createSignal(0);
  const [onlineDirection, setOnlineDirection] = createSignal(null);

  const [searchOpen, setSearchOpen] = createSignal(false);
  const [searchQuery, setSearchQuery] = createSignal("");

  createEffect(() => {
    const event = tempState.conn.lastEvent();

    if (event && MEMBER_EVENT_TYPES.has(event.cmd)) {
      setMemberVersion(v => v + 1);
    }
  });

  const members = createMemo(() => {
    memberVersion();
    return props.conn.members();
  });

  createEffect(() => {
    if (!state.settings.nameplates) return;
    const usernames = members().map(user => user?.username).filter(Boolean);
    if (usernames.length) fetchCosmeticsForUsers(usernames);
  });

  const roles = createMemo(() => {
    memberVersion();
    return props.conn.roles?.() ?? {};
  });

  const onlineUsers = createMemo(() => {
    memberVersion();

    return new Map(
      Array.from(props.conn.membersOnline(), user => [user.username, user])
    );
  });

  const onlineCount = createMemo(() => onlineUsers().size);
  const totalMembers = createMemo(() => members().length);

  const onlinePercentage = createMemo(() => {
    const total = totalMembers();
    return total ? Math.round((onlineCount() / total) * 100) : 0;
  });

  const currentChannel = createMemo(() => {
    const channelName = props.state?.current?.channel;
    if (!channelName) return null;
    return props.conn.channels?.()?.find(ch => ch.name === channelName) ?? null;
  });

  // Same rules as the server's canRolesUse (db/channels/permissions.osl) and the official
  // client's roleCheck: owners always see the channel, "user" or an empty allow list means
  // everyone, and a role prefixed with "!" is denied (deny beats allow). No role hierarchy.
  const viewRules = createMemo(() => {
    const channel = currentChannel();
    const view = channel?.permissions?.view;
    const list = Array.isArray(view)
      ? view
      : view?.user && Array.isArray(view.user)
        ? view.user
        : null;
    if (!list) return null;

    const allowed = [];
    const denied = [];

    for (const rule of list) {
      if (typeof rule !== "string") continue;
      if (rule.startsWith("!")) denied.push(rule.slice(1));
      else allowed.push(rule);
    }

    const anyone = allowed.length === 0 || allowed.includes("user");
    if (anyone && !denied.length) return null;

    return { allowed: new Set(allowed), denied: new Set(denied), anyone };
  });

  const filteredMembers = createMemo(() => {
    const rules = viewRules();
    if (!rules) return members();

    return members().filter(user => {
      const userRoles = user.roles ?? [];
      if (userRoles.includes("owner")) return true;
      if (userRoles.some(role => rules.denied.has(role))) return false;
      return rules.anyone || userRoles.some(role => rules.allowed.has(role));
    });
  });

  let previousOnlineUsers = null;

  createEffect(() => {
    const current = onlineUsers();

    if (previousOnlineUsers !== null) {
      let joined = false;
      let left = false;

      for (const username of current.keys()) {
        if (!previousOnlineUsers.has(username)) {
          joined = true;
          break;
        }
      }

      for (const username of previousOnlineUsers.keys()) {
        if (!current.has(username)) {
          left = true;
          break;
        }
      }

      if (joined !== left) {
        setOnlineDirection(joined ? "up" : "down");
      } else if (joined && left) {
        setOnlineDirection(null);
      }
    }

    previousOnlineUsers = new Map(current);
  });

  const toggleSection = label => {
    setCollapsedSections(prev => {
      const next = new Set(prev);

      if (next.has(label)) {
        next.delete(label);
      } else {
        next.add(label);
      }

      return next;
    });
  };

  const getHoistedRole = user => {
    const currentRoles = roles();
    return user.roles?.find(id => currentRoles[id]?.hoisted);
  };

  const getRoleById = roleId => roles()[roleId];

  const memberSections = createMemo((previousSections = []) => {
    const online = onlineUsers();
    const currentMembers = filteredMembers();
    const currentRoles = roles();

    const previousByLabel = new Map(
      previousSections.map(section => [section.label, section])
    );

    const assigned = new Set();
    const hoistedSections = new Map();

    for (const user of currentMembers) {
      if (!online.has(user.username)) continue;

      const roleId = user.roles?.find(id => currentRoles[id]?.hoisted);

      if (!roleId) continue;

      if (!hoistedSections.has(roleId)) {
        hoistedSections.set(roleId, []);
      }

      hoistedSections.get(roleId).push(user);
      assigned.add(user.username);
    }

    const buildSection = (label, users, roleId = null) => {
      const sorted = [...users].sort((a, b) =>
        a.username.localeCompare(b.username)
      );

      const previous = previousByLabel.get(label);

      if (
        previous &&
        previous.roleId === roleId &&
        previous.users.length === sorted.length &&
        previous.users.every((user, index) => user === sorted[index])
      ) {
        return previous;
      }

      return { label, users: sorted, roleId };
    };

    const sections = [];

    const sortedRoles = [...hoistedSections.entries()].sort(
      ([a], [b]) =>
        (currentRoles[a]?.position ?? 0) -
        (currentRoles[b]?.position ?? 0)
    );

    for (const [roleId, users] of sortedRoles) {
      sections.push(
        buildSection(currentRoles[roleId]?.name ?? roleId, users, roleId)
      );
    }

    const ungroupedOnline = [];
    const offline = [];

    for (const user of currentMembers) {
      if (online.has(user.username)) {
        if (!assigned.has(user.username)) {
          ungroupedOnline.push(user);
        }
      } else {
        offline.push(user);
      }
    }

    if (ungroupedOnline.length) {
      sections.push(buildSection("Online", ungroupedOnline));
    }

    if (offline.length) {
      sections.push(buildSection("Offline", offline));
    }

    return sections;
  });

  const owner = createMemo(() => {
    memberVersion();

    return state.settings.ownerCrown
      ? props.conn.serverInfo()?.owner?.name
      : null;
  });

  const renderOverlay = state.settings.profileOverlays;

  const normalizeSearch = value =>
    String(value ?? "")
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

  const filteredSections = createMemo(() => {
    memberVersion();

    const query = normalizeSearch(searchQuery());

    const sections = memberSections();

    if (!query) return sections;

    const currentMembers = filteredMembers();

    const matches = new Set();

    for (const user of currentMembers) {
      let searchable = "";

      try {
        searchable = JSON.stringify(user);
      } catch {
        continue;
      }

      if (normalizeSearch(searchable).includes(query)) {
        matches.add(user.username);
      }
    }

    return sections
      .map(section => ({
        ...section,
        users: section.users.filter(user =>
          matches.has(user.username)
        )
      }))
      .filter(section => section.users.length > 0);
  });

  const ROW_GAP = 3;
  const LABEL_HEIGHT = 24;
  const ITEM_HEIGHT = 41.38;
  const OVERSCAN = 200;

  const rows = createMemo(() => {
    const collapsed = collapsedSections();
    const out = [];

    for (const section of filteredSections()) {
      const isCollapsed = collapsed.has(section.label);

      out.push({
        type: "label",
        key: `label:${section.label}`,
        section,
        collapsed: isCollapsed,
      });

      if (isCollapsed) continue;

      section.users.forEach((user, userIndex) => {
        out.push({
          type: "member",
          key: `member:${user.username}`,
          user,
          userIndex,
        });
      });
    }

    return out;
  });

  const [heights, setHeights] = createSignal(new Map());

  const layout = createMemo(() => {
    const measured = heights();
    const placed = new Map();
    let y = 0;

    for (const row of rows()) {
      const h =
        measured.get(row.key) ??
        (row.type === "member" ? ITEM_HEIGHT : LABEL_HEIGHT);
      placed.set(row.key, { y, h });
      y += h + ROW_GAP;
    }

    return { placed, total: Math.max(0, y - ROW_GAP) };
  });

  let rootEl;
  let viewportEl;
  let measurePosition = null;

  const [scrollTop, setScrollTop] = createSignal(0);
  const [viewHeight, setViewHeight] = createSignal(800);
  const [viewportOffset, setViewportOffset] = createSignal(0);

  const visibleRows = createMemo(() => {
    const { placed } = layout();
    const listTop = scrollTop() - viewportOffset();
    const top = listTop - OVERSCAN;
    const bottom = listTop + viewHeight() + OVERSCAN;
    const out = [];

    for (const row of rows()) {
      const pos = placed.get(row.key);
      if (!pos) continue;
      if (pos.y + pos.h >= top && pos.y <= bottom) out.push(row);
    }

    return out;
  });

  const resizeObserver = new ResizeObserver(entries => {
    let next = null;
    const measured = heights();

    for (const entry of entries) {
      const key = entry.target.dataset.rowKey;
      const h = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      if (!key || !(h > 0)) continue;

      const estimate = key.startsWith("member:") ? ITEM_HEIGHT : LABEL_HEIGHT;
      const current = measured.get(key) ?? estimate;
      if (Math.abs(current - h) < 0.5) continue;

      next ??= new Map(measured);
      next.set(key, h);
    }

    if (next) setHeights(next);
  });

  onCleanup(() => resizeObserver.disconnect());

  createEffect(() => {
    searchOpen();
    measurePosition?.();
  });

  onMount(() => {
    // on mobile the third bar is a fixed column whose content wrapper is the
    // scroller, on desktop the .bar itself scrolls, so find the real one
    const findScroller = (el) => {
      for (let node = el?.parentElement; node; node = node.parentElement) {
        if (node === document.body) break;
        const overflowY = getComputedStyle(node).overflowY;
        if (overflowY === "auto" || overflowY === "scroll") return node;
      }
      return el?.closest(".bar") ?? el;
    };
    const scrollerEl = findScroller(rootEl);
    if (!scrollerEl) return;

    let raf = 0;

    const update = () => {
      setScrollTop(scrollerEl.scrollTop);
      setViewHeight(scrollerEl.clientHeight);

      const viewport = viewportEl?.getBoundingClientRect();
      const scroller = scrollerEl.getBoundingClientRect();
      if (viewport && scroller) {
        setViewportOffset(viewport.top - scroller.top + scrollerEl.scrollTop);
      }
    };

    measurePosition = update;

    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    };

    scrollerEl.addEventListener("scroll", schedule, { passive: true });

    const observer = new ResizeObserver(schedule);
    observer.observe(scrollerEl);
    if (viewportEl) observer.observe(viewportEl);
    update();

    onCleanup(() => {
      if (raf) cancelAnimationFrame(raf);
      scrollerEl.removeEventListener("scroll", schedule);
      observer.disconnect();
      measurePosition = null;
    });
  });

  return (
    <div class="members_list y" ref={rootEl}>
      <div class="members_list_header x">
        <div className="online_ball"></div>
        <span class="online_count fill">
          {onlineCount()}/{totalMembers()} Online ({onlinePercentage()}%)
        </span>
        <div className="group x" style={{"gap": ".5em"}}>
          <span class="online_direction x">
            {onlineDirection() === "up" && (
              <HiOutlineArrowUp/>
            )}

            {onlineDirection() === "down" && (
              <HiOutlineArrowDown/>
            )}
          </span>

          <span
            class="member_search_toggle x"
            classList={{ active: searchOpen() }}
            onClick={() => {
              setSearchOpen(!searchOpen());
              setSearchQuery("");
            }}
            aria-label="Toggle member search"
          >
            {searchOpen() ? <HiOutlineXMark /> : <HiOutlineMagnifyingGlass />}
          </span>
        </div>

      </div>
      {searchOpen() && (
        <SearchBox
          class="x"
          inputClass="message_search_input"
          placeholder="Search members..."
          value={searchQuery()}
          onInput={event => setSearchQuery(event.currentTarget.value)}
          autofocus
        />
      )}
      <div
        class="members_viewport"
        ref={viewportEl}
        style={{ height: `${layout().total}px` }}
      >
        <For each={visibleRows()}>
          {(row) => {
            const position = () => layout().placed.get(row.key);
            let node;

            onCleanup(() => node && resizeObserver.unobserve(node));

            const role = () =>
              row.section?.roleId ? getRoleById(row.section.roleId) : null;

            return (
              <div
                class="members_row"
                data-row-key={row.key}
                ref={(el) => {
                  node = el;
                  resizeObserver.observe(el);
                }}
                style={{ transform: `translateY(${position()?.y ?? 0}px)` }}
              >
                {row.type === "member" ? (
                  <MemberItem
                    user={row.user}
                    userIndex={row.userIndex}
                    online={onlineUsers().has(row.user.username)}
                    onlineData={onlineUsers().get(row.user.username)}
                    status={row.user.status}
                    roles={roles()}
                    getHoistedRole={getHoistedRole}
                    owner={owner() === row.user.username}
                    renderOverlay={renderOverlay}
                    showNameplate={state.settings.nameplates}
                    nameplateFade={state.settings.nameplateFade}
                    serverSrc={props.conn?.src}
                  />
                ) : (
                  <div
                    class="member_section_label x"
                    classList={{ collapsed: row.collapsed }}
                    onClick={() => toggleSection(row.section.label)}
                    role="button"
                    tabIndex="0"
                  >
                    <span class="fill x">
                      {role()?.icon && (
                        <img
                          src={role().icon}
                          alt=""
                          class="inline_emoji"
                          loading="lazy"
                        />
                      )}

                      {row.section.label} ({row.section.users.length})
                    </span>

                    <svg
                      class="member_section_chevron"
                      classList={{ rotated: !row.collapsed }}
                      width="10"
                      height="10"
                      viewBox="0 0 10 10"
                    >
                      <path
                        d="M2 3.5 L5 6.5 L8 3.5"
                        stroke="currentColor"
                        stroke-width="1.5"
                        fill="none"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      />
                    </svg>
                  </div>
                )}
              </div>
            );
          }}
        </For>
      </div>
    </div>
  );
}
