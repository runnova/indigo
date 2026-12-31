import { Show } from "solid-js";
import { openPopout } from "../popout";
import { createMember } from "./member";
import { HiOutlinePlay } from "solid-icons/hi";
import { Dynamic } from "solid-js/web";
import AvatarImage from "../../../AvatarImage.jsx";

export default function MemberItem(props) {
  const data = createMember(props);

  return (
    <div
      class="member_item x"
      data-context="member_profile"
      data-username={data.member()?.username}
      style={{ opacity: props.online ? 1 : 0.5 }}
      onClick={(e) =>
        openPopout(data.member(), e.currentTarget, data.userStatus)
      }
    >
      <Show when={props.showNameplate && data.nameplate()}>
        {(plate) => (
          <AvatarImage
            src={plate().src}
            still={plate().still}
            kind="nameplate"
            class={"member_nameplate" + (props.nameplateFade ? " faded" : "")}
            row=".member_item"
            onError={(event) => {
              const img = event.currentTarget;
              const fallback = plate().still;
              if (fallback && img.getAttribute("src") !== fallback) {
                img.src = fallback;
              } else {
                img.style.display = "none";
              }
            }}
          />
        )}
      </Show>

      <div class="pfpWO">
        <AvatarImage
          src={data.avatar()}
          class={"pfp " + (!props.renderOverlay ? "overlayless" : "")}
          row=".member_item"
        />

        <Show when={props.renderOverlay && data.overlay()}>
          <AvatarImage
            src={data.overlay()}
            class="overlay"
            kind="overlay"
            row=".member_item"
          />
        </Show>

        <Show when={data.bestDevice()}>
          {(Icon) => (
            <span
              class="status_dot device_indicator"
              data-tooltip={data.deviceName()}
            >
              <Dynamic component={Icon()} />
            </span>
          )}
        </Show>
      </div>

      <div class="data y fill">
        <span class="username" style={data.usernameStyle()}>
          <span style={{ "margin-right": "3pt" }}>{data.displayName()}</span>

          <Show when={props.owner}>
            <img
              src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' height='24px' viewBox='0 -960 960 960' width='24px' fill='%23ffc800'%3E%3Cpath d='M240-160q-17 0-28.5-11.5T200-200q0-17 11.5-28.5T240-240h480q17 0 28.5 11.5T760-200q0 17-11.5 28.5T720-160H240Zm28-140q-29 0-51.5-19T189-367l-40-254q-2 0-4.5.5t-4.5.5q-25 0-42.5-17.5T80-680q0-25 17.5-42.5T140-740q25 0 42.5 17.5T200-680q0 7-1.5 13t-3.5 11l125 56 125-171q-11-8-18-21t-7-28q0-25 17.5-42.5T480-880q25 0 42.5 17.5T540-820q0 15-7 28t-18 21l125 171 125-56q-2-5-3.5-11t-1.5-13q0-25 17.5-42.5T820-740q25 0 42.5 17.5T880-680q0-25-17.5-42.5T820-620q-2 0-4.5-.5t-4.5-.5l-40 254q-5 29-27.5 48T692-300H268Zm0-80h424l26-167-46 20q-26 11-53 4t-44-30l-95-131-95 131q-17 23-44 30t-53-4l-46-20 26 167Zm212 0Z'/%3E%3C/svg%3E"
              class="owner_crown"
              data-tooltip="Server Owner"
            />
          </Show>

          {data.clients().map((client) => {
            if (client.type === "image") {
              return (
                <img
                  class="client_icon"
                  src={client.src}
                  onClick={() =>
                    window.open(client.url, "_blank", "noopener,noreferrer")
                  }
                  data-tooltip={
                    client.tooltip +
                    (client.name == "Indigo"
                      ? " You are already here."
                      : " Click to open it.")
                  }
                  data-tooltip-icon={client.tooltipIcon}
                />
              );
            }

            if (client.type === "bot") {
              return (
                <svg
                  data-tooltip={client.tooltip}
                  class="client_icon"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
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

            const Icon = client.icon;

            return <Icon class="client_icon" data-tooltip={client.tooltip} />;
          })}
        </span>

        <Show when={props.online}>
          <small class="activity_display">
            <Show when={data.activity()}>
              {(activity) => (
                <>
                  <Show when={activity().image} fallback={<HiOutlinePlay />}>
                    <img class="activity_image" src={activity().image} />
                  </Show>
                  {activity().title}
                </>
              )}
            </Show>

            {data.activityDisplay()?.status}
          </small>
        </Show>
      </div>
    </div>
  );
}
