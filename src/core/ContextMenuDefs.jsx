import {
  HiOutlineArrowTopRightOnSquare,
  HiOutlineTrash,
  HiOutlineArrowPath,
  HiOutlineArrowUturnLeft,
  HiOutlineClipboard,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCommandLine,
  HiOutlineDocumentText,
  HiOutlineChatBubbleBottomCenterText,
  HiOutlineMapPin,
  HiOutlineXMark,
  HiOutlineSwatch,
  HiOutlinePencil,
  HiOutlineArrowDownTray,
  HiOutlineLanguage,
  HiOutlineArrowUp,
  HiOutlineArrowDown,
  HiOutlineCheckCircle,
  HiOutlineUser,
  HiOutlineNoSymbol,
  HiOutlineChatBubbleOvalLeft,
  HiOutlineInformationCircle,
  HiOutlineLink,
  HiOutlineFlag,
  HiOutlineTag,
  HiOutlinePhone,
  HiOutlineUserPlus,
} from "solid-icons/hi";
import { isUserBlocked, blockUser, unblockUser } from "./blocked.js";
import SystemContextMenu from "../components/Systemcontextmenu.js";
import { setState, state, switchToChannel, tempState } from "../App.jsx";
import {
  isChannelPinned,
  togglePinChannel,
  setUnreads,
  isDmsServer,
  replyKey,
  setReply,
} from "../state.js";
import { getMessageById } from "../scrolling.jsx";
import { reconnectServer, leaveServer } from "./server_connection.jsx";
import {
  generateQuoteImage,
  canvasToBlob,
} from "../components/utility/quote-maker.js";
import { avatarUrl, homeServerHost } from "./avatars.js";
import { homeProfileUrl } from "./homeServers.js";
import { addAttachment } from "../components/compose/attachmentStore.js";
import {
  removeGroup,
  renameGroup,
  getColorNames,
  getColorValue,
  setGroupColor,
  moveServer,
  moveGroup,
} from "../components/serverSidebar/groups.js";
import { translateText, translateLanguageName } from "./services/translate.js";
import {
  deleteGroup,
  isGroupChannel,
  leaveChannel,
  openDm,
  ownsGroup,
  promptAddMember,
  promptRenameGroup,
} from "./dmActions.js";
import { openTreeDialog } from "../components/utility/treeDialog/TreeDialog.jsx";
import { messagePacketDetail } from "./messagePacket.js";
import { openVoiceChat } from "../components/voiceChannel/voiceChat.js";
import {
  getServerSlashCommands,
  requestSlashCommand,
} from "./slashCommands.js";

const usernameFromEl = (el) => el?.dataset?.username ?? el?.dataset?.user ?? "";

const isAppProvider = (registeredBy) =>
  typeof registeredBy === "string" &&
  registeredBy.length > 0 &&
  registeredBy.toLowerCase() !== "originchats";

const isUsernameOption = (option) =>
  option?.type === "user" || option?.type === "username";

const composerForTarget = (el) => {
  const pane = el?.closest?.(".ws-pane-inner");
  if (pane) return pane.querySelector(".text_box_wrapper");
  return document.querySelector(".ws-pane-inner.ws-active .text_box_wrapper");
};

const replyTargetFor = (el) =>
  composerForTarget(el)?.dataset.target ??
  replyKey(state.current?.server?.src, state.current?.channel, state.current?.thread?.id);

const appCommandIcon = (registeredBy, serverSrc) => {
  if (registeredBy.startsWith("plugin:")) return HiOutlineCommandLine;
  return () => (
    <img
      src={avatarUrl(registeredBy, { serverSrc })}
      alt=""
      style={{
        width: "1.2em",
        height: "1.2em",
        "border-radius": "50%",
        "object-fit": "cover",
      }}
    />
  );
};

