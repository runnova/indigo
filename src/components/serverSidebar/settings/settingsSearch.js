import { TRANSLATE_LANGUAGES } from "../../../core/services/translate.js";
import { PING_SOUND_OPTIONS } from "../../../core/pingSound.js";

export const SETTINGS_SEARCH_PAGES = {
  general: "General",
  config: "Client",
  themes: "Appearance",
  drip: "Drip Settings",
  addons: "Addons",
  blocklists: "Blocklists",
  richpresence: "Rich Presence",
  you: "Account",
  about: "About",
};

const checkbox = (page, setting, title, desc, keywords = []) => ({
  page,
  setting,
  control: "checkbox",
  title,
  desc,
  keywords,
});

const input = (page, setting, title, desc, keywords = []) => ({
  page,
  setting,
  control: "input",
  title,
  desc,
  keywords,
});

const select = (page, setting, title, desc, options, keywords = []) => ({
  page,
  setting,
  control: "select",
  title,
  desc,
  options,
  keywords,
});

export const SETTINGS_SEARCH_ITEMS = [
  // General: Notifications
  select("general", "pingSound", "Ping sound", "Choose what plays when you're mentioned or pinged.", PING_SOUND_OPTIONS.map((option) => ({ value: option.value, label: option.label })), ["notification", "sound", "ping"]),
  checkbox("general", "osNotifications", "Desktop notifications", "Show desktop notifications for mentions and direct messages.", ["notification", "notifications", "os", "desktop", "push", "alerts"]),
  checkbox("general", "showUnreadAmounts", "Show unread counts in channel list", "Show the unread message count instead of a dot.", ["unread", "badge"]),

  // General: Chat
  checkbox("general", "sendTypingStatus", "Send typing", "Turn this off and nobody knows you are typing.", ["typing"]),

  // General: Cosmetics
  checkbox("general", "showSendButton", "Show a send button", "Shows a button you can click to send messages.", ["composer"]),
  checkbox("general", "twemoji", "Twemoji", "Use twemoji instead of system emojis.", ["emoji", "emojis"]),
  input("general", "quickReactions", "Quick reactions", "Emojis to show as quick reactions (comma-separated).", ["reactions", "emoji"]),
  checkbox("general", "parseMarkdown", "Parse markdown in messages", "Control all markdown rendering (emojis and inline attachments too).", ["markdown", "embeds", "formatting"]),
  checkbox("general", "parsemdinstatuses", "Parse markdown in status texts", "Let statuses use rich markdown (allows videos and images).", ["status", "markdown"]),
  checkbox("general", "messageLogger", "Message logger", "Display deleted messages in red instead of removing them.", ["deleted", "logs"]),
  select("general", "thirdPartyEdits", "Third-party edits", "How to show a message someone else edited.", [
    { value: "newest", label: "Only newest edit" },
    { value: "lines", label: "New line, old one dimmed" },
    { value: "ignore", label: "Ignore them" },
  ], ["edited", "edits"]),
  input("general", "thirdPartyEditIgnore", "Third-party edit ignore list", "Usernames whose edits are always ignored, comma separated.", ["edits", "ignore"]),
  select("general", "translateLanguage", "Translate language", "Language the message context menu translates into.", TRANSLATE_LANGUAGES.map((lang) => ({ value: lang.code, label: lang.name })), ["translation", "language"]),

  // General: Display
  { page: "general", action: "loader-image", title: "Startup loader image", desc: "Replace the logo shown while Indigo starts up. A transparent PNG or SVG works best.", keywords: ["splash", "loader", "startup", "logo", "image", "loading"] },
  select("general", "timestampFormat", "Timestamp clock", "How timestamps are formatted.", [
    { value: "12h", label: "12-hour" },
    { value: "24h", label: "24-hour" },
    { value: "utc", label: "UTC (12-hour)" },
    { value: "unix", label: "Unix timestamp" },
  ], ["time", "clock", "date"]),
  { ...select("general", "showNicknames", "Show Nicknames", "How nicknames are displayed.", [
    { value: "nickname", label: "Nickname" },
    { value: "nickname_username", label: "Nickname (Username)" },
    { value: "username", label: "Username" },
  ], ["names"]), disabled: true },
  checkbox("general", "displayChannelName", "Display channel name above display name", "Show the channel name above the display name.", ["channel", "name"]),
  checkbox("general", "ownerCrown", "Owner crown", "Show a crown on the server owner.", ["identity", "owner"]),

  // General: Animations
  checkbox("general", "smoothMessageActions", "Animate the message actions bar", "Smooth the action bar moving on message hover.", ["actions", "hover"]),
  checkbox("general", "reducedMotion", "Disable animations", "Turn off all transitions and animations.", ["motion", "animations"]),

  // Drip Settings
  checkbox("drip", "profileOverlays", "Profile Overlays", "Show avatar overlays everywhere avatars appear.", ["avatar", "cosmetics", "overlay"]),
  checkbox("drip", "nameplates", "Show nameplates", "Show nameplate cosmetics in the member list and profiles.", ["cosmetics", "nameplates", "members"]),
  checkbox("drip", "nameplateFade", "Fade nameplates", "Fade the nameplate into the row. Turn off to show the full image.", ["cosmetics", "nameplates", "mask", "gradient"]),
  checkbox("drip", "typingCosmetics", "Typing indicator cosmetics", "Use custom typing text cosmetics when someone is typing.", ["typing", "cosmetics"]),
  checkbox("drip", "profileNameplates", "Show nameplates in profiles", "Show a member's nameplate behind their profile header.", ["cosmetics", "nameplates", "profile", "popout"]),
  checkbox("drip", "profileBanners", "Show profile banners", "Show the banner image at the top of a member's profile.", ["cosmetics", "banner", "profile", "popout"]),
  checkbox("drip", "profileBackgrounds", "Show profile backgrounds", "Show the video background behind a member's profile.", ["cosmetics", "background", "profile", "popout"]),
  checkbox("drip", "customProfileThemes", "Strictly follow the user theme in popouts", "Use user theme from their Rotur profile.", ["profile", "theme", "popouts"]),
  select("drip", "animatedAvatars", "Animated avatars", "Play moving avatars always, once then while their row is hovered, or never.", [
    { value: "always", label: "Always" },
    { value: "hover", label: "When row is hovered" },
    { value: "off", label: "Off" },
  ], ["avatar", "avatars", "gif", "animations", "hover"]),
  select("drip", "animatedOverlays", "Animated overlays", "Play moving avatar overlays always, once then while their row is hovered, or never.", [
    { value: "always", label: "Always" },
    { value: "hover", label: "When row is hovered" },
    { value: "off", label: "Off" },
  ], ["overlay", "overlays", "avatar", "gif", "animations", "hover"]),
  select("drip", "animatedNameplates", "Animated nameplates", "Play moving nameplates always, once then while their row is hovered, or never.", [
    { value: "always", label: "Always" },
    { value: "hover", label: "When row is hovered" },
    { value: "off", label: "Off" },
  ], ["nameplate", "nameplates", "cosmetics", "gif", "animations", "hover"]),
  checkbox("drip", "shopEnabled", "Cosmetics shop", "Show the shop button in the DMs server so you can buy and equip Rotur cosmetics.", ["shop", "drip", "cosmetics", "buy", "equip"]),

  // Client
  input("config", "clientName", "Use client name / domain", "Client name shown to other users.", ["name", "domain", "client"]),
  select("config", "deviceType", "Use device type", "The device type shown for this client.", [
    { value: "mobile", label: "Mobile" },
    { value: "computer", label: "Computer" },
    { value: "web", label: "Web" },
  ], ["device", "platform"]),
  input("config", "dmsServer", "DMs server", "Server used for direct messages.", ["dms", "direct messages"]),
  select("config", "idleConnections", "Idle connections", "Which servers stay connected when not active. The DMs server always stays connected.", [
    { value: "keep", label: "Keep connected" },
    { value: "none", label: "No idle connections" },
    { value: "dms", label: "Keep DMs connected" },
  ], ["sleep", "connection", "idle"]),
  checkbox("config", "channelPreload", "Preload channels on hover", "Load messages when hovering channels before clicking.", ["performance", "hover", "preload"]),
  { ...select("config", "loadAttachments", "Load attachments", "How attachments are loaded.", [
    { value: "all", label: "Load everything" },
    { value: "ondemand", label: "Load on demand" },
    { value: "link", label: "Display as link" },
  ], ["images", "files", "media"]), disabled: true },

  // Client: Updates
  checkbox("config", "autoApplyUpdates", "Automatically apply pending updates on load", "Keep the client up to date.", ["updates"]),
  checkbox("config", "disableClientCache", "Download the client on every load", "Never serve a cached client, only useful for developers.", ["cache", "updates", "developer"]),

  // Client: Data
  { page: "config", title: "State backup", desc: "Export or restore all Indigo data as JSON.", keywords: ["export", "import", "backup", "restore", "state"] },
  { page: "config", action: "sync-servers", title: "Sync servers with Rotur", desc: "Keep your server list and folders in sync with originchats.com through your Rotur account.", keywords: ["rotur", "sync", "servers", "folders", "bucket", "originchats"] },

  // Appearance
  { page: "themes", title: "Themes", desc: "Apply themes and mix them together.", keywords: ["theme", "appearance", "style", "mods"] },
  { page: "themes", title: "Mods", desc: "Apply mods and themes from the theme library.", keywords: ["theme", "mods", "appearance"] },
  { page: "themes", title: "Remove All Themes", desc: "Disable all applied themes and mods.", keywords: ["reset", "themes", "mods"] },
  { page: "themes", title: "Quick CSS", desc: "Use CSS to restyle Indigo into looking however you want it to.", keywords: ["css", "style", "custom", "theme"] },
  { page: "themes", title: "Select element", desc: "Pick an element to generate a CSS selector.", keywords: ["css", "selector", "dom"] },
  { page: "themes", title: "Theme customizer", desc: "Customize theme colours and styles.", keywords: ["theme", "colors", "customizer"] },

  // Addons
  { page: "addons", title: "Load Addon", desc: "Load an addon from a URL.", keywords: ["addon", "plugin", "url"] },
  { page: "addons", title: "Available Addons", desc: "Browse addons available to load.", keywords: ["addon", "plugins", "install"] },
  { page: "addons", title: "Loaded Addons", desc: "Manage loaded addons, export or import addon settings.", keywords: ["addon", "plugins", "unload", "settings"] },

  // Blocklists
  select("blocklists", "blockedMessages", "Messages from blocked users", "How to show messages from blocked users.", [
    { value: "collapsed", label: "Show collapsed" },
    { value: "show", label: "Always Show" },
    { value: "hide", label: "Always Hide" },
  ], ["blocked"]),
  { page: "blocklists", title: "Blocked Users", desc: "Block, unblock and filter blocked users.", keywords: ["blocked", "users", "block"] },
  { page: "blocklists", title: "Public blocklists", desc: "Add blocklist URLs and sync blocked users.", keywords: ["block", "blocklist", "url", "sync"] },

  // Rich Presence
  checkbox("richpresence", "richPresence", "Share activity from this computer", "Needs arRPC installed. Data is sent to rotur.", ["rich presence", "arrpc", "activity"]),
  { page: "richpresence", title: "Connection status", desc: "arRPC, local network access and rotur status.", keywords: ["arrpc", "reconnect", "connection", "permission"] },
  { page: "richpresence", title: "Debug log", desc: "Rich presence debug log and clear log.", keywords: ["arrpc", "logs", "debug"] },

  // Account
  { page: "you", title: "Switch accounts", desc: "Switch between saved Rotur accounts.", keywords: ["account", "rotur", "login"] },
  { page: "you", title: "Add Account", desc: "Sign in with another Rotur account.", keywords: ["account", "rotur", "login"] },
  { page: "you", title: "Add by Token", desc: "Add an account using a Rotur token.", keywords: ["account", "token", "login"] },
  { page: "you", title: "Login by Code", desc: "Sign in to another Rotur account by entering a code at rotur.dev/link.", keywords: ["account", "rotur", "login", "code", "link", "device"] },
  { page: "you", title: "Edit Profile", desc: "Open your Rotur profile settings.", keywords: ["profile", "avatar", "account"] },
  { page: "you", title: "Log Out", desc: "Log out of the current account.", keywords: ["logout", "account"] },

  // About
  { page: "about", title: "Client updates", desc: "Check for client updates and apply them now.", keywords: ["update", "version", "upgrade"] },
  { page: "about", title: "Clear E2EE State", desc: "Clear stored end-to-end encryption state.", keywords: ["encryption", "e2ee", "clear"] },
  { page: "about", title: "Migrate Legacy Data", desc: "Move old localStorage data into IndexedDB.", keywords: ["migration", "localstorage", "indexeddb"] },
  { page: "about", title: "Redo Onboarding", desc: "Open the Indigo setup and import flow again.", keywords: ["setup", "onboarding", "import"] },
  { page: "about", title: "Tip Indigo", desc: "Support Indigo's developer.", keywords: ["donate", "support"] },
  { page: "about", title: "View Source", desc: "Open the Indigo GitHub repository.", keywords: ["github", "code", "source"] },
];

const searchableText = (item) => {
  const settingWords = item.setting
    ? item.setting.replace(/([a-z])([A-Z])/g, "$1 $2")
    : "";
  return [
    item.title,
    item.desc,
    SETTINGS_SEARCH_PAGES[item.page],
    settingWords,
    ...(item.keywords ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
};

export function searchSettings(query) {
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];

  return SETTINGS_SEARCH_ITEMS.filter((item) => {
    const text = searchableText(item);
    return terms.every((term) => text.includes(term));
  });
}
