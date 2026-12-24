import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import {
  HiOutlineCheckCircle,
  HiOutlineEyeSlash,
  HiOutlineFolderMinus,
  HiOutlineFolderOpen,
  HiOutlineFolderPlus,
  HiOutlineServer,
  HiOutlineTrash,
} from "solid-icons/hi";

import {
  state,
  tempState,
  getServerUnreadTotal,
  getServerPingTotal,
} from "../../../App.jsx";
import {
  addToGroup,
  createGroupWith,
  getColorNames,
  getColorValue,
  removeFromAllGroups,
  renameGroup,
  setGroupColor,
} from "../groups.js";
import { forgetServers, leaveServers, markServersRead } from "../../../core/serverManagement.js";
import "./style.css";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

export default function ManageServers() {
  const [selected, setSelected] = createSignal(new Set());
  const [dragSrc, setDragSrc] = createSignal(null);
  const [dropTarget, setDropTarget] = createSignal(null);
  const [busy, setBusy] = createSignal(false);
  let selectAllEl;

  const servers = () => state.servers ?? [];
  const groups = () => state.serverGroups ?? [];

  const serverBySrc = (src) => servers().find((s) => s.src === src);

  const selectedList = createMemo(() => {
    const sel = selected();
    return servers()
      .map((server) => server.src)
      .filter((src) => sel.has(src));
  });

  const allSelected = () => {
    const all = servers();
    if (!all.length) return false;
    const sel = selected();
    return all.every((server) => sel.has(server.src));
  };

  createEffect(() => {
    if (selectAllEl) {
      selectAllEl.indeterminate =
        selectedList().length > 0 && !allSelected();
    }
  });

  const sections = createMemo(() => {
    const list = servers();
    const grouped = new Set(groups().flatMap((group) => group.servers ?? []));

    return {
      groups: groups().map((group) => ({
        group,
        members: (group.servers ?? []).filter((src) =>
          list.some((server) => server.src === src),
        ),
      })),
      ungrouped: list
        .filter((server) => !grouped.has(server.src))
        .map((server) => server.src),
    };
  });

  const toggle = (src) => {
    const next = new Set(selected());
    if (next.has(src)) next.delete(src);
    else next.add(src);
    setSelected(next);
  };

  const setAll = (on) => {
    setSelected(on ? new Set(servers().map((server) => server.src)) : new Set());
  };

  const updateGroups = (fn) =>
    setState("serverGroups", (current) => fn(current ?? []));

  const clearDrop = () => setDropTarget(null);

  function moveToGroup(src, groupId, beforeSrc = null) {
    updateGroups((current) => {
      const next = current.map((group) => ({
        ...group,
        servers: (group.servers ?? []).filter((s) => s !== src),
      }));

      const index = next.findIndex((group) => group.id === groupId);
      if (index === -1) return current;

      const members = [...(next[index].servers ?? [])];
      const at = beforeSrc ? members.indexOf(beforeSrc) : -1;
      if (at === -1) members.push(src);
      else members.splice(at, 0, src);

      next[index] = { ...next[index], servers: members };
      return next.filter((group) => (group.servers ?? []).length > 0);
    });
  }

  function moveToUngrouped(src) {
    updateGroups((current) => removeFromAllGroups(current, src));
  }

  function reorderWithin(src, targetSrc, groupId) {
    if (!src || src === targetSrc) return;

    if (groupId) {
      moveToGroup(src, groupId, targetSrc);
      return;
    }

    updateGroups((current) => removeFromAllGroups(current, src));

    setState("servers", (list) => {
      const moved = list.find((server) => server.src === src);
      if (!moved) return list;

      const rest = list.filter((server) => server.src !== src);
      const at = rest.findIndex((server) => server.src === targetSrc);
      if (at === -1) return [...rest, moved];
      return [...rest.slice(0, at), moved, ...rest.slice(at)];
    });
  }

  function draggedSrc(e) {
    return dragSrc() ?? e.dataTransfer?.getData("text/plain") ?? null;
  }

  function rowHandlers(src, groupId) {
    return {
      onDragStart: (e) => {
        setDragSrc(src);
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", src);
      },
      onDragEnd: () => {
        setDragSrc(null);
        clearDrop();
      },
      onDragOver: (e) => {
        if (!dragSrc() || dragSrc() === src) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setDropTarget({ type: "server", src });
      },
      onDragLeave: (e) => {
        e.stopPropagation();
        const target = dropTarget();
        if (
          target?.type === "server" &&
          target.src === src &&
          !e.currentTarget.contains(e.relatedTarget)
        ) {
          clearDrop();
        }
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const from = draggedSrc(e);
        clearDrop();
        setDragSrc(null);
        if (from) reorderWithin(from, src, groupId);
      },
    };
  }

  function groupDropHandlers(groupId) {
    return {
      onDragOver: (e) => {
        if (!dragSrc()) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "move";
        setDropTarget({ type: "group", id: groupId });
      },
      onDragLeave: (e) => {
        e.stopPropagation();
        const target = dropTarget();
        if (
          target?.type === "group" &&
          target.id === groupId &&
          !e.currentTarget.contains(e.relatedTarget)
        ) {
          clearDrop();
        }
      },
      onDrop: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const from = draggedSrc(e);
        clearDrop();
        setDragSrc(null);
        if (from) moveToGroup(from, groupId);
      },
    };
  }

  const ungroupedDropHandlers = {
    onDragOver: (e) => {
      if (!dragSrc()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTarget({ type: "ungrouped" });
    },
    onDragLeave: (e) => {
      const target = dropTarget();
      if (
        target?.type === "ungrouped" &&
        !e.currentTarget.contains(e.relatedTarget)
      ) {
        clearDrop();
      }
    },
    onDrop: (e) => {
      e.preventDefault();
      const from = draggedSrc(e);
      clearDrop();
      setDragSrc(null);
      if (from) moveToUngrouped(from);
    },
  };

  const createGroupFromSelected = async () => {
    const srcs = selectedList();
    if (!srcs.length) return;

    const name = await window.ask("Group name:", "New Group");
    if (name == null) return;

    const group = createGroupWith(srcs, name.trim() || "New Group");

    updateGroups((current) => {
      let next = current;
      for (const src of srcs) next = removeFromAllGroups(next, src);
      return [...next, group];
    });
  };

  const addSelectedToGroup = (groupId) => {
    const srcs = selectedList();
    if (!srcs.length) return;

    const target = groups().find((group) => group.id === groupId);

    updateGroups((current) => {
      let next = current;
      for (const src of srcs) next = removeFromAllGroups(next, src);
      if (target && !next.some((group) => group.id === groupId)) {
        next = [...next, { ...target, servers: [] }];
      }
      for (const src of srcs) next = addToGroup(next, groupId, src);
      return next;
    });
  };

  const ungroupSelected = () => {
    const srcs = selectedList();
    if (!srcs.length) return;
    updateGroups((current) => {
      let next = current;
      for (const src of srcs) next = removeFromAllGroups(next, src);
      return next;
    });
  };

  const markSelectedRead = () => {
    const srcs = selectedList();
    if (!srcs.length) return;
    markServersRead(srcs);
    tempState.notify({ text: `Marked ${plural(srcs.length, "server")} as read.` });
  };

  const silentLeaveSelected = async () => {
    const srcs = selectedList();
    if (!srcs.length || busy()) return;

    const confirmed = await window.confirm(
      srcs.length === 1
        ? `Remove ${serverBySrc(srcs[0])?.name ?? srcs[0]} from your list? You'll stay joined on the server.`
        : `Remove ${plural(srcs.length, "server")} from your list? You'll stay joined on the servers.`,
    );
    if (!confirmed) return;

    setBusy(true);
    try {
      await forgetServers(srcs);
      setSelected(new Set());
      tempState.notify({ text: `Removed ${plural(srcs.length, "server")} from your list.` });
    } finally {
      setBusy(false);
    }
  };

  const leaveSelected = async () => {
    const srcs = selectedList();
    if (!srcs.length || busy()) return;

    const names = srcs.map((src) => serverBySrc(src)?.name ?? src);
    const listed = names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");

    const confirmed = await window.confirm({
      title: srcs.length === 1 ? `Leave ${names[0]}?` : `Leave ${plural(srcs.length, "server")}?`,
      description:
        srcs.length === 1
          ? `Are you sure you want to leave ${names[0]}?`
          : `Are you sure you want to leave ${listed}?`,
      checkbox: { label: "Delete my messages", checked: false },
    });
    if (!confirmed?.ok) return;

    setBusy(true);
    try {
      const results = await leaveServers(srcs, {
        deleteMessages: !!confirmed.checked,
      });

      const left = results.filter((result) => result.ok);
      const failed = results.filter((result) => !result.ok);

      for (const result of failed) {
        tempState.notify({
          icon: "error",
          text: `Couldn't leave ${result.name}: ${result.error}`,
        });
      }

      if (left.length) {
        const deleted = left.reduce((sum, result) => sum + result.deleted, 0);
        tempState.notify({
          text: deleted
            ? `Left ${plural(left.length, "server")} and deleted ${plural(deleted, "message")}.`
            : `Left ${plural(left.length, "server")}.`,
        });
      }

      const removed = new Set(left.map((result) => result.src));
      setSelected(new Set([...selected()].filter((src) => !removed.has(src))));
    } finally {
      setBusy(false);
    }
  };

  const ServerRow = (props) => {
    const server = () => serverBySrc(props.src) ?? { src: props.src, name: props.src };
    const pings = () => getServerPingTotal(props.src);
    const unread = () => getServerUnreadTotal(props.src);
    const isDropTarget = () => {
      const target = dropTarget();
      return target?.type === "server" && target.src === props.src;
    };

    return (
      <div
        class="manage_row"
        classList={{
          "manage_row--selected": selected().has(props.src),
          "manage_row--dragging": dragSrc() === props.src,
          "manage_row--drop": isDropTarget(),
        }}
        draggable={true}
        onClick={(e) => {
          if (e.target.closest("input, button, select, a")) return;
          toggle(props.src);
        }}
        {...rowHandlers(props.src, props.groupId)}
      >
        <input
          type="checkbox"
          class="manage_check"
          checked={selected().has(props.src)}
          onChange={() => toggle(props.src)}
          onClick={(e) => e.stopPropagation()}
        />
        <span class="manage_drag_handle" aria-hidden="true">
          ⠿
        </span>
        <Show
          when={props.src !== state.settings.dmsServer && server().icon}
          fallback={<HiOutlineServer class="manage_icon manage_icon--fallback" />}
        >
          <img class="manage_icon" src={server().icon} alt="" />
        </Show>
        <div class="manage_row_text y">
          <span class="manage_row_name">{server().name ?? props.src}</span>
          <small class="manage_row_src">{props.src}</small>
        </div>
        <Show when={pings() > 0}>
          <span class="manage_badge manage_badge--ping">{pings()}</span>
        </Show>
        <Show when={unread() > 0 && pings() === 0}>
          <span class="manage_badge">{unread()}</span>
        </Show>
        <Show when={props.groupId}>
          <button
            type="button"
            class="manage_row_button"
            title="Remove from group"
            onClick={(e) => {
              e.stopPropagation();
              moveToUngrouped(props.src);
            }}
          >
            <HiOutlineFolderMinus />
          </button>
        </Show>
      </div>
    );
  };

  return (
    <div class="manage_servers">
      <div class="dialog_header x manage_toolbar">
        <div class="x manage_toolbar_left">
          <label class="manage_select_all">
            <input
              ref={selectAllEl}
              type="checkbox"
              class="manage_check"
              checked={allSelected()}
              onChange={(e) => setAll(e.currentTarget.checked)}
            />
            <span>Select all</span>
          </label>
          <span class="manage_count">
            {selectedList().length
              ? `${selectedList().length} of ${servers().length} selected`
              : plural(servers().length, "server")}
          </span>
        </div>
        <div class="x manage_actions">
          <button
            type="button"
            class="icon_button text"
            disabled={!selectedList().length}
            onClick={markSelectedRead}
          >
            <HiOutlineCheckCircle />
            Mark read
          </button>
          <button
            type="button"
            class="icon_button text"
            disabled={!selectedList().length}
            onClick={createGroupFromSelected}
          >
            <HiOutlineFolderPlus />
            New group
          </button>
          <button
            type="button"
            class="icon_button text"
            disabled={!selectedList().length}
            onClick={ungroupSelected}
          >
            <HiOutlineFolderMinus />
            Ungroup
          </button>
          <button
            type="button"
            class="icon_button text manage_danger"
            disabled={!selectedList().length || busy()}
            onClick={silentLeaveSelected}
          >
            <HiOutlineEyeSlash />
            Silent leave
          </button>
          <button
            type="button"
            class="icon_button text manage_danger"
            disabled={!selectedList().length || busy()}
            onClick={leaveSelected}
          >
            <HiOutlineTrash />
            Leave
          </button>
        </div>
      </div>

      <div class="browser_content manage_content">
        <For each={sections().groups}>
          {(section) => (
            <section
              class="manage_section manage_group"
              classList={{
                "manage_section--drop":
                  dropTarget()?.type === "group" &&
                  dropTarget().id === section.group.id,
              }}
              style={{ "--group-color": getColorValue(section.group.color) }}
              {...groupDropHandlers(section.group.id)}
            >
              <div class="manage_group_header">
                <span class="manage_group_dot" />
                <input
                  type="text"
                  class="manage_group_name_input"
                  value={section.group.name}
                  placeholder="Group name"
                  onChange={(e) =>
                    updateGroups((current) =>
                      renameGroup(
                        current,
                        section.group.id,
                        e.currentTarget.value.trim() || "New Group",
                      ),
                    )
                  }
                />
                <span class="manage_group_count">{section.members.length}</span>
                <select
                  class="manage_group_color"
                  value={section.group.color}
                  onChange={(e) =>
                    updateGroups((current) =>
                      setGroupColor(current, section.group.id, e.currentTarget.value),
                    )
                  }
                >
                  <For each={getColorNames()}>
                    {(color) => <option value={color}>{color}</option>}
                  </For>
                </select>
                <Show when={selectedList().length > 0}>
                  <button
                    type="button"
                    class="manage_btn"
                    onClick={() => addSelectedToGroup(section.group.id)}
                  >
                    Add selected
                  </button>
                </Show>
                <button
                  type="button"
                  class="manage_row_button"
                  title="Ungroup"
                  onClick={() =>
                    updateGroups((current) =>
                      current.filter((group) => group.id !== section.group.id),
                    )
                  }
                >
                  <HiOutlineFolderMinus />
                </button>
              </div>
              <div class="manage_rows">
                <For each={section.members}>
                  {(src) => <ServerRow src={src} groupId={section.group.id} />}
                </For>
              </div>
            </section>
          )}
        </For>

        <section
          class="manage_section manage_section--ungrouped"
          classList={{
            "manage_section--drop": dropTarget()?.type === "ungrouped",
          }}
          {...ungroupedDropHandlers}
        >
          <div class="manage_group_header manage_group_header--ungrouped">
            <HiOutlineFolderOpen class="manage_group_folder" />
            <span class="manage_group_title">Ungrouped</span>
            <span class="manage_group_count">{sections().ungrouped.length}</span>
          </div>
          <div class="manage_rows">
            <For each={sections().ungrouped}>
              {(src) => <ServerRow src={src} groupId={null} />}
            </For>
            <Show when={sections().ungrouped.length === 0}>
              <div class="manage_empty">
                Drop servers here to take them out of a group.
              </div>
            </Show>
          </div>
        </section>

        <Show when={servers().length === 0}>
          <div class="manage_empty">No servers yet.</div>
        </Show>
      </div>
    </div>
  );
}
