import { createSignal } from "solid-js";
import { tempState } from "../../state.js";

const COSMETICS_API = "https://api.rotur.dev/v3/cosmetics";
const MEMBERSHIP_API = "https://api.rotur.dev/v3";
const STOREFRONT_TTL = 5 * 60 * 1000;

export const AFFILIATE_ID = "app_8e2233f6e4b5a577";

export const COSMETIC_TYPES = [
  { id: "overlay", label: "Overlays" },
  { id: "typing_indicator", label: "Typing" },
  { id: "nameplate", label: "Nameplates" },
  { id: "background", label: "Backgrounds" },
  { id: "profile_overlay", label: "Profile overlays" },
  { id: "wallpaper", label: "Wallpapers" },
];

const [storefront, setStorefront] = createSignal(null);
const [items, setItems] = createSignal([]);
const [loading, setLoading] = createSignal(false);
const [error, setError] = createSignal("");
const [owned, setOwned] = createSignal(new Set());
const [ownedItems, setOwnedItems] = createSignal([]);

const [equipped, setEquipped] = createSignal({});
const [membership, setMembership] = createSignal(null);
const [viewerTier, setViewerTier] = createSignal("");

export {
  storefront,
  items,
  loading,
  error,
  owned,
  ownedItems,
  equipped,
  membership,
  viewerTier,
};

let loadedAt = 0;
let ownedLoadedAt = 0;
let pendingStorefront = null;
let pendingOwned = null;

const authToken = () => tempState.rotur?.token ?? null;

function collectItems(data) {
  const seen = new Set();
  const out = [];
  const add = (item) => {
    if (!item?.id || seen.has(item.id)) return;
    if (item.visibility && item.visibility !== "public") return;
    seen.add(item.id);
    out.push(item);
  };
  for (const collection of data?.collections ?? []) {
    for (const item of collection?.items ?? []) add(item);
  }
  for (const item of data?.individuals ?? []) add(item);
  return out;
}

export function loadStorefront({ force = false } = {}) {
  if (pendingStorefront) return pendingStorefront;
  if (!force && storefront() && Date.now() - loadedAt < STOREFRONT_TTL) {
    return Promise.resolve();
  }

  setLoading(true);
  setError("");
  pendingStorefront = (async () => {
    try {

      const token = authToken();
      const headers = { Accept: "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${COSMETICS_API}/storefront`, { headers });
      if (!res.ok) throw new Error(`Shop request failed (${res.status})`);
      const data = await res.json();
      if (!data || typeof data !== "object") throw new Error("Empty shop response");
      setStorefront(data);
      setItems(collectItems(data));
      loadedAt = Date.now();
    } catch (err) {
      setError(err?.message || "Couldn't load the shop.");
    } finally {
      setLoading(false);
      pendingStorefront = null;
    }
  })();
  return pendingStorefront;
}

export function itemsOfType(type) {
  return items().filter((item) => item.cosmetic_type === type);
}

export function matchesQuery(item, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    item.name?.toLowerCase().includes(q) ||
    item.description?.toLowerCase().includes(q)
  );
}

export function viewerPriceLevel() {
  return storefront()?.viewer_price_level ?? "none";
}

let membershipLoadedAt = 0;
let pendingMembership = null;

