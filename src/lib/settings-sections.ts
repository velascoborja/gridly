export const SETTINGS_SECTION_IDS = ["general", "tags", "integrations", "help"] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = "general";

export function isSettingsSectionId(value: string): value is SettingsSectionId {
  return (SETTINGS_SECTION_IDS as readonly string[]).includes(value);
}

export function parseSettingsSection(
  value: string | string[] | null | undefined
): SettingsSectionId {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw && isSettingsSectionId(raw)) {
    return raw;
  }
  return DEFAULT_SETTINGS_SECTION;
}

export function parseSettingsSectionFromSearch(search: string): SettingsSectionId {
  const params = new URLSearchParams(search);
  return parseSettingsSection(params.get("section"));
}

export function buildSettingsSectionUrl(
  pathname: string,
  search: string,
  section: SettingsSectionId
): string {
  const params = new URLSearchParams(search);
  if (section === DEFAULT_SETTINGS_SECTION) {
    params.delete("section");
  } else {
    params.set("section", section);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
