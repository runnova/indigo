import { state } from "../../state.js";
import { collectServerEntries, fuzzyScore } from "./Spotlight";
import { dmsChannels, isGroupChannel } from "../../core/dmActions.js";
import {
  SETTINGS_SEARCH_PAGES,
  searchSettings,
} from "../serverSidebar/settings/settingsSearch.js";

const ACTIONS = [
  {
    id: "hotkeys",
    title: "List hotkeys",
    subtitle: "All keyboard shortcuts",
    keywords: ["hotkeys", "shortcuts", "keys", "keyboard"],
  },
  {
    id: "settings",
    title: "Open settings",
    subtitle: "Settings and preferences",
    keywords: ["settings", "preferences", "options", "config"],
  },
  {
    id: "search",
    title: "Search messages",
    subtitle: "Search messages in this server",
    keywords: ["search", "find", "messages"],
  },
  {
    id: "favorites",
    title: "Favorites",
    subtitle: "Open your favorites space",
    keywords: ["favorites", "favourites", "starred", "saved"],
  },
];

function bestScore(query, labels) {
  let best = -1;
  for (const label of labels) {
    if (!label) continue;
    const score = fuzzyScore(query, label);
    if (score !== -1 && (best === -1 || score < best)) best = score;
  }
  return best;
}

export function buildResults(query) {
    const entries = collectServerEntries();
    const actionResults = [];
    const settingResults = [];
    const dmResults = [];
    const peopleResults = [];
    const channelResults = [];
    const serverResults = [];
    const dmsSrc = state.settings.dmsServer;

    for (const action of ACTIONS) {
        const score = bestScore(query, [action.title, ...action.keywords]);
        if (score === -1) continue;
        actionResults.push({
            kind: "action",
            key: `action:${action.id}`,
            id: action.id,
            score,
            title: action.title,
            subtitle: action.subtitle,
        });
    }
    actionResults.sort((a, b) => a.score - b.score);

    for (const [id, name] of Object.entries(SETTINGS_SEARCH_PAGES)) {
        const score = bestScore(query, [name, id, `${name} settings`]);
        if (score === -1) continue;
        settingResults.push({
            kind: "setting",
            key: `setting-page:${id}`,
            page: id,
            score,
            title: name,
            subtitle: "Settings",
        });
    }

    if (query) {
        for (const item of searchSettings(query).slice(0, 12)) {
            const score = bestScore(query, [item.title]);
            settingResults.push({
                kind: "setting",
                key: `setting:${item.page}:${item.setting ?? item.action ?? item.title}`,
                page: item.page,
                score: score === -1 ? 60 : score,
                title: item.title,
                subtitle: SETTINGS_SEARCH_PAGES[item.page] ?? "Settings",
            });
        }
    }
    settingResults.sort((a, b) => a.score - b.score);

    for (const channel of dmsChannels()) {
        if (!channel || channel.name === "cmds") continue;
        const label = channel.display_name || channel.name;
        const score = bestScore(query, [label, channel.name]);
        if (score === -1) continue;
        dmResults.push({
            kind: "dm",
            key: `dm:${channel.name}`,
            score,
            server: { src: dmsSrc, name: "Direct Messages" },
            channel,
            isGroup: isGroupChannel(channel),
        });
    }
    dmResults.sort((a, b) => a.score - b.score);

    for (const entry of entries) {
        const serverLabel = entry?.name || entry?.src;
        const serverScore = serverLabel ? fuzzyScore(query, serverLabel) : -1;
        if (serverScore !== -1) {
            serverResults.push({
                kind: "server",
                key: `server:${entry.src}`,
                score: serverScore,
                server: entry
            });
        }

        // DM channels are listed as direct messages below.
        if (entry.src === dmsSrc) continue;

        const channels = entry.connection?.state?.channels ?? [];
        for (const channel of channels) {
            if (!channel) continue;
            if (channel.type === "separator" || channel.type === "link") continue;

            const displayLabel = channel.display_name;
            const nameLabel = channel.name;

            const displayScore = displayLabel ? fuzzyScore(query, displayLabel) : -1;
            const nameScore = nameLabel ? fuzzyScore(query, nameLabel) : -1;

            const candidates = [displayScore, nameScore].filter((s) => s !== -1);
            if (candidates.length === 0) continue;

            const score = Math.min(...candidates);
            const label = displayLabel || nameLabel;

            channelResults.push({
                kind: "channel",
                key: `channel:${entry.src}:${channel.name}`,
                score,
                server: entry,
                channel,
                label
            });
        }
    }

    if (query) {
        const seen = new Set();
        for (const entry of entries) {
            const members = entry.connection?.state?.members ?? [];
            const me = entry.connection?.state?.me?.username?.toLowerCase();

            for (const user of members) {
                const username = user?.username;
                if (!username) continue;
                const lower = username.toLowerCase();
                if (lower === me || seen.has(lower)) continue;

                const score = bestScore(query, [username, user.display_name]);
                if (score === -1) continue;

                seen.add(lower);
                peopleResults.push({
                    kind: "person",
                    key: `person:${lower}`,
                    score,
                    user,
                    server: { src: entry.src, name: entry.name },
                });
            }
        }
        peopleResults.sort((a, b) => a.score - b.score);
        if (peopleResults.length > 20) peopleResults.length = 20;
    }

    serverResults.sort((a, b) => a.score - b.score);
    channelResults.sort((a, b) => a.score - b.score);

    return {
        actionResults,
        settingResults,
        dmResults,
        peopleResults,
        channelResults,
        serverResults,
    };
}
