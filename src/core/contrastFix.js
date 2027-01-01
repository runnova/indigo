// Keeps text readable when a theme (or a customizer tweak, or a mod) leaves it
// with too little contrast: text that doesn't reach WCAG AA gets swapped to the
// closest variable the theme already defines that does. No new colours are
// invented, so it follows the active theme and still respects its palette.

const MIN_RATIO_TEXT = 4.5; // WCAG AA, normal text
const MIN_RATIO_LARGE = 3; // WCAG AA, large text
const MIN_RATIO_ICON = 3; // WCAG AA, non-text (icons, currentColor paint)

const LARGE_PX = 24;
const LARGE_BOLD_PX = 18.66;

// variables text can be swapped to, best group first: the theme's own text
// colours, then its panel colours (a hardcoded dark panel under a light theme
// needs light text), then accents as a last resort
const SWAP_TIERS = [
  ["--fg-one", "--fg-dim", "--fg-two", "--fg-three"],
  ["--bg-one", "--bg-two", "--bg-three", "--bg-four"],
  ["--hl-one", "--hl-two", "--hl-three", "--hl-four"],
  ["--danger", "--peace"],
];

const FIX_ATTR = "data-contrast"; // remembers which variable we swapped in

const SVG_NS = "http://www.w3.org/2000/svg";

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEMPLATE",
  "HEAD",
  "META",
  "LINK",
  "TITLE",
  "BR",
  "HR",
  "IMG",
  "CANVAS",
  "VIDEO",
  "AUDIO",
  "INPUT",
  "TEXTAREA",
  "SELECT",
]);

const SKIP_SELECTOR =
  "[data-contrast-ignore], :disabled, [disabled], [aria-disabled='true']";

let enabled = false;
let bodyObserver = null;
let headObserver = null;
let attrObserver = null;
let scheduled = null;
let needsRemeasure = false;
let probeEl = null;

/* ---------------------------------------------------------------- colours */

function clamp01(n) {
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

let canvasCtx;

function normalizeWithCanvas(value) {
  if (canvasCtx === undefined) {
    try {
      canvasCtx = document.createElement("canvas").getContext("2d");
    } catch {
      canvasCtx = null;
    }
  }
  if (!canvasCtx) return null;

  const sentinel = "#010203";
  canvasCtx.fillStyle = sentinel;
  canvasCtx.fillStyle = value;

  const out = canvasCtx.fillStyle;
  if (out === sentinel && value.trim().toLowerCase() !== sentinel) return null;
  return out;
}

function parseColor(input) {
  if (!input) return null;

  const value = String(input).trim().toLowerCase();
  if (!value) return null;
  if (value === "transparent") return { r: 0, g: 0, b: 0, a: 0 };

  let match = value.match(/^rgba?\(([^)]+)\)$/);
  if (match) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;

    const [r, g, b] = parts.slice(0, 3).map(Number);
    const a = parts.length > 3 ? Number(parts[3]) : 1;
    if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;

    return { r, g, b, a: clamp01(a) };
  }

  match = value.match(/^color\(srgb\s+([^)]+)\)$/);
  if (match) {
    const parts = match[1].split(/[\s/]+/).filter(Boolean);
    if (parts.length < 3) return null;

    const [r, g, b] = parts.slice(0, 3).map((n) => Number(n) * 255);
    const a = parts.length > 3 ? Number(parts[3]) : 1;
    if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;

    return { r, g, b, a: clamp01(a) };
  }

  match = value.match(/^#([0-9a-f]{3,8})$/);
  if (match) {
    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split("")
        .map((c) => c + c)
        .join("");
    }
    if (hex.length !== 6 && hex.length !== 8) return null;

    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
    };
  }

  return null;
}

// computed colours can come back as color-mix()/oklch()/...; let canvas
// resolve anything our own parser doesn't know
function toRGBA(value) {
  return parseColor(value) ?? parseColor(normalizeWithCanvas(value));
}

function over(top, bottom, alpha = top.a) {
  const a = clamp01(alpha);
  return {
    r: top.r * a + bottom.r * (1 - a),
    g: top.g * a + bottom.g * (1 - a),
    b: top.b * a + bottom.b * (1 - a),
    a: 1,
  };
}

