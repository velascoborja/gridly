import { getCurrentSessionToken, getSessionAuthState } from "@/lib/server/session";
import { touchSessionActivityByRawToken } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST() {
  const state = await getSessionAuthState();
  if (!state.user?.id || !state.appLock) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (state.locked) {
    return Response.json({ locked: true }, { status: 423, headers: NO_STORE });
  }

  if (state.appLock.enabled && state.appLock.timeoutMinutes > 0) {
    const rawToken = await getCurrentSessionToken();
    if (rawToken) {
      await touchSessionActivityByRawToken(rawToken);
    }
  }

  return Response.json(
    {
      locked: false,
      enabled: state.appLock.enabled,
      timeoutMinutes: state.appLock.timeoutMinutes,
    },
    { headers: NO_STORE }
  );
}
