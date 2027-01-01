import {
  Show,
  For,
  createSignal,
  createEffect,
  onMount,
  onCleanup,
  on,
} from "solid-js";
import { twemojiUrl } from "../messages/twemoji.js";
import { customEmojiUrl } from "../../core/emojiUrls.js";
import EmojiPicker from "./composer/EmojiPicker";
import {
  state,
  setState,
  tempState,
  emojiPicker,
  setEmojiPicker,
  setPreview,
} from "../../App";
import {
  setChannelDraft,
  getChannelDraft,
  replyKey,
  getReply,
  setReply,
} from "../../state.js";
import {
  HiOutlineXMark,
  HiOutlinePlus,
  HiOutlineArrowUpOnSquare,
  HiOutlineGift,
  HiOutlineFaceSmile,
  HiOutlinePencil,
  HiOutlinePaperAirplane,
  HiOutlineCheck,
} from "solid-icons/hi";
import Typing from "./composer/Typing";
import {
  attachments,
  clearAttachments,
  addAttachment,
  removeAttachment,
} from "./attachmentStore.js";
import {
  createSlashCommands,
  SlashSuggestions,
  SlashForm,
  SlashCloseButton,
  SlashSendButton,
} from "./composer/SlashComposer";

import Autocomplete from "./composer/Autocomplete";
import { createMentionAutocomplete } from "./mentionAutocomplete";
import { createChannelAutocomplete } from "./channelAutocomplete";
import { createEmojiAutocomplete } from "./emojiAutocomplete.js";
import { sendMessage, sendSlashCall } from "../../core/useMessageSigning";
import { slashRequest, clearSlashRequest } from "../../core/slashCommands.js";
import { getAddon } from "../../core/addons/AddonsSystem.jsx";
import { runAddonCommand } from "../../core/addons/AddonCommands.js";

import { enqueue, flushQueue } from "../../core/pendingQueue.js";

import GiftPopup from "./composer/GiftPopup";

const MAX_TEXTAREA_HEIGHT = 200;
const MIN_TEXTAREA_HEIGHT = 26;

