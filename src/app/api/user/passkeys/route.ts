import { getSessionAuthState } from "@/lib/server/session";
import { listUserPasskeys } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const state = await getSessionAuthState();
  if (!state.user?.id || state.locked || !state.appLock) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const passkeys = await listUserPasskeys(state.user.id);
  return Response.json(
    {
      passkeys,
      appLockEnabled: state.appLock.enabled,
      appLockTimeoutMinutes: state.appLock.timeoutMinutes,
      stepUpFresh: state.stepUpFresh,
      canUseFreshSessionRecovery: state.canUseFreshSessionRecovery,
    },
    { headers: NO_STORE }
  );
}
