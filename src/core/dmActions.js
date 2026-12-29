import { setState, state, switchToChannel, tempState } from "../state.js";
import { connections, sendDmsPacket } from "./server_connection.jsx";

const dmsServer = () => state.settings.dmsServer;
const dmsConnection = () => connections.get(dmsServer());

export function dmsChannels() {
  return dmsConnection()?.state.channels ?? [];
}

export function findDmChannel(username) {
  const name = username?.trim().toLowerCase();
  if (!name) return null;
  return dmsChannels().find(
    (ch) => ch.type === "chat" && ch.display_name?.toLowerCase() === name,
  );
}

export function isGroupChannel(channel) {
  return channel?.type === "chat" && !!channel.owner;
}

export function ownsGroup(channel) {
  const me = dmsConnection()?.state.me?.username;
  return (
    !!channel?.owner &&
    !!me &&
    channel.owner.toLowerCase() === me.toLowerCase()
  );
}

function notify(text) {
  tempState.notify?.({ text });
}

function fail(err) {
  tempState.notify?.({
    icon: "error",
    text: err?.message ?? String(err),
  });
}

function token(value, what) {
  const text = value?.trim() ?? "";
  if (!text) return null;
  if (/\s/.test(text)) {
    notify(`${what} can't contain spaces.`);
    return null;
  }
  return text;
}

async function textCommand(content) {
  const packet = await sendDmsPacket({
    cmd: "message_new",
    channel: "cmds",
    content,
  });
  if (packet.val) notify(packet.val);
  return packet;
}

function leaveIfCurrent(channel) {
  if (state.current.channel !== channel.name) return;
  setState("current", { channel: null, channel_type: "dms_home", thread: null });
  setState("serverChannels", dmsServer(), null);
}

export async function openDm(username) {
  const name = username?.trim();
  if (!name) return;

  const server = dmsServer();
  const existing = findDmChannel(name);

  if (existing) {
    setState("current", "channel_type", "");
    await switchToChannel(server, existing.name);
    return;
  }

  if (
    state.current.server?.src !== server ||
    tempState.conn?.status() !== "ready"
  ) {
    await switchToChannel(server, null);
  }

  try {
    await textCommand(`dm add ${name}`);
  } catch (err) {
    fail(err);
    return;
  }

  const channel = findDmChannel(name);
  if (channel) {
    setState("current", "channel_type", "");
    await switchToChannel(server, channel.name);
  }
}

export async function promptNewDm() {
  const username = await window.ask("Username:");
  if (!username) return;
  await openDm(username);
}

export async function createGroup(value) {
  const name = token(value, "Group names");
  if (!name) return;

  try {
    await textCommand(`group create ${name}`);
  } catch (err) {
    fail(err);
    return;
  }

  const channel = dmsChannels().find(
    (ch) => ch.type === "chat" && ch.display_name === name,
  );
  if (channel) {
    setState("current", "channel_type", "");
    await switchToChannel(dmsServer(), channel.name);
  }
}

export async function promptNewGroup() {
  const name = await window.ask("Group name (no spaces):");
  if (name == null) return;
  await createGroup(name);
}

export async function addGroupMember(channel, username) {
  const member = token(username, "Usernames");
  if (!member) return;

  try {
    await textCommand(`group add ${channel.display_name} ${member}`);
  } catch (err) {
    fail(err);
  }
}

export async function promptAddMember(channel) {
  const username = await window.ask("Username:");
  if (!username) return;
  await addGroupMember(channel, username);
}

export async function removeGroupMember(channel, username) {
  const confirmed = await window.makesure({
    title: `Remove ${username}?`,
    description: `Remove ${username} from ${channel.display_name}? You can add them back later.`,
    confirm: "Remove",
  });
  if (!confirmed) return;

  try {
    await sendDmsPacket({
      cmd: "channel_kick",
      channel: channel.name,
      user: username,
    });
    notify(`Removed ${username} from the group`);
  } catch (err) {
    fail(err);
  }
}

export async function promptRenameGroup(channel) {
  const name = await window.ask("Group name (no spaces):", channel.display_name);
  if (name == null) return;

  const next = token(name, "Group names");
  if (!next || next === channel.display_name) return;

  try {
    await sendDmsPacket({
      cmd: "channel_edit",
      channel: channel.name,
      updates: { name: next },
    });
    notify(`Renamed the group to ${next}`);
  } catch (err) {
    fail(err);
  }
}

export async function deleteGroup(channel) {
  const confirmed = await window.makesure({
    title: `Delete ${channel.display_name}?`,
    description: `Delete the group for everyone? Its messages cannot be recovered.`,
    confirm: "Delete group",
  });
  if (!confirmed) return;

  try {
    await sendDmsPacket({ cmd: "channel_delete", channel: channel.name });
  } catch (err) {
    fail(err);
    return;
  }

  leaveIfCurrent(channel);
  notify(`Deleted ${channel.display_name}`);
}

export async function leaveChannel(channel) {
  const group = isGroupChannel(channel);
  const name = channel.display_name || channel.name;
  const confirmed = await window.makesure({
    title: group ? `Leave ${name}?` : `Leave your DM with ${name}?`,
    description: group
      ? `Are you sure you want to leave ${name}?`
      : `You'll leave your conversation with ${name}.`,
    confirm: "Leave",
  });
  if (!confirmed) return;

  try {
    await sendDmsPacket({ cmd: "user_leave", channel: channel.name });
  } catch (err) {
    fail(err);
    return;
  }

  leaveIfCurrent(channel);
  notify(`Left ${name}`);
}
