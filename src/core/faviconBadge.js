const BASE = import.meta.env.BASE_URL;

let sourcePromise = null;
let originalHref = null;
let unreadCount = 0;
let appliedHref = null;
let generation = 0;

function iconLink() {
  if (typeof document === "undefined") return null;
  let link = document.querySelector('link[rel~="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  return link;
}

function loadSource() {
  if (!sourcePromise) {
    sourcePromise = fetch(`${BASE}icon_small.svg`)
      .then((res) => (res.ok ? res.text() : ""))
      .catch(() => "");
  }
  return sourcePromise;
}

function cssVar(name, fallback) {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

function escapeAttr(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function withUnreadDot(svg) {
  const color = escapeAttr(cssVar("--fg-one", "#8d2aff"));
  const dot = `<circle cx="78" cy="78" r="21" fill="${color}" stroke-width="9"/>`;
  const end = svg.lastIndexOf("</svg>");
  if (end === -1) return "";
  return `${svg.slice(0, end)}${dot}${svg.slice(end)}`;
}

function apply() {
  const link = iconLink();
  if (!link) return;
  if (originalHref === null) originalHref = link.getAttribute("href");

  if (unreadCount <= 0) {
    if (appliedHref !== null) {
      link.setAttribute("href", originalHref ?? `${BASE}icon_small.svg`);
      link.setAttribute("type", "image/svg+xml");
      appliedHref = null;
    }
    return;
  }

  const token = ++generation;
  loadSource().then((svg) => {
    if (token !== generation || unreadCount <= 0) return;
    const withDot = svg ? withUnreadDot(svg) : "";
    if (!withDot) return;
    const href = `data:image/svg+xml,${encodeURIComponent(withDot)}`;
    if (href === appliedHref) return;
    appliedHref = href;
    link.setAttribute("type", "image/svg+xml");
    link.setAttribute("href", href);
  });
}

export function updateFaviconUnread(count) {
  unreadCount = count ?? 0;
  apply();
}

export function refreshFaviconUnreadColor() {
  if (unreadCount > 0) apply();
}
