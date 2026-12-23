import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import {
  STEP_UP_REQUIRED_CODE,
  isFreshGoogleSession,
  isSessionLocked,
  isStepUpFresh,
  sanitizeLockReturnPath,
  shouldTouchSessionActivity,
  type SessionLockSnapshot,
} from "@/lib/app-lock";
import { touchSessionActivityByRawToken } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function getCurrentSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return (
    cookieStore.get("__Secure-authjs.session-token")?.value ??
    cookieStore.get("authjs.session-token")?.value ??
    null
  );
}

export interface SessionAuthState {
  user: Session["user"] | null;
  appLock: SessionLockSnapshot | null;
  locked: boolean;
  stepUpFresh: boolean;
  canUseFreshSessionRecovery: boolean;
}

export async function getSessionAuthState(): Promise<SessionAuthState> {
  const session = await auth();
  const user = session?.user ?? null;
  if (!user?.id) {
    return {
      user: null,
      appLock: null,
      locked: false,
      stepUpFresh: false,
      canUseFreshSessionRecovery: false,
    };
  }

  const appLock: SessionLockSnapshot = session?.appLock ?? {
    enabled: Boolean(user.appLockEnabled),
    timeoutMinutes: user.appLockTimeoutMinutes ?? 15,
    lockedAt: null,
    lastActivityAt: new Date().toISOString(),
    stepUpVerifiedAt: null,
    sessionCreatedAt: new Date().toISOString(),
  };

  const now = new Date();
  const locked = isSessionLocked({
    appLockEnabled: appLock.enabled,
    appLockTimeoutMinutes: appLock.timeoutMinutes,
    lockedAt: appLock.lockedAt,
    lastActivityAt: appLock.lastActivityAt,
    now,
  });

  const stepUpFresh =
    !locked &&
    isStepUpFresh({
      appLockEnabled: appLock.enabled,
      stepUpVerifiedAt: appLock.stepUpVerifiedAt,
      now,
    });

  const canUseFreshSessionRecovery =
    !locked &&
    isFreshGoogleSession({
      sessionCreatedAt: appLock.sessionCreatedAt,
      lockedAt: appLock.lockedAt,
      now,
    });

  return {
    user,
    appLock,
    locked,
    stepUpFresh,
    canUseFreshSessionRecovery,
  };
}

async function touchActivityIfNeeded(appLock: SessionLockSnapshot, locked: boolean): Promise<void> {
  if (
    !shouldTouchSessionActivity({
      appLockEnabled: appLock.enabled,
      appLockTimeoutMinutes: appLock.timeoutMinutes,
      locked,
      lastActivityAt: appLock.lastActivityAt,
    })
  ) {
    return;
  }

  const rawToken = await getCurrentSessionToken();
  if (!rawToken) return;
  await touchSessionActivityByRawToken(rawToken).catch(() => {
    // Activity refresh is best-effort and must not fail the underlying request.
  });
}

export async function getSessionUser() {
  const state = await getSessionAuthState();
  if (!state.user?.id || state.locked) {
    return null;
  }

  if (state.appLock) {
    await touchActivityIfNeeded(state.appLock, false);
  }

  return state.user;
}

export async function buildLockRedirectUrl(explicitNext?: string | null): Promise<string> {
  let locale = "es";
  try {
    locale = await getLocale();
  } catch {
    locale = "es";
  }

  let candidateNext = explicitNext ?? null;
  if (!candidateNext) {
    try {
      const headerStore = await headers();
      candidateNext = headerStore.get("x-gridly-pathname");
    } catch {
      candidateNext = null;
    }
  }

  const safeNext = sanitizeLockReturnPath(candidateNext, locale);
  if (safeNext === `/${locale}`) {
    return `/${locale}/lock`;
  }
  return `/${locale}/lock?next=${encodeURIComponent(safeNext)}`;
}

export async function requireSessionUser() {
  const state = await getSessionAuthState();
  if (!state.user?.id) {
    redirect("/");
  }

  if (state.locked) {
    redirect(await buildLockRedirectUrl());
  }

  if (state.appLock) {
    await touchActivityIfNeeded(state.appLock, false);
  }

  return state.user;
}

export async function checkStepUpForCurrentSession(options?: {
  allowFreshSessionRecovery?: boolean;
}): Promise<
  | { ok: true; user: NonNullable<SessionAuthState["user"]> }
  | { ok: false; status: 401 | 403; error: "Unauthorized" | "stepUpRequired" }
> {
  const state = await getSessionAuthState();
  if (!state.user?.id || state.locked || !state.appLock) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const fresh = isStepUpFresh({
    appLockEnabled: state.appLock.enabled,
    stepUpVerifiedAt: state.appLock.stepUpVerifiedAt,
    sessionCreatedAt: state.appLock.sessionCreatedAt,
    lockedAt: state.appLock.lockedAt,
    allowFreshSessionRecovery: options?.allowFreshSessionRecovery ?? false,
  });

  if (!fresh) {
    return { ok: false, status: 403, error: "stepUpRequired" };
  }

  await touchActivityIfNeeded(state.appLock, false);
  return { ok: true, user: state.user };
}

export async function requireStepUp(options?: {
  allowFreshSessionRecovery?: boolean;
}): Promise<
  | { ok: true; user: NonNullable<SessionAuthState["user"]> }
  | { ok: false; response: Response }
> {
  const result = await checkStepUpForCurrentSession(options);
  if (result.ok) {
    return result;
  }

  if (result.status === 401) {
    return {
      ok: false,
      response: Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE }),
    };
  }

  return {
    ok: false,
    response: Response.json(
      { error: "stepUpRequired", code: STEP_UP_REQUIRED_CODE },
      { status: 403, headers: NO_STORE }
    ),
  };
}
