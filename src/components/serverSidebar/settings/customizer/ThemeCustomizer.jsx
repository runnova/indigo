import { createSignal, onMount, For, Show } from "solid-js";
import { quickCss, setQuickCss } from "../../../../themeManager";
import QuickCssPanel from "../Customize.jsx";
import "./style.css";

const START_MARKER = "/* @indigo-custom-theme start */";
const END_MARKER = "/* @indigo-custom-theme end */";

const FONT_START_MARKER = "/* @indigo-custom-font start */";
const FONT_END_MARKER = "/* @indigo-custom-font end */";

const SYSTEM_FONT_VALUE = "system-default";
const DEFAULT_FONT_SIZE = "16px";

const FONT_OPTIONS = [
  { id: SYSTEM_FONT_VALUE, label: "System Font", family: null, googleName: null },
  { id: "inter", label: "Inter", family: "'Inter', sans-serif", googleName: "Inter:wght@400;500;600;700" },
  { id: "roboto", label: "Roboto", family: "'Roboto', sans-serif", googleName: "Roboto:wght@400;500;700" },
  { id: "poppins", label: "Poppins", family: "'Poppins', sans-serif", googleName: "Poppins:wght@400;500;600;700" },
  { id: "jetbrains-mono", label: "JetBrains Mono", family: "'JetBrains Mono', monospace", googleName: "JetBrains+Mono:wght@400;500;700" },
  { id: "lora", label: "Lora", family: "'Lora', serif", googleName: "Lora:wght@400;500;600;700" },
  { id: "open-sans", label: "Open Sans", family: "'Open Sans', sans-serif", googleName: "Open+Sans:wght@400;500;600;700" },
  { id: "montserrat", label: "Montserrat", family: "'Montserrat', sans-serif", googleName: "Montserrat:wght@400;500;600;700" },
  { id: "nunito", label: "Nunito", family: "'Nunito', sans-serif", googleName: "Nunito:wght@400;500;600;700" },
  { id: "nunito-sans", label: "Nunito Sans", family: "'Nunito Sans', sans-serif", googleName: "Nunito+Sans:wght@400;500;600;700" },
  { id: "raleway", label: "Raleway", family: "'Raleway', sans-serif", googleName: "Raleway:wght@400;500;600;700" },
  { id: "work-sans", label: "Work Sans", family: "'Work Sans', sans-serif", googleName: "Work+Sans:wght@400;500;600;700" },
  { id: "manrope", label: "Manrope", family: "'Manrope', sans-serif", googleName: "Manrope:wght@400;500;600;700" },
  { id: "outfit", label: "Outfit", family: "'Outfit', sans-serif", googleName: "Outfit:wght@400;500;600;700" },
  { id: "sora", label: "Sora", family: "'Sora', sans-serif", googleName: "Sora:wght@400;500;600;700" },
  { id: "dm-sans", label: "DM Sans", family: "'DM Sans', sans-serif", googleName: "DM+Sans:wght@400;500;600;700" },
  { id: "noto-sans", label: "Noto Sans", family: "'Noto Sans', sans-serif", googleName: "Noto+Sans:wght@400;500;600;700" },
  { id: "space-grotesk", label: "Space Grotesk", family: "'Space Grotesk', sans-serif", googleName: "Space+Grotesk:wght@400;500;600;700" },
  { id: "plus-jakarta-sans", label: "Plus Jakarta Sans", family: "'Plus Jakarta Sans', sans-serif", googleName: "Plus+Jakarta+Sans:wght@400;500;600;700" },
  { id: "lexend", label: "Lexend", family: "'Lexend', sans-serif", googleName: "Lexend:wght@400;500;600;700" },
  { id: "rubik", label: "Rubik", family: "'Rubik', sans-serif", googleName: "Rubik:wght@400;500;600;700" },
  { id: "karla", label: "Karla", family: "'Karla', sans-serif", googleName: "Karla:wght@400;500;600;700" },
  { id: "figtree", label: "Figtree", family: "'Figtree', sans-serif", googleName: "Figtree:wght@400;500;600;700" },
  { id: "urbanist", label: "Urbanist", family: "'Urbanist', sans-serif", googleName: "Urbanist:wght@400;500;600;700" },
  { id: "quicksand", label: "Quicksand", family: "'Quicksand', sans-serif", googleName: "Quicksand:wght@400;500;600;700" },
  { id: "mulish", label: "Mulish", family: "'Mulish', sans-serif", googleName: "Mulish:wght@400;500;600;700" },
  { id: "cabin", label: "Cabin", family: "'Cabin', sans-serif", googleName: "Cabin:wght@400;500;600;700" },
  { id: "barlow", label: "Barlow", family: "'Barlow', sans-serif", googleName: "Barlow:wght@400;500;600;700" },
  { id: "ibm-plex-sans", label: "IBM Plex Sans", family: "'IBM Plex Sans', sans-serif", googleName: "IBM+Plex+Sans:wght@400;500;600;700" },
  { id: "ibm-plex-mono", label: "IBM Plex Mono", family: "'IBM Plex Mono', monospace", googleName: "IBM+Plex+Mono:wght@400;500;600;700" },
  { id: "fira-code", label: "Fira Code", family: "'Fira Code', monospace", googleName: "Fira+Code:wght@400;500;600;700" },
  { id: "source-code-pro", label: "Source Code Pro", family: "'Source Code Pro', monospace", googleName: "Source+Code+Pro:wght@400;500;600;700" },
  { id: "playfair-display", label: "Playfair Display", family: "'Playfair Display', serif", googleName: "Playfair+Display:wght@400;500;600;700" },
  { id: "merriweather", label: "Merriweather", family: "'Merriweather', serif", googleName: "Merriweather:wght@400;700" },
  { id: "pt-serif", label: "PT Serif", family: "'PT Serif', serif", googleName: "PT+Serif:wght@400;700" },
  { id: "crimson-pro", label: "Crimson Pro", family: "'Crimson Pro', serif", googleName: "Crimson+Pro:wght@400;500;600;700" },
  { id: "libre-baskerville", label: "Libre Baskerville", family: "'Libre Baskerville', serif", googleName: "Libre+Baskerville:wght@400;700" },
  { id: "josefin-sans", label: "Josefin Sans", family: "'Josefin Sans', sans-serif", googleName: "Josefin+Sans:wght@400;500;600;700" },
  { id: "comfortaa", label: "Comfortaa", family: "'Comfortaa', sans-serif", googleName: "Comfortaa:wght@400;500;600;700" },
  { id: "archivo", label: "Archivo", family: "'Archivo', sans-serif", googleName: "Archivo:wght@400;500;600;700" },
  { id: "epilogue", label: "Epilogue", family: "'Epilogue', sans-serif", googleName: "Epilogue:wght@400;500;600;700" },
  { id: "red-hat-display", label: "Red Hat Display", family: "'Red Hat Display', sans-serif", googleName: "Red+Hat+Display:wght@400;500;600;700" }
];

