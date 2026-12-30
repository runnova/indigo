import { For, Show, createMemo } from "solid-js";
import {
  SettingCheckbox,
  SettingInput,
  SettingSelect,
} from "./Settings.jsx";
import { ImportServersSetting } from "./ImportServersSetting.jsx";
import LoaderImageSetting from "./LoaderImageSetting.jsx";
import { SettingIcon } from "./settingsIcons.jsx";
import {
  searchSettings,
  SETTINGS_SEARCH_PAGES,
} from "./settingsSearch.js";

function ResultControl(props) {
  const item = props.item;

  if (item.action === "import-servers") {
    return <ImportServersSetting />;
  }

  if (item.action === "loader-image") {
    return <LoaderImageSetting />;
  }

  return (
    <div class="settings_item x">
      <SettingIcon setting={item.setting ?? item.action} page={item.page} />
      <div class="settings_section_label y">
        <span>{item.title}</span>
        <Show when={item.desc}>
          <small>{item.desc}</small>
        </Show>
        <small class="settings_search_page">
          {SETTINGS_SEARCH_PAGES[item.page]}
        </small>
      </div>

      <Show
        when={item.setting}
        fallback={
          <button
            type="button"
            class="settings_open_page"
            onClick={() => props.openPage(item.page)}
          >
            Open
          </button>
        }
      >
        <Show when={item.control === "select"} fallback={
          <Show when={item.control === "input"} fallback={
            <SettingCheckbox setting={item.setting} />
          }>
            <SettingInput setting={item.setting} />
          </Show>
        }>
          <SettingSelect setting={item.setting} disabled={item.disabled}>
            <For each={item.options ?? []}>
              {(option) => <option value={option.value}>{option.label}</option>}
            </For>
          </SettingSelect>
        </Show>
      </Show>
    </div>
  );
}

export default function SettingsSearchResults(props) {
  const results = createMemo(() => searchSettings(props.searchQuery));

  return (
    <>
      <h2 class="settings_title">Search results</h2>
      <Show
        when={results().length}
        fallback={
          <p class="settings_subt">
            No settings match "{props.searchQuery}".
          </p>
        }
      >
        <p class="settings_subt">
          {results().length} result{results().length === 1 ? "" : "s"} for "
          {props.searchQuery}"
        </p>
        <For each={results()}>
          {(item) => <ResultControl item={item} openPage={props.openPage} />}
        </For>
      </Show>
    </>
  );
}
