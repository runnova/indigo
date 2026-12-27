import { Dynamic } from "solid-js/web";
import { createSignal, createEffect, on, onCleanup, Show } from "solid-js";
import { afterPaint } from "../../core/afterPaint.js";
import MemberList from "./memberList/MemberList.jsx";
import PinnedList from "./PinnedList.jsx";
import SelfRoles from "./SelfRoles.jsx";
import SearchResultsList from "./SearchResultsList.jsx";
import MemberProfile from "./memberList/MemberPopoutContent.jsx";
import Inbox from "./Inbox.jsx";
import { thirdBarWidth, thirdBarCollapsed, setThirdBarCollapsed } from "../../App.jsx"
import { isMobile, mobileView, setMobileView } from "../../state.js"
import { HiOutlineArrowLeft, HiOutlineUsers, HiOutlineInbox, HiOutlineMapPin, HiOutlineUserCircle, HiOutlineMagnifyingGlass } from "solid-icons/hi"
import { state, setState } from "../../state.js"
import { AnimatedPanel } from "../../components/AnimatedPanel.jsx"

const thirdBarViews = {
  members: MemberList,
  pinned: PinnedList,
  search: SearchResultsList,
  inbox: Inbox,
  selfroles: SelfRoles
};

const thirdBarSwitcherButtons = [
  { label: "Members", icon: HiOutlineUsers, context: "members" },
  { label: "Inbox", icon: HiOutlineInbox, context: "inbox" },
  { label: "Pinned Messages", icon: HiOutlineMapPin, context: "pinned" },
  { label: "Self Roles", icon: HiOutlineUserCircle, context: "selfroles" },
  { label: "Search", icon: HiOutlineMagnifyingGlass, context: "search" },
];

