import { For, createSignal, Show, createMemo, createResource } from "solid-js";
import {
  HiOutlineAdjustmentsHorizontal,
  HiOutlineChatBubbleOvalLeft,
  HiOutlineChevronDown,
  HiOutlineExclamationTriangle,
  HiOutlineMagnifyingGlass,
  HiOutlineServerStack,
  HiOutlineStar,
} from "solid-icons/hi";

import {
  genId,
  removeFromAllGroups,
  addToGroup,
  createGroupWith,
  toggleGroupCollapse,
  ungroupedServers,
  serverBySrc,
  renderedOrder,
  getColorValue,
} from "./groups.js";
import { showSpotlight } from "../spotlight/Spotlight.jsx";
import { state, switchToChannel } from "../../App.jsx";
import { openFavorites } from "../../core/favorites.js";
import { isVersionOutdated } from "./settings/VersionUpdate.jsx";
import { getConnectionView } from "../../core/server_connection.jsx";
import { getAvatar } from "../home/home.js";

const FALLBACK_ICON = HiOutlineChatBubbleOvalLeft;
function ServerEntry(local) {
  const connectionStatus = () => getConnectionView(local.src)?.status?.() ?? null;
  const connecting = () => {
    const status = connectionStatus();
    return (
      status === "connecting" ||
      status === "handshake" ||
      status === "authenticating"
    );
  };

 const dmUnreads = () => {
    if (local.src !== state.settings.dmsServer) return [];
    const entries = local.unreads?.servers?.[local.src] ?? {};
    const channels = getConnectionView(local.src)?.channels?.() ?? [];
    const byName = new Map(channels.map((ch) => [ch.name, ch]));
    const openChannel =
      state.current.server?.src === local.src ? state.current.channel : null;

    return Object.entries(entries)
      .filter(
        ([name, entry]) =>
          name !== "online" &&
          name !== openChannel &&
          !name.startsWith("thread/") &&
          !name.startsWith("thread:") &&
          ((entry?.count ?? 0) > 0 || (entry?.ping_count ?? 0) > 0),
      )
      .map(([name, entry]) => {
        const channel = byName.get(name);
        const label = channel?.display_name || channel?.name || name;
        return {
          name,
          label,
          avatar: channel?.icon || (channel?.display_name ? getAvatar(channel.display_name) : null),
          pings: entry?.ping_count ?? 0,
        };
      });
  };

  return (
    <Show when={local.server()}>
      <div
        draggable
        onClick={() => local.onSelect(local.server())}
        data-context="server"
        data-src={local.src}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", local.src);
          local.setDragSrc({
            src: local.src,
            fromGroupId: local.groupId ?? null,
          });
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (local.dragSrc()?.src !== local.src) {
            local.setDragOverServerSrc(local.src);
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          if (local.dragSrc()?.src !== local.src) {
            local.setDragOverServerSrc(local.src);
          }
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (!e.currentTarget.contains(e.relatedTarget)) {
            local.setDragOverServerSrc(null);
          }
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          local.handleDropOnServer(local.src, local.groupId ?? null);
        }}
        onDragEnd={() => {
          local.setDragSrc(null);
          local.setDragOverServerSrc(null);
        }}
        class={`server_single ${
          local.currentServer?.src === local.src ? "server_single--active" : ""
        } ${
          local.dragOverServerSrc() === local.src
            ? "server_single--drop-target"
            : ""
        } ${local.expanded ? "server_single--expanded" : ""}`}
        data-tooltip={local.server().name + ": " + local.server().src}
        data-tooltip-position="right"
      >
        <Show
          when={local.server().src !== state.settings.dmsServer}
          fallback={<HiOutlineChatBubbleOvalLeft class="server_icon dms" />}
        >
          <img
            src={local.server().icon ?? FALLBACK_ICON}
            alt=""
            class="server_icon"
          />
        </Show>
        <Show when={local.expanded}>
          <span class="server_name">{local.server().name}</span>
        </Show>
        {connecting() && (
          <div
            class="server_loading_indicator"
            role="status"
            aria-label="Server connecting"
          />
        )}
        {!connecting() &&
          !(
            local.unreads.servers?.[local.src]?.online ||
            local.currentServer?.src === local.src
          ) && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="server_offline_indicator lucide lucide-octagon-exclamation-point preview-icon"
            aria-label="Server offline"
          >
            <path d="M12 16h.01" />
            <path d="M12 8v4" />
            <path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" />
          </svg>
        )}
        {local.pingTotal?.(local.src) > 0 ? (
          <span class="unread_badge unread_badge--ping">
            <span class="server_ping_count">{local.pingTotal(local.src)}</span>
          </span>
        ) : local.unreadTotal(local.src) > 0 ? (
          <span class="unread_badge"></span>
        ) : (
          <span class="unread_badge none"></span>
        )}
      </div>
      <For each={dmUnreads()}>
        {(dm) => (
          <div
            class={`server_single server_dm_entry ${
              local.expanded ? "server_single--expanded" : ""
            }`}
            data-tooltip={`${dm.label}: new direct message`}
            data-tooltip-position="right"
            onClick={(e) => {
              e.stopPropagation();
              if (local.onOpenDm) local.onOpenDm(local.src, dm.name);
              else switchToChannel(local.src, dm.name);
            }}
          >
            <Show
              when={dm.avatar}
              fallback={<HiOutlineChatBubbleOvalLeft class="server_icon server_dm_icon" />}
            >
              <img src={dm.avatar} alt="" class="server_icon server_dm_icon" />
            </Show>
            <Show when={local.expanded}>
              <span class="server_name">{dm.label}</span>
            </Show>
            {dm.pings > 0 ? (
              <span class="unread_badge unread_badge--ping">
                <span class="server_ping_count">{dm.pings}</span>
              </span>
            ) : (
              <span class="unread_badge"></span>
            )}
          </div>
        )}
      </For>
      {(state.settings.dmsServer == local.src) &&   <div className="visible_seperator"></div>}
    </Show>
  );
}