function channelLuminance(value) {
  const s = value / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(color) {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function distance(a, b) {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
}

function sameColor(a, b) {
  return distance(a, b) < 1 && Math.abs((a.a ?? 1) - (b.a ?? 1)) < 0.01;
}

/* -------------------------------------------------------------- variables */

function probe() {
  if (probeEl && probeEl.isConnected) return probeEl;

  probeEl = document.createElement("span");
  probeEl.setAttribute("aria-hidden", "true");
  probeEl.setAttribute("data-contrast-ignore", "");
  probeEl.style.cssText =
    "position:fixed;left:-999px;top:-999px;width:0;height:0;overflow:hidden;pointer-events:none;";
  (document.body || document.documentElement).appendChild(probeEl);

  return probeEl;
}

function resolveVar(name) {
  const el = probe();
  const raw = getComputedStyle(el).getPropertyValue(name).trim();
  if (!raw) return null;

  el.style.color = "";
  el.style.color = `var(${name})`;
  const color = toRGBA(getComputedStyle(el).color);
  el.style.color = "";

  return color;
}

function collectCandidates() {
  const tiers = [];

  for (const tier of SWAP_TIERS) {
    const out = [];
    for (const name of tier) {
      const color = resolveVar(name);
      if (color) out.push({ name, color });
    }
    if (out.length) tiers.push(out);
  }

  return tiers;
}

/* -------------------------------------------------------------- measuring */

function hasOwnText(el) {
  for (let node = el.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim()) return true;
  }
  return false;
}

function isLargeText(cs) {
  const px = parseFloat(cs.fontSize);
  if (!Number.isFinite(px)) return false;
  if (px >= LARGE_PX) return true;

  const weight = parseInt(cs.fontWeight, 10) || 400;
  return px >= LARGE_BOLD_PX && weight >= 700;
}

// what's actually painted behind this element, including translucent
// backgrounds and opacity, or null when there's an image/gradient we'd be
// guessing about
function backgroundFor(el, cache) {
  const layers = [];
  let opacity = 1;
  let node = el;

  while (node && node.nodeType === 1) {
    let info = cache.get(node);
    if (!info) {
      const cs = getComputedStyle(node);
      info = {
        bg: toRGBA(cs.backgroundColor),
        image: cs.backgroundImage,
        opacity: parseFloat(cs.opacity),
      };
      cache.set(node, info);
    }

    if (info.image && info.image !== "none") return null;
    if (Number.isFinite(info.opacity)) opacity *= info.opacity;

    if (info.bg && info.bg.a > 0) {
      layers.push(info.bg);
      if (info.bg.a >= 1) break;
    }

    node = node.parentElement;
  }

  let base = layers.pop() ?? { r: 255, g: 255, b: 255, a: 1 };
  if (base.a < 1) base = over(base, { r: 255, g: 255, b: 255, a: 1 }, base.a);

  while (layers.length) {
    const layer = layers.pop();
    base = over(layer, base, layer.a);
  }

  return { bg: base, opacity };
}

// picks which variable to swap in: the closest one that reaches the target,
// trying the text colours first and only falling back to the rest of the
// palette when none of those work
function chooseSwap(tiers, { bg, opacity, shown, ratio, min }) {
  let strongest = null;
  let strongestRatio = ratio;

  for (const tier of tiers) {
    let best = null;
    let bestDistance = Infinity;

    for (const candidate of tier) {
      const blended = over(candidate.color, bg, candidate.color.a * opacity);
      const candidateRatio = contrast(blended, bg);

      // a colour that's the same, or barely better, isn't worth a swap
      if (candidateRatio <= ratio + 0.05 || distance(blended, shown) < 1) continue;

      if (candidateRatio >= min) {
        const d = distance(blended, shown);
        if (d < bestDistance) {
          bestDistance = d;
          best = { name: candidate.name, shown: blended, ratio: candidateRatio };
        }
      } else if (candidateRatio > strongestRatio) {
        strongestRatio = candidateRatio;
        strongest = { name: candidate.name, shown: blended, ratio: candidateRatio };
      }
    }

    if (best) return best;
  }

  return strongest;
}

function check(el, tiers, cache) {
  if (SKIP_TAGS.has(el.tagName)) return;
  if (el.closest(SKIP_SELECTOR)) return;
  // an icon draws with its own colour too, so check it even though it has no
  // text (lucide-style icons paint with currentColor); nothing else inside an
  // <svg> is ours to touch
  const isIcon = el.namespaceURI === SVG_NS && el.localName === "svg";
  if (!isIcon && el.closest("svg")) return;
  if (!isIcon && !hasOwnText(el)) return;
  if (el.checkVisibility && !el.checkVisibility()) return;

  const cs = getComputedStyle(el);

  let fg;
  let min;

  if (isIcon) {
    fg = toRGBA(cs.color);
    if (!fg) return;

    // if the icon hardcodes its own fill/stroke, recolouring it does nothing
    const stroke = toRGBA(cs.stroke);
    const fill = toRGBA(cs.fill);
    const fromColour = [stroke, fill].some((paint) => paint && sameColor(paint, fg));
    if (!fromColour) return;

    min = MIN_RATIO_ICON;
  } else {
    fg = toRGBA(cs.color);
    const fill = toRGBA(cs.getPropertyValue("-webkit-text-fill-color"));
    if (fill && fill.a > 0) fg = fill;
    if (!fg) return;

    min = isLargeText(cs) ? MIN_RATIO_LARGE : MIN_RATIO_TEXT;
  }

  const behind = backgroundFor(el, cache);
  if (!behind) return;

  const { bg, opacity } = behind;
  const shown = over(fg, bg, fg.a * opacity);
  const ratio = contrast(shown, bg);

  // small margin so rounding doesn't cause needless swaps
  if (ratio + 0.02 >= min) return;

  const pick = chooseSwap(tiers, { bg, opacity, shown, ratio, min });
  if (!pick) return;

  applyFix(el, pick.name);

  // an !important rule can beat the inline style; if it did, don't claim a fix
  const after = toRGBA(getComputedStyle(el).color);
  const afterShown = after ? over(after, bg, after.a * opacity) : null;
  if (!afterShown || distance(afterShown, pick.shown) > 2) undoFix(el);
}

/* ------------------------------------------------------------------ apply */

// the inline colour the element had before we touched it, so turning the fix
// off (or re-checking after a theme change) puts it back the way it was
const previousInline = new WeakMap();

function applyFix(el, name) {
  if (!previousInline.has(el)) {
    previousInline.set(el, {
      value: el.style.getPropertyValue("color"),
      priority: el.style.getPropertyPriority("color"),
    });
  }

  el.style.setProperty("color", `var(${name})`);
  el.setAttribute(FIX_ATTR, name);
}

function undoFix(el) {
  const prev = previousInline.get(el);
  previousInline.delete(el);
  el.removeAttribute(FIX_ATTR);

  if (prev && prev.value) el.style.setProperty("color", prev.value, prev.priority);
  else el.style.removeProperty("color");
}

/* ------------------------------------------------------------------ scan  */

function clearFixes() {
  for (const el of document.querySelectorAll(`[${FIX_ATTR}]`)) undoFix(el);
}

function scan() {
  const root = document.body;
  if (!root) return;

  const tiers = collectCandidates();
  if (!tiers.length) return;

  const cache = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);

  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (el.hasAttribute(FIX_ATTR)) {
      // still carrying our colour? nothing to do. if the app restyled it in
      // the meantime, forget the fix and measure it again
      const picked = el.getAttribute(FIX_ATTR);
      if (el.style.getPropertyValue("color").trim() === `var(${picked})`) continue;

      previousInline.delete(el);
      el.removeAttribute(FIX_ATTR);
    }

    check(el, tiers, cache);
  }
}