const GROUPS = [
  {
    id: "highlights",
    label: "Highlights",
    comment: "Highlights",
    vars: [
      { key: "--hl-one", label: "Highlight 1", default: "rgb(141, 42, 255)" },
      { key: "--hl-two", label: "Highlight 2", default: "rgb(207, 164, 255)" },
      { key: "--hl-three", label: "Highlight 3", default: "rgb(84, 0, 180)" },
      { key: "--hl-four", label: "Highlight 4", default: "rgb(45 29 63)" }
    ]
  },
  {
    id: "bg",
    label: "Background",
    comment: "Background",
    vars: [
      { key: "--bg-one", label: "Background 1", default: "#010101" },
      { key: "--bg-two", label: "Background 2", default: "#0D0D0D" },
      { key: "--bg-three", label: "Background 3", default: "#1d1d1d" },
      { key: "--bg-four", label: "Background 4", default: "#3a3a3a" }
    ]
  },
  {
    id: "fg",
    label: "Foreground",
    comment: "Foreground",
    vars: [
      { key: "--fg-one", label: "Foreground 1", default: "#ffffff" },
      { key: "--fg-two", label: "Foreground 2", default: "#ffffff7a" },
      { key: "--fg-dim", label: "Foreground Dim", default: "#ffffffb7" },
      { key: "--fg-three", label: "Foreground 3", default: "rgb(207, 164, 255)" }
    ]
  }
];

const GAP_VARS = [
  { key: "--gap-big", label: "Gap Big", default: "1em" },
  { key: "--gap-mid", label: "Gap Mid", default: ".5em" },
  { key: "--gap-tiny", label: "Gap Tiny", default: ".3em" },
  { key: "--gap-min", label: "Gap Min", default: ".2em" }
];

