import { Show, createMemo } from "solid-js";
import { openPopout } from "./popout";
import { tempState, presenceStore } from "../../../App";
import {
  HiOutlineComputerDesktop,
  HiOutlineGlobeAlt,
  HiSolidDevicePhoneMobile,
  HiOutlineCommandLine,
  HiOutlinePlay,
  HiSolidComputerDesktop,
} from "solid-icons/hi";
import { parseMarkdown } from "../../messages/ParseMarkdown";

export default function MemberItem(props) {
  const member = createMemo(() =>
    tempState?.conn?.members()?.find((u) => u.username === props.user.username) ?? props.user
  );

  const userStatus = createMemo(() => presenceStore[member()?.username] ?? null);

  const roleId = () => props.getHoistedRole(member()) ?? member().roles?.[0];
  const role = () => props.roles?.[roleId()];

  const bestDevice = createMemo(() => {
    const devices = [
      ...(member()?.clients ?? []),
      ...(member()?.devices ?? []),
    ];

    if (devices.includes("computer")) return HiSolidComputerDesktop;
    if (devices.includes("web")) return HiSolidGlobeAlt;
    if (devices.includes("mobile")) return HiSolidDevicePhoneMobile;

    return null;
  });

  return (
    <div
      class="member_item x"
      style={{ opacity: props.online ? 1 : 0.5 }}
      onClick={(e) => openPopout(member(), e.currentTarget, userStatus)}
    >
      <div class="pfpWO">
        <img
          src={member()?.pfp ? member().pfp : `https://avatars.rotur.dev/${member().username}`}
          alt=""
          class={"pfp " + (!props.renderOverlay ? "overlayless" : "")}
          loading="lazy"
        />
        {props.renderOverlay && (
          <img
            src={`https://avatars.rotur.dev/.overlay/${member().username}`}
            alt=""
            class="overlay"
            loading="lazy"
          />
        )}
        {bestDevice() && (
          <span class="status_dot device_indicator" data-tooltip={bestDevice() === HiOutlineComputerDesktop ? "Desktop" : bestDevice() === HiOutlineGlobeAlt ? "Web" : "Mobile"}>
            {(() => {
              const Icon = bestDevice();
              return <Icon />;
            })()}
          </span>
        )}
      </div>
      <div class="data y fill">
        <span
          className="username"
          style={
            role()?.gradient
              ? {
                  background: `linear-gradient(90deg, ${role().gradient.join(", ")})`,
                  "-webkit-background-clip": "text",
                  "-webkit-text-fill-color": "transparent",
                  "background-clip": "text",
                  color: "transparent",
                }
              : { color: props.user.color }
          }
        >
          <span style={{ "margin-right": "3pt" }}>
            {props.user?.nickname || props.user.display_name || props.user.username}
          </span>
          {props.owner ? (
            <img
              src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' height='24px' viewBox='0 -960 960 960' width='24px' fill='%23ffc800'%3E%3Cpath d='M240-160q-17 0-28.5-11.5T200-200q0-17 11.5-28.5T240-240h480q17 0 28.5 11.5T760-200q0 17-11.5 28.5T720-160H240Zm28-140q-29 0-51.5-19T189-367l-40-254q-2 0-4.5.5t-4.5.5q-25 0-42.5-17.5T80-680q0-25 17.5-42.5T140-740q25 0 42.5 17.5T200-680q0 7-1.5 13t-3.5 11l125 56 125-171q-11-8-18-21t-7-28q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820q0 15-7 28t-18 21l125 171 125-56q-2-5-3.5-11t-1.5-13q0-25 17.5-42.5T820-740q25 0 42.5 17.5T880-680q0-25-17.5-42.5T820-620q-2 0-4.5-.5t-4.5-.5l-40 254q-5 29-27.5 48T692-300H268Zm0-80h424l26-167-46 20q-26 11-53 4t-44-30l-95-131-95 131q-17 23-44 30t-53-4l-46-20 26 167Zm212 0Z'/%3E%3C/svg%3E"
              class="owner_crown"
              data-tooltip="Server Owner"
            />
          ) : null}
          {[
            ...(props.user.clients ?? []),
            ...(props.user.devices ?? []),
          ].map((item) => {
            const icons = {
            };
            if (item === "indigo" && props.user.username != tempState.conn?.me?.()?.username) {
              return (
                <img
                  class="client_icon"
                  src="https://runnova.github.io/indigo/icon_small.svg"
                  data-tooltip={"Indigo: The coolest OC client"}
                  data-tooltip-icon="https://runnova.github.io/indigo/icon_small.svg"
                />
              );
            }
            if (item === "quid") {
              return (
                <img
                  class="client_icon"
                  src="https://avatars.rotur.dev/quid"
                  data-tooltip={"Quid: available for 0 quid!!"}
                  data-tooltip-icon="https://avatars.rotur.dev/quid"
                />
              );
            }
            if (item === "originchats.com") {
              return <img class="client_icon" src="https://originchats.com/dms.png" data-tooltip={item} />;
            }
            if (item === "bot") {
              return (
                <svg
                  data-tooltip="Bot"
                  class="client_icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24" height="24" viewBox="0 0 24 24"
                  fill="none" stroke="currentColor" stroke-width="2"
                  stroke-linecap="round" stroke-linejoin="round"
                >
                  <path d="M12 8V4H8" />
                  <rect width="16" height="12" x="4" y="8" rx="2" />
                  <path d="M2 14h2" />
                  <path d="M20 14h2" />
                  <path d="M15 13v2" />
                  <path d="M9 13v2" />
                </svg>
              );
            }
            const Icon = icons[item];
            return Icon ? <Icon class="client_icon" data-tooltip={item} /> : null;
          })}
        </span>
        <Show when={props.online}>
          <small class="activity_display">
            {userStatus()?.activities?.length ? (
              userStatus().activities[0].image ? (
                <img class="activity_image" src={userStatus().activities[0].image} />
              ) : (
                <HiOutlinePlay />
              )
            ) : (
              ""
            )}
            {userStatus()?.activities?.length
              ? `${userStatus().activities[0].title} ${
                  (state.settings.parsemdinstatuses
                    ? parseMarkdown(userStatus()?.status)
                    : userStatus()?.status)
                    ? `\u2022 ${
                        state.settings.parsemdinstatuses
                          ? parseMarkdown(userStatus()?.status)
                          : userStatus()?.status
                      }`
                    : ""
                }`
              : (state.settings.parsemdinstatuses
                  ? parseMarkdown(userStatus()?.status)
                  : userStatus()?.status) ??
                (state.settings.parsemdinstatuses
                  ? parseMarkdown(props.user?.status?.text)
                  : props.user?.status?.text) ??
                ""}
          </small>
        </Show>
      </div>
    </div>
  );
}