function schedule(delay = 120) {
  if (!enabled || scheduled) return;

  scheduled = setTimeout(() => {
    scheduled = null;
    if (!enabled) return;

    // clear and re-measure in the same task, so nothing flashes in between
    if (needsRemeasure) {
      needsRemeasure = false;
      clearFixes();
    }

    scan();
  }, delay);
}

function refresh(delay = 80) {
  if (!enabled) return;

  needsRemeasure = true;
  schedule(delay);
}

function watchThemeLink(node) {
  if (node.nodeType !== 1 || node.tagName !== "LINK") return;
  if (!node.rel || !node.rel.includes("stylesheet")) return;

  node.addEventListener("load", () => refresh());
  node.addEventListener("error", () => refresh());
}

/* -------------------------------------------------------------- lifecycle */

function start() {
  if (bodyObserver) return;

  bodyObserver = new MutationObserver((records) => {
    if (records.some((r) => r.addedNodes.length || r.removedNodes.length)) {
      schedule();
    }
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });

  // theme links, quick css, and variables set straight on html/body
  headObserver = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) watchThemeLink(node);
    }
    refresh();
  });
  headObserver.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
  });

  attrObserver = new MutationObserver(() => refresh());
  attrObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style", "class", "data-theme"],
  });
  attrObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ["style", "class", "data-theme"],
  });

  schedule(60);
}

function stop() {
  bodyObserver?.disconnect();
  headObserver?.disconnect();
  attrObserver?.disconnect();
  bodyObserver = headObserver = attrObserver = null;

  if (scheduled) {
    clearTimeout(scheduled);
    scheduled = null;
  }

  needsRemeasure = false;
  clearFixes();
}

export function setContrastFix(on) {
  const next = !!on;
  if (next === enabled) return;

  enabled = next;
  if (enabled) start();
  else stop();
}

export function refreshContrast() {
  refresh(0);
}
