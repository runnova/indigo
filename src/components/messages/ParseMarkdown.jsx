import { For, createResource, createSignal, Show } from "solid-js";
import { afterPaint } from "../../core/afterPaint.js";
import { setPreview } from "../../App";
import { formatDate, formatDateTime, formatTime } from "../../core/formatTimestamp.js";
import { openPopout } from "../rightSidebar/memberList/popout.jsx";
import { twemojiUrl } from "./twemoji.js";
import { getEmbedProvider } from "./embeds/registry.jsx";
import { PollEmbed } from "./embeds/PollEmbed.jsx";
import hljs from "highlight.js";
import { OriginChatsEmbed } from "./embeds/OriginChatsEmbed.jsx";
import "./embeds/ServerInviteEmbed.jsx";

import osl from "../../lib/osl.js";
hljs.registerLanguage("osl", osl);
import koast from "highlightjs-koast";
hljs.registerLanguage("koast", koast);

import "highlight.js/styles/atom-one-dark.css";
import { state, tempState } from "../../App";
import { parseMarkdown as tokenizeMarkdown } from "./markdown_tokenizer.js";
import { switchToChannel, openMessageLink } from "../../state.js";
import {
  customEmojiUrl,
  customStickerUrl,
  customEmojiName,
  customStickerName,
} from "../../core/emojiUrls.js";
import { openEmojiContextMenu } from "../../core/emojiContextMenu.js";
import { HiOutlineHashtag } from "solid-icons/hi";
import { avatarUrl, looksLikeUserId } from "../../core/avatars.js";

const markdownCache = new Map();

function emojiOwnerLabel(host = "") {
  return host.startsWith("api.rotur") ? "User" : "Server";
}

// the emoji/sticker's own name when the server's list has it loaded
function emojiTooltip(host, id) {
  const title = customEmojiName(host, id) ?? `${emojiOwnerLabel(host)} Emoji`;
  return `${title}: Emoji from ${host}`;
}

function stickerTooltip(host, id) {
  const title = customStickerName(host, id) ?? `${emojiOwnerLabel(host)} Sticker`;
  return `${title}: Sticker from ${host}`;
}

function resolveUsername(id) {
  const needle = String(id ?? "").toLowerCase();
  const conn = tempState.conn;
  const me = conn?.me?.();
  if (me?.id === id || me?.username?.toLowerCase() === needle) return me.username;
  for (const list of [conn?.members?.(), conn?.membersOnline?.()]) {
    const found = (Array.isArray(list) ? list : []).find(
      (u) => u?.id === id || u?.username?.toLowerCase() === needle,
    );
    if (found?.username) return found.username;
  }
  return null;
}

function resolveMention(id) {
  const needle = String(id ?? "").toLowerCase();
  const members = tempState?.conn?.members?.() ?? [];
  const member = members.find(
    (m) => m.id === id || m.username?.toLowerCase() === needle,
  );

  if (!member) {
    const me = tempState?.conn?.me?.();
    if (me?.id === id || me?.username?.toLowerCase() === needle) {
      return {
        username: me.username,
        displayName: me.nickname || me.username || id,
      };
    }
    const resolved = resolveUsername(id);
    const raw = id == null ? null : String(id);
    return {
      username: resolved ?? (looksLikeUserId(raw) ? null : raw),
      displayName: resolved ?? raw,
    };
  }

  return {
    username: member.username,
    displayName: member.nickname || member.username || id,
  };
}

function resolveMentionAvatar(username) {
  const members = tempState?.conn?.members?.() ?? [];
  const pfp = members.find((m) => m.username === username)?.pfp;
  return avatarUrl(username, { pfp });
}

