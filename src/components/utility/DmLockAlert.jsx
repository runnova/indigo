import { Show } from "solid-js";
import { HiOutlineLockClosed, HiOutlineXMark } from "solid-icons/hi";
import { dmLockNotice, unlockDMs, dismissDmLock } from "../../core/e2ee.js";

/** Sits in the top bar when encrypted DMs are locked, instead of a dialog on every message. */
export default function DmLockAlert() {
  return (
    <Show when={dmLockNotice.visible}>
      <div class="dm_lock_alert x" role="alert">
        <HiOutlineLockClosed class="dm_lock_alert_icon" />
        <span class="dm_lock_alert_text">
          Encrypted messages are locked.
          <Show when={dmLockNotice.error}>
            <span class="dm_lock_alert_error"> {dmLockNotice.error}</span>
          </Show>
        </span>
        <button
          type="button"
          class="dm_lock_alert_unlock"
          disabled={dmLockNotice.busy}
          onClick={() => unlockDMs()}
        >
          {dmLockNotice.busy ? "Unlocking..." : "Unlock with Rotur"}
        </button>
        <button
          type="button"
          class="icon_button dm_lock_alert_close"
          title="Dismiss"
          aria-label="Dismiss"
          onClick={() => dismissDmLock()}
        >
          <HiOutlineXMark />
        </button>
      </div>
    </Show>
  );
}
