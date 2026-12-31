import { Show, createSignal } from "solid-js";
import { state, setState, setPreview } from "../../../App.jsx";
import { SettingIcon } from "./settingsIcons.jsx";
import appIcon from "/icon_small.svg";

const MAX_DIMENSION = 1024;
const MAX_SVG_BYTES = 256 * 1024;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

async function toLoaderImage(file) {
  if (!file?.type?.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }

  if (file.type === "image/svg+xml" && file.size <= MAX_SVG_BYTES) {
    return await readAsDataUrl(file);
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Couldn't read that image."));
      image.src = url;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error("Couldn't read that image.");

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function imageType(src) {
  if (src.startsWith("data:image/svg+xml")) return "image/svg+xml";
  if (src.startsWith("data:image/png")) return "image/png";
  if (src.endsWith(".svg")) return "image/svg+xml";
  return "image/*";
}

export default function LoaderImageSetting() {
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  let inputRef;

  const custom = () => !!state.settings.loaderImage;
  const imageSrc = () => state.settings.loaderImage || appIcon;

  async function onPick(e) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;

    setBusy(true);
    setError("");
    try {
      const dataUrl = await toLoaderImage(file);
      setState("settings", "loaderImage", dataUrl);
    } catch (err) {
      setError(err?.message || "Couldn't load that image.");
    } finally {
      setBusy(false);
    }
  }

  function openPreview(e) {
    const src = imageSrc();
    const rect = e.currentTarget.getBoundingClientRect();
    setPreview({
      src,
      type: imageType(src),
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
    });
  }

  return (
    <div class="settings_item x">
      <SettingIcon setting="loaderImage" />
      <div class="settings_section_label y">
        <span>App loader image</span>
        <small>
          Replaces the logo shown while Indigo starts up. A PNG or
          SVG will adapt.
        </small>
        <Show when={error()}>
          <small class="settings_import_error">{error()}</small>
        </Show>
      </div>
      <div class="x" style={{ gap: "8px", "align-items": "center" }}>
        <button type="button" class="settings_button" onClick={openPreview}>
          Preview
        </button>
        <button
          type="button"
          class="settings_button"
          disabled={busy()}
          onClick={() => inputRef.click()}
        >
          {busy() ? "Loading ..." : custom() ? "Change" : "Choose image"}
        </button>
        <Show when={custom()}>
          <button
            type="button"
            class="settings_button"
            disabled={busy()}
            onClick={() => {
              setError("");
              setState("settings", "loaderImage", "");
            }}
          >
            Reset
          </button>
        </Show>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={onPick}
        />
      </div>
    </div>
  );
}
