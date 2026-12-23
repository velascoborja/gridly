import { isValidAppLockTimeout } from "@/lib/app-lock";
import { getSessionAuthState, requireStepUp } from "@/lib/server/session";
import { updateUserAppLockSettings } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function PATCH(request: Request) {
  const state = await getSessionAuthState();
  if (!state.user?.id || state.locked || !state.appLock) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  // Changing lock settings once App Lock is active requires recent step-up
  // (or fresh Google sign-in within the recovery window).
  if (state.appLock.enabled) {
    const stepUp = await requireStepUp({ allowFreshSessionRecovery: true });
    if (!stepUp.ok) return stepUp.response;
  }

  const body = await request.json().catch(() => null);
  const hasEnabled = typeof body?.enabled === "boolean";
  const hasTimeout = body?.timeoutMinutes !== undefined;

  if (!hasEnabled && !hasTimeout) {
    return Response.json({ error: "invalidPayload" }, { status: 400, headers: NO_STORE });
  }
  if (hasTimeout && !isValidAppLockTimeout(body.timeoutMinutes)) {
    return Response.json({ error: "invalidTimeout" }, { status: 400, headers: NO_STORE });
  }

  const result = await updateUserAppLockSettings(state.user.id, {
    ...(hasEnabled ? { enabled: body.enabled } : {}),
    ...(hasTimeout ? { timeoutMinutes: body.timeoutMinutes } : {}),
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 400, headers: NO_STORE });
  }

  return Response.json(
    {
      appLockEnabled: result.appLockEnabled,
      appLockTimeoutMinutes: result.appLockTimeoutMinutes,
    },
    { headers: NO_STORE }
  );
}
