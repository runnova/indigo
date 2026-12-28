import {
  Show,
  createSignal,
  createEffect,
  on,
  onMount,
  createResource,
  For,
} from "solid-js";
import "./popout.css";
import { parseMarkdown } from "../../messages/ParseMarkdown";
import {
  HiOutlineBanknotes,
  HiOutlineCalendar,
  HiOutlineCheck,
  HiOutlineEllipsisVertical,
  HiOutlinePencil,
  HiOutlineUser,
  HiOutlineUserMinus,
  HiOutlineUserPlus,
  HiOutlineXMark,
} from "solid-icons/hi";
import { renderICN } from "./renderICN";
import { ActivityCard } from "./ActivityCard";
import SystemContextMenu from "../../Systemcontextmenu";
import { presenceStore } from "../../../state.js";
import {
  getProfileNote,
  getProfileNoteLimit,
  setProfileNote,
} from "../../../core/profileNotes.js";
import { STATUS_MAX_LENGTH, setRoturStatus } from "../../../core/roturStatus.js";
import { notify } from "../../utility/notifications/Notifications";

export function formatTime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatMonthYear(utcMs) {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(utcMs));
}

export default function MemberProfile(props) {
  const [profile] = createResource(
    () => props.username,
    async (username) => {
      console.log("loading profile:", username);

      if (!username) return null;

      const res = await fetch(
        `https://api.rotur.dev/profile?name=${username}&include_posts=0`,
      );

      return await res.json();
    },
  );

  const [showAllRoles, setShowAllRoles] = createSignal(false);

  const [editingNote, setEditingNote] = createSignal(false);
  const [noteDraft, setNoteDraft] = createSignal("");
  let noteTextarea;

  const [editingStatus, setEditingStatus] = createSignal(false);
  const [statusDraft, setStatusDraft] = createSignal("");
  const [savingStatus, setSavingStatus] = createSignal(false);
  let statusInput;

  const noteText = () => getProfileNote(props.username);

  createEffect(
    on(
      () => props.username,
      () => {
        setEditingNote(false);
        setEditingStatus(false);
      },
      { defer: true },
    ),
  );

  const autoResizeNote = () => {
    if (!noteTextarea) return;
    noteTextarea.style.height = "auto";
    noteTextarea.style.height = `${noteTextarea.scrollHeight}px`;
    noteTextarea.style.overflowY = "hidden";
  };

  const startNoteEdit = () => {
    setNoteDraft(noteText());
    setEditingNote(true);
    queueMicrotask(() => {
      if (!noteTextarea) return;
      noteTextarea.focus();
      noteTextarea.setSelectionRange(noteDraft().length, noteDraft().length);
      autoResizeNote();
    });
  };

  const saveNote = async () => {
    const value = noteDraft();
    setEditingNote(false);
    try {
      await setProfileNote(props.username, value);
    } catch (error) {
      notify({
        icon: "error",
        text: `Note saved locally, but not on Rotur: ${error.message}`,
      });
    }
  };

  const status = () => profile()?.status;

  const live = () => presenceStore?.[props.username] ?? {};
  const livePresence = () => live().presence ?? status()?.presence;
  const liveStatusText = () => live().status ?? status()?.status;

  const startStatusEdit = () => {
    if (!props.editable) return;
    setStatusDraft(liveStatusText() ?? "");
    setEditingStatus(true);
    queueMicrotask(() => {
      statusInput?.focus();
      statusInput?.setSelectionRange(
        statusDraft().length,
        statusDraft().length,
      );
    });
  };

  const saveStatus = async (e) => {
    e?.preventDefault();
    if (savingStatus()) return;
    try {
      setSavingStatus(true);
      await setRoturStatus({ status: statusDraft().trim() });
      setEditingStatus(false);
    } catch (error) {
      notify({
        icon: "error",
        text: `Failed to update status: ${error.message}`,
      });
    } finally {
      setSavingStatus(false);
    }
  };
  const displayName = () =>
    live().display_name ||
    profile()?.display_name ||
    profile()?.username ||
    props.username;
  const pfpSrc = () => {
    const base = live().pfp || `https://avatars.rotur.dev/${props.username}`;
    const version = live().pfpVersion;
    if (version == null || version === "") return base;
    return `${base}${base.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`;
  };

  const dropdownActions = [
    { label: "Sort by name", fn: () => {} },
    { label: "Filter", fn: () => {} },
    { special: "hr" },
    { label: "Settings", fn: () => {} },
  ];
  return (
    <>
      <div
        className="member_popout y"
        style={{
          "--accent": profile()?.theme?.accent || "transparent",
          ...(state.settings?.customProfileThemes
            ? {
                "--fg-one": profile()?.theme?.text || "#ffffff",
                "--hl-one": profile()?.theme?.accent || "rgb(141, 42, 255)",
                "--bg-one": profile()?.theme?.background || "#010101",
                "--bg-two": profile()?.theme?.primary || "#0D0D0D",
                "--bg-three": profile()?.theme?.secondary || "#1d1d1d",
                "--bg-four": profile()?.theme?.tertiary || "#3a3a3a",
              }
            : {}),
        }}
      >
        <Show when={profile.loading}>
          <div class="popup_loader">
            <div class="spinner" />
          </div>
        </Show>
        <div classList={{ popup_content: true, loading: profile.loading }}>
          <video
            src={`https://avatars.rotur.dev/.backgrounds/${props.username}`}
            autoplay
            loop
            playsinline
            aria-hidden="true"
            class="profile_video_background"
            style="opacity: 0.65; filter: brightness(0.45);"
          />
          <div className="float_top_right x">
            <div class="icon_ball_button">
              {() => {
                if (tempState?.conn?.me()?.friends?.includes(props.username)) {
                  return <HiOutlineUserMinus></HiOutlineUserMinus>;
                } else {
                  return <HiOutlineUserPlus></HiOutlineUserPlus>;
                }
              }}
            </div>
            <div
              class="icon_ball_button dropdown_button"
              data-context="member_profile"
              data-username={props.username}
              on:click={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                SystemContextMenu.instance.openContext(
                  "member_profile",
                  rect.left,
                  rect.bottom,
                  e.currentTarget,
                );
              }}
            >
              <HiOutlineEllipsisVertical></HiOutlineEllipsisVertical>
            </div>
          </div>
          <img
            src={`https://avatars.rotur.dev/.banners/${props.username}`}
            alt=""
            class="banner"
          />
          <Show when={liveStatusText() || props.editable}>
            <div className="status">
              <Show
                when={props.editable && editingStatus()}
                fallback={
                  <div
                    className="status_text"
                    classList={{
                      editable: !!props.editable,
                      empty: !liveStatusText(),
                    }}
                    onClick={props.editable ? startStatusEdit : undefined}
                    title={
                      props.editable ? "Click to edit your status" : undefined
                    }
                  >
                    <span>
                      {liveStatusText() || (props.editable ? "Set a status" : "")}
                    </span>
                    <Show when={props.editable}>
                      <HiOutlinePencil className="status_edit_icon" />
                    </Show>
                  </div>
                }
              >
                <form className="status_edit x" onSubmit={saveStatus}>
                  <input
                    ref={statusInput}
                    className="status_edit_input"
                    type="text"
                    maxLength={STATUS_MAX_LENGTH}
                    placeholder="Set a status"
                    value={statusDraft()}
                    disabled={savingStatus()}
                    onInput={(e) => setStatusDraft(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setEditingStatus(false);
                      }
                    }}
                  />
                  <button
                    type="submit"
                    className="status_edit_button"
                    title="Save status"
                    aria-label="Save status"
                    disabled={savingStatus()}
                  >
                    <HiOutlineCheck />
                  </button>
                  <button
                    type="button"
                    className="status_edit_button"
                    title="Cancel"
                    aria-label="Cancel"
                    onClick={() => setEditingStatus(false)}
                  >
                    <HiOutlineXMark />
                  </button>
                </form>
              </Show>
            </div>
          </Show>

          <div class="popupMemberHeader x">
            <div class="pfpWO">
              <img
                src={pfpSrc()}
                alt=""
                class="pfp"
              />
              <img
                src={`https://avatars.rotur.dev/.overlay/${props.username}`}
                alt=""
                class="overlay"
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
              {livePresence() && (
                <span
                  class="status_dot"
                  classList={{
                    online: livePresence() === "online",
                    idle: livePresence() === "idle",
                    offline:
                      livePresence() === "offline" || !livePresence(),
                  }}
                />
              )}
            </div>

            <div class="data y" style={{ margin: "1em .3em", "gap": ".5em","justify-content": "center" }}>
              <div
                class="x"
                style={{
                  "font-size": "1.5em",
                  "flex-wrap": "wrap",
                  "align-items": "center",
                  "overflow-wrap": "anywhere",
                }}
              >
                <span
                  onClick={() =>
                    window.open(
                      "https://rotur.dev/profile/" + profile()?.username,
                    )
                  }
                  class="username_clickable"
                  style={{ "margin-right": ".3em" }}
                >
                  {displayName()}
                </span>
                {profile()?.group_tag ? (
                  <button
                    class="group_button"
                    onClick={() => {
                      window.open(
                        `https://rotur.dev/groups/${profile()?.group_tag}`,
                      );
                    }}
                  >
                    <img
                      src={`https://api.rotur.dev/groups/${profile()?.group_tag}/icon.jpg`}
                      alt=""
                      class="grptgic"
                    />
                    {profile()?.group_tag}
                  </button>
                ) : (
                  ""
                )}
                <small style={{ "font-size": "14px" }}>

                </small>
              </div>
              <span class="user_byline">
                {displayName() !== profile()?.username ? profile()?.username : ""}
                {profile()?.pronouns && <> &bull; {profile()?.pronouns}</>}
              </span>
            </div>
          </div>

          <div style={{ margin: ".3em", gap: ".3em" }} className="y">
            <Show when={profile()?.badges?.length}>
              <div class="badges x">
                {profile().badges.map((badge) => {
                  const svg = badge.icon ? renderICN(badge.icon) : "";
                  return (
                    <span
                      data-tooltip={badge.name + ": " + badge.description}
                      data-tooltip-icon={svg || badge.image || undefined}
                    >
                      <Show
                        when={svg}
                        fallback={
                          <Show when={badge.image}>
                            <img src={badge.image} alt="" />
                          </Show>
                        }
                      >
                        <span innerHTML={svg} />
                      </Show>
                    </span>
                  );
                })}
              </div>
            </Show>

            <Show when={profile()}>
              {(p) => (
                <>
                  <div>
                    <div class="roles_title">About Me</div>
                    <div
                      style={{
                        "white-space": "pre-wrap",
                        "max-height": "150px",
                        "overflow-y": "auto",
                      }}
                    >
                      {p().bio
                        ? parseMarkdown(p().bio)
                        : p().private
                          ? "This account is private"
                          : "Hi, I don't have a bio."}
                    </div>
                  </div>
                  <Show when={status()?.activities?.length}>
                    <div class="activities_section">
                      <div class="x activities_list">
                        <For each={status().activities}>
                          {(activity) => <ActivityCard activity={activity} />}
                        </For>
                      </div>
                    </div>
                  </Show>

                  <Show when={props.roles?.length}>
                    <div class="roles_section">
                      <div class="roles_title">Roles</div>

                      <div class="roles_list">
                        {(showAllRoles()
                          ? props.roles
                          : props.roles.slice(0, 5)
                        ).map((role) => (
                          <div class="role_chip" data-context="role" data-role={role}>
                            <span
                              class="role_dot"
                              style={{
                                background:
                                  tempState.conn?.roles()?.[role]?.color ||
                                  "#888",
                              }}
                            />
                            {role}
                          </div>
                        ))}
                        <Show when={props.roles.length > 5}>
                          <button
                            class="roles_toggle"
                            onClick={() => setShowAllRoles((v) => !v)}
                          >
                            {showAllRoles()
                              ? "Show less"
                              : `+${props.roles.length - 5} more`}
                          </button>
                        </Show>
                      </div>
                    </div>
                  </Show>

                  <small
                    style={{
                      "margin-top": "1em",
                      "align-items": "center",
                      gap: ".8em",
                    }}
                    class="x"
                  >
                    <div
                      class="x"
                      style={{
                        "align-items": "center",
                        gap: ".3em",
                        opacity: ".8",
                      }}
                    >
                      <HiOutlineCalendar />
                      {p()?.created && formatMonthYear(p()?.created)}
                    </div>
                    <div
                      class="x"
                      style={{
                        "align-items": "center",
                        gap: ".3em",
                        opacity: ".5",
                      }}
                    >
                      <HiOutlineUser />#{p().index}
                    </div>

                    <div
                      class="x"
                      style={{
                        "align-items": "center",
                        gap: ".3em",
                        opacity: ".5",
                      }}
                    >
                      <HiOutlineBanknotes />
                      {p().currency} RC
                    </div>
                  </small>
                </>
              )}
            </Show>
          </div>

          <div class="profile_note_section y">
            <div class="profile_note_header x">
              <span class="roles_title">Note</span>
              <Show when={!editingNote()}>
                <button
                  type="button"
                  class="icon_button profile_note_edit"
                  aria-label="Edit note"
                  onClick={startNoteEdit}
                >
                  <HiOutlinePencil />
                </button>
              </Show>
            </div>
            <Show
              when={editingNote()}
              fallback={
                <p
                  class="profile_note"
                  classList={{ "profile_note--empty": !noteText() }}
                >
                  {noteText() || "No note yet."}
                </p>
              }
            >
              <textarea
                class="message_edit_textarea profile_note_input"
                ref={noteTextarea}
                value={noteDraft()}
                maxLength={getProfileNoteLimit()}
                onInput={(e) => {
                  setNoteDraft(e.currentTarget.value);
                  autoResizeNote();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setEditingNote(false);
                  } else if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    saveNote();
                  }
                }}
              />
              <small class="edit_instruct">
                ESC to{" "}
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    setEditingNote(false);
                  }}
                >
                  Cancel
                </a>
                , ENTER to{" "}
                <a
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    saveNote();
                  }}
                >
                  Save
                </a>
              </small>
            </Show>
          </div>
        </div>
      </div>
    </>
  );
}