export function Embed(props) {
  const url = props.embed?.url;
  if (url?.startsWith("https://originchats.com/message/")) {
    return <OriginChatsEmbed url={url} />;
  }

  const embed = props.embed;
  if (embed?.poll) {
    return <PollEmbed poll={embed.poll} />;
  }
  if (embed.type == "image") return;

  const provider = getEmbedProvider(embed.url);
  if (provider) {
    const Custom = provider.Component;
    return <Custom url={embed.url} embed={embed} />;
  }

  const [isHorizontal, setIsHorizontal] = createSignal(false);
  const [ready, setReady] = createSignal(false);
  afterPaint(() => setReady(true));

  return (
    <a
      href={embed.url}
      target="_blank"
      rel="noopener noreferrer"
      class={`embed_card ${isHorizontal() ? "y" : "x"}`}
    >
      <div
        className="col fill"
        style={{ width: !isHorizontal() ? "0" : "100%" }}
      >
        {embed.url && (
          <div class="embed_url">
            {embed.url.replace(
              /^(?:https?:\/\/)?(?:www\.)?([^\/:?#]+).*$/i,
              "$1",
            )}
          </div>
        )}
        {embed.author && (
          <div class="embed_author">
            {embed.author.url ? (
              <a
                href={embed.author.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                {embed.author.name}
              </a>
            ) : (
              embed.author.name
            )}
          </div>
        )}

        {embed.title && <div class="embed_title">{embed.title}</div>}

        {embed.description && (
          <div class="embed_description">
            {renderTokens(tokenizeMarkdown(embed.description))}
          </div>
        )}

        {embed.timestamp && (
          <div class="embed_timestamp">
            {formatDateTime(embed.timestamp)}
          </div>
        )}
      </div>
      <div
        className={`col`}
        style={{
          width: isHorizontal() ? "100%" : "fit-content",
          height: isHorizontal() ? "fit-content" : "8em",
        }}
      >
        {embed.image && (
          <div class="embed_timestamp">
          <Show when={ready()}>
            <img
              class="embed_image"
              src={embed.image.url}
              alt=""
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                const img = e.currentTarget;
                setIsHorizontal(img.naturalWidth / img.naturalHeight >= 1.5);
              }}
            />
          </Show>
          </div>
        )}
      </div>
    </a>
  );
}

function EmbeddedLink(props) {
  const [ready, setReady] = createSignal(false);
  afterPaint(() => setReady(true));
  const [info] = createResource(
    () => props.url,
    async (url, { signal }) => {
      try {
        const res = await fetch(url, {
          method: "HEAD",
          signal,
        });

        if (!res.ok) return null;

        return {
          type: res.headers.get("content-type")?.split(";")[0].trim() || "",
        };
      } catch {
        return null;
      }
    },
  );

  return (
    <Show
      when={info()?.type}
      fallback={
        <a href={props.url} target="_blank" rel="noopener noreferrer">
          {props.url}
        </a>
      }
    >
      {(type) => {
        const mime = type();

        if (mime.startsWith("image/")) {
          return (
            <Show when={ready()}>
              <img
                src={props.url}
                data-context="attachment"
                alt=""
                class="embedded_image"
                loading="lazy"
                decoding="async"
                onClick={() => setPreview({ src: props.url, type: mime })}
              />
            </Show>
          );
        }

        if (mime.startsWith("video/")) {
          return (
            <video
              src={props.url}
              data-context="attachment"
              controls
              class="embedded_video"
              preload="metadata"
            />
          );
        }

        if (mime.startsWith("audio/")) {
          return <audio src={props.url} controls preload="metadata" />;
        }

        return (
          <a href={props.url} target="_blank" rel="noopener noreferrer">
            {props.url}
          </a>
        );
      }}
    </Show>
  );
}

let keyCounter = 0;

function getKey() {
  return `key_${keyCounter++}`;
}

const ANSI_COLORS = {
  30: "#4f545c",
  31: "#dc322f",
  32: "#859900",
  33: "#b58900",
  34: "#268bd2",
  35: "#d33682",
  36: "#2aa198",
  37: "#ffffff",
  90: "#6c71c4",
  91: "#cb4b16",
  92: "#586e75",
  93: "#657b83",
  94: "#839496",
  95: "#6c71c4",
  96: "#93a1a1",
  97: "#fdf6e3",
};

const ANSI_BG_COLORS = {
  40: "#002b36",
  41: "#dc322f",
  42: "#859900",
  43: "#b58900",
  44: "#268bd2",
  45: "#d33682",
  46: "#2aa198",
  47: "#eee8d5",
  100: "#073642",
  101: "#cb4b16",
  102: "#586e75",
  103: "#657b83",
  104: "#839496",
  105: "#6c71c4",
  106: "#93a1a1",
  107: "#fdf6e3",
};

const ANSI_REGEX = /(?:\x1b)?\[([0-9;]*)m/g;

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseAnsiToHtml(code) {
  let out = "";
  let lastIndex = 0;
  let fg = null;
  let bg = null;
  let bold = false;
  let dim = false;
  let italic = false;
  let underline = false;

  const styleStr = () => {
    const parts = [];
    if (fg) parts.push(`color:${fg}`);
    if (bg) parts.push(`background-color:${bg}`);
    if (bold) parts.push("font-weight:bold");
    if (dim) parts.push("opacity:0.6");
    if (italic) parts.push("font-style:italic");
    if (underline) parts.push("text-decoration:underline");
    return parts.join(";");
  };

  const pushText = (text) => {
    if (!text) return;
    const escaped = escapeHtml(text);
    const s = styleStr();
    out += s ? `<span style="${s}">${escaped}</span>` : escaped;
  };

  ANSI_REGEX.lastIndex = 0;
  let match;
  while ((match = ANSI_REGEX.exec(code)) !== null) {
    pushText(code.slice(lastIndex, match.index));
    lastIndex = ANSI_REGEX.lastIndex;

    const params = match[1] === "" ? [0] : match[1].split(";").map(Number);
    for (let i = 0; i < params.length; i++) {
      const p = params[i];
      if (p === 0) {
        fg = null;
        bg = null;
        bold = false;
        dim = false;
        italic = false;
        underline = false;
      } else if (p === 1) bold = true;
      else if (p === 2) dim = true;
      else if (p === 3) italic = true;
      else if (p === 4) underline = true;
      else if (p === 22) {
        bold = false;
        dim = false;
      } else if (p === 23) italic = false;
      else if (p === 24) underline = false;
      else if (p === 39) fg = null;
      else if (p === 49) bg = null;
      else if (ANSI_COLORS[p]) fg = ANSI_COLORS[p];
      else if (ANSI_BG_COLORS[p]) bg = ANSI_BG_COLORS[p];
      else if (p === 38 && params[i + 1] === 2 && i + 4 < params.length) {
        fg = `rgb(${params[i + 2]},${params[i + 3]},${params[i + 4]})`;
        i += 4;
      } else if (p === 48 && params[i + 1] === 2 && i + 4 < params.length) {
        bg = `rgb(${params[i + 2]},${params[i + 3]},${params[i + 4]})`;
        i += 4;
      }
    }
  }

  pushText(code.slice(lastIndex));
  return out;
}

function syntaxHighlight(code, language) {
  if (language === "ansi" || (!language && /(?:\x1b)?\[[0-9;]*m/.test(code))) {
    return parseAnsiToHtml(code);
  }

  if (!language) {
    return escapeHtml(code);
  }

  try {
    return hljs.highlight(code, { language }).value;
  } catch (e) {
    console.error("OSL highlighting error:", e);
    return escapeHtml(code);
  }
}

const languageAliases = {
  js: "javascript",
  ts: "typescript",
  jsx: "javascript",
  tsx: "typescript",

  rs: "rust",

  sh: "bash",
  bash: "bash",
  zsh: "bash",
  fish: "bash",

  py: "python",
  python: "python",

  yml: "yaml",
  yaml: "yaml",

  md: "markdown",
  markdown: "markdown",
  mdx: "markdown",

  json: "json",

  html: "xml",
  xml: "xml",
  css: "css",

  c: "c",
  h: "c",
  cpp: "cpp",
  cxx: "cpp",
  cc: "cpp",

  java: "java",
  kt: "kotlin",
  kotlin: "kotlin",

  cs: "csharp",
  csharp: "csharp",

  php: "php",
  rb: "ruby",
  ruby: "ruby",

  go: "go",
  golang: "go",

  swift: "swift",
  dart: "dart",

  sql: "sql",

  toml: "ini",
  ini: "ini",

  dockerfile: "dockerfile",

  wasm: "wasm",
  wat: "wasm",
  osl: "osl",
  "origin-script-language": "osl",
  koast: "koast",
  ks: "koast",
};

function CodeBlockDisplay(props) {
  const [copied, setCopied] = createSignal(false);

  const language = () => {
    const lang = (props.language || "text").toLowerCase();
    return languageAliases[lang] || lang;
  };

  const languageCode = () => {
    const lang = props.language;
    return lang
      .split(/[-_]/)
      .map((part) => part.slice(0, 2))
      .join("")
      .slice(0, 2)
      .toUpperCase();
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(props.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const highlightedCode = () => syntaxHighlight(props.code, language());

  return (
    <div class="code_block_container">
      <div class="code_block_header">
        <span class="code_block_language">
          <span class="code_block_language_code">{languageCode()}</span>
          <span>{language()}</span>
        </span>
        <button class="code_block_copy" onClick={handleCopy} title="Copy code">
          {copied() ? "Copied" : "Copy"}
        </button>
      </div>
      <pre class="code_block_content">
        <code class={`hljs lang-${language()}`} innerHTML={highlightedCode()} />
      </pre>
    </div>
  );
}

function renderToken(token, depth = 0) {
  if (!token) return null;

  const key = getKey();

  if (depth > 50) {
    console.warn("renderToken: max depth exceeded");
    return null;
  }

  switch (token.type) {
    case "text":
      return token.value;

    case "italic":
      return (
        <i key={key}>{token.children?.map((t) => renderToken(t, depth + 1))}</i>
      );

    case "bold":
      return (
        <strong key={key}>
          {token.children?.map((t) => renderToken(t, depth + 1))}
        </strong>
      );

    case "underlineItalic":
      return (
        <u key={key}>
          <i>{token.children?.map((t) => renderToken(t, depth + 1))}</i>
        </u>
      );

    case "strikethrough":
      return (
        <s key={key}>{token.children?.map((t) => renderToken(t, depth + 1))}</s>
      );

    case "codeInline":
      return <code key={key}>{token.code}</code>;

    case "codeBlock":
      return (
        <CodeBlockDisplay
          key={key}
          code={token.code}
          language={token.language}
        />
      );

    case "link":
      return (
        <a key={key} href={token.url} target="_blank" rel="noopener noreferrer">
          {token.label?.map((t) => renderToken(t, depth + 1))}
        </a>
      );

    case "url": {
      const url = token.url;
      const isEmbedless =
        url.startsWith("<") && url.endsWith(">") && url.length > 2;
      const cleanUrl = isEmbedless ? url.slice(1, -1) : url;

      if (isEmbedless) {
        return (
          <a
            key={key}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {cleanUrl}
          </a>
        );
      }
      const provider = getEmbedProvider(cleanUrl);
      if (provider) {
        const Custom = provider.Component;
        return <Custom key={key} url={cleanUrl} />;
      }
      return <EmbeddedLink key={key} url={cleanUrl} />;
    }

    case "emoji": {
      const src = customEmojiUrl(token.host, token.id);
      return (
        <img
          key={key}
          class="inline_emoji"
          src={src}
          alt=""
          data-tooltip={emojiTooltip(token.host, token.id)}
          data-tooltip-icon={src}
          on:contextmenu={(e) =>
            openEmojiContextMenu(e, {
              custom: true,
              host: token.host,
              id: token.id,
            })
          }
        />
      );
    }

    case "nativeEmoji": {
      if (!state.settings.twemoji) {
        return (
          <span
            key={key}
            on:contextmenu={(e) =>
              openEmojiContextMenu(e, { type: "native", char: token.char })
            }
          >
            {token.char}
          </span>
        );
      }
      return (
        <img
          key={key}
          class="inline_emoji twemoji"
          src={twemojiUrl(token.char)}
          alt={token.char}
          draggable={false}
          loading="lazy"
          onError={(e) => {
            e.currentTarget.replaceWith(document.createTextNode(token.char));
          }}
          on:contextmenu={(e) =>
            openEmojiContextMenu(e, { type: "native", char: token.char })
          }
          data-tooltip="System Emoji: This is a default emoji"
          data-tooltip-icon={twemojiUrl(token.char)}
        />
      );
    }

    case "newline":
      return <br key={key} />;

    case "blankLine":
      return (
        <>
          <br key={key} />
          <br />
        </>
      );

    case "sticker": {
      const src = customStickerUrl(token.host, token.id);
      return (
        <img
          key={key}
          class="inline_sticker"
          src={src}
          alt=""
          data-tooltip={stickerTooltip(token.host, token.id)}
          data-tooltip-icon={src}
        />
      );
    }

    case "timestamp": {
      const date = new Date(token.unix * 1000);

      switch (token.style) {
        case "R": {
          const diff = token.unix - Math.floor(Date.now() / 1000);
          const abs = Math.abs(diff);

          let value;
          if (abs < 60) value = `${abs} second${abs !== 1 ? "s" : ""}`;
          else if (abs < 3600) {
            const m = Math.floor(abs / 60);
            value = `${m} minute${m !== 1 ? "s" : ""}`;
          } else if (abs < 86400) {
            const h = Math.floor(abs / 3600);
            value = `${h} hour${h !== 1 ? "s" : ""}`;
          } else {
            const d = Math.floor(abs / 86400);
            value = `${d} day${d !== 1 ? "s" : ""}`;
          }

          return diff >= 0 ? `in ${value}` : `${value} ago`;
        }

        case "t":
          return formatTime(date, {
            hour: "numeric",
            minute: "2-digit",
          });

        case "T":
          return formatTime(date);

        case "d":
          return formatDate(date);

        case "D":
          return formatDate(date, {
            year: "numeric",
            month: "long",
            day: "numeric",
          });

        case "f":
          return formatDateTime(date, {
            dateStyle: "medium",
            timeStyle: "short",
          });

        case "F":
          return formatDateTime(date, {
            dateStyle: "full",
            timeStyle: "long",
          });

        default:
          return formatDateTime(date);
      }
    }

    case "mention": {
      const member = resolveMention(token.id);
      const me = tempState?.conn?.me?.();
      const isMe =
        me?.id === token.id ||
        me?.username?.toLowerCase() === String(token.id).toLowerCase();

      const name = member.displayName;
      const hasUsername = !!member.username;

      return (
        <a
          key={key}
          href=""
          class={`mention ${isMe ? "is-self" : ""}`}
          onClick={(e) => {
            e.preventDefault();
            if (hasUsername) openPopout(member.username, e.currentTarget);
          }}
        >
          @
          <Show when={hasUsername}>
            <img
              src={resolveMentionAvatar(member.username)}
              alt=""
              class="pfp"
              loading="lazy"
            />
          </Show>
          {name}
        </a>
      );
    }

    case "broadcastMention": {
      return (
        <span key={key} class="mention broadcast_mention">
          @{token.name}
        </span>
      );
    }

    case "roleMention": {
      const roles = tempState.conn?.roles?.() ?? {};
      const entry = Object.entries(roles).find(
        ([name, role]) => role.id === token.id || name === token.id,
      );

      if (entry) {
        const [name, role] = entry;
        return (
          <span
            key={key}
            class="mention role_mention"
            style={role.color ? { color: role.color } : undefined}
          >
            @{role.name || name}
          </span>
        );
      }
      return `@${token.id}`;
    }

    case "channelLink": {
      const channelDisplay = () => {
        const channels = tempState.conn?.channels?.() ?? [];
        const found = channels.find((c) => c.name === token.channel);
        return found?.display_name || token.channel;
      };

      return (
        <a
          key={key}
          href={token.url}
          class="mention channel_mention"
          onClick={(e) => {
            e.preventDefault();
            switchToChannel(token.server, token.channel);
          }}
        >
          <HiOutlineHashtag style={{ "margin-right": "2px" }} />
          {channelDisplay()}
        </a>
      );
    }

    case "messageLink": {
      const channelDisplay = () => {
        const channels = tempState.conn?.channels?.() ?? [];
        const found = channels.find((c) => c.name === token.channel);
        return found?.display_name || token.channel;
      };

      return (
        <a
          key={key}
          href={token.url}
          class="mention message_mention"
          onClick={(e) => {
            e.preventDefault();
            openMessageLink({
              host: token.server,
              channel: token.channel,
              threadId: token.threadId || undefined,
              id: token.messageId,
            });
          }}
        >
          <HiOutlineHashtag style={{ "margin-right": "2px" }} />
          {channelDisplay()} (message)
        </a>
      );
    }

    case "heading":
      switch (token.level) {
        case 1:
          return (
            <h1 key={key}>
              {token.children?.map((t) => renderToken(t, depth + 1))}
            </h1>
          );
        case 2:
          return (
            <h2 key={key}>
              {token.children?.map((t) => renderToken(t, depth + 1))}
            </h2>
          );
        case 3:
          return (
            <h3 key={key}>
              {token.children?.map((t) => renderToken(t, depth + 1))}
            </h3>
          );
        default:
          return null;
      }

    case "small":
      return (
        <div key={key}>
          <small style={{ opacity: ".7" }}>
            {token.children?.map((t) => renderToken(t, depth + 1))}
          </small>
        </div>
      );

    case "blockquote":
      return (
        <blockquote key={key}>
          {token.children?.map((line, i) => (
            <>
              {line.children?.map((t) => renderToken(t, depth + 1))}
              {i !== token.children.length - 1 && <br />}
            </>
          ))}
        </blockquote>
      );

    case "list":
      return (
        <ul key={key}>
          <For each={token.items}>
            {(item) => (
              <li>{item.children?.map((t) => renderToken(t, depth + 1))}</li>
            )}
          </For>
        </ul>
      );

    case "paragraph":
      return <>{token.children?.map((t) => renderToken(t, depth + 1))}</>;

    default:
      return null;
  }
}

function renderTokens(tokens) {
  keyCounter = 0;

  return tokens?.map((token) => {
    if (token.type === "blankLine") {
      return (
        <>
          <br />
          <br />
        </>
      );
    }

    return renderToken(token);
  });
}
const BIG_EMOJI_CUSTOM_REGEX =
  /^(?:<emoji:([a-zA-Z0-9.:-]+)\/([a-zA-Z0-9_.-]+)>|originChats:<emoji>:\/\/([a-zA-Z0-9.-]+)\/([a-zA-Z0-9_.-]+))$/;

function isBigEmojiMessage(input) {
  if (!input?.trim()) return false;

  const tokens = input.trim().split(/\s+/);

  if (tokens.length > 3) return false;

  const emojiRegex =
    /^(?:\p{RGI_Emoji}|\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)$/v;

  return tokens.every(
    (token) => BIG_EMOJI_CUSTOM_REGEX.test(token) || emojiRegex.test(token),
  );
}

export function parseMarkdown(input) {
  if (isBigEmojiMessage(input)) {
    return input
      .trim()
      .split(/\s+/)
      .map((token) => {
        const match = token.match(BIG_EMOJI_CUSTOM_REGEX);

        if (match) {
          const host = match[1] || match[3];
          const id = match[2] || match[4];
          const src = customEmojiUrl(host, id);

          return (
            <img
              key={getKey()}
              class="inline_emoji big_emoji"
              src={src}
              alt=""
              data-tooltip={emojiTooltip(host, id)}
              data-tooltip-icon={src}
              on:contextmenu={(e) =>
                openEmojiContextMenu(e, { custom: true, host, id })
              }
            />
          );
        }

        if (
          state.settings.twemoji &&
          /\p{Extended_Pictographic}/u.test(token)
        ) {
          return (
            <img
              key={getKey()}
              class="inline_emoji big_emoji twemoji"
              src={twemojiUrl(token)}
              alt={token}
              draggable={false}
              loading="lazy"
              on:contextmenu={(e) =>
                openEmojiContextMenu(e, { type: "native", char: token })
              }
              data-tooltip="System Emoji: This is a default emoji"
              data-tooltip-icon={twemojiUrl(token)}
            />
          );
        }

        return (
          <span
            key={getKey()}
            class="big_emoji"
            on:contextmenu={(e) =>
              openEmojiContextMenu(e, { type: "native", char: token })
            }
          >
            {token}
          </span>
        );
      });
  }

  return renderTokens(tokenizeMarkdown(input));
}
