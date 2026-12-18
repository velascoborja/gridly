import { getSessionUser } from "@/lib/server/session";
import { revokeOAuthGrantForUser } from "@/lib/server/oauth/store";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ grantId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { grantId } = await params;
  const id = Number(grantId);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ error: "Invalid grant id" }, { status: 400 });
  }

  const revoked = await revokeOAuthGrantForUser(user.id, id);
  if (!revoked) {
    return Response.json({ error: "Grant not found" }, { status: 404 });
  }

  return new Response(null, { status: 204 });
}
