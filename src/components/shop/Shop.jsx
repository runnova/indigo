import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import {
  HiOutlineArrowPath,
  HiOutlineCheck,
  HiOutlineChevronLeft,
  HiOutlineChevronRight,
  HiOutlineShoppingBag,
  HiOutlineXMark,
} from "solid-icons/hi";
import SearchBox from "../utility/SearchBox.jsx";
import { tempState } from "../../state.js";
import { avatarUrl } from "../../core/avatars.js";
import { refreshUserCosmetics } from "../../core/cosmetics.js";
import {
  COSMETIC_TYPES,
  basePrice,
  equipCosmetic,
  error as shopError,
  hasScope,
  isEquipped,
  isOwned,
  itemsOfType,
  loadMembership,
  loadOwned,
  loadStorefront,
  loading as shopLoading,
  matchesQuery,
  ownedItems,
  purchaseCosmetic,
  requestPermission,
  splitOf,
  unequipCosmetic,
  viewerDiscount,
  viewerPrice,
  viewerTierName,
} from "./shop.js";
import "./shop.css";

const previewSource = (item) => item?.image_url || item?.thumb_url || "";
const dialogSource = (item) => item?.image_url || item?.thumb_url || "";

function formatCredits(amount) {
  return `${amount} ${amount === 1 ? "credit" : "credits"}`;
}

async function withPermission(scope, run) {
  if (!hasScope(scope)) await requestPermission(scope);
  try {
    return await run();
  } catch (e) {
    if (!e?.permission) throw e;
    await requestPermission(e.permission);
    return await run();
  }
}

function priceColor(amount) {
  const t = Math.min(1, Math.max(0, amount) / 100);
  const hue = 140 - 140 * t;
  return `hsl(${hue} 85% 62%)`;
}

