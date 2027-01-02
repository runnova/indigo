import { Dynamic } from "solid-js/web";
import {
  HiOutlineAdjustmentsHorizontal,
  HiOutlineArrowDownTray,
  HiOutlineArrowPath,
  HiOutlineBellAlert,
  HiOutlineBolt,
  HiOutlineChatBubbleBottomCenterText,
  HiOutlineCircleStack,
  HiOutlineClock,
  HiOutlineCog6Tooth,
  HiOutlineComputerDesktop,
  HiOutlineCursorArrowRays,
  HiOutlineDevicePhoneMobile,
  HiOutlineDocumentMagnifyingGlass,
  HiOutlineDocumentText,
  HiOutlineEnvelope,
  HiOutlineEye,
  HiOutlineFire,
  HiOutlineFunnel,
  HiOutlineFaceSmile,
  HiOutlineHandThumbUp,
  HiOutlineIdentification,
  HiOutlineInformationCircle,
  HiOutlineLanguage,
  HiOutlineLink,
  HiOutlineMagnifyingGlass,
  HiOutlineMoon,
  HiOutlineNoSymbol,
  HiOutlinePaintBrush,
  HiOutlinePaperAirplane,
  HiOutlinePaperClip,
  HiOutlinePencilSquare,
  HiOutlinePhoto,
  HiOutlinePlayCircle,
  HiOutlinePuzzlePiece,
  HiOutlineQueueList,
  HiOutlineRectangleStack,
  HiOutlineShieldExclamation,
  HiOutlineShoppingBag,
  HiOutlineSignal,
  HiOutlineSpeakerWave,
  HiOutlineStar,
  HiOutlineSwatch,
  HiOutlineTag,
  HiOutlineUser,
  HiOutlineUserCircle,
  HiOutlineUserMinus,
  HiOutlineVideoCameraSlash,
} from "solid-icons/hi";

// Google's material "keyboard send" icon, heroicons has no equivalent
export function KeyboardSendIcon(props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path d="M4,17V7V17Zm0,2q-0.82,0-1.41-0.59T2,17V7Q2,6.18 2.59,5.59T4,5H20q0.83,0 1.41,0.59Q22,6.18 22,7v5q0,0.5-0.31,0.75T21,13t-0.69-0.25T20,12V7H4V17h7q0.43,0 0.71,0.29T12,18t-0.29,0.71T11,19H4Zm5-3h3q0.43,0 0.71-0.29T13,15t-0.29-0.71T12,14H9q-0.42,0-0.71,0.29T8,15t0.29,0.71Q8.58,16 9,16Zm9.18,3H15q-0.42,0-0.71-0.29Q14,18.43 14,18t0.29-0.71T15,17h3.18l-0.9-0.9Q17,15.83 17,15.41t0.3-0.71q0.27-0.28 0.7-0.28t0.7,0.28l2.6,2.6q0.3,0.3 0.3,0.7t-0.3,0.7l-2.6,2.6q-0.27,0.27-0.69,0.29T17.3,21.3q-0.27-0.28-0.27-0.7t0.27-0.7L18.18,19ZM6.71,9.71Q7,9.42 7,9Q7,8.57 6.71,8.29T6,8Q5.58,8 5.29,8.29T5,9Q5,9.42 5.29,9.71T6,10T6.71,9.71Zm3,0Q10,9.42 10,9q0-0.43-0.29-0.71T9,8Q8.58,8 8.29,8.29T8,9Q8,9.42 8.29,9.71Q8.58,10 9,10q0.43,0 0.71-0.29Zm3,0Q13,9.42 13,9q0-0.43-0.29-0.71T12,8T11.29,8.29T11,9q0,0.42 0.29,0.71T12,10t0.71-0.29Zm3,0Q16,9.42 16,9q0-0.43-0.29-0.71T15,8T14.29,8.29T14,9q0,0.42 0.29,0.71T15,10t0.71-0.29Zm3,0Q19,9.42 19,9q0-0.43-0.29-0.71T18,8T17.29,8.29T17,9q0,0.42 0.29,0.71T18,10t0.71-0.29Zm-12,3Q7,12.43 7,12T6.71,11.29T6,11q-0.42,0-0.71,0.29T5,12t0.29,0.71T6,13t0.71-0.29Zm3,0Q10,12.43 10,12T9.71,11.29T9,11q-0.42,0-0.71,0.29T8,12t0.29,0.71Q8.58,13 9,13q0.43,0 0.71-0.29Zm3,0Q13,12.43 13,12t-0.29-0.71T12,11t-0.71,0.29T11,12t0.29,0.71T12,13t0.71-0.29ZM15,13q0.43,0 0.71-0.29Q16,12.43 16,12t-0.29-0.71T15,11t-0.71,0.29T14,12t0.29,0.71T15,13Zm2-1q0,0.42 0.29,0.71T18,13t0.71-0.29Q19,12.43 19,12q0,0.05 0,0.04q0-0.01 0-0.04q0-0.43-0.29-0.71T18,11t-0.71,0.29T17,12Z" />
    </svg>
  );
}

// icon + colour for the settings nav tabs
export const SETTING_PAGE_ICONS = {
  general: { icon: HiOutlineCog6Tooth, color: "#60a5fa" },
  config: { icon: HiOutlineAdjustmentsHorizontal, color: "#f59e0b" },
  themes: { icon: HiOutlinePaintBrush, color: "#f472b6" },
  drip: { icon: HiOutlineFire, color: "#f97316" },
  addons: { icon: HiOutlinePuzzlePiece, color: "#fb923c" },
  blocklists: { icon: HiOutlineShieldExclamation, color: "#f87171" },
  richpresence: { icon: HiOutlineSignal, color: "#c084fc" },
  you: { icon: HiOutlineUser, color: "#2dd4bf" },
  about: { icon: HiOutlineInformationCircle, color: "#38bdf8" },
  search: { icon: HiOutlineMagnifyingGlass, color: "#94a3b8" },
};

