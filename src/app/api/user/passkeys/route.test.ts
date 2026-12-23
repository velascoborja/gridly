import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (relPath: string) =>
  readFileSync(new URL(relPath, import.meta.url), "utf8");

test("passkey and app-lock endpoints never cache responses and enforce verification flags", () => {
  const files = [
    "./route.ts",
    "./[passkeyId]/route.ts",
    "./register/options/route.ts",
    "./register/verify/route.ts",
    "./verify/options/route.ts",
    "./verify/route.ts",
    "../app-lock/route.ts",
    "../app-lock/lock/route.ts",
    "../app-lock/heartbeat/route.ts",
    "../app-lock/status/route.ts",
  ];

  for (const file of files) {
    assert.match(read(file), /"Cache-Control": "no-store"/, `${file} must set Cache-Control: no-store`);
  }

  assert.match(read("./register/options/route.ts"), /userVerification:\s*"required"/);
  assert.match(read("./register/verify/route.ts"), /requireUserVerification:\s*true/);
  assert.match(read("./register/verify/route.ts"), /registrationInfo\.userVerified/);
  assert.match(read("./verify/options/route.ts"), /userVerification:\s*"required"/);
  assert.match(read("./verify/route.ts"), /requireUserVerification:\s*true/);
  assert.match(read("./verify/route.ts"), /authenticationInfo\.userVerified/);
  assert.match(read("../app-lock/heartbeat/route.ts"), /status:\s*423/);

  const storeSource = read("../../../../lib/server/passkeys/store.ts");
  assert.doesNotMatch(
    storeSource,
    /\bdb\.transaction\(/,
    "neon-http db does not support db.transaction(); use withFinancialTransaction"
  );
  assert.match(storeSource, /withFinancialTransaction\(/);
});

test("critical mutation endpoints enforce server-side step-up verification", () => {
  assert.match(read("../settings/route.ts"), /requireStepUp\(\)/);
  assert.match(read("../mcp-tokens/route.ts"), /requireStepUp\(\)/);
  assert.match(read("../telegram/route.ts"), /requireStepUp\(\)/);
  assert.match(
    read("../../../../lib/server/actions/oauth-consent.ts"),
    /checkStepUpForCurrentSession\(\)/
  );
  assert.match(read("../app-lock/route.ts"), /requireStepUp\(\{\s*allowFreshSessionRecovery:\s*true\s*\}\)/);
  assert.match(read("./[passkeyId]/route.ts"), /requireStepUp\(\{\s*allowFreshSessionRecovery:\s*true\s*\}\)/);
});

test("lock screen and security settings strings exist in both Spanish and English", () => {
  const es = JSON.parse(read("../../../../../messages/es.json"));
  const en = JSON.parse(read("../../../../../messages/en.json"));

  const securityKeys = [
    "title",
    "description",
    "appLockLabel",
    "enableLock",
    "disableLock",
    "lockNow",
    "timeoutLabel",
    "timeoutManual",
    "timeoutMinutes",
    "addPasskey",
    "deletePasskey",
    "deleteLastConfirmDescription",
    "cancelled",
    "unsupported",
  ];
  for (const key of securityKeys) {
    assert.ok(es.Settings?.security?.[key], `es Settings.security.${key}`);
    assert.ok(en.Settings?.security?.[key], `en Settings.security.${key}`);
  }

  const lockKeys = [
    "metaTitle",
    "title",
    "unlockButton",
    "signOutAndReenter",
    "lockNowButton",
    "cancelled",
  ];
  for (const key of lockKeys) {
    assert.ok(es.AppLock?.[key], `es AppLock.${key}`);
    assert.ok(en.AppLock?.[key], `en AppLock.${key}`);
  }
});