function CosmeticPreview(props) {
  let el;
  const item = () => props.item;
  const [visible, setVisible] = createSignal(false);
  const typing = () =>
    item().cosmetic_type === "typing_indicator" && !previewSource(item());
  const rawSrc = () => (props.large ? dialogSource(item()) : previewSource(item()));
  const src = () => (visible() ? rawSrc() : "");
  const video = () => /\.(mp4|webm)$/i.test(rawSrc());

  const pfp = () =>
    item().cosmetic_type === "overlay" && tempState.conn?.me?.()?.username
      ? avatarUrl(tempState.conn.me().username, { pfp: tempState.conn.me().pfp })
      : "";

  onMount(() => {
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  return (
    <div
      ref={el}
      class="shop_preview"
      classList={{
        [`shop_preview_${item().cosmetic_type}`]: true,
        shop_preview_large: !!props.large,
      }}
    >
      <Show
        when={!typing()}
        fallback={
          <span class="shop_typing">
            <span class="shop_typing_name">
              {tempState.conn?.me?.()?.username ?? "someone"}
            </span>{" "}
            {item().typing_text || "is typing"}
          </span>
        }
      >
        <Show
          when={rawSrc()}
          fallback={<span class="shop_preview_none">no artwork</span>}
        >
          <Show when={visible()}>

            <div class="shop_overlay_stack">
              <Show when={pfp()}>
                <img
                  class="shop_preview_pfp"
                  src={pfp()}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                />
              </Show>
              <Show
                when={video()}
                fallback={
                  <img
                    class="shop_overlay_art"
                    src={src()}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                  />
                }
              >
                <video
                  class="shop_overlay_art"
                  src={src()}
                  muted
                  loop
                  autoplay
                  playsinline
                  preload="metadata"
                  ref={(node) => {

                    node.muted = true;
                    node.play?.()?.catch?.(() => {});
                  }}
                />
              </Show>
            </div>
          </Show>
        </Show>
      </Show>
    </div>
  );
}

function PriceTag(props) {
  const price = () => viewerPrice(props.item);
  const base = () => basePrice(props.item);
  const free = () => !(props.item.pricing_type === "paid" && price());

  return (
    <Show
      when={!free()}
      fallback={
        <span class="shop_price shop_price_free" style={{ color: priceColor(0) }}>
          Free
        </span>
      }
    >
      <span class="shop_price" style={{ color: priceColor(price()) }}>
        <Show when={base() > price()}>
          <s class="shop_price_base">{base()}</s>
        </Show>
        {price()}
        <small>cr</small>
      </span>
    </Show>
  );
}

function ShopCard(props) {
  const item = () => props.item;

  return (
    <button
      class="shop_card"
      onClick={() => props.onOpen(item())}
      title={item().name}
    >
      <CosmeticPreview item={item()} />
      <div class="data">
        <div class="shop_card_text">
          <span class="shop_card_name">{item().name}</span>
          <span class="shop_card_author">{item().creator}</span>
        </div>
        <Show
          when={isOwned(item().id)}
          fallback={<PriceTag item={item()} />}
        >
          <span class="shop_owned" title="You own this">
            <HiOutlineCheck />
          </span>
        </Show>
      </div>
    </button>
  );
}

function ShopSection(props) {

  const collapsedCount = () => Math.max(1, props.columns - 1);
  const shown = () =>
    props.expanded ? props.items : props.items.slice(0, collapsedCount());
  const hidden = () => props.items.length > collapsedCount();

  return (
    <section class="shop_section">
      <header class="shop_section_header">
        <Show when={props.expanded && hidden()}>
          <button
            class="shop_section_toggle"
            title="Back to the shop"
            onClick={() => props.onToggle(props.id)}
          >
            <HiOutlineChevronLeft /> back
          </button>
        </Show>
        <h2>{props.label}</h2>
        <span class="shop_section_count">{props.items.length}</span>
      </header>
      <div class="shop_row">
        <For each={shown()}>
          {(item) => <ShopCard item={item} onOpen={props.onOpen} />}
        </For>
        <Show when={!props.expanded && hidden()}>
          <button
            class="shop_card shop_view_all"
            onClick={() => props.onToggle(props.id)}
          >
            <span class="shop_view_all_icon">
              <HiOutlineChevronRight />
            </span>
            <div class="data">
              <div class="shop_card_text">
                <span class="shop_card_name">View all</span>
                <span class="shop_card_author">
                  {props.items.length} {props.label.toLowerCase()}
                </span>
              </div>
            </div>
          </button>
        </Show>
      </div>
    </section>
  );
}

function availabilityNote(item) {
  if (!item) return "";
  if (item.grant_only) return "Only given out by Rotur, not for sale.";
  if (item.gold_top3) return "Only for the top 3 Gold holders.";
  if (item.required_gold > 0) return `Unlocks at ${item.required_gold} Gold.`;
  if (item.status && item.status !== "available") return `Currently ${item.status}.`;
  return "";
}

function ItemDialog(props) {
  let ref;
  const item = () => props.item;
  const [buying, setBuying] = createSignal(false);
  const [err, setErr] = createSignal("");
  const [receipt, setReceipt] = createSignal(null);
  const [priceOverride, setPriceOverride] = createSignal(null);
  const [equipping, setEquipping] = createSignal(false);

  onMount(() => {
    ref?.showModal();
    loadOwned();
  });
  onCleanup(() => ref?.close?.());

  const price = () => priceOverride() ?? viewerPrice(item());
  const base = () => basePrice(item());
  const paid = () => item().pricing_type === "paid" && price() > 0;
  const signedIn = () => !!tempState.rotur?.token;
  const owned = () => !!receipt() || isOwned(item().id);
  const equipped = () => isEquipped(item());
  const note = () => availabilityNote(item());

  const split = createMemo(() => {
    const r = receipt();
    if (r) {
      return {
        creator: r.creator_share ?? 0,
        platform: r.platform_share ?? 0,
      };
    }
    return splitOf(item(), price());
  });

  const discountLabel = () => {
    if (!paid() || base() <= price()) return "";
    const tier = viewerTierName();
    const name =
      tier === "Free" ? "Discounted" : tier === "Lite" ? "Member price" : `${tier} price`;
    const pct = Math.round(viewerDiscount() * 100);
    return pct ? `${name} · ${pct}% off` : name;
  };

  async function buy() {
    if (buying()) return;
    setBuying(true);
    setErr("");
    try {
      const result = await withPermission("cosmetics:buy", () =>
        purchaseCosmetic(item(), price())
      );
      setReceipt(result ?? {});
      loadStorefront();
    } catch (e) {
      if (e?.code === "price_changed") {
        const next = e.data?.price ?? e.data?.new_price ?? e.data?.expected_price;
        if (Number.isFinite(next)) setPriceOverride(next);
      }
      setErr(e?.message || "Purchase failed.");
    } finally {
      setBuying(false);
    }
  }

  async function toggleEquip() {
    if (equipping()) return;
    setEquipping(true);
    setErr("");
    try {
      await withPermission("cosmetics:equip", () =>
        equipped()
          ? unequipCosmetic(item().cosmetic_type)
          : equipCosmetic(item())
      );

      refreshUserCosmetics(tempState.conn?.me?.()?.username);
    } catch (e) {
      setErr(e?.message || "Couldn't change what's equipped.");
    } finally {
      setEquipping(false);
    }
  }

  return (
    <dialog
      ref={ref}
      class="dlg shop_dialog"
      onClick={(e) => e.target === ref && props.onClose()}
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
    >
      <div class="shop_dialog_body">
        <header class="shop_dialog_header">
          <div class="shop_dialog_title">
            <h3>{item().name}</h3>
            <span class="shop_dialog_author">by {item().creator}</span>
          </div>
          <button
            class="shop_dialog_close"
            aria-label="Close"
            onClick={props.onClose}
          >
            <HiOutlineXMark />
          </button>
        </header>

        <div class="shop_dialog_content">
          <div class="shop_dialog_preview">
            <CosmeticPreview item={item()} large />
          </div>

          <div class="shop_dialog_details">
            <Show when={item().description}>
              <p class="shop_dialog_desc">{item().description}</p>
            </Show>

            <Show when={!owned() || receipt()}>
            <div class="shop_split">
              <Show
                when={paid()}
                fallback={
                  <div class="shop_split_row">
                    <span>Cost</span>
                    <span class="shop_split_value">Free</span>
                  </div>
                }
              >
                <div class="shop_split_row">
                  <span>
                    You pay
                    <Show when={discountLabel()}>
                      <small class="shop_split_note">
                        {discountLabel()}
                        <Show when={base() > price()}>
                          {" "}
                          (normally {base()})
                        </Show>
                      </small>
                    </Show>
                  </span>
                  <span
                    class="shop_split_value"
                    style={{ color: priceColor(price()) }}
                  >
                    {formatCredits(price())}
                  </span>
                </div>
                <div class="shop_split_row">
                  <span>{item().creator} gets</span>
                  <span class="shop_split_value">
                    {split().creator
                      ? formatCredits(split().creator)
                      : "some love"}
                  </span>
                </div>
                <div class="shop_split_row">
                  <span>Rotur gets</span>
                  <span class="shop_split_value">
                    {formatCredits(split().platform)}
                  </span>
                </div>
              </Show>
              <Show when={receipt()?.new_total != null}>
                <div class="shop_split_row shop_split_total">
                  <span>Your balance after</span>
                  <span class="shop_split_value">
                    {formatCredits(receipt().new_total)}
                  </span>
                </div>
              </Show>
            </div>
            </Show>

            <Show when={note()}>
              <div class="shop_dialog_notice">{note()}</div>
            </Show>

            <Show when={err()}>
              <div class="shop_dialog_notice shop_dialog_error">{err()}</div>
            </Show>

            <Show when={receipt()}>
              <div class="shop_dialog_notice shop_dialog_done">
                {receipt().message || "Bought! It's in your inventory now."}
              </div>
            </Show>

            <div class="shop_dialog_actions">
              <Show
                when={!owned()}
                fallback={
                  <>
                    <button class="shop_buy shop_buy_done" disabled>
                      {receipt() ? "Bought" : "Owned"}
                    </button>
                    <Show when={signedIn()}>
                      <button
                        class="shop_equip"
                        disabled={equipping()}
                        onClick={toggleEquip}
                      >
                        {equipping()
                          ? "Working..."
                          : equipped()
                            ? "Unequip"
                            : "Equip"}
                      </button>
                    </Show>
                  </>
                }
              >
                <Show
                  when={signedIn()}
                  fallback={
                    <span class="shop_dialog_hint">
                      Sign in to Rotur to buy cosmetics.
                    </span>
                  }
                >
                  <button
                    class="shop_buy"
                    disabled={buying() || !!note()}
                    onClick={buy}
                  >
                    {buying()
                      ? "Buying..."
                      : paid()
                        ? `Buy for ${formatCredits(price())}`
                        : "Claim for free"}
                  </button>
                </Show>
              </Show>
              <button class="shop_dialog_cancel" onClick={props.onClose}>
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}

export default function Shop() {
  let pageEl;
  const [query, setQuery] = createSignal("");
  const [expanded, setExpanded] = createSignal(null);
  const [selected, setSelected] = createSignal(null);
  const [columns, setColumns] = createSignal(5);

  const sections = createMemo(() => {
    const q = query();
    const types = COSMETIC_TYPES.map((type) => ({
      ...type,
      items: itemsOfType(type.id).filter((item) => matchesQuery(item, q)),
    })).filter((section) => section.items.length > 0);

    const mine = ownedItems().filter((item) => matchesQuery(item, q));
    return mine.length
      ? [{ id: "owned", label: "Owned", items: mine }, ...types]
      : types;
  });

  const measureColumns = () => {
    const row = pageEl?.querySelector(".shop_row");
    if (!row) return;
    const tracks = getComputedStyle(row).gridTemplateColumns;
    if (!tracks || tracks === "none") return;
    const count = tracks.split(" ").filter(Boolean).length;
    if (count > 0 && count !== columns()) setColumns(count);
  };

  onMount(() => {
    loadStorefront();
    loadMembership();
    loadOwned();
    measureColumns();
    const observer = new ResizeObserver(measureColumns);
    if (pageEl) observer.observe(pageEl);
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    sections();
    measureColumns();
  });
  onCleanup(() => setSelected(null));

  const isEmpty = () =>
    !shopLoading() && !shopError() && sections().length === 0;

  const openSectionId = () => {
    const id = expanded();
    return sections().some((section) => section.id === id) ? id : null;
  };

  const toggleSection = (id) =>
    setExpanded((prev) => (prev === id ? null : id));

  return (
    <>
      <div class="topbar">
        <div class="channelbar x">
          <HiOutlineShoppingBag style={{ transform: "translateY(-1px)" }} />
          <span>Shop</span>
          <div class="inpgrp x fill">
            <SearchBox
              class="fill"
              inputClass="message_search_input"
              placeholder="Search cosmetics..."
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
            <button
              title="Refresh shop"
              aria-label="Refresh shop"
              disabled={shopLoading()}
              onClick={() => {
                loadStorefront({ force: true });
                loadMembership({ force: true });
                loadOwned({ force: true });
              }}
            >
              <HiOutlineArrowPath classList={{ shop_spin: shopLoading() }} />
            </button>
          </div>
        </div>
      </div>

      <div class="x fill server_content_box shop">
        <div class="shop_page y fill" ref={pageEl}>
          <Show when={shopLoading() && sections().length === 0}>
            <div class="shop_notice">
              <span class="loader_spinner"></span>
              <span>Loading the shop...</span>
            </div>
          </Show>

          <Show when={shopError()}>
            <div class="shop_notice shop_notice_error">
              {shopError()}
              <button onClick={() => loadStorefront({ force: true })}>
                Try again
              </button>
            </div>
          </Show>

          <Show when={isEmpty()}>
            <div class="shop_notice">
              <Show
                when={query().trim()}
                fallback="Nothing in the shop right now."
              >
                Nothing in the shop matches "{query().trim()}".
              </Show>
            </div>
          </Show>

          <For each={sections()}>
            {(section) => (
              <Show when={!openSectionId() || openSectionId() === section.id}>
                <ShopSection
                  id={section.id}
                  label={section.label}
                  items={section.items}
                  columns={columns()}
                  expanded={openSectionId() === section.id}
                  onToggle={toggleSection}
                  onOpen={setSelected}
                />
              </Show>
            )}
          </For>
        </div>
      </div>

      <Show when={selected()}>
        {(item) => <ItemDialog item={item()} onClose={() => setSelected(null)} />}
      </Show>
    </>
  );
}
