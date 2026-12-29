// Holds an avatar still by laying a canvas of its current frame over the
// moving picture, since <img> itself can't be paused.

const DEFAULT_LENGTH_MS = 1000;

const lengths = new Map();

export function animationLength(url) {
  let length = lengths.get(url);
  if (!length) {
    length = measure(url);
    lengths.set(url, length);
  }
  return length;
}

async function measure(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) return DEFAULT_LENGTH_MS;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return gifLengthMs(bytes) || DEFAULT_LENGTH_MS;
  } catch {
    return DEFAULT_LENGTH_MS;
  }
}

function skipSubBlocks(bytes, index) {
  while (index < bytes.length) {
    const size = bytes[index++];
    if (!size) break;
    index += size;
  }
  return index;
}

function gifLengthMs(bytes) {
  if (bytes.length < 13) return 0;

  const header = String.fromCharCode(...bytes.subarray(0, 6));
  if (header !== "GIF87a" && header !== "GIF89a") return 0;

  let index = 13;
  let total = 0;

  if (bytes[10] & 0x80) index += 3 * (1 << ((bytes[10] & 0x07) + 1));

  while (index < bytes.length) {
    const block = bytes[index++];

    if (block === 0x3b) break;

    if (block === 0x21) {
      const label = bytes[index++];
      if (label === 0xf9) {
        const delay = bytes[index + 2] | (bytes[index + 3] << 8);
        total += delay > 0 ? delay * 10 : 100;
      }
      index = skipSubBlocks(bytes, index);
    } else if (block === 0x2c) {
      const flags = bytes[index + 8];
      index += 9;
      if (flags & 0x80) index += 3 * (1 << ((flags & 0x07) + 1));
      index += 1;
      index = skipSubBlocks(bytes, index);
    } else {
      break;
    }
  }

  return total;
}

// mode: "always" | "hover" | "off" | "still"
export function watchAvatar(img, mode, rowSelector) {
  let canvas = null;
  let timer = 0;
  let hovered = false;
  let played = false;
  let disposed = false;

  const row = (rowSelector && img.closest(rowSelector)) || img;

  function clearTimer() {
    clearTimeout(timer);
    timer = 0;
  }

  function loaded() {
    return img.complete && img.naturalWidth > 0;
  }

  function freeze() {
    if (canvas || !loaded() || !img.isConnected) return;

    const box = img.getBoundingClientRect();
    if (!box.width || !box.height) return;

    const still = document.createElement("canvas");
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    still.width = Math.max(1, Math.round(box.width * ratio));
    still.height = Math.max(1, Math.round(box.height * ratio));

    const context = still.getContext("2d");
    if (!context) return;
    context.drawImage(img, 0, 0, still.width, still.height);

    still.className = img.className;
    still.style.borderRadius = getComputedStyle(img).borderRadius;
    still.setAttribute("aria-hidden", "true");
    img.after(still);
    img.style.display = "none";
    canvas = still;
  }

  function thaw() {
    if (!canvas) return;
    canvas.remove();
    canvas = null;
    img.style.display = "";
  }

  function playOnce() {
    clearTimer();
    played = false;
    const started = performance.now();

    animationLength(img.currentSrc || img.src).then((length) => {
      if (disposed || mode !== "hover" || hovered || played) return;

      timer = setTimeout(() => {
        timer = 0;
        if (disposed || mode !== "hover" || hovered) return;
        played = true;
        freeze();
      }, Math.max(0, length - (performance.now() - started)));
    });
  }

  function applyMode() {
    clearTimer();

    if (mode === "hover") {
      if (hovered) {
        played = true;
        thaw();
      } else if (played) {
        freeze();
      } else {
        playOnce();
      }
    } else if (mode === "off") {
      freeze();
    } else {
      thaw();
    }
  }

  function onLoad() {
    if (mode === "still") return;
    thaw();
    played = false;
    applyMode();
  }

  function onEnter() {
    hovered = true;
    if (mode !== "hover") return;
    clearTimer();
    played = true;
    thaw();
  }

  function onLeave() {
    hovered = false;
    if (mode !== "hover") return;
    freeze();
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    applyMode();
  }

  function dispose() {
    disposed = true;
    clearTimer();
    row.removeEventListener("mouseenter", onEnter);
    row.removeEventListener("mouseleave", onLeave);
    img.removeEventListener("load", onLoad);
    thaw();
  }

  row.addEventListener("mouseenter", onEnter);
  row.addEventListener("mouseleave", onLeave);
  img.addEventListener("load", onLoad);

  if (loaded()) applyMode();

  return { setMode, dispose };
}