// Commands apps provide that take just the clicked person's username.
const memberAppsActions = (el, username) => {
  const composer = composerForTarget(el);
  if (!composer) return [];

  const serverSrc = composer.dataset.serverSrc ?? state.current?.server?.src;
  const commands = getServerSlashCommands(serverSrc)
    .filter((command) => isAppProvider(command.registeredBy))
    .filter(
      (command) =>
        (command.options ?? []).length === 1 &&
        isUsernameOption(command.options[0]),
    )
    .sort(
      (a, b) =>
        a.registeredBy.localeCompare(b.registeredBy) ||
        a.name.localeCompare(b.name),
    );

  if (commands.length === 0) return [];

  return [
    {
      label: "Apps",
      icon: HiOutlineCommandLine,
      actions: commands.map((command) => ({
        label: `/${command.name} (${command.registeredBy.replace(/^plugin:/, "")})`,
        icon: appCommandIcon(command.registeredBy, serverSrc),
        fn: () => {
          requestSlashCommand({
            target: composer,
            src: serverSrc,
            command,
            values: { [command.options[0].name]: username },
          });
        },
      })),
    },
  ];
};

const removeServer = (src) => {
  setState("servers", (servers) =>
    servers.filter((server) => server.src !== src),
  );
};

const leaveServerAndForget = async (src) => {
  const server = state.servers.find((s) => s.src === src);
  const name = server?.name ?? src;

  const confirmed = await window.confirm({
    title: `Leave ${name}?`,
    description: `Are you sure you want to leave ${name}?`,
    checkbox: {
      label: "Delete my messages",
      checked: true,
    },
  });
  if (!confirmed?.ok) return;

  const val = await leaveServer(src, { deleteMessages: confirmed.checked });
  const deleted = val?.messages_deleted ?? 0;
  const wasCurrent = state.current.server?.src === src;

  removeServer(src);

  if (wasCurrent) {
    const next = state.servers[0];
    if (next) await switchToChannel(next.src, null);
    else setState("current", { server: null, channel: null, thread: null });
  }

  tempState.notify({
    text: deleted
      ? `Left ${name} and deleted ${deleted} message${deleted === 1 ? "" : "s"}.`
      : `Left ${name}.`,
  });
};

const moveServerBy = (src, dir) => {
  const result = moveServer(state.servers, state.serverGroups ?? [], src, dir);
  setState("serverGroups", result.groups);
  setState("servers", result.servers);
};

const moveGroupBy = (groupId, dir) => {
  setState("servers", (servers) =>
    moveGroup(servers, state.serverGroups ?? [], groupId, dir),
  );
};

const markServerAsRead = (src) => {
  const serverUnreads = state.unreads?.servers?.[src];
  if (!serverUnreads) return;
  for (const channel of Object.keys(serverUnreads)) {
    if (channel === "online") continue;
    setUnreads("servers", src, channel, { count: 0, ping_count: 0 });
  }
};

const markChannelAsRead = (serverSrc, channelName) => {
  if (!serverSrc || !channelName) return;
  setUnreads("servers", serverSrc, channelName, { count: 0, ping_count: 0 });
};

const openVoiceChatAction = (el) => {
  const channelName = el?.dataset?.name;
  if (!channelName) return [];
  const channel = tempState.conn?.channels?.().find((c) => c.name === channelName);
  if (!channel) return [];
  const server = state.current.server;
  if (!server) return [];
  const data = {
    src: server.src,
    serverName: server.name ?? server.src,
    icon: server.icon ?? null,
    channel: channel.name,
    title: channel.display_name || channel.name,
  };
  if (channel.type === "voice") {
    return [
      {
        label: "Open chat",
        icon: HiOutlineChatBubbleLeftRight,
        fn: () => openVoiceChat(data),
      },
    ];
  }
  if (isDmsServer(server.src) && channel.type === "chat") {
    return [
      {
        label: "Open voice call",
        icon: HiOutlinePhone,
        fn: () => openVoiceChat(data, { voice: true }),
      },
    ];
  }
  return [];
};

const markGroupAsRead = (groupId) => {
  const group = state.serverGroups?.find((g) => g.id === groupId);
  (group?.servers ?? []).forEach(markServerAsRead);
};