export function loadMembership({ force = false } = {}) {
  if (pendingMembership) return pendingMembership;
  if (
    !force &&
    membershipLoadedAt &&
    Date.now() - membershipLoadedAt < STOREFRONT_TTL
  ) {
    return Promise.resolve();
  }

  pendingMembership = (async () => {
    const token = authToken();
    const json = (res) => (res?.ok ? res.json().catch(() => null) : null);
    try {
      const [catalogue, mine] = await Promise.all([
        fetch(`${MEMBERSHIP_API}/membership/benefits`, {
          headers: { Accept: "application/json" },
        })
          .then(json)
          .catch(() => null),
        token
          ? fetch(`${MEMBERSHIP_API}/me/benefits`, {
              headers: {
                Accept: "application/json",
                Authorization: `Bearer ${token}`,
              },
            })
              .then(json)
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      if (catalogue?.tiers) setMembership(catalogue);
      const plan = mine?.subscription;
      if (plan?.tier) {
        setViewerTier(plan.active === false ? "Free" : plan.tier);
      }
      membershipLoadedAt = Date.now();
    } finally {
      pendingMembership = null;
    }
  })();
  return pendingMembership;
}

function tierIndex(tier) {
  return (membership()?.tiers ?? []).findIndex(
    (name) => String(name).toLowerCase() === String(tier ?? "").toLowerCase()
  );
}

function perkValues(appId, perkId) {
  const app = (membership()?.apps ?? []).find((entry) => entry?.id === appId);
  for (const group of app?.groups ?? []) {
    for (const perk of group?.perks ?? []) {
      if (perk?.id === perkId) return perk?.values ?? [];
    }
  }
  return [];
}

function percentOf(value) {
  const match = /(\d+(?:\.\d+)?)\s*%/.exec(String(value ?? ""));
  return match ? Math.min(100, parseFloat(match[1])) / 100 : 0;
}

export function tierDiscount(tier) {
  const idx = tierIndex(tier);
  if (idx < 0) return 0;
  return percentOf(perkValues("rotur", "memberPrices")[idx]);
}

export function viewerTierName() {
  const plan = viewerTier();
  if (plan) return plan;
  const level = viewerPriceLevel();
  if (level === "pro") return "Pro";
  if (level === "member" || level === "plus" || level === "lite") return "Plus";
  return "Free";
}

export function viewerDiscount() {
  const discount = tierDiscount(viewerTierName());
  if (discount) return discount;
  const tier = viewerTierName();
  if (tier === "Pro") return 0.35;
  if (tier === "Plus" || tier === "Lite") return 0.2;
  return 0;
}

export function viewerPrice(item) {
  if (!item) return 0;
  if (item.pricing_type !== "paid") return 0;
  const base = item.price ?? 0;
  if (!base) return 0;
  const discount = viewerDiscount();
  if (!discount) return base;

  if (viewerTierName() === "Pro" && Number.isFinite(item.pro_price)) {
    return item.pro_price;
  }
  if (Number.isFinite(item.member_price)) return item.member_price;
  return Math.round(base * (1 - discount));
}

export function basePrice(item) {
  return item?.pricing_type === "paid" ? (item.price ?? 0) : 0;
}

export function splitOf(item, price) {
  if (!price) return { creator: 0, platform: 0 };
  const pct = Number(item?.creator_pct) || 0;
  const creator = Math.round((price * pct) / 100);
  return { creator, platform: price - creator };
}

export function grantedScopes() {
  const scope = tempState.rotur?.session?.current?.scope;
  if (typeof scope !== "string") return null;
  return scope.split(/\s+/).filter(Boolean);
}

export function hasScope(scope) {
  const granted = grantedScopes();

  if (!granted) return true;
  const app = scope.split(":")[0];
  return (
    granted.includes(scope) || granted.includes("*") || granted.includes(`${app}:*`)
  );
}

export async function requestPermission(scope) {
  const rotur = tempState.rotur;
  if (!rotur?.token) throw new Error("Sign in with Rotur first.");
  await rotur.signIn({ scope: [scope] });
}

function permissionFrom(data, fallback) {
  if (typeof data?.permission === "string" && data.permission) {
    return data.permission;
  }
  const text = `${data?.error ?? ""} ${data?.message ?? ""}`;
  const match = /lacks permission:\s*([a-z0-9:_-]+)/i.exec(text);
  if (match) return match[1];
  if (/lacks permission/i.test(text)) return fallback;
  return "";
}

export function isOwned(id) {
  return owned().has(id);
}

export function equippedIn(type) {
  return equipped()[type] ?? null;
}

export function isEquipped(item) {
  return !!item?.id && equippedIn(item.cosmetic_type) === item.id;
}

export function loadOwned({ force = false } = {}) {
  if (pendingOwned) return pendingOwned;
  const token = authToken();
  if (!token) {
    setOwned(new Set());
    setOwnedItems([]);
    return Promise.resolve();
  }
  if (!force && ownedLoadedAt && Date.now() - ownedLoadedAt < STOREFRONT_TTL) {
    return Promise.resolve();
  }

  pendingOwned = (async () => {
    try {
      const res = await fetch(`${COSMETICS_API}/mine`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const ids = new Set();
      const list = [];
      for (const item of data?.owned_cosmetics ?? []) {
        if (!item?.id || ids.has(item.id)) continue;
        ids.add(item.id);
        list.push(item);
      }
      setOwned(ids);
      setOwnedItems(list);

      const active = {};
      for (const [slot, value] of Object.entries(data?.active_cosmetics ?? {})) {
        const id = typeof value === "string" ? value : value?.id;
        if (id) active[slot] = id;
      }
      setEquipped(active);
      ownedLoadedAt = Date.now();
    } catch {

    } finally {
      pendingOwned = null;
    }
  })();
  return pendingOwned;
}

export function refreshOwned() {
  ownedLoadedAt = 0;
  return loadOwned({ force: true });
}

function purchaseError(data, status) {
  const code = data?.code;
  if (code === "price_changed") {
    const next = data?.price ?? data?.new_price ?? data?.expected_price;
    return next != null
      ? `The price changed to ${next} credits. Buy again to accept it.`
      : "The price changed. Buy again to accept it.";
  }
  return (
    data?.error ||
    data?.message ||
    (status === 403
      ? "Rotur refused the purchase. Sign in again to allow buying cosmetics."
      : `Purchase failed (${status})`)
  );
}

export async function equipCosmetic(item) {
  const token = authToken();
  if (!token) throw new Error("Sign in to Rotur to equip cosmetics.");
  const res = await fetch(
    `${COSMETICS_API}/equipped/${encodeURIComponent(item.id)}`,
    {
      method: "PUT",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(
      data?.error ||
        data?.message ||
        (res.status === 403
          ? "You can't equip this cosmetic right now."
          : `Couldn't equip it (${res.status})`)
    );
    err.permission = permissionFrom(data, "cosmetics:equip");
    throw err;
  }
  setEquipped((prev) => ({ ...prev, [item.cosmetic_type]: item.id }));
  return data ?? {};
}

export async function unequipCosmetic(type) {
  const token = authToken();
  if (!token) throw new Error("Sign in to Rotur to unequip cosmetics.");
  const res = await fetch(
    `${COSMETICS_API}/equipped/${encodeURIComponent(type)}`,
    {
      method: "DELETE",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(
      data?.error || data?.message || `Couldn't unequip it (${res.status})`
    );
    err.permission = permissionFrom(data, "cosmetics:equip");
    throw err;
  }
  setEquipped((prev) => {
    const next = { ...prev };
    delete next[type];
    return next;
  });
  return data ?? {};
}

export async function purchaseCosmetic(item, expectedPrice) {
  const token = authToken();
  if (!token) throw new Error("Sign in to Rotur to buy cosmetics.");

  const body = { affiliate: AFFILIATE_ID };
  if (Number.isFinite(expectedPrice)) body.expected_price = expectedPrice;

  const res = await fetch(
    `${COSMETICS_API}/${encodeURIComponent(item.id)}/purchase`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    }
  );

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(purchaseError(data, res.status));
    err.status = res.status;
    err.code = data?.code;
    err.data = data;
    err.permission = permissionFrom(data, "cosmetics:buy");
    throw err;
  }

  setOwned((prev) => new Set(prev).add(item.id));
  setOwnedItems((prev) =>
    prev.some((entry) => entry?.id === item.id) ? prev : [...prev, item]
  );
  return data;
}
