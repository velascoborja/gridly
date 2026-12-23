import { getCurrentSessionToken, getSessionAuthState } from "@/lib/server/session";
import { lockSessionByRawToken } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST() {
  const state = await getSessionAuthState();
  if (!state.user?.id || !state.appLock) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!state.appLock.enabled) {
    return Response.json({ error: "appLockDisabled" }, { status: 400, headers: NO_STORE });
  }

  const rawToken = await getCurrentSessionToken();
  if (!rawToken) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  await lockSessionByRawToken(rawToken);
  return Response.json({ locked: true }, { headers: NO_STORE });
}
