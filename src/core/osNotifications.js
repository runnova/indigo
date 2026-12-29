import { state, switchToChannel, isDmsServer } from "../state.js";
import { ownLiveStatus } from "./roturStatus.js";
import { isEncryptedServer, isSealedMessage } from "./e2ee.js";
import { isMessagePing } from "./messagePings.js";
import { getItem, setItem } from "./storage/kv.js";

export const SEALED_NOTICE = "🔒 Encrypted message";

const ICON = `${import.meta.env.BASE_URL}icon_small.png`;
const PROMPT_DISMISSED_KEY = "notificationsPromptDismissed";

export function notificationPermission() {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export async function requestNotificationPermission() {
  if (notificationPermission() === "unsupported") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch (err) {
    console.warn("[Notifications] Could not ask for permission:", err);
    return Notification.permission;
  }
}

export async function showSystemNotification(title, options = {}, onClick) {
  if (typeof window === "undefined") return;
  if (document.hasFocus()) return;
  if (!state.settings.osNotifications) return;
  if (notificationPermission() !== "granted") return;

  try {
    const registration = await navigator.serviceWorker?.getRegistration();

    if (registration?.active) {
      await registration.showNotification(title, options);
      return;
    }

    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      notification.close();
      onClick?.();
    };
  } catch (err) {
    console.warn("[Notifications] Could not show a notification:", err);
  }
}

export async function openNotificationRoute(route) {
  if (!route?.server) return;
  await switchToChannel(
    route.server,
    route.channel || null,
    route.thread || undefined,
  );
}

let promptOpen = false;

export async function promptForNotifications() {
  if (notificationPermission() !== "default") return;
  if (!state.settings.osNotifications) return;
  if (promptOpen) return;

  promptOpen = true;
  try {
    if (await getItem(PROMPT_DISMISSED_KEY)) return;

    const enable = await window.sure({
      title: "Enable notifications?",
      description:
        "Someone just reached out to you. Turn on desktop notifications so you don't miss mentions and direct messages.",
      confirm: "Enable notifications",
      cancel: "Not now",
    });

    if (enable) await requestNotificationPermission();
    else setItem(PROMPT_DISMISSED_KEY, "1");
  } finally {
    promptOpen = false;
  }
}

export function truncateForNotification(content, maxLength = 100) {
  if (typeof content !== "string") return "";
  const text = content.replace(/\s+/g, " ").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function notificationBody(message, src) {
  if (isEncryptedServer(src)) return SEALED_NOTICE;
  if (message._sealed || message._e2ee || isSealedMessage(message)) {
    return SEALED_NOTICE;
  }

  const body = truncateForNotification(message.content);
  if (body) return body;
  return message.attachments?.length ? "Sent an attachment" : "";
}

function notificationTitle(message, { src, channel, me, channels }) {
  const author = message.user ?? "Someone";
  const channelInfo = channels?.find((c) => c.name === channel);
  const dm = isDmsServer(src);
  const groupDm = dm && channelInfo?.type === "chat" && !!channelInfo.owner;
  const where = channelInfo?.display_name || channel;

  if (dm && !groupDm) return `${author} sent you a direct message`;

  const replyTo = message.reply_to?.user;
  if (
    replyTo &&
    me?.username &&
    message.ping !== false &&
    replyTo.toLowerCase() === me.username.toLowerCase()
  ) {
    return `${author} replied to your message in #${where}`;
  }

  return `${author} mentioned you in #${where}`;
}

export function notifyForMessage(message, { src, channel, me, roles, channels } = {}) {
  if (!message || message.ephemeral || !src || !channel) return;
  if (!state.settings.osNotifications) return;

  const author =
    typeof message.user === "string" ? message.user.toLowerCase() : null;
  if (author && me?.username && author === me.username.toLowerCase()) return;

  const channelInfo = channels?.find((c) => c.name === channel);
  const dm = isDmsServer(src);
  const groupDm = dm && channelInfo?.type === "chat" && !!channelInfo.owner;
  const direct = dm && !groupDm;
  const ping = isMessagePing(message, me, roles);

  if (!direct && !ping) return;
  if (ownLiveStatus().presence === "dnd") return;

  if (notificationPermission() === "default") {
    void promptForNotifications();
    return;
  }
  if (notificationPermission() !== "granted") return;

  const route = { server: src, channel };
  const options = {
    body: notificationBody(message, src),
    tag: `${src}:${channel}`,
    icon: ICON,
    data: { route },
  };

  const title = notificationTitle(message, { src, channel, me, channels });
  void showSystemNotification(title, options, () => openNotificationRoute(route));
}