export default function RightSidebar(props) {
  const [isLoading, setIsLoading] = createSignal(false);
  const [currentContext, setCurrentContext] = createSignal(null);
  const [painted, setPainted] = createSignal(false);

  createEffect(
    on(
      () => props.state?.current?.server?.src,
      () => {
        setPainted(false);
        const cancel = afterPaint(() => setPainted(true));
        onCleanup(cancel);
      },
    ),
  );

  createEffect(() => {
    const newContext = props.state.thirdBarContext;
    if (newContext !== currentContext()) {
      setIsLoading(true);
      const timeout = setTimeout(() => {
        setCurrentContext(newContext);
        setIsLoading(false);
      }, 300);
      return () => clearTimeout(timeout);
    }
  });

  const View = () => {
    if (props?.type && props?.type === "fill") {
      return MemberList;
    }
    if (props?.type && props?.type === "chat" && currentContext() === "members") {
      return MemberProfile;
    }
    return thirdBarViews[currentContext()] || MemberList
  };

  const showThirdBar = () => !isMobile() ? !thirdBarCollapsed() : mobileView() === "thirdbar";

  return (
    <>
      <Show when={!isMobile() && showThirdBar() }>
        <div
          class="third_bar bar"
          id="third_bar"
          style={{
            width: isMobile() && mobileView() === "thirdbar"
              ? "100vw"
              : thirdBarCollapsed()
              ? "0px"
              : `${thirdBarWidth()}px`,
            "min-width": isMobile() && mobileView() === "thirdbar"
              ? "100vw"
              : thirdBarCollapsed()
              ? "0px"
              : `${thirdBarWidth()}px`,
            "max-width": isMobile() && mobileView() === "thirdbar"
              ? "100vw"
              : thirdBarCollapsed()
              ? "0px"
              : `${thirdBarWidth()}px`,
            "overflow-x": "hidden",
            "overflow-y": "scroll",
            "border-left": thirdBarCollapsed() ? "none" : undefined,
          }}
        >
          <Show when={!thirdBarCollapsed() || (isMobile() && mobileView() === "thirdbar")}>
          <div style={{ position: "relative", height: "100%", display: "flex", "flex-direction": "column", flex: "1" }}>
            <Show when={isMobile() && mobileView() === "thirdbar"}>
              <div class="mobile_thirdbar_nav" style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: ".5em",
                borderBottom: "1px solid var(--border-color)",
                background: "var(--bg-two)",
                flexShrink: 0,
                zIndex: 10,
              }}>                <button
                  class="icon_button"
                  onClick={() => setMobileView("chat")}
                  title="Back to chat"
                  style={{ padding: "0.5em" }}
                >
                  <HiOutlineArrowLeft />
                </button>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5em" }}>                  {thirdBarSwitcherButtons.map((btn) => (
                    <button
                      key={btn.label}
                      class={"icon_button " + (state.thirdBarContext === btn.context ? "active" : "")}
                      onClick={() => {
                        if (state.thirdBarContext === btn.context && !thirdBarCollapsed()) {
                          setThirdBarCollapsed(true);
                          setMobileView("chat");
                        } else {
                          setState("thirdBarContext", btn.context);
                          setThirdBarCollapsed(false);
                        }
                      }}
                      title={btn.label}
                      style={{ padding: "0.5em" }}
                    >
                      <btn.icon />
                    </button>
                  ))}
                </div>
              </div>
            </Show>
            <Show when={isLoading()}>
              <div class="loader_overlay">
                <div class="loader_spinner"></div>
              </div>
            </Show>

            <div
              style={{
                opacity: isLoading() ? 0.5 : 1,
                transition: "opacity 0.2s ease-in-out",
                "pointer-events": isLoading() ? "none" : "auto",
                flex: 1,
              }}
            >
              <Show when={painted()}>
                <Dynamic component={View()}
                  conn={props.conn}
                  getHoistedRole={props.getHoistedRole} {...props} />
              </Show>
            </div>
          </div>
        </Show>
      </div>
      </Show>
      <AnimatedPanel when={() => isMobile() && mobileView() === "thirdbar"} animation="right">
        <div
          class="third_bar bar"
          id="third_bar"
          style={{
            width: "100vw",
            "min-width": "100vw",
            "max-width": "100vw",
            "overflow-x": "hidden",
            "border-left": "none",
          }}
        >
          <div style={{ position: "relative", height: "100%", display: "flex", "flex-direction": "column", flex: "1" }}>
            <div class="mobile_thirdbar_nav" style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: ".5em",
              borderBottom: "1px solid var(--border-color)",
              background: "var(--bg-two)",
              flexShrink: 0,
              zIndex: 10,
            }}>
              <button
                class="icon_button"
                onClick={() => setMobileView("chat")}
                title="Back to chat"
                style={{ padding: "0.5em" }}
              >
                <HiOutlineArrowLeft />
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5em" }}>
                {thirdBarSwitcherButtons.map((btn) => (
                  <button
                    key={btn.label}
                    class={"icon_button " + (state.thirdBarContext === btn.context ? "active" : "")}
                    onClick={() => {
                      if (state.thirdBarContext === btn.context && !thirdBarCollapsed()) {
                        setThirdBarCollapsed(true);
                        setMobileView("chat");
                      } else {
                        setState("thirdBarContext", btn.context);
                        setThirdBarCollapsed(false);
                      }
                    }}
                    title={btn.label}
                    style={{ padding: "0.5em" }}
                  >
                    <btn.icon />
                  </button>
                ))}
              </div>
            </div>
            <Show when={isLoading()}>
              <div class="loader_overlay">
                <div class="loader_spinner"></div>
              </div>
            </Show>

            <div
              style={{
                opacity: isLoading() ? 0.5 : 1,
                transition: "opacity 0.2s ease-in-out",
                "pointer-events": isLoading() ? "none" : "auto",
                flex: 1,
                "min-height": 0,
                "overflow-y": "auto",
                "overflow-x": "hidden",
              }}
            >
              <Show when={painted()}>
                <Dynamic component={View()}
                  conn={props.conn}
                  getHoistedRole={props.getHoistedRole} {...props} />
              </Show>
            </div>
          </div>
        </div>
      </AnimatedPanel>
    </>
  );
}
