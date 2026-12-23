import { getSessionAuthState } from "@/lib/server/session";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const state = await getSessionAuthState();
  if (!state.user?.id || !state.appLock) {
    return Response.json(
      { authenticated: false, enabled: false, locked: false, timeoutMinutes: 15 },
      { headers: NO_STORE }
    );
  }

  return Response.json(
    {
      authenticated: true,
      enabled: state.appLock.enabled,
      locked: state.locked,
      timeoutMinutes: state.appLock.timeoutMinutes,
    },
    { headers: NO_STORE }
  );
}
