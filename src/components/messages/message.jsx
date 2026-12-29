import { formatDateTime } from "../../core/formatTimestamp.js";
import {
  For,
  Show,
  createMemo,
  createSignal,
  createEffect,
  onMount,
  onCleanup,
} from "solid-js";
import { openFile } from "../../core/e2ee.js";
import { tempState, state, setState, setPreview } from "../../App.jsx";
import { openPopout } from "../rightSidebar/memberList/popout.jsx";
import { avatarUrl, isHomeserverAccount, overlayUrl } from "../../core/avatars.js";
import AvatarImage from "../AvatarImage.jsx";
import { parseMarkdown, Embed } from "./ParseMarkdown.jsx";
import { twemojiUrl } from "./twemoji.js";
import {
  HiOutlineArrowDownTray,
  HiOutlineArrowTopRightOnSquare,
  HiOutlineChevronDown,
  HiOutlineChevronUp,
  HiOutlineDocument,
  HiOutlineExclamationTriangle,
  HiOutlineFaceSmile,
  HiOutlinePencil,
  HiOutlineXMark,
  HiOutlineLockClosed,
} from "solid-icons/hi";
import { sendMessageEdit } from "../../core/useMessageSigning.js";
import { customEmojiUrl } from "../../core/emojiUrls.js";
import { isUserBlocked } from "../../core/blocked.js";
import { timeAgo } from "../Utility.jsx";
import { openVotersDialog } from "../utility/votersDialog/VotersDialog.jsx";
import "./embeds/BeamEmbed.jsx";
import { afterPaint } from "../../core/afterPaint.js";

const SIZE_UNITS = ["B", "KB", "MB", "GB"];
const EMPTY_IMAGE =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const SIGN_TIMEOUT_MS = 10000;

const memberIndexCache = new WeakMap();
const roleIconCache = new WeakMap();

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findMember = (username, conn) => {
  for (const source of [conn, tempState?.conn]) {
    const members = source?.members?.();
    if (!members?.length) continue;
    let index = memberIndexCache.get(members);
    if (!index) {
      index = new Map();
      for (const m of members) index.set(m.username, m);
      memberIndexCache.set(members, index);
    }
    const found = index.get(username);
    if (found) return found;
  }
  return null;
};

const computeRoleIcon = (member, roles) => {
  if (!member?.roles?.length || !roles) return null;
  for (const roleId of member.roles) {
    const role = roles[roleId];
    if (role?.icon) return { icon: role.icon, name: role.name };
  }
  return null;
};

const getRoleIcon = (member, roles) => {
  const cached = roleIconCache.get(member);
  if (cached && cached.roles === roles) return cached.value;
  const value = computeRoleIcon(member, roles);
  roleIconCache.set(member, { roles, value });
  return value;
};

const formatFileSize = (size) => {
  if (!size) return "0 B";
  const index = Math.min(
    Math.floor(Math.log(size) / Math.log(1024)),
    SIZE_UNITS.length - 1,
  );
  return `${(size / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${SIZE_UNITS[index]}`;
};

const downloadFile = (file) => {
  const link = document.createElement("a");
  link.href = file.url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};

const stop = (handler) => (e) => {
  e.preventDefault();
  e.stopPropagation();
  handler();
};

function previewFile(file, element, gallery = []) {
  const rect = element.getBoundingClientRect();

  if (!rect.width || !rect.height) return;

  const own = {
    url: file.url,
    mime_type: file.mime_type,
    name: file.name,
  };
  const items = gallery?.length ? gallery : [own];
  const index = Math.max(
    0,
    items.findIndex((item) => item.url === file.url),
  );

  setPreview({
    file,
    items,
    index,
    rect: {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    },
  });
}