const nicknameActions = (el) => {
  const src = state.current.server?.src;
  const { name } = el.dataset;
  const set = (nick) => setState("channelNicknames", src, { [name]: nick });
  return [
    {
      label: "Set nickname",
      icon: HiOutlinePencil,
      fn: async () => {
        const nick =(await window.ask("Nickname:"))?.trim();
        if (nick) set(nick);
      },
    },
    ...(state.channelNicknames[src]?.[name]
      ? [{ label: "Clear nickname", icon: HiOutlineXMark, fn: () => set() }]
      : []),
  ];
};

const dmChatActions = (el) => {
  if (!isDmsServer(state.current.server?.src)) return [];
  const serverSrc = state.settings.dmsServer;
  const channel = tempState.conn?.channels?.().find((c) => c.name === el?.dataset?.name);
  if (!channel) return [];

  const group = isGroupChannel(channel);
  const owner = ownsGroup(channel);

  return [
    ...nicknameActions(el),
    ...openVoiceChatAction(el),
    {
      label: isChannelPinned(serverSrc, channel.name) ? "Unpin DM" : "Pin DM",
      icon: HiOutlineMapPin,
      fn: () => togglePinChannel(serverSrc, channel.name),
    },
    {
      label: "Mark as read",
      icon: HiOutlineCheckCircle,
      fn: () => markChannelAsRead(serverSrc, channel.name),
    },
    group && {
      label: "Add member",
      icon: HiOutlineUserPlus,
      fn: () => promptAddMember(channel),
    },
    owner && {
      label: "Rename group",
      icon: HiOutlinePencil,
      fn: () => promptRenameGroup(channel),
    },
    owner && {
      label: "Delete group",
      color: "#ff99a3",
      icon: HiOutlineTrash,
      fn: () => deleteGroup(channel),
    },
    !owner && {
      label: group ? "Leave group" : "Leave DM",
      color: "#ff99a3",
      icon: HiOutlineXMark,
      fn: () => leaveChannel(channel),
    },
  ].filter(Boolean);
};

const getSelectedText = () =>
  window.getSelection()?.toString().trim() ?? "";