const SYNC_ICON = { icon: HiOutlineArrowPath, color: "#4ade80" };

export const SETTING_ICONS = {
  // general
  profileOverlays: { icon: HiOutlineUserCircle, color: "#38bdf8" },
  nameplates: { icon: HiOutlineIdentification, color: "#f59e0b" },
  nameplateFade: { icon: HiOutlineEye, color: "#fbbf24" },
  profileNameplates: { icon: HiOutlineRectangleStack, color: "#fb923c" },
  profileBanners: { icon: HiOutlinePhoto, color: "#fb7185" },
  profileBackgrounds: { icon: HiOutlinePlayCircle, color: "#818cf8" },
  typingCosmetics: { icon: HiOutlineChatBubbleBottomCenterText, color: "#34d399" },
  shopEnabled: { icon: HiOutlineShoppingBag, color: "#facc15" },
  sendTypingStatus: { icon: KeyboardSendIcon, color: "#60a5fa" },
  customProfileThemes: { icon: HiOutlineSwatch, color: "#f472b6" },
  showSendButton: { icon: HiOutlinePaperAirplane, color: "#22d3ee" },
  twemoji: { icon: HiOutlineFaceSmile, color: "#fbbf24" },
  blockedMessages: { icon: HiOutlineNoSymbol, color: "#f87171" },
  timestampFormat: { icon: HiOutlineClock, color: "#fb923c" },
  showUnreadAmounts: { icon: HiOutlineBellAlert, color: "#38bdf8" },
  smoothMessageActions: { icon: HiOutlineCursorArrowRays, color: "#4ade80" },
  animatedAvatars: { icon: HiOutlinePlayCircle, color: "#34d399" },
  animatedOverlays: { icon: HiOutlinePlayCircle, color: "#fbbf24" },
  animatedNameplates: { icon: HiOutlinePlayCircle, color: "#fb7185" },
  reducedMotion: { icon: HiOutlineVideoCameraSlash, color: "#94a3b8" },
  parseMarkdown: { icon: HiOutlineDocumentText, color: "#34d399" },
  parsemdinstatuses: { icon: HiOutlineChatBubbleBottomCenterText, color: "#2dd4bf" },
  messageLogger: { icon: HiOutlineDocumentMagnifyingGlass, color: "#fb7185" },
  thirdPartyEdits: { icon: HiOutlinePencilSquare, color: "#f59e0b" },
  thirdPartyEditIgnore: { icon: HiOutlineUserMinus, color: "#94a3b8" },
  translateLanguage: { icon: HiOutlineLanguage, color: "#2dd4bf" },
  channelPreload: { icon: HiOutlineBolt, color: "#facc15" },
  ownerCrown: { icon: HiOutlineStar, color: "#fbbf24" },
  displayChannelName: { icon: HiOutlineTag, color: "#60a5fa" },
  loaderImage: { icon: HiOutlinePhoto, color: "#f472b6" },
  showNicknames: { icon: HiOutlineIdentification, color: "#a78bfa" },
  syncServers: SYNC_ICON,
  "sync-servers": SYNC_ICON,

  // client
  clientName: { icon: HiOutlineComputerDesktop, color: "#60a5fa" },
  deviceType: { icon: HiOutlineDevicePhoneMobile, color: "#2dd4bf" },
  dmsServer: { icon: HiOutlineEnvelope, color: "#f472b6" },
  idleConnections: { icon: HiOutlineMoon, color: "#818cf8" },
  loadAttachments: { icon: HiOutlinePaperClip, color: "#a78bfa" },
  pingSound: { icon: HiOutlineSpeakerWave, color: "#fb923c" },
  osNotifications: { icon: HiOutlineBellAlert, color: "#f472b6" },
  autoApplyUpdates: { icon: HiOutlineArrowPath, color: "#4ade80" },
  disableClientCache: { icon: HiOutlineArrowDownTray, color: "#22d3ee" },
  quickReactions: { icon: HiOutlineHandThumbUp, color: "#f472b6" },
  stateBackup: { icon: HiOutlineCircleStack, color: "#f59e0b" },

  // rich presence
  richPresence: { icon: HiOutlineSignal, color: "#c084fc" },

  // blocklists
  blocklistAdd: { icon: HiOutlineLink, color: "#60a5fa" },
  blocklist: { icon: HiOutlineQueueList, color: "#38bdf8" },
  blocklistSync: { icon: HiOutlineArrowPath, color: "#4ade80" },
  blockUser: { icon: HiOutlineNoSymbol, color: "#f87171" },
  blockedFilter: { icon: HiOutlineFunnel, color: "#94a3b8" },
  blockedUser: { icon: HiOutlineUserMinus, color: "#fb923c" },
};

const FALLBACK_ICON = { icon: HiOutlineCog6Tooth, color: "#94a3b8" };

export function getSettingIcon(setting, page) {
  return (
    (setting && SETTING_ICONS[setting]) ||
    (page && SETTING_PAGE_ICONS[page]) ||
    FALLBACK_ICON
  );
}

export function SettingIcon(props) {
  const entry = () => getSettingIcon(props.setting, props.page);

  return (
    <div class="icon" style={{ "--icon-color": entry().color }}>
      <Dynamic component={entry().icon} />
    </div>
  );
}