function WebhookIcon() {
  return (
    <svg
      data-tooltip="Webhook"
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="lucide lucide-webhook"
    >
      <path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"></path>
      <path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1a4 4 0 1 1 6.89-4.06"></path>
      <path d="m12 6 3.13 5.73C15.66 12.7 16.9 13 18 13a4 4 0 0 1 0 8"></path>
    </svg>
  );
}

function AliasIcon(props) {
  return (
    <svg
      data-tooltip={`Alias: Posted by ${props.username}`}
      xmlns="http://www.w3.org/2000/svg"
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="lucide lucide-venetian-mask"
    >
      <path d="M18 11c-1.5 0-2.5.5-3 2"></path>
      <path d="M4 6a2 2 0 0 0-2 2v4a5 5 0 0 0 5 5 8 8 0 0 1 5 2 8 8 0 0 1 5-2 5 5 0 0 0 5-5V8a2 2 0 0 0-2-2h-3a8 8 0 0 0-5 2 8 8 0 0 0-5-2z"></path>
      <path d="M6 11c1.5 0 2.5.5 3 2"></path>
    </svg>
  );
}

function Attachment(props) {
  const file = props.file;
  const mime = file.mime_type;
  const open = (e) => previewFile(file, e.currentTarget, props.gallery);
  const [ready, setReady] = createSignal(false);
  onMount(() => {
    const cancel = afterPaint(() => setReady(true));
    onCleanup(cancel);
  });

  if (mime?.startsWith("image/")) {
    return (
      <img
        src={ready() ? file.url : EMPTY_IMAGE}
        alt={file.name}
        class="attachment_image"
        loading="lazy"
        decoding="async"
        data-context="attachment"
        onClick={open}
      />
    );
  }

  if (mime?.startsWith("video/")) {
    return (
      <video
        data-context="attachment"
        src={ready() ? file.url : undefined}
        class="attachment_video"
        preload="metadata"
        controls
        onClick={open}
      />
    );
  }

  if (mime?.startsWith("audio/")) {
    return (
      <audio
        data-context="attachment"
        src={ready() ? file.url : undefined}
        preload="none"
        controls
        class="attachment_audio"
      />
    );
  }

  return (
    <a target="_blank" rel="noopener noreferrer" class="attachment_file x">
      <HiOutlineDocument />

      <div class="y fill">
        <div class="file_name">{file.name}</div>
        <div class="file_type">{mime}</div>
      </div>

      <div class="file_size">{formatFileSize(file.size)}</div>

      <div class="x">
        <button
          type="button"
          title="Download"
          onClick={stop(() => downloadFile(file))}
        >
          <HiOutlineArrowDownTray />
        </button>

        <button
          type="button"
          title="Open in new tab"
          onClick={stop(() =>
            window.open(file.url, "_blank", "noopener,noreferrer"),
          )}
        >
          <HiOutlineArrowTopRightOnSquare />
        </button>
      </div>
    </a>
  );
}

function Reaction(props) {
  const customEmoji = props.emoji.match(/^<emoji:([^/]+)\/([^>]+)>$/);

  return (
    <div
      class={`reaction_single${props.reacted ? " reacted" : ""}`}
      data-tooltip={props.users.join(", \n")}
      data-tooltip-icon={props.emoji}
      onClick={props.onToggle}
      on:contextmenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        props.onVoters?.(props.emoji);
      }}
    >
      {customEmoji ? (
        <img
          class="inline_emoji"
          src={customEmojiUrl(customEmoji[1], customEmoji[2])}
          alt=""
          draggable={false}
          loading="lazy"
        />
      ) : state.settings.twemoji && PICTOGRAPHIC.test(props.emoji) ? (
        <img
          class="inline_emoji twemoji"
          src={twemojiUrl(props.emoji)}
          alt={props.emoji}
          draggable={false}
          loading="lazy"
        />
      ) : (
        <span>{props.emoji}</span>
      )}

      <span>{props.users.length}</span>
    </div>
  );
}

