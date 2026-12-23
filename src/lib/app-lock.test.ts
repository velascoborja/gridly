import test from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVITY_TOUCH_INTERVAL_MS,
  STEP_UP_TTL_MS,
  isFreshGoogleSession,
  isSessionLocked,
  isStepUpFresh,
  isValidAppLockTimeout,
  normalizePasskeyName,
  sanitizeLockReturnPath,
  shouldTouchSessionActivity,
} from "./app-lock.ts";

test("isValidAppLockTimeout accepts only supported timeout options", () => {
  for (const valid of [0, 5, 15, 30, 60]) {
    assert.equal(isValidAppLockTimeout(valid), true);
  }
  for (const invalid of [-1, 1, 10, 15.5, "15", null, undefined, NaN]) {
    assert.equal(isValidAppLockTimeout(invalid), false);
  }
});

test("normalizePasskeyName trims and bounds names", () => {
  assert.equal(normalizePasskeyName("  MacBook   Pro  "), "MacBook Pro");
  assert.equal(normalizePasskeyName("   "), null);
  assert.equal(normalizePasskeyName(""), null);
  assert.equal(normalizePasskeyName("a".repeat(61)), null);
  assert.equal(normalizePasskeyName("a".repeat(60)), "a".repeat(60));
});

test("isSessionLocked respects enabled flag, explicit lock, manual mode, and inactivity timeout", () => {
  const now = new Date("2026-12-23T12:20:00.000Z");
  const tenMinutesAgo = new Date("2026-12-23T12:10:00.000Z");
  const fifteenMinutesAgo = new Date("2026-12-23T12:05:00.000Z");

  assert.equal(
    isSessionLocked({
      appLockEnabled: false,
      appLockTimeoutMinutes: 5,
      lockedAt: tenMinutesAgo,
      lastActivityAt: fifteenMinutesAgo,
      now,
    }),
    false
  );

  assert.equal(
    isSessionLocked({
      appLockEnabled: true,
      appLockTimeoutMinutes: 0,
      lockedAt: tenMinutesAgo,
      lastActivityAt: now,
      now,
    }),
    true
  );

  assert.equal(
    isSessionLocked({
      appLockEnabled: true,
      appLockTimeoutMinutes: 0,
      lockedAt: null,
      lastActivityAt: new Date("2026-01-01T00:00:00.000Z"),
      now,
    }),
    false
  );

  assert.equal(
    isSessionLocked({
      appLockEnabled: true,
      appLockTimeoutMinutes: 15,
      lockedAt: null,
      lastActivityAt: tenMinutesAgo,
      now,
    }),
    false
  );

  assert.equal(
    isSessionLocked({
      appLockEnabled: true,
      appLockTimeoutMinutes: 15,
      lockedAt: null,
      lastActivityAt: fifteenMinutesAgo,
      now,
    }),
    true
  );
});

test("isStepUpFresh checks 5-minute TTL and optional fresh Google session recovery", () => {
  const now = new Date("2026-12-23T12:20:00.000Z");
  const twoMinutesAgo = new Date(now.getTime() - 2 * 60_000);
  const sixMinutesAgo = new Date(now.getTime() - STEP_UP_TTL_MS - 60_000);

  assert.equal(
    isStepUpFresh({
      appLockEnabled: false,
      stepUpVerifiedAt: null,
      now,
    }),
    true
  );

  assert.equal(
    isStepUpFresh({
      appLockEnabled: true,
      stepUpVerifiedAt: twoMinutesAgo,
      now,
    }),
    true
  );

  assert.equal(
    isStepUpFresh({
      appLockEnabled: true,
      stepUpVerifiedAt: sixMinutesAgo,
      sessionCreatedAt: twoMinutesAgo,
      lockedAt: null,
      allowFreshSessionRecovery: false,
      now,
    }),
    false
  );

  assert.equal(
    isStepUpFresh({
      appLockEnabled: true,
      stepUpVerifiedAt: null,
      sessionCreatedAt: twoMinutesAgo,
      lockedAt: null,
      allowFreshSessionRecovery: true,
      now,
    }),
    true
  );

  assert.equal(
    isFreshGoogleSession({
      sessionCreatedAt: twoMinutesAgo,
      lockedAt: twoMinutesAgo,
      now,
    }),
    false
  );
});

test("shouldTouchSessionActivity throttles database writes to once per minute", () => {
  const now = new Date("2026-12-23T12:20:00.000Z");
  const thirtySecondsAgo = new Date(now.getTime() - 30_000);
  const oneMinuteAgo = new Date(now.getTime() - ACTIVITY_TOUCH_INTERVAL_MS);

  assert.equal(
    shouldTouchSessionActivity({
      appLockEnabled: true,
      appLockTimeoutMinutes: 15,
      locked: false,
      lastActivityAt: thirtySecondsAgo,
      now,
    }),
    false
  );

  assert.equal(
    shouldTouchSessionActivity({
      appLockEnabled: true,
      appLockTimeoutMinutes: 15,
      locked: false,
      lastActivityAt: oneMinuteAgo,
      now,
    }),
    true
  );

  assert.equal(
    shouldTouchSessionActivity({
      appLockEnabled: true,
      appLockTimeoutMinutes: 0,
      locked: false,
      lastActivityAt: oneMinuteAgo,
      now,
    }),
    false
  );
});

test("sanitizeLockReturnPath only permits safe same-origin app routes", () => {
  assert.equal(sanitizeLockReturnPath("/es/2026/12?tab=summary", "es"), "/es/2026/12?tab=summary");
  assert.equal(sanitizeLockReturnPath("/en/settings?section=general", "en"), "/en/settings?section=general");
  assert.equal(sanitizeLockReturnPath("/es/lock?next=/es/2026/12", "es"), "/es");
  assert.equal(sanitizeLockReturnPath("/api/years", "es"), "/es");
  assert.equal(sanitizeLockReturnPath("//evil.example/phish", "en"), "/en");
  assert.equal(sanitizeLockReturnPath("https://evil.example", "es"), "/es");
  assert.equal(sanitizeLockReturnPath(null, "en"), "/en");
});
