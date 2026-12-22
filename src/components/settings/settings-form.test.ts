import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./settings-form.tsx", import.meta.url), "utf8");
const pageSource = readFileSync(new URL("../../app/[locale]/settings/page.tsx", import.meta.url), "utf8");
const esMessages = readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8");
const enMessages = readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8");

test("account deletion requires a typed second confirmation before the delete request", () => {
  assert.match(source, /type DeleteConfirmationStep = "impact" \| "typed"/);
  assert.match(source, /import \{ TagManagerCard \} from "\.\/tag-manager-card"/);
  assert.match(source, /<TagManagerCard \/>/);
  assert.match(source, /const \[deleteConfirmationStep, setDeleteConfirmationStep\]/);
  assert.match(source, /const \[deleteConfirmationText, setDeleteConfirmationText\]/);
  assert.match(source, /const requiredDeleteConfirmation = t\("deleteAccountConfirmationPhrase"\)/);
  assert.match(source, /const canConfirmAccountDeletion = deleteConfirmationText\.trim\(\) === requiredDeleteConfirmation/);
  assert.match(source, /setDeleteConfirmationStep\("typed"\)/);
  assert.match(source, /value=\{deleteConfirmationText\}/);
  assert.match(source, /onChange=\{\(event\) => setDeleteConfirmationText\(event\.target\.value\)\}/);
  assert.match(source, /disabled=\{isDeleting \|\| !canConfirmAccountDeletion\}/);
  assert.match(source, /onClick=\{handleDeleteAccount\}/);
  assert.match(source, /deleteAccountSecondTitle/);

  assert.match(esMessages, /"deleteAccountConfirmationPhrase": "ELIMINAR"/);
  assert.match(enMessages, /"deleteAccountConfirmationPhrase": "DELETE"/);
});

test("settings splits content into four accessible sections synced with the ?section query param", () => {
  assert.match(pageSource, /searchParams:\s*Promise<\{\s*section\?: string \| string\[\]\s*\}>/);
  assert.match(pageSource, /parseSettingsSection\(/);
  assert.match(pageSource, /initialSection=\{initialSection\}/);

  assert.match(source, /role="tablist"/);
  assert.match(source, /role="tab"/);
  assert.match(source, /role="tabpanel"/);
  assert.match(source, /aria-selected=\{isActive\}/);
  assert.match(source, /buildSettingsSectionUrl\(/);
  assert.match(source, /parseSettingsSectionFromSearch\(/);
  assert.match(source, /window\.history\.pushState\(null, "", nextUrl\)/);
  assert.match(source, /window\.addEventListener\("popstate", syncFromLocation\)/);
  assert.match(source, /activeSection === "general"/);
  assert.match(source, /activeSection === "tags"/);
  assert.match(source, /activeSection === "integrations"/);
  assert.match(source, /activeSection === "help"/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /ArrowDown/);

  const es = JSON.parse(esMessages);
  const en = JSON.parse(enMessages);
  assert.ok(es.Settings.languageDescription && en.Settings.languageDescription);
  for (const key of ["navLabel", "general", "tags", "integrations", "help"]) {
    assert.ok(es.Settings.sections?.[key] && en.Settings.sections?.[key], key);
  }
});