function EncryptedAttachment(props) {
  const entry = props.file._file;
  const [opened, setOpened] = createSignal();
  const [error, setError] = createSignal();
  const load = () =>
    openFile(entry).then(setOpened, (e) => setError(e.message));
  if (entry.type.startsWith("image/") && entry.size <= 8 * 1024 * 1024)
    onMount(load);
  onCleanup(() => opened() && URL.revokeObjectURL(opened().url));

  return (
    <Show
      when={opened()}
      fallback={
        <button
          type="button"
          class="attachment_file x"
          disabled={!!error()}
          onClick={load}
        >
          <HiOutlineLockClosed />
          <div class="y fill">
            <div class="file_name">{entry.name}</div>
            <div class="file_type">{error() ?? "Encrypted: click to open"}</div>
          </div>
          <div class="file_size">{formatFileSize(entry.size)}</div>
        </button>
      }
    >
      <Attachment
        file={{
          url: opened().url,
          name: entry.name,
          mime_type: opened().type,
          size: entry.size,
        }}
      />
    </Show>
  );
}

const MAX_VISIBLE_LINES = 40;

// Whether a message is long enough to collapse is measured from layout. Doing
// that per message forces a layout per message while a page renders, so every
// measurement is queued and they all run together in one frame.
const pendingLongChecks = new Map();
let longCheckRaf = 0;

// A message only reaches the collapsed height by having a lot of text or a lot
// of line breaks. Anything shorter is not worth a layout read.
const LONG_TEXT_CHARS = 400;
const LONG_TEXT_NEWLINES = 30;

function couldBeLong(text) {
  if (text.length > LONG_TEXT_CHARS) return true;
  let newlines = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10 && ++newlines > LONG_TEXT_NEWLINES) {
      return true;
    }
  }
  return false;
}

function flushLongChecks() {
  longCheckRaf = 0;
  const checks = [...pendingLongChecks.values()];
  pendingLongChecks.clear();

  const measured = [];
  for (const check of checks) {
    if (!check.el.isConnected) continue;
    const lineHeight = parseFloat(getComputedStyle(check.el).lineHeight);
    if (!lineHeight || Number.isNaN(lineHeight)) continue;
    measured.push([
      check,
      Math.round(check.el.scrollHeight / lineHeight) > MAX_VISIBLE_LINES,
    ]);
  }

  for (const [check, long] of measured) check.setIsLong(long);
}

function queueLongCheck(el, setIsLong) {
  pendingLongChecks.set(el, { el, setIsLong });
  if (!longCheckRaf) longCheckRaf = requestAnimationFrame(flushLongChecks);
}