const GAP_PRESETS = [
  {
    id: "compact",
    label: "Compact",
    values: {
      "--gap-big": ".5em",
      "--gap-mid": ".3em",
      "--gap-tiny": ".2em",
      "--gap-min": ".1em"
    }
  },
  {
    id: "medium",
    label: "Medium",
    values: {
      "--gap-big": "1em",
      "--gap-mid": ".5em",
      "--gap-tiny": ".3em",
      "--gap-min": ".2em"
    }
  },
  {
    id: "spacious",
    label: "Spacious",
    values: {
      "--gap-big": "1.5em",
      "--gap-mid": ".75em",
      "--gap-tiny": ".45em",
      "--gap-min": ".3em"
    }
  }
];

function gapValuesMatch(current, preset) {
  return GAP_VARS.every((v) => {
    const a = parseFloat(current[v.key]);
    const b = parseFloat(preset.values[v.key]);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 0.001;
  });
}

function clamp255(n) {
  return Math.min(255, Math.max(0, n));
}

function hexToRgb(hex) {
  let h = String(hex).trim().replace("#", "");
  if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  let a = 1;
  if (h.length === 8) a = parseInt(h.slice(6, 8), 16) / 255;
  return { r, g, b, a };
}

function rgbToHex(r, g, b) {
  const toHex = (n) => clamp255(Math.round(n)).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseColorValue(value) {
  if (!value) return null;
  const v = value.trim();

  if (v.startsWith("#")) {
    const rgb = hexToRgb(v);
    if (!rgb) return null;
    return { hex: rgbToHex(rgb.r, rgb.g, rgb.b), alpha: rgb.a };
  }

  const match = v.match(/^rgba?\(([^)]+)\)$/i);
  if (match) {
    const parts = match[1].split(/[\s,\/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const [r, g, b, a] = parts;
    const rgb = { r: parseFloat(r), g: parseFloat(g), b: parseFloat(b) };
    if ([rgb.r, rgb.g, rgb.b].some((n) => !Number.isFinite(n))) return null;
    let alpha = 1;
    if (a !== undefined) alpha = a.endsWith("%") ? parseFloat(a) / 100 : parseFloat(a);
    if (!Number.isFinite(alpha)) return null;
    return { hex: rgbToHex(rgb.r, rgb.g, rgb.b), alpha };
  }

  return null;
}

// resolve any css color (named, hsl, oklch, color-mix...) to hex + alpha
function resolveColorValue(value) {
  const parsed = parseColorValue(value);
  if (parsed) return parsed;

  if (typeof document !== "undefined" && value) {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:-9999px;visibility:hidden";
    probe.style.color = value;
    document.body.appendChild(probe);
    const computed = getComputedStyle(probe).color;
    probe.remove();
    const resolved = parseColorValue(computed);
    if (resolved) return resolved;
  }

  return { hex: "#000000", alpha: 1 };
}

function serializeColorValue(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  if (alpha >= 1) return `rgb(${r}, ${g}, ${b})`;
  return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(2))})`;
}

function buildThemeBlock(values) {
  const lines = [START_MARKER, ":root {"];
  const groups = allGroups();
  groups.forEach((group, i) => {
    lines.push(`  /* ${group.comment} */`);
    group.vars.forEach((v) => lines.push(`  ${v.key}: ${values[v.key]};`));
    if (i < groups.length - 1) lines.push("");
  });
  lines.push("}", END_MARKER);
  return lines.join("\n");
}

function extractValuesFromBlock(block) {
  const values = {};
  const varRegex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match;
  while ((match = varRegex.exec(block)) !== null) {
    values[match[1]] = match[2].trim();
  }
  return values;
}

function spliceBlockIntoCss(fullCss, newBlock, marker) {
  const [START, END] = marker;
  const startIdx = fullCss.indexOf(START);
  const endIdx = fullCss.indexOf(END);

  if (startIdx !== -1 && endIdx !== -1) {
    const before = fullCss.slice(0, startIdx);
    const after = fullCss.slice(endIdx + END.length);
    return `${before}${newBlock}${after}`;
  }

  const trimmed = fullCss.trimEnd();
  if (trimmed.length === 0) return newBlock + "\n";
  return `${trimmed}\n\n${newBlock}\n`;
}

function allGroups() {
  return [...GROUPS, { id: "gaps", label: "Gaps", comment: "Gaps", vars: GAP_VARS }];
}

function hardcodedDefaultValues() {
  const values = {};
  allGroups().forEach((group) => group.vars.forEach((v) => (values[v.key] = v.default)));
  return values;
}

function currentComputedValues() {
  const values = {};
  if (typeof window === "undefined" || typeof document === "undefined") {
    return hardcodedDefaultValues();
  }
  const styles = getComputedStyle(document.documentElement);
  allGroups().forEach((group) => {
    group.vars.forEach((v) => {
      const raw = styles.getPropertyValue(v.key)?.trim();
      values[v.key] = raw && raw.length > 0 ? raw : v.default;
    });
  });
  return values;
}

function currentComputedFontSize() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return DEFAULT_FONT_SIZE;
  }
  const styles = getComputedStyle(document.documentElement);
  const raw = styles.getPropertyValue("--font-size")?.trim();
  if (raw) return raw;
  const mainEl = document.querySelector(".main");
  if (mainEl) {
    const size = getComputedStyle(mainEl).fontSize;
    if (size) return size;
  }
  return DEFAULT_FONT_SIZE;
}

function buildFontBlock(fontId, fontSize) {
  const font = FONT_OPTIONS.find((f) => f.id === fontId) ?? FONT_OPTIONS[0];

  const lines = [FONT_START_MARKER];
  let hasImport = false;

  if (font.family) {
    const importUrl = `https://fonts.googleapis.com/css2?family=${font.googleName}&display=swap`;
    lines.push(`@import url('${importUrl}');`, "");
    hasImport = true;
  }

  const declarations = [];
  if (font.family) declarations.push(`  font-family: ${font.family};`);
  if (fontSize) declarations.push(`  font-size: ${fontSize};`);

  if (declarations.length === 0) {
    return "";
  }

  lines.push(".main {", ...declarations, "}", FONT_END_MARKER);
  return lines.join("\n");
}

