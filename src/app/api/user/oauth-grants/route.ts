import { getSessionUser } from "@/lib/server/session";
import { listOAuthGrantsForUser } from "@/lib/server/oauth/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  return Response.json(await listOAuthGrantsForUser(user.id), { headers: NO_STORE });
}
