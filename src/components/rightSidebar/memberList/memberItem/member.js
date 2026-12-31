
import { createMemo } from "solid-js";
import {
  HiSolidComputerDesktop,
  HiOutlineGlobeAlt,
  HiSolidDevicePhoneMobile,
} from "solid-icons/hi";
import { tempState, presenceStore } from "../../../../App";
import { parseMarkdown } from "../../../messages/ParseMarkdown";
import openable from "../../../../lib/openable.json";
import { avatarUrl, overlayUrl } from "../../../../core/avatars.js";

export function createMember(props) {
  const member = () => props.user;

  const userStatus = createMemo(
    () => presenceStore[member()?.username] ?? null
  );

  const roleId = () =>
    props.getHoistedRole(member()) ?? member().roles?.[0];

  const role = () => props.roles?.[roleId()];

  const bestDevice = createMemo(() => {
    const devices = [
      ...(member()?.clients ?? []),
      ...(member()?.devices ?? []),
    ];

    if (devices.includes("computer")) return HiSolidComputerDesktop;
    if (devices.includes("web")) return HiOutlineGlobeAlt;
    if (devices.includes("mobile")) return HiSolidDevicePhoneMobile;

    return null;
  });

  const deviceName = () => {
    const device = bestDevice();

    if (device === HiSolidComputerDesktop) return "Desktop";
    if (device === HiOutlineGlobeAlt) return "Web";
    if (device === HiSolidDevicePhoneMobile) return "Mobile";

    return null;
  };

  const displayName = () =>
    props.user?.nickname ||
    props.user?.display_name ||
    props.user?.username;

  const usernameStyle = () =>
    role()?.gradient
      ? {
          background: `linear-gradient(90deg, ${role().gradient.join(", ")})`,
          "background-clip": "text",
          "-webkit-background-clip": "text",
          color: props.user.color,
        }
      : { color: props.user.color };

  const withPfpVersion = (url) => {
    const version = userStatus()?.pfpVersion;
    if (!url || version == null || version === "") return url;
    return `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`;
  };

  const avatar = () =>
    withPfpVersion(
      avatarUrl(member(), { serverSrc: props.serverSrc })
    );

  const overlay = () =>
    overlayUrl(member()?.username ?? member()?.name, member()?.overlay);

  const isHttps = (value) =>
    typeof value === "string" && value.startsWith("https://");

  const nameplate = createMemo(() => {
    const m = member();
    if (!m || m.cracked) return null;
    const plate = m.cosmetics?.nameplate;
    if (!plate) return null;
    const still = isHttps(plate.thumb_url) ? plate.thumb_url : undefined;
    const full = isHttps(plate.image_url) ? plate.image_url : undefined;
    const src = plate.animated === false ? still || full : full || still;
    return src ? { src, still } : null;
  });

  const clients = () =>
    (props.user.clients ?? []).map((item) => {
      const client = openable.find(
        (entry) => entry.name.toLowerCase() === item.toLowerCase()
      );

      if (client) {
        if (
          item.toLowerCase() === "indigo" &&
          props.user.username?.toLowerCase() ===
            tempState.conn?.me?.()?.username?.toLowerCase()
        ) {
          return null;
        }

        return {
          type: "image",
          src: client.icon,
          name: client.name,
          url: client.site,
          tooltip: `${client.name}: ${client.desc}`,
          tooltipIcon: client.icon,
        };
      }

      if (item === "bot") {
        return {
          type: "bot",
          tooltip: "Bot",
        };
      }

      return {
        type: "icon",
        tooltip: item,
        icon: HiOutlineGlobeAlt,
      };
    }).filter(Boolean);

  const activity = () => userStatus()?.activities?.[0] ?? null;

  const parseStatus = (status) =>
    tempState.settings.parsemdinstatuses
      ? parseMarkdown(status)
      : status;

  const activityDisplay = () => {
    if (!props.online) return null;

    const currentActivity = activity();
    const status =
      parseStatus(userStatus()?.status) ??
      parseStatus(props.user?.status?.text);

    if (currentActivity) {
      return {
        image: currentActivity.image,
        title: currentActivity.title,
        status: status ? ` • ${status}` : "",
      };
    }

    return {
      image: null,
      title: null,
      status: status ?? "",
    };
  };

  return {
    member,
    userStatus,
    role,
    bestDevice,
    deviceName,
    displayName,
    usernameStyle,
    avatar,
    overlay,
    nameplate,
    clients,
    activity,
    activityDisplay,
  };
}
