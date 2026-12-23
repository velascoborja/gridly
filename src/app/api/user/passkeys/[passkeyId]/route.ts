import { requireStepUp } from "@/lib/server/session";
import { deleteUserPasskey } from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ passkeyId: string }> }
) {
  const stepUp = await requireStepUp({ allowFreshSessionRecovery: true });
  if (!stepUp.ok) return stepUp.response;

  const { passkeyId: rawId } = await context.params;
  const passkeyId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(passkeyId) || passkeyId <= 0) {
    return Response.json({ error: "Invalid passkey id" }, { status: 400, headers: NO_STORE });
  }

  const result = await deleteUserPasskey(stepUp.user.id, passkeyId);
  if (!result.deleted) {
    return Response.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  }

  return Response.json(
    {
      deleted: true,
      remainingCount: result.remainingCount,
      appLockDisabled: result.appLockDisabled,
    },
    { headers: NO_STORE }
  );
}
