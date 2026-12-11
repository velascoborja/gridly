import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("CommandShortcutsDialog wires hold-to-peek listeners, focus-safe dialog, and i18n copy", () => {
  const source = readFileSync(
    new URL("./command-shortcuts-dialog.tsx", import.meta.url),
    "utf8",
  );
  const appShellSource = readFileSync(
    new URL("./app-shell.tsx", import.meta.url),
    "utf8",
  );
  const esMessages = readFileSync(
    new URL("../../../messages/es.json", import.meta.url),
    "utf8",
  );
  const enMessages = readFileSync(
    new URL("../../../messages/en.json", import.meta.url),
    "utf8",
  );

  // Client component using KeyboardShortcuts translations and hydration-safe platform detection
  assert.match(source, /"use client"/);
  assert.match(source, /useTranslations\("KeyboardShortcuts"\)/);
  assert.match(source, /useSyncExternalStore/);
  assert.match(source, /isMacUserAgent/);
  assert.match(source, /getAvailableShortcutGroups/);

  // Focus-safe non-modal dialog so pressing a shortcut key while holding Cmd executes cleanly
  assert.match(source, /modal=\{false\}/);
  assert.match(source, /initialFocus=\{false\}/);
  assert.match(source, /finalFocus=\{false\}/);
  assert.match(source, /data-command-shortcuts-dialog/);

  // Defensive dismissal listeners so the overlay never gets stuck
  assert.match(source, /window\.addEventListener\("keydown", handleKeyDown, \{ capture: true \}\)/);
  assert.match(source, /window\.addEventListener\("keyup", handleKeyUp, \{ capture: true \}\)/);
  assert.match(source, /window\.addEventListener\("blur", dismiss\)/);
  assert.match(source, /window\.addEventListener\("pointerdown", dismiss, \{ capture: true \}\)/);
  assert.match(source, /document\.addEventListener\("visibilitychange", handleVisibilityChange\)/);

  // Mounted in AppShell across authenticated screens
  assert.match(appShellSource, /CommandShortcutsDialog/);

  // i18n keys exist in both locales
  for (const key of ["overlayTitle", "overlayDescription", "overlayHint"]) {
    assert.match(esMessages, new RegExp(`"${key}"`));
    assert.match(enMessages, new RegExp(`"${key}"`));
  }
});