const getSelectionActions = () => {
  const selected = getSelectedText();
  if (!selected) return [];

  const words = selected.split(/\s+/);

  if (words.length === 1) {
    return [
      {
        label: `Define "${selected}"`,
        icon: HiOutlineInformationCircle,
        fn: () => {
          window.open(
            `https://duckduckgo.com/?q=${encodeURIComponent(`define ${selected}`)}`,
            "_blank",
          );
        },
      },
    ];
  }

  return [
    {
      label: "Selected",
      icon: HiOutlineClipboard,
      actions: [
        {
          label: "Copy",
          icon: HiOutlineClipboard,
          fn: () => navigator.clipboard.writeText(selected),
        },
        {
          label: "Search in DuckDuckGo",
          icon: HiOutlineArrowTopRightOnSquare,
          fn: () => {
            window.open(
              `https://duckduckgo.com/?q=${encodeURIComponent(selected)}`,
              "_blank",
            );
          },
        },
      ],
    },
  ];
};
SystemContextMenu.init([
  {
    "data-context": "server",
    actions: [
      {
        label: "Reconnect",
        icon: HiOutlineArrowPath,
        fn: (el) => reconnectServer(el.dataset.src),
      },
      {
        label: "Mark as read",
        icon: HiOutlineCheckCircle,
        fn: (el) => markServerAsRead(el.dataset.src),
      },
      { label: "Move up",   icon: HiOutlineArrowUp,   fn: (el) => moveServerBy(el.dataset.src, -1) },
      { label: "Move down", icon: HiOutlineArrowDown, fn: (el) => moveServerBy(el.dataset.src, 1) },
      { special: "hr" },
      {
        label: "Advanced",
        icon: HiOutlineChatBubbleLeftRight,
        actions: [
          {
            label: "Silent leave",
            icon: HiOutlineTrash,
            color: "#ff99a3",
            fn: async (el) => {
              const sure = await window.makesure({
                title: "Leave silently?",
                description: "Removes the server from your list without telling the server. You'll stay joined on it.",
                confirm: "Leave",
              });
              if (!sure) return;

              removeServer(el.dataset.src);
            },
          },
          {
            label: "Reload icon",
            icon: HiOutlineArrowPath,
            fn: (el) => {
              const img = el.closest(".server_icon");
              if (!img) return;

              const url = new URL(img.src);
              url.searchParams.set("_", Date.now());

              img.src = url.toString();
            },
          },
        ],
      },
      {
        label: "Leave server",
        icon: HiOutlineTrash,
        color: "#ff99a3",
        fn: async (el) => {
          try {
            await leaveServerAndForget(el.dataset.src);
          } catch (err) {
            tempState.notify({
              icon: "error",
              text: `Couldn't leave the server: ${err?.message ?? err}`,
            });
          }
        },
      },
    ],
  },
  {
    "data-context": "channel",
    actions: (el) => [
      ...nicknameActions(el),
      ...openVoiceChatAction(el),
      {
        label: (el) => {
          const serverSrc = state.current.server?.src;
          const channelName = el?.dataset?.name;
          return isChannelPinned(serverSrc, channelName)
            ? "Unpin Channel"
            : "Pin Channel";
        },
        icon: HiOutlineMapPin,
        fn: (el) => {
          const serverSrc = state.current.server?.src;
          const channelName = el?.dataset?.name;
          if (!serverSrc || !channelName) return;
          togglePinChannel(serverSrc, channelName);
        },
      },
      {
        label: "Mark as read",
        icon: HiOutlineCheckCircle,
        fn: (el) => {
          const serverSrc = state.current.server?.src;
          const channelName = el?.dataset?.name;
          if (!serverSrc || !channelName) return;
          markChannelAsRead(serverSrc, channelName);
        },
      },
      {
        label: "View Channel Information",
        icon: HiOutlineInformationCircle,
        fn: (el) => {
          const channel = tempState.conn.channels().find(c => c.name === el?.dataset?.name);
          openTreeDialog("Channel Information", <HiOutlineChatBubbleOvalLeft/>, channel)
        },
      },
    ]
  },
  {
    "data-context": "type_chat",
    actions: dmChatActions,
  },
  {
    "data-context": "dm_pinned",
    actions: dmChatActions,
  },
  {
    "data-context": "member_profile",
    actions: (el) => {
      const clickedUsername = usernameFromEl(el);
      const actions = [
        {
          label: "Open DM",
          icon: HiOutlineChatBubbleLeftRight,
          fn: (el) => openDm(usernameFromEl(el)),
        },
        {
          label: "View profile",
          icon: HiOutlineUser,
          fn: (el) => {
            const username = usernameFromEl(el);
            if (!username) return;
            let link;
            if (homeServerHost(username)) {
              const member = tempState.conn
                ?.members?.()
                ?.find((m) => m.username === username);
              link = homeProfileUrl(member, username);
            } else {
              link = `https://rotur.dev/profile/${encodeURIComponent(username)}`;
            }
            if (link) window.open(link, "_blank");
          },
        },
        {
          label: "View Raw",
          icon: HiOutlineInformationCircle,
          fn: (el) => {
            const username = usernameFromEl(el);
            openTreeDialog("User Information", <HiOutlineUser />,
              tempState.conn.members().find(c => c.username === username)
            );
          },
        },
        ...memberAppsActions(el, clickedUsername),
        {
          label: (el) =>
            isUserBlocked(usernameFromEl(el)) ? "Unblock" : "Block",
          icon: HiOutlineNoSymbol,
          color: "#ff99a3",
          fn: async (el) => {
            const username = usernameFromEl(el);
            if (!username) return;
            if (isUserBlocked(username)) {
              await unblockUser(username);
            } else {
              await blockUser(username);
            }
          },
        },
      ];
      return actions;
    },
  },
  {
    "data-context": "role",
    actions: [
      {
        label: "View Role as JSON",
        icon: HiOutlineTag,
        fn: (el) => {
          const roleName = el?.dataset?.role;
          const role = tempState.conn?.roles()?.[roleName];
          openTreeDialog(
            "Role Information",
            <HiOutlineTag />,
            role ?? { name: roleName },
          );
        },
      },
    ],
  },
  {
    "data-context": "server_group",
    actions: [
    {
        label: "Mark group as read",
        icon: HiOutlineCheckCircle,
        fn: (el) => markGroupAsRead(el.dataset.groupId),
      },
      { label: "Move up",   icon: HiOutlineArrowUp,   fn: (el) => moveGroupBy(el.dataset.groupId, -1) },
      { label: "Move down", icon: HiOutlineArrowDown, fn: (el) => moveGroupBy(el.dataset.groupId, 1) },
      { special: "hr" },
      {
        label: "Rename group",
        icon: HiOutlineDocumentText,
        fn: (el) => {
          const name = window.ask("Group name:");
          if (name == null) return;
          setState("serverGroups", (groups) =>
            renameGroup(groups, el.dataset.groupId, name.trim() || "New Group"),
          );
          tempState.notify({
            text: "Group renamed."
          });
        },
      },
      {
        label: "Recolor",
        icon: HiOutlineSwatch,
        actions: getColorNames().map((name) => ({
          label: name,
          icon: () => (
            <span
              style={{
                display: "inline-block",
                width: "12px",
                height: "12px",
                "border-radius": "50%",
                background: getColorValue(name),
              }}
            />
          ),
          fn: (el) => {
            setState("serverGroups", (groups) =>
              setGroupColor(groups, el.dataset.groupId, name),
            );
          },
        })),
      },
      { special: "hr" },
      {
        label: "Ungroup",
        color: "#ff99a3",
        icon: HiOutlineXMark,
        fn: (el) => {
          setState("serverGroups", (groups) =>
            removeGroup(groups, el.dataset.groupId),
          );
        },
      },
    ],
  },
  {
    "data-context": "attachment",
    actions: [
      {
        label: "Open in new tab",
        icon: HiOutlineArrowTopRightOnSquare,
        fn: (el) => {
          window.open(el.src, "_blank");
        },
      },
      {
        label: "Reload attachment",
        icon: HiOutlineArrowPath,
        fn: (el) => {
          const baseUrl = el.src.split("?")[0];
          el.src = baseUrl + "?t=" + new Date().getTime();
        },
      },
      {
        label: "Save attachment",
        icon: HiOutlineArrowDownTray,
        fn: (el) => {
          const link = document.createElement("a");
          link.href = el.src;
          link.download = customName;

          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        },
      },
    ],
  },
  {
    "data-context": "message",
    actions: (el) => [
      ...getSelectionActions(),
      {
        label: "Edit",
        icon: HiOutlinePencil,
        fn: (el) => {
          const msg = getMessageById(el.dataset.id);
          setState("editing", {
            id: el.dataset.id,
            user: msg.user,
            content: msg.content,
          });
        },
      },
      {
        label: "Reply",
        icon: HiOutlineArrowUturnLeft,
        fn: (el) => {
          const msg = getMessageById(el.dataset.id);
          setReply(replyTargetFor(el), {
            id: el.dataset.id,
            user: msg.user,
            content: msg.content,
          });
        },
      },
      { special: "hr" },
      {
        label: "Message Actions",
        icon: HiOutlineChatBubbleLeftRight,
        actions: [
          {
            label: "Packet inspect",
            icon: HiOutlineCommandLine,
            fn: async (el) => {
              const msg = getMessageById(el.dataset.id);
              if (!msg) return;
              const detail = await messagePacketDetail(
                msg,
                state.current.server?.src,
                state.current.channel,
                state.current.thread?.id,
              );
              openTreeDialog("Message packet", <HiOutlineChatBubbleOvalLeft/>, detail, 2);
            },
          },
          {
            label: "Quote message",
            icon: HiOutlineChatBubbleBottomCenterText,
            fn: async (el) => {
              const msg = getMessageById(el.dataset.id);
              if (!msg) return;

              try {
                const member = tempState?.conn
                  ?.members?.()
                  ?.find((m) => m.username === msg.user);
                const pfp = avatarUrl(msg.user, {
                  pfp: member?.pfp,
                  serverSrc: state.current?.server?.src,
                });
                const canvas = await generateQuoteImage({
                  pfpUrl: `https://wsrv.nl/?url=${encodeURIComponent(pfp)}`,
                  content: msg.content,
                  author: msg.user,
                  watermarkText: "Indigo client",
                  watermarkIconUrl: "/icon_small.svg",
                });

                const blob = await canvasToBlob(canvas);
                const file = new File([blob], `quote-${msg.id}.png`, {
                  type: "image/png",
                });
                addAttachment(file);
              } catch (err) {
                console.error("Failed to generate quote image:", err);
              }
            },
          },
          { special: "hr" },
          {
            label: "Copy text",
            icon: HiOutlineDocumentText,
            fn: (el) => console.log("copy text", el),
          },
          {
            label: "Copy ID",
            icon: HiOutlineClipboard,
            fn: (el) => navigator.clipboard.writeText(el.dataset.id),
          },
          {
            label: "Copy Message Link",
            icon: HiOutlineLink,
            fn: (el) => {
              const serverSrc = state.current.server?.src;
              const channel = state.current.channel;
              const threadId = state.current.thread?.id;
              const messageId = el.dataset.id;

              if (!serverSrc || !channel || !messageId) return;

              const params = new URLSearchParams();
              params.set("s", serverSrc);
              params.set("c", channel);
              if (threadId) params.set("t", threadId);
              params.set("m", messageId);

              const url = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
              navigator.clipboard.writeText(url);
            },
          },
        ],
      },
      {
        label: () => `Translate to ${translateLanguageName(state.settings.translateLanguage)}`,
        icon: HiOutlineLanguage,
        fn: async (el) => {
          const target = state.settings.translateLanguage || "en";
          const messageEl = el.closest?.('[data-context="message"]') ?? el;
          const textElement = messageEl.querySelector(".text");
          const textContainer = messageEl.querySelector(".message_text");
          if (!textElement || !textContainer) return;

          const originalText =
            textElement.dataset.originalText ?? textElement.innerText;

          let translated;
          try {
            translated = await translateText(originalText, target);
          } catch (err) {
            console.error("Failed to translate message:", err);
            tempState.notify({
              icon: "error",
              text: `Couldn't translate: ${err?.message ?? err}`,
            });
            return;
          }

          textElement.dataset.originalText = originalText;
          textElement.innerText = translated;

          textContainer.querySelector(".translate_notice")?.remove();

          const notice = document.createElement("small");
          notice.className = "translate_notice";
          notice.innerText = `Translated to ${translateLanguageName(target)}`;
          notice.style.opacity = ".5";
          notice.style.cursor = "pointer";
          notice.style.flexBasis = "100%";

          notice.onclick = () => {
            textElement.innerText = originalText;
            delete textElement.dataset.originalText;
            notice.remove();
          };

          textContainer.appendChild(notice);
        },
      },
      { special: "hr" },
      {
        label: "Report",
        color: "#ff99a3",
        icon: HiOutlineFlag,
        fn: (el) => {
          tempState.conn.send({
            cmd: "report_new",
            target_type: "message",
            target_id: el.dataset.id,
            channel: state.current.channel,
            ...(state.current.thread && { thread_id: state.current.thread.id }),
            reason: window.ask("Reason for report: ", "material that breaks server rules"),
          });
        },
      },
      {
        label: "Delete message",
        color: "#ff99a3",
        icon: HiOutlineTrash,
        fn: async (el) => {
          const sure = await window.makesure({
            title: "Delete message",
            description: "This message will be deleted for everyone. This can't be undone.",
            confirm: "Delete",
          });
          if (!sure) return;

          tempState.conn.send({
            cmd: "message_delete",
            id: el.dataset.id,
            channel: state.current.channel,
            ...(state.current.thread && { thread_id: state.current.thread.id }),
          })
        },
      },
    ],
  },
]);
