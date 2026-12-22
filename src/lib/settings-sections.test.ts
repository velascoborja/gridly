import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SETTINGS_SECTION,
  SETTINGS_SECTION_IDS,
  buildSettingsSectionUrl,
  isSettingsSectionId,
  parseSettingsSection,
  parseSettingsSectionFromSearch,
} from "./settings-sections.ts";

describe("settings-sections", () => {
  it("recognizes valid section ids and rejects unknown ones", () => {
    for (const id of SETTINGS_SECTION_IDS) {
      assert.equal(isSettingsSectionId(id), true);
    }
    assert.equal(isSettingsSectionId("unknown"), false);
    assert.equal(isSettingsSectionId(""), false);
  });

  it("parses single, array, missing, and invalid section values", () => {
    assert.equal(parseSettingsSection("general"), "general");
    assert.equal(parseSettingsSection("tags"), "tags");
    assert.equal(parseSettingsSection("integrations"), "integrations");
    assert.equal(parseSettingsSection("help"), "help");
    assert.equal(parseSettingsSection(["integrations", "tags"]), "integrations");
    assert.equal(parseSettingsSection(["invalid"]), DEFAULT_SETTINGS_SECTION);
    assert.equal(parseSettingsSection("invalid"), DEFAULT_SETTINGS_SECTION);
    assert.equal(parseSettingsSection(undefined), DEFAULT_SETTINGS_SECTION);
    assert.equal(parseSettingsSection(null), DEFAULT_SETTINGS_SECTION);
  });

  it("parses section id from a URL search string", () => {
    assert.equal(parseSettingsSectionFromSearch(""), "general");
    assert.equal(parseSettingsSectionFromSearch("?section=tags"), "tags");
    assert.equal(parseSettingsSectionFromSearch("?foo=1&section=integrations"), "integrations");
    assert.equal(parseSettingsSectionFromSearch("?section=nope"), "general");
  });

  it("builds section URLs with clean default path and preserved extra params", () => {
    assert.equal(buildSettingsSectionUrl("/es/settings", "", "general"), "/es/settings");
    assert.equal(buildSettingsSectionUrl("/es/settings", "?section=tags", "general"), "/es/settings");
    assert.equal(buildSettingsSectionUrl("/es/settings", "", "integrations"), "/es/settings?section=integrations");
    assert.equal(
      buildSettingsSectionUrl("/es/settings", "?foo=bar&section=tags", "help"),
      "/es/settings?foo=bar&section=help"
    );
    assert.equal(
      buildSettingsSectionUrl("/es/settings", "?foo=bar&section=help", "general"),
      "/es/settings?foo=bar"
    );
  });
});