export default function ServerBar(props) {
  const [dragSrc, setDragSrc] = createSignal(null);
  const [dragOverGroupId, setDragOverGroupId] = createSignal(null);
  const [dragOverGapIndex, setDragOverGapIndex] = createSignal(null);
  const [dragOverServerSrc, setDragOverServerSrc] = createSignal(null);
  const [outdated] = createResource(() => state.settings.version, isVersionOutdated);

  console.log(`Indigo ${state.settings.version || "Developer"}`)

  const groups = () => props.groups ?? [];

  function showSettings(id = "general") {
    props.onOpenSettings?.(id);
  }

  const order = createMemo(() => renderedOrder(props.servers, groups()));

  const items = createMemo(() => {
    const currentGroups = groups();
    const currentServers = props.servers ?? [];
    const currentOrder = order();

    const result = [];
    const processedGroupIds = new Set();

    for (const src of currentOrder) {
      const group = currentGroups.find((g) => (g.servers ?? []).includes(src));

      if (group) {
        if (!processedGroupIds.has(group.id)) {
          processedGroupIds.add(group.id);

          const members = group.servers ?? [];
          let maxIdx = -1;
          for (const mSrc of members) {
            const idx = currentOrder.indexOf(mSrc);
            if (idx > maxIdx) maxIdx = idx;
          }
          const gapIndexAfter =
            maxIdx === -1 ? currentOrder.length : maxIdx + 1;

          result.push({
            type: "group",
            group,
            gapIndexAfter,
          });
        }
      } else {
        const server = serverBySrc(currentServers, src);
        if (server) {
          const serverIdx = currentOrder.indexOf(src);
          result.push({
            type: "server",
            server,
            gapIndexAfter: serverIdx + 1,
          });
        }
      }
    }

    for (const group of currentGroups) {
      if (!processedGroupIds.has(group.id)) {
        processedGroupIds.add(group.id);
        result.push({
          type: "group",
          group,
          gapIndexAfter: currentOrder.length,
        });
      }
    }

    return result;
  });

  function updateGroups(next) {
    props.onGroupsChange(next);
  }

  function toggleCollapse(groupId) {
    updateGroups(toggleGroupCollapse(groups(), groupId));
  }

  function handleRealtimeGapOver(index) {
    const drag = dragSrc();
    if (!drag) return;

    const currentOrder = order();
    const currentGroups = groups();
    const inGroup = currentGroups.find((g) =>
      (g.servers ?? []).includes(drag.src),
    );

    const draggedOriginalIndex = currentOrder.findIndex((s) => s === drag.src);
    const filteredOrder = currentOrder.filter((s) => s !== drag.src);

    let adjustedIndex = index;
    if (draggedOriginalIndex !== -1 && draggedOriginalIndex < index) {
      adjustedIndex -= 1;
    }
    adjustedIndex = Math.max(0, Math.min(adjustedIndex, filteredOrder.length));

    if (!inGroup && draggedOriginalIndex === adjustedIndex) {
      return;
    }

    if (inGroup) {
      const nextGroups = removeFromAllGroups(currentGroups, drag.src);
      updateGroups(nextGroups);
      setDragSrc({ src: drag.src, fromGroupId: null });
    }

    const nextOrder = [...filteredOrder];
    nextOrder.splice(adjustedIndex, 0, drag.src);

    const reorderedServers = nextOrder
      .map((src) => serverBySrc(props.servers, src))
      .filter(Boolean);

    props.onReorder(reorderedServers);
  }

  function handleDropOnServer(targetSrc, targetGroupId) {
    const drag = dragSrc();

    if (!drag || drag.src === targetSrc) {
      return;
    }

    let nextGroups = removeFromAllGroups(groups(), drag.src);

    if (targetGroupId) {
      nextGroups = addToGroup(nextGroups, targetGroupId, drag.src);
    } else {
      nextGroups = [...nextGroups, createGroupWith([targetSrc, drag.src])];
    }

    updateGroups(nextGroups);
    setDragOverGroupId(null);
    setDragOverServerSrc(null);
    setDragSrc(null);
  }

  function handleDropOnGroupToggle(groupId) {
    const drag = dragSrc();
    setDragOverGroupId(null);
    if (!drag) return;

    let nextGroups = removeFromAllGroups(groups(), drag.src);
    nextGroups = addToGroup(nextGroups, groupId, drag.src);
    updateGroups(nextGroups);
    setDragSrc(null);
  }

  function handleDropInGap(toIndex) {
    const drag = dragSrc();
    setDragOverGapIndex(null);
    if (!drag) return;

    handleRealtimeGapOver(toIndex);
    setDragSrc(null);
  }

  function groupToggleHandlers(groupId) {
    return {
      onDragEnter: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOverGroupId(groupId);
      },
      onDragOver: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOverGroupId(groupId);
      },
      onDragLeave: (e) => {
        e.stopPropagation();
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setDragOverGroupId(null);
        }
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        handleDropOnGroupToggle(groupId);
      },
    };
  }

  function GapDrop(index) {
    return (
      <div
        class={`server_gap_drop ${dragOverGapIndex() === index ? "server_gap_drop--active" : ""}`}
        style={{ "pointer-events": "auto" }}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOverGapIndex(index);
          handleRealtimeGapOver(index);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (dragOverGapIndex() !== index) setDragOverGapIndex(index);
          handleRealtimeGapOver(index);
        }}
        onDragLeave={(e) => {
          e.stopPropagation();
          if (dragOverGapIndex() === index) setDragOverGapIndex(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleDropInGap(index);
        }}
      />
    );
  }

  return (
    <>
      <div class={"server_bar y " + (props.expanded && "expanded")}>
        {GapDrop(0)}
        <For each={items()}>
          {(item) => (
            <Show
              when={item.type === "group"}
              fallback={
                <>
                  <ServerEntry
                    src={item.server.src}
                    server={() => item.server}
                    groupId={null}
                    currentServer={props.currentServer}
                    unreads={props.unreads}
                    unreadTotal={props.unreadTotal}
                    pingTotal={props.pingTotal}
                    onSelect={props.onSelect}
                    onOpenDm={props.onOpenDm}
                    dragSrc={dragSrc}
                    setDragSrc={setDragSrc}
                    dragOverServerSrc={dragOverServerSrc}
                    setDragOverServerSrc={setDragOverServerSrc}
                    handleDropOnServer={handleDropOnServer}
                    expanded={props.expanded}
                  />
                  {GapDrop(item.gapIndexAfter)}
                </>
              }
            >
              <div
                class={`server_group ${
                  dragOverGroupId() === item.group.id
                    ? "server_group--drag-over"
                    : ""
                }`}
                style={{ "--group-color": getColorValue(item.group.color) }}
                data-context="server_group"
                data-group-id={item.group.id}
              >
                <Show
                  when={!item.group.collapsed}
                  fallback={
                    <div
                      class={`server_single server_group_collapsed ${
                        props.expanded ? "server_single--expanded" : ""
                      }`}
                      onClick={() => toggleCollapse(item.group.id)}
                      {...groupToggleHandlers(item.group.id)}
                      data-context="server_group"
                      data-group-id={item.group.id}
                      data-tooltip={item.group.name + ": Server Group"}
                      data-tooltip-position="right"
                    >
                      <div class="server_group_mini_grid">
                        <For each={(item.group.servers ?? []).slice(0, 4)}>
                          {(src) => (
                            <img
                              src={
                                serverBySrc(props.servers, src)?.icon ??
                                FALLBACK_ICON
                              }
                              alt=""
                              class="server_group_mini_icon"
                            />
                          )}
                        </For>
                      </div>
                      <Show when={props.expanded}>
                        <span class="server_name">{item.group.name}</span>
                        <span class="server_group_count">
                          {(item.group.servers ?? []).length}
                        </span>
                        <HiOutlineChevronDown class="server_group_toggle_icon server_group_toggle_icon--collapsed" />
                      </Show>
                      {(() => {
                        const groupPings = (item.group.servers ?? []).reduce(
                          (sum, s) => sum + (props.pingTotal?.(s) ?? 0),
                          0,
                        );
                        const groupUnreads = (item.group.servers ?? []).reduce(
                          (sum, s) => sum + (props.unreadTotal?.(s) ?? 0),
                          0,
                        );
                        if (groupPings > 0) {
                          return (
                            <span class="unread_badge unread_badge--ping">
                              <span class="server_ping_count">
                                {groupPings}
                              </span>
                            </span>
                          );
                        }
                        if (groupUnreads > 0) {
                          return <span class="unread_badge"></span>;
                        }
                        return null;
                      })()}
                    </div>
                  }
                >
                  <div class="server_group_expanded">
                    <div
                      class="server_group_toggle"
                      onClick={() => toggleCollapse(item.group.id)}
                      {...groupToggleHandlers(item.group.id)}
                      data-group-id={item.group.id}
                      data-tooltip={item.group.name + ": Server Group"}
                      data-tooltip-position="right"
                    >
                      <HiOutlineChevronDown class="server_group_toggle_icon" />
                      <Show when={props.expanded}>
                        <span class="server_group_title">{item.group.name}</span>
                        <span class="server_group_count">
                          {(item.group.servers ?? []).length}
                        </span>
                      </Show>
                    </div>

                    <For each={item.group.servers ?? []}>
                      {(src) => (
                        <ServerEntry
                          src={src}
                          server={() => serverBySrc(props.servers, src)}
                          groupId={item.group.id}
                          currentServer={props.currentServer}
                          unreads={props.unreads}
                          unreadTotal={props.unreadTotal}
                          pingTotal={props.pingTotal}
                          onSelect={props.onSelect}
                          onOpenDm={props.onOpenDm}
                          dragSrc={dragSrc}
                          setDragSrc={setDragSrc}
                          dragOverServerSrc={dragOverServerSrc}
                          setDragOverServerSrc={setDragOverServerSrc}
                          handleDropOnServer={handleDropOnServer}
                          expanded={props.expanded}
                        />
                      )}
                    </For>
                  </div>
                </Show>
              </div>
              {GapDrop(item.gapIndexAfter)}
            </Show>
          )}
        </For>
        <div className="visible_seperator"></div>
        <div
          class={`server_single ${props.expanded ? "server_single--expanded" : ""}`}
          onClick={() => props.onOpenDiscovery?.()}
          data-tooltip="Add Server"
          data-tooltip-position="right"
        >
          <img
            src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' height='24px' viewBox='0 -960 960 960' width='24px' fill='%233DA35D'%3E%3Cpath d='M440-440H240q-17 0-28.5-11.5T200-480q0-17 11.5-28.5T240-520h200v-200q0-17 11.5-28.5T480-760q17 0 28.5 11.5T520-720v200h200q17 0 28.5 11.5T760-480q0 17-11.5 28.5T720-440H520v200q0 17-11.5 28.5T480-200q-17 0-28.5-11.5T440-240v-200Z'/%3E%3C/svg%3E"
            class="server_icon server_bar_button legit_add_server"
          />
          <Show when={props.expanded}>
            <span class="server_name">Add Server</span>
          </Show>
        </div>

        <div
          class={`server_single ${props.expanded ? "server_single--expanded" : ""}`}
          onClick={() => openFavorites()}
          data-tooltip={"Favorite channels: CTRL + SHIFT + F"}
          data-tooltip-position="right"
        >
          <HiOutlineStar class="server_bar_button" />

          <Show when={props.expanded}>
            <span class="server_name">Favorite channels</span>
          </Show>
        </div>
        <div className="fill" style={{"min-height": "5em"}}></div>
        <div className={`floatbox y ${props.expanded ? "expanded" : ""}`}>

          <div
          class="server_single"
          onClick={() => showSpotlight(true)}
          data-tooltip={"Spotlight: CTRL + /"}
          data-tooltip-position={props.expanded ? "top" : "right"}
        >
          <HiOutlineMagnifyingGlass class="server_bar_button" />
        </div>
        <div
          class="server_single"
          onClick={() => props.onOpenManage?.()}
          data-tooltip={"Manage servers"}
          data-tooltip-position={props.expanded ? "top" : "right"}
        >
          <HiOutlineServerStack class="server_bar_button" />
        </div>
        <Show when={outdated()}>
          <div
            class="server_single"
            onClick={() => showSettings("about")}
            style={{color: "var(--danger)" }}
            data-tooltip={"OLD INDIGO VERSION: Im old and I need updates."}
            data-tooltip-position={props.expanded ? "top" : "right"}
          >
            <HiOutlineExclamationTriangle class="server_bar_button" />
          </div>
        </Show>
        <div
          class="server_single"
          data-tooltip={"Settings: CTRL + S"}
          data-tooltip-position={props.expanded ? "top" : "right"}
          onClick={() => showSettings("general")}
        >
          <HiOutlineAdjustmentsHorizontal class="server_bar_button" />
        </div>
      </div>
        </div>
    </>
  );
}