export default function MessageComposer(props) {
  let textarea;
  let fileInput;
  let dropdownRef;
  let rootEl;
  let typingTimer;
  let lastTypingSent = 0;
  let waitingForUploads = false;
  const sendTypinghuh = state.settings.sendTypingStatus;

  const [giftOpen, setGiftOpen] = createSignal(false);
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [hasText, setHasText] = createSignal(false);

  onMount(() => {
    const onPointerDown = (e) => {
      if (dropdownRef && !dropdownRef.contains(e.target)) setMenuOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMenuOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    onCleanup(() => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    });
  });

  // the pane this composer belongs to, which may not be the focused one
  const conn = () => props.conn ?? tempState?.conn;
  const src = () => conn()?.src ?? state.current.server?.src;
  const target = () => `${src()}|${props.channel}|${props.thread?.id ?? ""}`;
  const replyTarget = () => replyKey(src(), props.channel, props.thread?.id);
  const replying = () => getReply(replyTarget());

  const ownAttachments = () =>
    attachments.filter((attachment) => attachment.target === target());

  const isPickerOwner = () =>
    emojiPicker.open && emojiPicker.owner === (props.groupId ?? null);

  const previewGallery = () =>
    ownAttachments()
      .filter((attachment) => attachment.preview)
      .map((attachment) => ({
        url: attachment.preview,
        mime_type: attachment.mime_type ?? "image/*",
        name: attachment.name,
      }));

  const openPreview = (attachment) => {
    const items = previewGallery();
    setPreview({
      src: attachment.preview,
      type: "image",
      items: items.length ? items : undefined,
      index: Math.max(
        0,
        items.findIndex((item) => item.url === attachment.preview),
      ),
    });
  };

  const {
    slashState,
    setSlashState,
    slashCommands,
    providerFilter,
    setProviderFilter,
    parseSlash,
    closeSlash,
    buildContent,
    sendSlash,
  } = createSlashCommands(conn);

  createEffect(
    on(slashRequest, (req) => {
      if (!req || !textarea) return;

      if (req.target && req.target !== rootEl) return;
      if (
        !req.target &&
        (req.src !== src() ||
          req.channel !== props.channel ||
          (req.threadId ?? "") !== (props.thread?.id ?? ""))
      )
        return;

      textarea.value = `/${req.command.name}`;

      const values = {};
      for (const option of req.command.options ?? []) {
        values[option.name] = req.values?.[option.name] ?? "";
      }

      setSlashState({
        active: true,
        command: req.command,
        values,
        suggestions: [],
        selected: 0,
      });

      autoResize();
      requestAnimationFrame(() => textarea?.focus());
      clearSlashRequest(req.id);
    }),
  );

  const runLocalSlashCommand = async (command, args) => {
    const addon = getAddon(command.addonId);
    const me = conn()?.me?.();

    const ctx = {
      command: command.name,
      args,
      src: src(),
      channel: props.channel,
      threadId: props.thread?.id ?? null,
      user: me?.username ?? null,
      users: conn()?.members?.() ?? [],
      online: conn()?.membersOnline?.() ?? [],
      notify: (payload) => tempState?.notify?.(payload),
      send: (content, options = {}) => {
        const messages = addon?.api?.messages;
        if (!messages) throw new Error("the addon is no longer loaded");
        return messages.sendMessage(content, {
          channel: props.channel,
          src: src(),
          ...(props.thread?.id ? { threadId: props.thread.id } : {}),
          ...options,
        });
      },
    };

    try {
      await runAddonCommand(command, args, ctx);
    } catch (error) {
      console.error(`[Addon] /${command.name} failed:`, error);
      tempState?.notify?.({
        icon: "error",
        text: `/${command.name}: ${error?.message ?? "command failed"}`,
      });
    }
  };

  const handleSlashSend = async () => {
    const result = sendSlash(null, textarea);
    if (result?.command && result?.args) {
      if (result.command.addon) {
        await runLocalSlashCommand(result.command, result.args);
      } else {
        await sendSlashCall(result.command, result.args, props.channel, src(), props.thread?.id ?? "");
      }
    }
    textarea?.focus();
  };

  const flush = () => flushQueue();

  createEffect(() => {
    conn()?.status?.();
    props.channel;
    flush();
  });

  const handleSend = async () => {
    if (!textarea || waitingForUploads) return;

    const isPending = (a) => !a.uploaded && !a.error;

    if (ownAttachments().some(isPending)) {
      const startedIn = target();
      const waitingOn = ownAttachments().filter(isPending).map((a) => a.id);

      waitingForUploads = true;
      while (ownAttachments().some(isPending)) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      waitingForUploads = false;

      // don't send into a channel the user has since moved to
      if (!textarea || target() !== startedIn) return;

      const failed = ownAttachments().find((a) => a.error && waitingOn.includes(a.id));
      if (failed) {
        tempState.notify?.({
          icon: "error",
          text: `${failed.name}: ${failed.error}. Send again to skip it.`,
        });
        return;
      }
    }

    const content = buildContent(textarea.value.trim());
    const files = ownAttachments()
      .filter((a) => a.uploaded)
      .map((a) => a.serverAttachment);

    if (!content && files.length === 0) return;

    const reply = replying();

    enqueue({
      serverSrc: src(),
      channel: props.channel,
      threadId: props.thread?.id ?? null,
      user: conn()?.me?.()?.username,
      content,
      attachments: files,
      replyTo: reply?.id ?? null,
    });
    flush();

    if (reply) setReply(replyTarget(), null);

    clearAttachments(target());
    textarea.value = "";
    setHasText(false);
    setChannelDraft(src(), props.channel, "");
    autoResize();
    textarea.focus();
  };

  let slashNav = {
    moveNext: () => {},
    movePrev: () => {},
    selectCurrent: () => {},
    hasSuggestions: () => false,
  };

  const mention = createMentionAutocomplete();
  const channelAc = createChannelAutocomplete();
  const emoji = createEmojiAutocomplete();

  function pickSuggestion(command) {
    textarea.value = `/${command.name}`;
    parseSlash(textarea.value);
    textarea.focus();
    autoResize();
  }

  function sendTyping() {
    if (!sendTypinghuh) return;
    const c = conn();
    if (!c) return;
    const duration = 6000;
    const now = Date.now();

    if (now - lastTypingSent < duration) return;

    lastTypingSent = now;

    c.send({
      cmd: "typing",
      channel: props.channel,
      duration,
      global: true,
      thread_id: null,
      user: c.me?.()?.username,
    });
  }

  function autoResize() {
    if (!textarea) return;

    setHasText(textarea.value.trim().length > 0);
    textarea.style.height = `${MIN_TEXTAREA_HEIGHT}px`;

    const newHeight = Math.min(
      Math.max(textarea.scrollHeight - 12, MIN_TEXTAREA_HEIGHT),
      MAX_TEXTAREA_HEIGHT,
    );

    textarea.style.height = `${newHeight}px`;
    textarea.style.overflowY =
      textarea.scrollHeight > MAX_TEXTAREA_HEIGHT ? "auto" : "hidden";
  }

  createEffect(
    on(
      () => replying()?.id,
      (id) => {
        if (!id || !textarea) return;

        requestAnimationFrame(() => {
          textarea.focus();

          const pos = textarea.value.length;
          textarea.setSelectionRange(pos, pos);
        });
      },
    ),
  );

  createEffect(
    on(
      () => [src(), props.channel],
      ([serverSrc, channel]) => {
        if (!textarea) return;
        const draft = getChannelDraft(serverSrc, channel);
        if (textarea.value !== draft) {
          textarea.value = draft;
          parseSlash(draft);
          autoResize();
        }
      },
    ),
  );

  onMount(() => {
    autoResize();
  });

  async function handleFiles(e) {
    for (const file of e.target.files) {
      await addAttachment(file, src(), props.channel, props.thread?.id);
    }

    e.target.value = "";
  }

  const insertEmoji = (emoji) => {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    textarea.value =
      textarea.value.slice(0, start) + emoji + textarea.value.slice(end);

    const pos = start + emoji?.length;

    textarea.focus();
    autoResize();

    requestAnimationFrame(() => {
      textarea.selectionStart = pos;
      textarea.selectionEnd = pos;
    });
  };

  return (
    <div
      class="text_box_wrapper y"
      ref={rootEl}
      data-server-src={src()}
      data-target={replyTarget()}
    >
      <Typing channel={props.channel} conn={props.conn}></Typing>
      <Show when={replying()}>
        {(reply) => (
          <div class="reply_bar x">
            <span>Replying to @{reply().user}</span>
            <button
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setReply(replyTarget(), null)}
            >
              <HiOutlineXMark />
            </button>
          </div>
        )}
      </Show>
      <Show when={ownAttachments().length > 0}>
        <div className="x attachment_queue">
          <For each={ownAttachments()}>
            {(attachment) => (
              <div class="attachment_single">
                <div class="attachment_header">
                  <div class="title">{attachment.name}</div>

                  <div class="x">
                    <button>
                      <HiOutlinePencil />
                    </button>

                    <button
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => removeAttachment(attachment.id)}
                    >
                      <HiOutlineXMark />
                    </button>
                  </div>
                </div>

                <Show when={attachment.preview}>
                  <div className="image_container">
                    <img
                      src={attachment.preview}
                      alt={attachment.name}
                      class="attachment_preview"
                      style={{ cursor: "pointer" }}
                      onClick={() => openPreview(attachment)}
                    />

                    <Show when={attachment.progress < 100}>
                      <span class="upload_progress_bar">
                        <Show when={attachment.progress === 100}>
                          <span class="upload_progress_bar uploaded">
                            Uploaded
                          </span>
                        </Show>
                        <div
                          className="progress"
                          style={{ width: `${attachment.progress}%` }}
                        />
                      </span>
                    </Show>

                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>

      <SlashSuggestions
        slashState={slashState}
        setSlashState={setSlashState}
        slashCommands={slashCommands}
        providerFilter={providerFilter}
        setProviderFilter={setProviderFilter}
        onPick={pickSuggestion}
        onNavRef={(nav) => {
          slashNav = nav;
        }}
      />
      <Autocomplete
        items={mention.mentionItems}
        activeIndex={mention.activeIndex}
        setActiveIndex={mention.setActiveIndex}
        onPick={(item) => mention.pickMention(item, textarea)}
        renderItem={(m) => <span>@{m.username}</span>}
      />

      <Autocomplete
        items={channelAc.channelItems}
        activeIndex={channelAc.activeIndex}
        setActiveIndex={channelAc.setActiveIndex}
        onPick={(item) => channelAc.pickChannel(item, textarea)}
        renderItem={(c) => (
          <span>
            #{c.type === "thread" ? `${c.channel.name}/${c.name}` : c.name}
          </span>
        )}
      />

      <Autocomplete
        items={emoji.emojiItems}
        activeIndex={emoji.activeIndex}
        setActiveIndex={emoji.setActiveIndex}
        onPick={(item) => emoji.pickEmoji(item, textarea)}
        renderItem={(e) =>
          e.custom ? (
            <span>
              <img
                src={customEmojiUrl(e.src, e.id)}
                alt={e.name}
                style={{
                  width: "1em",
                  height: "1em",
                  "vertical-align": "middle",
                }}
              />{" "}
              :{e.name}:
            </span>
          ) : (
            <span>
              {state.settings.twemoji ? (
                <img
                  class="twemoji"
                  src={twemojiUrl(e.emoji)}
                  alt={e.emoji}
                  style={{
                    width: "1em",
                    height: "1em",
                    "vertical-align": "middle",
                  }}
                />
              ) : (
                e.emoji
              )}{" "}
              :{e.annotation}:
            </span>
          )
        }
      />

      <Show when={giftOpen()}>
        <GiftPopup
          onClose={() => setGiftOpen(false)}
          onCreated={(url) => {
            const text = textarea.value;

            textarea.value = text.length > 0 ? `${text} ${url}` : url;

            textarea.focus();
            autoResize();

            const pos = textarea.value.length;
            textarea.setSelectionRange(pos, pos);
          }}
        />
      </Show>
      <div class="text_box x" style={{ "align-items": "flex-start" }}>
        <div
          className="dropdown_container"
          classList={{ open: menuOpen() }}
          ref={dropdownRef}
        >
          <div className="action_buttons">
            <button
              className="icon_button"
              aria-expanded={menuOpen()}
              aria-haspopup="menu"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <HiOutlinePlus></HiOutlinePlus>
            </button>
          </div>
          <div className="dropdown_content" role="menu">
            <button
              class="icon_button text"
              role="menuitem"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setMenuOpen(false);
                fileInput.click();
              }}
            >
              <HiOutlineArrowUpOnSquare />
              <span>Upload file</span>
            </button>
            <button
              class="icon_button text"
              role="menuitem"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setMenuOpen(false);
                setGiftOpen(true);
              }}
            >
              <HiOutlineGift />
              <span>Send gift</span>
            </button>
          </div>
        </div>

        <SlashForm
          slashState={slashState}
          setSlashState={setSlashState}
          onClose={() => closeSlash(textarea)}
          onSend={handleSlashSend}
        />

        <Show when={!slashState.command}>
          <textarea
            ref={textarea}
            rows={1}
            placeholder={`Message #${props.channel}`}
            class="fill message_composer_input"
            style={{
              resize: "none",
              "min-height": `${MIN_TEXTAREA_HEIGHT}px`,
              "max-height": `${MAX_TEXTAREA_HEIGHT}px`,
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.currentTarget.classList.add("drag-over");
            }}
            onDragLeave={(e) => {
              e.currentTarget.classList.remove("drag-over");
            }}
            onDrop={async (e) => {
              e.preventDefault();
              e.currentTarget.classList.remove("drag-over");

              const items = [...(e.dataTransfer?.items || [])];

              for (const item of items) {
                if (item.kind === "file" && item.type.startsWith("image/")) {
                  const file = item.getAsFile();
                  if (file) {
                    await addAttachment(file, src(), props.channel, props.thread?.id);
                  }
                }
              }

              requestAnimationFrame(autoResize);
            }}
            onPaste={async (e) => {
              const items = [...(e.clipboardData?.items || [])];

              for (const item of items) {
                if (item.kind === "file" && item.type.startsWith("image/")) {
                  const file = item.getAsFile();
                  if (file) {
                    await addAttachment(file, src(), props.channel, props.thread?.id);
                  }
                }
              }

              requestAnimationFrame(autoResize);
            }}
            onInput={(e) => {
              setHasText(e.currentTarget.value.trim().length > 0);
              setChannelDraft(src(), props.channel, e.target.value);
              parseSlash(e.target.value);

              if (!slashState.active) {
                mention.parseMention(e.target.value, e.target.selectionStart);
                channelAc.parseChannel(e.target.value, e.target.selectionStart);
                emoji.parseEmoji(e.target.value, e.target.selectionStart);
              } else {
                mention.closeMention();
                channelAc.closeChannel();
                emoji.closeEmoji();
              }

              autoResize();
              sendTyping();

              clearTimeout(typingTimer);
              typingTimer = setTimeout(() => {
                lastTypingSent = 0;
              }, 6000);
            }}
            onKeyDown={(e) => {
              if (
                slashState.active &&
                !slashState.command &&
                slashNav.hasSuggestions()
              ) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  slashNav.moveNext();
                  return;
                }

                if (
                  e.key === "ArrowUp" &&
                  textarea.value.trim() === "" &&
                  !mention.hasSuggestions() &&
                  !channelAc.hasSuggestions()
                ) {
                  e.preventDefault();

                  const messages = tempState.virtMsgList?.messages?.() ?? [];
                  const currentUsername = tempState?.conn?.me?.()?.username;

                  const lastOwnMessage = messages
                    .slice()
                    .reverse()
                    .find(
                      (m) =>
                        m.user === currentUsername &&
                        !m.deleted &&
                        !m.ephemeral,
                    );

                  if (lastOwnMessage && !state.editing?.id) {
                    setState("editing", {
                      id: lastOwnMessage.id,
                      user: lastOwnMessage.user,
                      content: lastOwnMessage.content,
                    });

                    tempState.virtMsgList?.scrollToMessage?.(lastOwnMessage.id);
                  }

                  return;
                }

                if (e.key === "Tab") {
                  e.preventDefault();
                  if (e.shiftKey) {
                    slashNav.movePrev();
                  } else {
                    slashNav.moveNext();
                  }
                  return;
                }

                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  slashNav.selectCurrent();
                  return;
                }
              }

              if (mention.hasSuggestions()) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  mention.moveNext();
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  mention.movePrev();
                  return;
                }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                  e.preventDefault();
                  const item = mention.mentionItems()[mention.activeIndex()];
                  if (item) mention.pickMention(item, textarea);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  mention.closeMention();
                  return;
                }
              }

              if (emoji.hasSuggestions()) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  emoji.moveNext();
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  emoji.movePrev();
                  return;
                }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                  e.preventDefault();
                  const item = emoji.emojiItems()[emoji.activeIndex()];
                  if (item) emoji.pickEmoji(item, textarea);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  emoji.closeEmoji();
                  return;
                }
              }

              if (channelAc.hasSuggestions()) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  channelAc.moveNext();
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  channelAc.movePrev();
                  return;
                }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                  e.preventDefault();
                  const item =
                    channelAc.channelItems()[channelAc.activeIndex()];
                  if (item) channelAc.pickChannel(item, textarea);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  channelAc.closeChannel();
                  return;
                }
              }

              if (replying()) {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setReply(replyTarget(), null);
                  return;
                }
              }

              if (
                e.key === "ArrowUp" &&
                textarea.value.trim() === "" &&
                !mention.hasSuggestions() &&
                !channelAc.hasSuggestions()
              ) {
                e.preventDefault();

                const messages = tempState.virtMsgList?.messages?.() ?? [];
                const currentUsername = tempState?.conn?.me()?.username;

                const lastOwnMessage = messages.findLast(
                  (m) => m.user === currentUsername,
                );

                if (lastOwnMessage && !state.editing?.id) {
                  setState("editing", {
                    id: lastOwnMessage.id,
                    user: lastOwnMessage.user,
                    content: lastOwnMessage.content,
                  });
                  tempState.virtMsgList?.scrollToMessage?.(lastOwnMessage.id);
                }
                return;
              }

              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
          />
        </Show>
        <div class="action_buttons x">
          <SlashCloseButton
            slashState={slashState}
            onClose={() => closeSlash(textarea)}
          />
          <SlashSendButton slashState={slashState} onSend={handleSlashSend} />

          <div class="emoji_button_wrapper">
            <button
              class="icon_button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isPickerOwner()) setEmojiPicker({ open: false, owner: null });
                else setEmojiPicker({ open: true, owner: props.groupId ?? null });
              }}
            >
              <HiOutlineFaceSmile />
            </button>

            <Show when={isPickerOwner()}>
              <div class="emoji_popup">
                <EmojiPicker
                  src={src()}
                  onSelect={(emoji) => {
                    if (emojiPicker.onSelect) {
                      emojiPicker.onSelect(emoji);
                    } else {
                      insertEmoji(emoji);
                    }

                    setEmojiPicker({
                      open: false,
                      owner: null,
                      onSelect: null,
                    });
                  }}
                />
              </div>
            </Show>
          </div>
          <Show when={!slashState.command && state.settings.showSendButton}>
            <button
              class="icon_button send_message_button"
              onPointerDown={(e) => e.preventDefault()}
              onClick={handleSend}
              disabled={!hasText() && ownAttachments().length === 0}
              style={{ opacity: hasText() || ownAttachments().length > 0 ? 1 : 0.5 }}
            >
              <HiOutlinePaperAirplane />
            </button>
          </Show>
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={handleFiles}
      />
    </div>
  );
}
