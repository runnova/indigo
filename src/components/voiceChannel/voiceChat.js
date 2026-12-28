import {
  layout,
  listGroups,
  openTab,
  openTabBeside,
  setActive,
  setTabKind,
} from "../../layout/layoutStore.js";

const tabData = (d, kind = null) => ({
  src: d.src,
  serverName: d.serverName ?? d.src,
  icon: d.icon ?? null,
  channel: d.channel,
  title: d.title ?? d.channel,
  threadId: null,
  kind,
});

function findTab(d, kind) {
  for (const group of listGroups(layout.root)) {
    const tab = group.tabs.find(
      (t) =>
        t.src === d.src &&
        t.channel === d.channel &&
        (t.threadId ?? null) === null &&
        (t.kind ?? null) === kind,
    );
    if (tab) return { group, tab };
  }
  return null;
}

export const isVoiceChatOpen = (d) => !!findTab(d, "chat");

// Opens the voice view for a channel and docks its chat beside it.
// `voice: true` is for text channels (DMs): the open chat tab becomes the call
// view and the chat reopens on the right, the same way a voice channel does.
export function openVoiceChat(d, { voice = false } = {}) {
  if (!d?.src || !d?.channel) return;
  const voiceKind = voice ? "voice" : null;

  let vtab = findTab(d, voiceKind);
  if (!vtab && voice) {
    const text = findTab(d, null);
    if (text) {
      setTabKind(text.tab.id, "voice");
      vtab = findTab(d, "voice");
    }
  }
  if (!vtab) {
    openTab(tabData(d, voiceKind));
    vtab = findTab(d, voiceKind);
  } else {
    setActive(vtab.group.id, vtab.tab.id);
  }
  if (!vtab) return;

  const chat = findTab(d, "chat");
  if (chat) {
    setActive(chat.group.id, chat.tab.id);
    return;
  }

  openTabBeside(tabData(d, "chat"), {
    groupId: vtab.group.id,
    side: "right",
    ratio: 0.35,
  });
}
