
import { createMemo } from "solid-js";
import {
  HiSolidComputerDesktop,
  HiOutlineGlobeAlt,
  HiSolidDevicePhoneMobile,
} from "solid-icons/hi";
import { tempState, presenceStore } from "../../../../App";
import { parseMarkdown } from "../../../messages/ParseMarkdown";
import openable from "../../../../lib/openable.json";

export function createMember(props) {
  const member = createMemo(
    () =>
      tempState?.conn?.members()?.find(
        (u) => u.username === props.user.username
      ) ?? props.user
  );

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
      member()?.pfp ||
        `https://avatars.rotur.dev/${member().username}`
    );

  const overlay = () => {
    const value = member()?.overlay;
    return typeof value === "string" && /^https?:\/\//.test(value)
      ? value
      : `https://avatars.rotur.dev/.overlay/${member().username}`;
  };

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
    clients,
    activity,
    activityDisplay,
  };
}
