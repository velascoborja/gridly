export const APP_LOCK_TIMEOUT_OPTIONS = [0, 5, 15, 30, 60] as const;

export type AppLockTimeoutMinutes = (typeof APP_LOCK_TIMEOUT_OPTIONS)[number];

export const DEFAULT_APP_LOCK_TIMEOUT_MINUTES: AppLockTimeoutMinutes = 15;
export const STEP_UP_TTL_MS = 5 * 60 * 1000;
export const ACTIVITY_TOUCH_INTERVAL_MS = 60 * 1000;
export const CLIENT_HEARTBEAT_INTERVAL_MS = 2 * 60 * 1000;
export const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const MAX_PASSKEYS_PER_USER = 10;
export const PASSKEY_NAME_MAX_LENGTH = 60;
export const STEP_UP_REQUIRED_CODE = "STEP_UP_REQUIRED";

export type PasskeyVerificationPurpose = "unlock" | "step_up";
export type WebAuthnChallengePurpose = "register" | PasskeyVerificationPurpose;

export interface SessionLockSnapshot {
  enabled: boolean;
  timeoutMinutes: number;
  lockedAt: string | null;
  lastActivityAt: string;
  stepUpVerifiedAt: string | null;
  sessionCreatedAt: string;
}

export function isValidAppLockTimeout(value: unknown): value is AppLockTimeoutMinutes {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    (APP_LOCK_TIMEOUT_OPTIONS as readonly number[]).includes(value)
  );
}

export function normalizePasskeyName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0 || trimmed.length > PASSKEY_NAME_MAX_LENGTH) {
    return null;
  }
  return trimmed;
}

function toTimestampMs(value: Date | string | null | undefined): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isSessionLocked(params: {
  appLockEnabled: boolean;
  appLockTimeoutMinutes: number;
  lockedAt: Date | string | null | undefined;
  lastActivityAt: Date | string | null | undefined;
  now?: Date;
}): boolean {
  if (!params.appLockEnabled) return false;
  if (toTimestampMs(params.lockedAt) !== null) return true;
  if (params.appLockTimeoutMinutes <= 0) return false;

  const lastActivityMs = toTimestampMs(params.lastActivityAt);
  if (lastActivityMs === null) return true;

  const nowMs = (params.now ?? new Date()).getTime();
  return nowMs - lastActivityMs >= params.appLockTimeoutMinutes * 60_000;
}

export function isFreshGoogleSession(params: {
  sessionCreatedAt: Date | string | null | undefined;
  lockedAt: Date | string | null | undefined;
  now?: Date;
}): boolean {
  if (toTimestampMs(params.lockedAt) !== null) return false;
  const createdMs = toTimestampMs(params.sessionCreatedAt);
  if (createdMs === null) return false;

  const nowMs = (params.now ?? new Date()).getTime();
  const elapsed = nowMs - createdMs;
  return elapsed >= 0 && elapsed < STEP_UP_TTL_MS;
}

export function isStepUpFresh(params: {
  appLockEnabled: boolean;
  stepUpVerifiedAt: Date | string | null | undefined;
  sessionCreatedAt?: Date | string | null | undefined;
  lockedAt?: Date | string | null | undefined;
  allowFreshSessionRecovery?: boolean;
  now?: Date;
}): boolean {
  if (!params.appLockEnabled) return true;

  const now = params.now ?? new Date();
  const verifiedMs = toTimestampMs(params.stepUpVerifiedAt);
  if (verifiedMs !== null) {
    const elapsed = now.getTime() - verifiedMs;
    if (elapsed >= 0 && elapsed < STEP_UP_TTL_MS) {
      return true;
    }
  }

  if (params.allowFreshSessionRecovery) {
    return isFreshGoogleSession({
      sessionCreatedAt: params.sessionCreatedAt,
      lockedAt: params.lockedAt,
      now,
    });
  }

  return false;
}

export function shouldTouchSessionActivity(params: {
  appLockEnabled: boolean;
  appLockTimeoutMinutes: number;
  locked: boolean;
  lastActivityAt: Date | string | null | undefined;
  now?: Date;
}): boolean {
  if (!params.appLockEnabled || params.locked || params.appLockTimeoutMinutes <= 0) {
    return false;
  }

  const lastActivityMs = toTimestampMs(params.lastActivityAt);
  if (lastActivityMs === null) return true;

  const nowMs = (params.now ?? new Date()).getTime();
  return nowMs - lastActivityMs >= ACTIVITY_TOUCH_INTERVAL_MS;
}

export function sanitizeLockReturnPath(
  raw: string | null | undefined,
  locale: string
): string {
  const safeLocale = locale === "en" ? "en" : "es";
  const fallback = `/${safeLocale}`;

  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://gridly.local");
    if (parsed.origin !== "https://gridly.local") return fallback;

    const pathname = parsed.pathname;
    if (
      pathname === "/lock" ||
      /^\/(?:es|en)\/lock(?:\/|$)/.test(pathname) ||
      pathname === "/api" ||
      pathname.startsWith("/api/") ||
      pathname.startsWith("/_next/")
    ) {
      return fallback;
    }

    return `${pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}