export function Message(props) {
  const [signed, setSigned] = createSignal("pending");
  const [expanded, setExpanded] = createSignal(false);

  let signTimer;
  const signTimeout = new Promise((resolve) => {
    signTimer = setTimeout(() => resolve("unavailable"), SIGN_TIMEOUT_MS);
  });

  Promise.race([Promise.resolve(props.signed), signTimeout])
    .then(setSigned, () => setSigned("unavailable"))
    .finally(() => clearTimeout(signTimer));

  const replyUser = props.reply
    ? { ...props.reply, username: props.reply.user }
    : null;

  const member = !props.webhook ? findMember(props.username, props.conn) : null;
  const gradient = member?.gradient;

  const [editValue, setEditValue] = createSignal("");
  let editTextarea;

  const [revealed, setRevealed] = createSignal(false);

  const previewGallery = () =>
    (props.attachments ?? [])
      .filter(
        (file) =>
          !file?._file &&
          (file.mime_type?.startsWith("image/") ||
            file.mime_type?.startsWith("video/")),
      )
      .map((file) => ({
        url: file.url,
        mime_type: file.mime_type,
        name: file.name,
      }));
  const [showBlocked, setShowBlocked] = createSignal(false);
  const isBlocked = createMemo(
    () => !props.webhook && isUserBlocked(props.username),
  );
  const blockedMode = () => state.settings.blockedMessages || "collapsed";

  const originalContent = () => props.original?.content ?? null;
  const [showOriginal, setShowOriginal] = createSignal(false);

  // an edit by someone other than the author, unless the user asked to ignore it
  const thirdPartyEdit = createMemo(() => {
    const editor = props.edited_by;
    if (!props.edited || !editor || props.webhook) return null;
    if (editor.toLowerCase() === (props.username ?? "").toLowerCase()) return null;

    const ignored = String(state.settings.thirdPartyEditIgnore ?? "")
      .split(",")
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean);
    if (ignored.includes(editor.toLowerCase())) return { editor, mode: "ignore" };

    return { editor, mode: state.settings.thirdPartyEdits || "newest" };
  });

  // only an ignored edit we can actually undo can be ignored
  const ignoringEdit = () =>
    thirdPartyEdit()?.mode === "ignore" && originalContent() != null;
  const editingInLines = () =>
    thirdPartyEdit()?.mode === "lines" && originalContent() != null;

  const effectiveContent = () => {
    const original = originalContent();
    if (original == null) return props.content;
    if (ignoringEdit()) return original;
    if (editingInLines()) return props.content;
    return showOriginal() && thirdPartyEdit() ? original : props.content;
  };

  const shownContent = () =>
    props.e2ee?.state === "untrusted" && revealed()
      ? props.e2ee.reveal
      : effectiveContent();

  const e2eeTooltip = () =>
    props.e2ee.state === "ok"
      ? ["End-to-end encrypted", ...(props.e2ee.warnings ?? [])].join("\n")
      : props.e2ee.state === "untrusted"
        ? "Encrypted, but not validly signed"
        : "Couldn't decrypt";

  const e2eeColor = () =>
    props.e2ee.state === "ok" && !props.e2ee.warnings?.length
      ? "limegreen"
      : "yellow";

  let textRef;
  const [isLong, setIsLong] = createSignal(false);

  const renderText = (text) => {
    const value = text || "";
    return !state.settings.parseMarkdown ? value : parseMarkdown(value);
  };

  const rendered = createMemo(() => renderText(shownContent()));
  const renderedOriginal = createMemo(() => renderText(originalContent()));

  createEffect(() => {
    rendered();
    const el = textRef;
    if (!el) return;

    const text = shownContent();
    if (typeof text === "string" && !couldBeLong(text)) {
      pendingLongChecks.delete(el);
      setIsLong(false);
      return;
    }

    queueLongCheck(el, setIsLong);
  });

  const isMentioned = props.pings?.you || false

  const displayUsername = () =>
    props.alias?.name ||
    props.webhook?.name ||
    member?.nickname ||
    member?.display_name ||
    props.username;

  const displayAvatar = () =>
    props.alias?.avatar ||
    props.webhook?.avatar ||
    avatarUrl(props.username, {
      pfp: member?.pfp ?? props.avatar,
      serverSrc: props.serverSrc,
    });

  const overlaySrc = () => overlayUrl(props.username, member?.overlay);

  const usernameStyle = () => {
    if (props.webhook) return {};
    if (props.alias?.usercolor) return { color: props.alias.usercolor };
    if (Array.isArray(gradient)) {
      return {
        background: `linear-gradient(90deg, ${gradient.join(", ")})`,
        "-webkit-background-clip": "text",
        "-webkit-text-fill-color": "transparent",
        "background-clip": "text",
        color: "transparent",
      };
    }
    return { color: member?.color };
  };

  const autoResizeEdit = () => {
    if (!editTextarea) return;
    editTextarea.style.height = "auto";
    editTextarea.style.height = `${editTextarea.scrollHeight}px`;
    editTextarea.style.overflowY = "hidden";
  };

  createEffect(() => {
    if (!props.editing) return;
    if (props.e2ee && props.e2ee.state !== "ok") {
      setState("editing", null);
      tempState.notify?.({ icon: "error", text: "This message can't be edited while it's hidden" });
      return;
    }
    setEditValue(props.content);
    queueMicrotask(() => {
      if (!editTextarea) return;
      editTextarea.focus();
      editTextarea.setSelectionRange(
        editTextarea.value.length,
        editTextarea.value.length,
      );
      autoResizeEdit();
    });
  });

  const roleIcon = createMemo(() => {
    if (!member?.roles) return null;
    const roles = tempState?.conn?.roles?.();
    if (!roles) return null;
    return getRoleIcon(member, roles);
  });

  const submitEdit = async () => {
    if ((await sendMessageEdit(props.id, { content: editValue() }, props)) === false) return;
    setState("editing", null);
  };

  const meName = () =>
    (props.conn ?? tempState.conn)?.me?.()?.username ??
    tempState.conn?.me?.()?.username;

  const hasReacted = (users) => {
    const me = meName();
    return (
      Boolean(me) &&
      Array.isArray(users) &&
      users.some(
        (user) => (typeof user === "string" ? user : user?.username) === me,
      )
    );
  };

  const toggleReaction = (emoji) => () => {
    const connection = props.conn ?? tempState.conn;
    if (!connection) return;

    const channel = props.channel ?? state.current.channel;
    const threadId = props.threadId ?? state.current.thread?.id;
    const users = props.reactions?.[emoji] ?? [];
    const reacted = hasReacted(users);

    connection.send({
      cmd: reacted ? "reaction_delete" : "reaction_new",
      channel,
      ...(threadId ? { thread_id: threadId } : {}),
      id: props.id,
      emoji,
    });
  };

  const showVoters = (initialEmoji) => {
    openVotersDialog({
      header: "Reactions",
      headerIcon: <HiOutlineFaceSmile />,
      initialKey: initialEmoji,
      getItems: () =>
        Object.entries(props.reactions ?? {}).map(([emoji, users]) => ({
          key: emoji,
          emoji,
          count: Array.isArray(users) ? users.length : 0,
          voters: Array.isArray(users) ? users : [],
        })),
      emptyText: "No reactions yet",
    });
  };

  return (
    <Show when={!(isBlocked() && blockedMode() === "hide")}>
      <Show
        when={isBlocked() && blockedMode() === "collapsed" && !showBlocked()}
        fallback={
          <div
            class={`message_single y ${props.grouped ? "grouped" : ""} ${props.fake || props.ephemeral ? "is-fake" : ""} ${props.deleted ? "deleted" : ""} ${isMentioned ? "is-mention" : ""}`}
            onClick={props.onClick}
          >
            <Show when={props.reply || props.interaction}>
              <div class="reply_preview x">
                <Show
                  when={replyUser}
                  fallback={
                    <>
                      <div class="reply_author x">
                        <img
                          src={avatarUrl(props.interaction.username, {
                            pfp: findMember(props.interaction.username, props.conn)?.pfp,
                            serverSrc: props.serverSrc,
                          })}
                          alt=""
                          class="pfp"
                          loading="lazy"
                          decoding="async"
                        />
                        {props.interaction.username}
                      </div>

                      <div class="reply_text">
                        <code>/{props.interaction.command}</code>
                      </div>
                    </>
                  }
                >
                  <div
                    class="reply_author username x"
                    onClick={(e) => openPopout(replyUser, e.currentTarget)}
                  >
                    <img
                      src={avatarUrl(replyUser.user, {
                        pfp: findMember(replyUser.user, props.conn)?.pfp,
                        serverSrc: props.serverSrc,
                      })}
                      alt=""
                      class="pfp"
                      loading="lazy"
                      decoding="async"
                    />
                    {replyUser.user}
                  </div>

                  <div
                    class="reply_text"
                    onClick={() => {
                      const vml = tempState.virtMsgList;
                      if (vml?.jumpToMessage) {
                        vml.jumpToMessage(props.reply.id);
                      } else {
                        console.warn("virtMsgList not available for jumpToMessage");
                      }
                    }}
                  >
                    {props.reply.preview || props.reply.content || (
                      <HiOutlineDocument />
                    )}
                  </div>
                </Show>
              </div>
            </Show>

            <div class="actual_message x">
              <Show
                when={props.grouped}
                fallback={
                  <div
                    class="pfpWO"
                    onClick={(e) =>
                      props.webhook ? null : openPopout(props, e.currentTarget)
                    }
                  >
                    <AvatarImage
                      src={displayAvatar()}
                      class={`pfp ${!props.renderOverlay ? "overlayless" : ""}`}
                      row=".message_single"
                    />

                    <Show when={props.renderOverlay && !props.webhook && overlaySrc()}>
                      <AvatarImage
                        src={overlaySrc()}
                        class="overlay"
                        kind="overlay"
                        row=".message_single"
                      />
                    </Show>
                  </div>
                }
              >
                <div class="message_spacer">
                  <div
                    class="time"
                    data-tooltip={`${timeAgo(props.timeRaw)} • ${formatDateTime(props.timeRaw)}`}
                  >
                    {props.time}
                  </div>
                </div>
              </Show>

              <div class="message_content y flex">
                <Show when={!props.grouped}>
                  <div class="message_meta x">
                    <div
                      class={`username ${props.webhook ? "webhook" : ""}`}
                      data-context="member_profile"
                      data-user={props.username}
                      data-username={props.username}
                      style={usernameStyle()}
                      onClick={(e) =>
                        !props.webhook && openPopout(props, e.currentTarget)
                      }
                    >
                      {displayUsername()}{" "}
                      <Show when={roleIcon()}>
                        <img
                          class="inline_emoji"
                          src={roleIcon().icon}
                          data-tooltip={roleIcon().name + ": Role Icon"}
                          data-tooltip-icon={roleIcon().icon}
                        />
                      </Show>
                    </div>
                    <div
                      class="time"
                      data-tooltip={`${timeAgo(props.timeRaw)}: ${formatDateTime(props.timeRaw)}`}
                    >
                      {props.time}{" "}
                    </div>{" "}
                    <Show
                      when={
                        signed() &&
                        signed() !== "verified" &&
                        signed() !== "pending" &&
                        signed() !== "unavailable" &&
                        !props.webhook &&
                        // Only Rotur accounts sign, so there is nothing to
                        // warn about on a home-server account's message.
                        !member?.cracked &&
                        !isHomeserverAccount(props.username)
                      }
                    >
                      <HiOutlineExclamationTriangle
                        style={{ color: "yellow" }}
                        data-tooltip="Unsigned"
                      />
                    </Show>
                    <Show when={props.webhook}>
                      <WebhookIcon />
                    </Show>
                    <Show when={props.alias}>
                      <AliasIcon username={props.username} />
                    </Show>
                    <Show when={props.fake}>
                      <button class="fake-dismiss" onClick={props.onDismiss}>
                        Dismiss <HiOutlineXMark />
                      </button>
                    </Show>
                    <Show when={props.ephemeral}>
                      <button class="fake-dismiss" onClick={props.onDismiss}>
                        Dismiss <HiOutlineXMark />
                      </button>
                    </Show>
                  </div>
                </Show>

                <Show
                  when={props.editing}
                  fallback={
                    <div class={`message_text ${isLong() && !expanded() ? "collapsed" : ""}`}>
                      <Show
                        when={editingInLines()}
                        fallback={<div class="text" ref={textRef}>{rendered()}</div>}
                      >
                        <div class="third_party_lines">
                          <div class="text third_party_old">{renderedOriginal()}</div>
                          <div class="text" ref={textRef}>{rendered()}</div>
                        </div>
                      </Show>
                      <Show
                        when={props.e2ee?.state === "untrusted" && !revealed()}
                      >
                        <button
                          type="button"
                          class="fake-dismiss"
                          onClick={() => setRevealed(true)}
                        >
                          Show anyway
                        </button>
                      </Show>
                      <Show when={isLong()}>
                        <a
                          type="button"
                          class="expand-toggle"
                          onClick={() => setExpanded(!expanded())}
                        >
                          {expanded() ? (
                            <>
                              Show less <HiOutlineChevronUp class="toggle-icon" />
                            </>
                          ) : (
                            <>
                              Show more (30 lines) <HiOutlineChevronDown class="toggle-icon" />
                            </>
                          )}
                        </a>
                      </Show>
                      <Show when={props.edited && !ignoringEdit()}>
                        <HiOutlinePencil
                          data-tooltip={
                            thirdPartyEdit()
                              ? `Edited by ${thirdPartyEdit().editor}: ${timeAgo(props.edited_at)}`
                              : "Edited:" + timeAgo(props.edited_at)
                          }
                          class="edited_marker"
                        />
                      </Show>
                    </div>
                  }
                >
                  <textarea
                    class="message_edit_textarea"
                    value={editValue()}
                    onInput={(e) => {
                      setEditValue(e.currentTarget.value);
                      autoResizeEdit();
                    }}
                    ref={editTextarea}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setState("editing", null);
                      } else if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitEdit();
                      }
                    }}
                  />
                  <small class="edit_instruct">
                    ESC to { " "}
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        setState("editing", null);
                      }}
                    >
                      Cancel
                    </a>
                    , ENTER to {" "}
                    <a
                      href="#"
                      onClick={(e) => {
                        e.preventDefault();
                        submitEdit();
                      }}
                    >
                      Edit
                    </a>
                  </small>
                </Show>

                <Show when={ignoringEdit() ? null : thirdPartyEdit()}>
                  {(edit) => (
                    <div class="third_party_edit">
                      <span>Edited by {edit().editor}</span>
                      <Show
                        when={edit().mode !== "lines" && originalContent() != null}
                      >
                        <button
                          type="button"
                          class="third_party_edit_toggle"
                          onClick={() => setShowOriginal((value) => !value)}
                        >
                          {showOriginal() ? "Show latest" : "Show original"}
                        </button>
                      </Show>
                    </div>
                  )}
                </Show>

                <Show when={props.attachments?.length}>
                  <div class="attachments">
                    <For each={props.attachments} fallback={null}>
                      {(file) => (
                        <Show
                          when={file._file}
                          fallback={
                            <Attachment
                              file={file}
                              url={file.url}
                              id={file.id || file.url}
                              gallery={previewGallery()}
                            />
                          }
                        >
                          <EncryptedAttachment file={file} />
                        </Show>
                      )}
                    </For>
                  </div>
                </Show>

                <Show when={props.embeds?.length}>
                  <div class="message_embeds">
                    <For each={props.embeds}>
                      {(embed) => <Embed embed={embed} />}
                    </For>
                  </div>
                </Show>

                <Show
                  when={props.reactions && Object.keys(props.reactions).length}
                >
                  <div class="messageReactions">
                    <For each={Object.entries(props.reactions)}>
                      {([emoji, users]) => (
                        <Reaction
                          emoji={emoji}
                          users={users}
                          reacted={hasReacted(users)}
                          onToggle={toggleReaction(emoji)}
                          onVoters={showVoters}
                        />
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </div>
          </div>
        }
      >
        <div
          class="message_single y blocked_message_collapsed"
          onClick={() => setShowBlocked(true)}
          style={{
            cursor: "pointer",
            opacity: 0.65,
            padding: "4px 16px",
            "font-size": "0.85em",
          }}
        >
          Blocked message from {props.username}: Click to show
        </div>
      </Show>
    </Show>
  );
}