function updateThemeBlockVar(fullCss, key, value, fallbackValues) {
  const startIdx = fullCss.indexOf(START_MARKER);
  const endIdx = fullCss.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    return spliceBlockIntoCss(fullCss, buildThemeBlock(fallbackValues), [START_MARKER, END_MARKER]);
  }

  const blockEnd = endIdx + END_MARKER.length;
  const block = fullCss.slice(startIdx, blockEnd);
  const declaration = new RegExp(`(${key}\\s*:\\s*)[^;]*;`);
  let nextBlock;

  if (declaration.test(block)) {
    nextBlock = block.replace(declaration, (_, head) => `${head}${value};`);
  } else {
    const closeIdx = block.lastIndexOf("}");
    if (closeIdx === -1) {
      return spliceBlockIntoCss(fullCss, buildThemeBlock(fallbackValues), [START_MARKER, END_MARKER]);
    }
    nextBlock = `${block.slice(0, closeIdx)}  ${key}: ${value};\n${block.slice(closeIdx)}`;
  }

  return `${fullCss.slice(0, startIdx)}${nextBlock}${fullCss.slice(blockEnd)}`;
}

function spliceFontBlockIntoCss(fullCss, newBlock) {
  const startIdx = fullCss.indexOf(FONT_START_MARKER);
  const endIdx = fullCss.indexOf(FONT_END_MARKER);

  let base = fullCss;
  if (startIdx !== -1 && endIdx !== -1) {
    const before = fullCss.slice(0, startIdx);
    const after = fullCss.slice(endIdx + FONT_END_MARKER.length);
    base = `${before}${after}`;
  }

  base = base.replace(/^\s*\n/, "").trimStart();

  if (!newBlock) return base;

  const trimmed = base.trimEnd();
  if (trimmed.length === 0) return newBlock + "\n";
  return `${newBlock}\n\n${trimmed}\n`;
}

function extractFontIdFromCss(fullCss) {
  const startIdx = fullCss.indexOf(FONT_START_MARKER);
  const endIdx = fullCss.indexOf(FONT_END_MARKER);
  if (startIdx === -1 || endIdx === -1) return SYSTEM_FONT_VALUE;

  const block = fullCss.slice(startIdx, endIdx + FONT_END_MARKER.length);
  const match = block.match(/font-family:\s*([^;]+);/i);
  if (!match) return SYSTEM_FONT_VALUE;

  const familyValue = match[1].trim();
  const found = FONT_OPTIONS.find((f) => f.family === familyValue);
  return found ? found.id : SYSTEM_FONT_VALUE;
}

function extractFontSizeFromCss(fullCss) {
  const startIdx = fullCss.indexOf(FONT_START_MARKER);
  const endIdx = fullCss.indexOf(FONT_END_MARKER);
  if (startIdx === -1 || endIdx === -1) return null;

  const block = fullCss.slice(startIdx, endIdx + FONT_END_MARKER.length);
  const match = block.match(/font-size:\s*([^;]+);/i);
  return match ? match[1].trim() : null;
}

