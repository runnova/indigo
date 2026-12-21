import {
  layout,
  listGroups,
  openTab,
  openTabBeside,
  setActive,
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

// Opens the channel's text chat in a pane split beside the voice call. If the
// voice channel isn't open yet it is opened first.
export function openVoiceChat(d) {
  if (!d?.src || !d?.channel) return;

  let voice = findTab(d, null);
  if (!voice) {
    openTab(tabData(d));
    voice = findTab(d, null);
  } else {
    setActive(voice.group.id, voice.tab.id);
  }
  if (!voice) return;

  const chat = findTab(d, "chat");
  if (chat) {
    setActive(chat.group.id, chat.tab.id);
    return;
  }

  openTabBeside(tabData(d, "chat"), {
    groupId: voice.group.id,
    side: "right",
    ratio: 0.35,
  });
}
