import {
  For,
  Show,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import "./theme.css";
import {
  HiOutlineArrowLeft,
  HiOutlineArrowRight,
  HiOutlineMagnifyingGlass,
} from "solid-icons/hi";

import { addTheme, removeTheme, listThemes, resetThemes } from "../../../themeManager";
import ThemeCustomizer from "./customizer/ThemeCustomizer";
import { SettingCheckbox } from "./Settings";

const STRIP_ROWS = 2;
const STRIP_MIN_CARD = 190; // px, keep in sync with .theme-strip in theme.css
const STRIP_GAP = 8; // px, keep in sync with .theme-strip gap

const FILTERS = [
  { id: "all", label: "All" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "colour", label: "Colour" },
];

const isTheme = (theme) => (theme.type ?? "style") === "theme";

const themePath = (theme) => {
  const folder = isTheme(theme) ? "themes" : "mods";
  return `${import.meta.env.BASE_URL}themes/${folder}/${theme.file}`;
};

function parseHex(hex) {
  if (typeof hex !== "string") return null;

  const value = hex.trim().replace("#", "");
  const expanded =
    value.length === 3
      ? value
          .split("")
          .map((c) => c + c)
          .join("")
      : value;

  if (!/^[0-9a-f]{6}$/i.test(expanded)) return null;

  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
}

// fallback for themes in the index without a category
function guessCategory(theme) {
  const rgb = parseHex(theme.preview);
  if (!rgb) return "dark";

  const max = Math.max(rgb.r, rgb.g, rgb.b);
  const min = Math.min(rgb.r, rgb.g, rgb.b);
  const lightness = (max + min) / 510;
  const spread = 1 - Math.abs(2 * lightness - 1);
  const saturation = spread === 0 ? 0 : (max - min) / 255 / spread;

  if (saturation > 0.45) return "colour";
  if (lightness > 0.65) return "light";
  return "dark";
}

const themeCategory = (theme) => theme.category ?? guessCategory(theme);

function ThemeCard(props) {
  const theme = () => props.theme;

  return (
    <div class="theme-card y" classList={{ compact: props.compact }}>
      <div
        class="theme-color"
        style={{
          "background-color": theme().preview ?? "var(--bg-three)",
        }}
      />

      <div class="data y fill">
        <div class="head x">
          <div class="meta y fill">
            <h3>{theme().name}</h3>

            <Show when={theme().author}>
              <p class="author">by {theme().author}</p>
            </Show>
          </div>

          <input
            type="button"
            class="getbtn"
            value={props.enabled ? "Disable" : "Apply"}
            onClick={(e) => {
              e.stopPropagation();
              props.onToggle();
            }}
          />
        </div>

        <Show when={!props.compact && theme().description}>
          <p class="desc">{theme().description}</p>
        </Show>
      </div>
    </div>
  );
}

function ThemeStrip(props) {
  let stripEl;
  const [cols, setCols] = createSignal(1);

  const visibleItems = () =>
    props.items.slice(0, Math.max(0, cols() * STRIP_ROWS - 1));

  onMount(() => {
    const measure = () => {
      const width = stripEl?.clientWidth ?? 0;

      setCols(
        Math.max(
          1,
          Math.floor((width + STRIP_GAP) / (STRIP_MIN_CARD + STRIP_GAP)),
        ),
      );
    };

    const observer = new ResizeObserver(measure);
    observer.observe(stripEl);
    measure();

    onCleanup(() => observer.disconnect());
  });

  return (
    <div class="theme-strip" ref={stripEl} style={{ "--cols": cols() }}>
      <For each={visibleItems()}>
        {(theme) => (
          <ThemeCard
            theme={theme}
            compact
            enabled={props.isEnabled(theme)}
            onToggle={() => props.onToggle(theme)}
          />
        )}
      </For>

      <button
        type="button"
        class="theme-card theme-viewall y"
        onClick={props.onViewAll}
      >
        <div class="viewall-icon x">
          <HiOutlineArrowRight />
        </div>

        <span class="viewall-label">View all ({props.items.length})</span>
      </button>
    </div>
  );
}

function ThemeBrowser(props) {
  const [search, setSearch] = createSignal("");
  const [filter, setFilter] = createSignal("all");

  const isThemes = () => props.section === "themes";

  const list = () => (isThemes() ? props.themes : props.mods);

  const matching = () => {
    const query = search().trim().toLowerCase();

    return list().filter((theme) => {
      if (isThemes() && filter() !== "all" && themeCategory(theme) !== filter()) {
        return false;
      }

      if (!query) return true;

      return [theme.name, theme.author, theme.description].some((field) =>
        field?.toLowerCase().includes(query),
      );
    });
  };

  const countFor = (id) =>
    id === "all"
      ? props.themes.length
      : props.themes.filter((theme) => themeCategory(theme) === id).length;

  return (
    <div class="theme-browser">
      <div class="theme-browser-head x">
        <button
          type="button"
          class="theme-back x"
          aria-label="Back"
          onClick={props.onBack}
        >
          <HiOutlineArrowLeft />
        </button>

        <h2 class="settings_title theme-browser-title">
          {isThemes() ? "All themes" : "All mods"}
        </h2>

        <label class="theme-search x">
          <input
            type="text"
            placeholder={`Search ${props.section}...`}
            value={search()}
            onInput={(e) => setSearch(e.currentTarget.value)}
          />
          <HiOutlineMagnifyingGlass />
        </label>
      </div>

      <Show when={isThemes()}>
        <div class="theme-pills x">
          <For each={FILTERS}>
            {(f) => (
              <button
                type="button"
                class="theme-pill"
                classList={{ active: filter() === f.id }}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                <span class="theme-pill-count">{countFor(f.id)}</span>
              </button>
            )}
          </For>
        </div>
      </Show>

      <Show
        when={matching().length > 0}
        fallback={<p class="theme-empty">Nothing matches that search.</p>}
      >
        <div class="theme-grid">
          <For each={matching()}>
            {(theme) => (
              <ThemeCard
                theme={theme}
                enabled={props.isEnabled(theme)}
                onToggle={() => props.onToggle(theme)}
              />
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

export default function ThemeSettings() {
  const [themes, setThemes] = createSignal([]);
  const [enabledThemes, setEnabledThemes] = createSignal([]);
  const [openSection, setOpenSection] = createSignal(null);

  const themeList = () => themes().filter(isTheme);
  const modList = () => themes().filter((theme) => !isTheme(theme));

  const refreshEnabled = () => setEnabledThemes(listThemes());

  const isEnabled = (theme) => enabledThemes().includes(themePath(theme));

  const toggleTheme = (theme) => {
    const path = themePath(theme);

    if (isEnabled(theme)) {
      removeTheme(path);
    } else {
      addTheme(path);
    }

    refreshEnabled();
  };

  const removeAllThemes = () => {
    resetThemes();
    refreshEnabled();
  };

  onMount(async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}themes/index.json`);
    setThemes(await res.json());

    refreshEnabled();
  });

  return (
    <Show
      when={openSection()}
      fallback={
        <>
          <h2 class="settings_title">Appearance</h2>

          <p class="settings_subt">
            Mix themes or mods, then tweak colors, font, gaps and raw CSS below.
          </p>

          <h3 class="theme-section-head x">
            Themes
            <span class="theme-section-count">{themeList().length}</span>
            <Show when={enabledThemes().length > 0}>
              <button
                type="button"
                class="theme-clear-btn"
                onClick={removeAllThemes}
              >
                Remove all
              </button>
            </Show>
          </h3>

          <ThemeStrip
            items={themeList()}
            isEnabled={isEnabled}
            onToggle={toggleTheme}
            onViewAll={() => setOpenSection("themes")}
          />

          <h3 class="theme-section-head x">
            Mods
            <span class="theme-section-count">{modList().length}</span>
          </h3>

          <ThemeStrip
            items={modList()}
            isEnabled={isEnabled}
            onToggle={toggleTheme}
            onViewAll={() => setOpenSection("mods")}
          />

          <h3 class="theme-section-head x">Customize</h3>

          <div class="settings_item x">
            <div class="settings_section_label y">
              <span>Fix low contrast text</span>
              <small>
                Text that's too hard to read gets swapped to the closest theme
                colour that isn't.
              </small>
            </div>
            <SettingCheckbox setting="autoContrast" />
          </div>

          <ThemeCustomizer />
        </>
      }
    >
      {(section) => (
        <ThemeBrowser
          section={section()}
          themes={themeList()}
          mods={modList()}
          isEnabled={isEnabled}
          onToggle={toggleTheme}
          onBack={() => setOpenSection(null)}
        />
      )}
    </Show>
  );
}