function parseFontSizePx(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 16;
}

const TABS = [
  { id: "colors", label: "Colors" },
  { id: "font", label: "Font" },
  { id: "gaps", label: "Gaps" },
  { id: "css", label: "Quick CSS" }
];

export default function ThemeCustomizer() {
  const [values, setValues] = createSignal(hardcodedDefaultValues());
  const [cssText, setCssText] = createSignal("");
  const [fontId, setFontId] = createSignal(SYSTEM_FONT_VALUE);
  const [fontSize, setFontSize] = createSignal(DEFAULT_FONT_SIZE);
  const [saved, setSaved] = createSignal(true);
  const [tab, setTab] = createSignal("colors");

  onMount(async () => {
    const css = (await quickCss()) ?? "";
    setCssText(css);

    const startIdx = css.indexOf(START_MARKER);
    const endIdx = css.indexOf(END_MARKER);

    if (startIdx !== -1 && endIdx !== -1) {
      const block = css.slice(startIdx, endIdx + END_MARKER.length);
      setValues({ ...currentComputedValues(), ...extractValuesFromBlock(block) });
    } else {
      setValues(currentComputedValues());
    }

    setFontId(extractFontIdFromCss(css));

    const savedFontSize = extractFontSizeFromCss(css);
    setFontSize(savedFontSize ?? currentComputedFontSize());
  });

  const applyVarsToCss = (keys) => {
    const current = values();
    setCssText((css) =>
      keys.reduce((acc, key) => updateThemeBlockVar(acc, key, current[key], current), css),
    );
    setSaved(false);
  };

  const applyFontToCss = (id, size) => {
    const block = buildFontBlock(id, size);
    setCssText((css) => spliceFontBlockIntoCss(css, block));
    setSaved(false);
  };

  const syncFromCss = (css) => {
    const startIdx = css.indexOf(START_MARKER);
    const endIdx = css.indexOf(END_MARKER);

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const block = css.slice(startIdx, endIdx + END_MARKER.length);
      setValues((prev) => ({ ...prev, ...extractValuesFromBlock(block) }));
    }

    if (css.includes(FONT_START_MARKER) && css.includes(FONT_END_MARKER)) {
      setFontId(extractFontIdFromCss(css));
      const size = extractFontSizeFromCss(css);
      if (size) setFontSize(size);
    }
  };

  const updateVar = (key, cssValue) => {
    setValues((prev) => ({ ...prev, [key]: cssValue }));
    applyVarsToCss([key]);
  };

  const onHexInput = (key, hex) => {
    const current = resolveColorValue(values()[key]);
    updateVar(key, serializeColorValue(hex, current.alpha));
  };

  const onAlphaInput = (key, alpha) => {
    const current = resolveColorValue(values()[key]);
    updateVar(key, serializeColorValue(current.hex, alpha));
  };

  const onFontChange = (id) => {
    setFontId(id);
    applyFontToCss(id, fontSize());
  };

  const onFontSizeChange = (px) => {
    const size = `${px}px`;
    setFontSize(size);
    applyFontToCss(fontId(), size);
  };

  const onCssInput = (value) => {
    setCssText(value);
    syncFromCss(value);
    setSaved(false);
  };

  const saveAll = async () => {
    await setQuickCss(cssText());
    setSaved(true);
  };

  const resetGroup = (group) => {
    setValues((prev) => {
      const next = { ...prev };
      group.vars.forEach((v) => (next[v.key] = v.default));
      return next;
    });
    applyVarsToCss(group.vars.map((v) => v.key));
  };

  const resetGaps = () => resetGroup({ vars: GAP_VARS });

  const applyGapPreset = (preset) => {
    setValues((prev) => ({ ...prev, ...preset.values }));
    applyVarsToCss(Object.keys(preset.values));
  };

  const resetAll = () => {
    const defaults = hardcodedDefaultValues();
    setValues(defaults);
    setFontId(SYSTEM_FONT_VALUE);
    setFontSize(DEFAULT_FONT_SIZE);
    setCssText((css) => {
      let next = spliceBlockIntoCss(css, buildThemeBlock(defaults), [START_MARKER, END_MARKER]);
      next = spliceFontBlockIntoCss(next, buildFontBlock(SYSTEM_FONT_VALUE, DEFAULT_FONT_SIZE));
      return next;
    });
    setSaved(false);
  };

  return (
    <div class="tc-customizer">
      <div class="tc-tabs" role="tablist">
        <For each={TABS}>
          {(t) => (
            <button
              type="button"
              role="tab"
              class="tc-tab"
              classList={{ active: tab() === t.id }}
              aria-selected={tab() === t.id}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          )}
        </For>
      </div>

      <Show when={tab() === "colors"}>
        <For each={GROUPS}>
        {(group) => (
          <div class="tc-group">
            <div class="tc-group-header">
              <h3>{group.label}</h3>
              <button class="tc-reset" onClick={() => resetGroup(group)}>
                Reset
              </button>
            </div>

            <For each={group.vars}>
              {(v) => {
                const parsed = () => resolveColorValue(values()[v.key]);
                return (
                  <div class="settings_item x">
                    <label class="tc-color-swatch" title={`Choose ${v.label}`}>
                      <span
                        class="tc-color-swatch-fill"
                        style={{ background: values()[v.key] }}
                      />
                      <input
                        type="color"
                        value={parsed().hex}
                        onInput={(e) => onHexInput(v.key, e.currentTarget.value)}
                      />
                    </label>

                    <div class="settings_section_label y tc-item-label">
                      <span>{v.label}</span>
                      <small>{v.key}</small>
                    </div>

                    <div class="x tc-item-controls">
                      <input
                        type="text"
                        class="settings_input tc-color-code"
                        value={values()[v.key]}
                        onChange={(e) => updateVar(v.key, e.currentTarget.value.trim())}
                        spellcheck={false}
                        aria-label={`${v.label} value`}
                      />

                      <label class="x tc-slider-field" title="Opacity">
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.01"
                          value={parsed().alpha}
                          onInput={(e) =>
                            onAlphaInput(v.key, parseFloat(e.currentTarget.value))
                          }
                        />
                        <span class="tc-alpha-value">
                          {Math.round(parsed().alpha * 100)}%
                        </span>
                      </label>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        )}
        </For>
      </Show>

      <Show when={tab() === "font"}>
        <div class="tc-group">
          <div class="settings_item x">
            <div class="settings_section_label y tc-item-label">
              <span>Interface Font</span>
              <small>.main</small>
            </div>

            <select
              class="settings_input"
              value={fontId()}
              onChange={(e) => onFontChange(e.currentTarget.value)}
            >
              <For each={FONT_OPTIONS}>
                {(font) => <option value={font.id}>{font.label}</option>}
              </For>
            </select>
          </div>

          <div class="settings_item x">
            <div class="settings_section_label y tc-item-label">
              <span>Font Size</span>
              <small>.main</small>
            </div>

            <label class="x tc-slider-field" title="Font size">
              <input
                type="range"
                min="10"
                max="24"
                step="1"
                value={parseFontSizePx(fontSize())}
                onInput={(e) => onFontSizeChange(e.currentTarget.value)}
              />
              <span class="tc-alpha-value">{fontSize()}</span>
            </label>
          </div>
        </div>
      </Show>

      <Show when={tab() === "gaps"}>
        <div class="tc-group">
          <div class="tc-gap-cards">
          <For each={GAP_PRESETS}>
            {(preset) => {
              const active = () => gapValuesMatch(values(), preset);
              return (
                <button
                  class="tc-gap-card"
                  classList={{ active: active() }}
                  onClick={() => applyGapPreset(preset)}
                >
                  <div
                    class="tc-gap-preview"
                    style={{
                      gap: preset.values["--gap-big"]
                    }}
                  >
                    <span class="tc-gap-block" />
                    <span class="tc-gap-block" />
                    <span class="tc-gap-block" />
                  </div>

                  <span class="tc-gap-label">{preset.label}</span>
                </button>
              );
            }}
          </For>
          </div>

          <div class="x tc-gap-footer">
            <small>Theme variables: --gap-big, --gap-mid, --gap-tiny, --gap-min</small>
            <button class="tc-reset" onClick={resetGaps}>
              Reset gaps
            </button>
          </div>
        </div>
      </Show>

      <Show when={tab() === "css"}>
        <div class="tc-css-help settings_subt">
          Use CSS to restyle Indigo into looking however you want it to. Runs after
          themes and the options above.
        </div>
        <QuickCssPanel css={cssText} onInput={onCssInput} />
      </Show>

      {!saved() && (
        <div class="tc-actions">
          <button class="tc-save" onClick={saveAll}>
            Save changes
          </button>
          <button class="tc-reset-all" onClick={resetAll}>
            Reset all
          </button>
          <span class="tc-unsaved-dot" title="Unsaved changes" />
        </div>
      )}
    </div>
  );
}
