import { SettingCheckbox, SettingSelect } from "./Settings";
import { SettingIcon } from "./settingsIcons.jsx";

export function DripSettings() {
  return (
    <>
      <h2 class="settings_title">Cosmetics</h2>

      <div class="settings_item x">
        <SettingIcon setting="profileOverlays" />
        <div class="settings_section_label y">
          <span>Profile Overlays</span>
          <small>Show avatar overlays everywhere avatars appear.</small>
        </div>
        <SettingCheckbox setting="profileOverlays" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="nameplates" />
        <div class="settings_section_label y">
          <span>Nameplates</span>
          <small>Show nameplate cosmetics in the member list and profiles.</small>
        </div>
        <SettingCheckbox setting="nameplates" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="nameplateFade" />
        <div class="settings_section_label y">
          <span>Fade nameplates</span>
          <small>Fade the nameplate into the row. Turn off to show the full image.</small>
        </div>
        <SettingCheckbox setting="nameplateFade" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="typingCosmetics" />
        <div class="settings_section_label y">
          <span>Typing indicator cosmetics</span>
          <small>Use custom typing text cosmetics when someone is typing.</small>
        </div>
        <SettingCheckbox setting="typingCosmetics" />
      </div>

      <h2 class="settings_title">Profiles</h2>

      <div class="settings_item x">
        <SettingIcon setting="profileNameplates" />
        <div class="settings_section_label y">
          <span>Show nameplates in profiles</span>
          <small>Show a member's nameplate behind their profile header.</small>
        </div>
        <SettingCheckbox setting="profileNameplates" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="profileBanners" />
        <div class="settings_section_label y">
          <span>Show profile banners</span>
          <small>Show the banner image at the top of a member's profile.</small>
        </div>
        <SettingCheckbox setting="profileBanners" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="profileBackgrounds" />
        <div class="settings_section_label y">
          <span>Show profile backgrounds</span>
          <small>Show the video background behind a member's profile.</small>
        </div>
        <SettingCheckbox setting="profileBackgrounds" />
      </div>
      <div class="settings_item x">
        <SettingIcon setting="customProfileThemes" />
        <div class="settings_section_label y">
          <span>Strictly follow the user theme in popouts</span>
          <small>Use the user theme from their Rotur profile.</small>
        </div>
        <SettingCheckbox setting="customProfileThemes" />
      </div>

      <h2 class="settings_title">Animations</h2>

      <div class="settings_item x">
        <SettingIcon setting="animatedAvatars" />
        <div class="settings_section_label y">
          <span>Animated avatars</span>
          <small>Play moving avatars always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedAvatars">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="animatedOverlays" />
        <div class="settings_section_label y">
          <span>Animated overlays</span>
          <small>Play moving avatar overlays always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedOverlays">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>
      <div class="settings_item x">
        <SettingIcon setting="animatedNameplates" />
        <div class="settings_section_label y">
          <span>Animated nameplates</span>
          <small>Play moving nameplates always, once then while their row is hovered, or never.</small>
        </div>
        <SettingSelect setting="animatedNameplates">
          <option value="always">Always</option>
          <option value="hover">When row is hovered</option>
          <option value="off">Off</option>
        </SettingSelect>
      </div>

      <h2 class="settings_title">Shop</h2>

      <div class="settings_item x">
        <SettingIcon setting="shopEnabled" />
        <div class="settings_section_label y">
          <span>Cosmetics shop</span>
          <small>Show the shop button in the DMs server so you can buy and equip Rotur cosmetics.</small>
        </div>
        <SettingCheckbox setting="shopEnabled" />
      </div>
    </>
  );
}
