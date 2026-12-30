import { withFinancialTransaction } from "@/db/financial-transaction";
import { getSessionUser } from "@/lib/server/session";
import {
  deleteAdditionalEntryGroup,
  updateAdditionalEntryGroup,
} from "@/lib/server/mutations/entry-groups";
import { failureResponse, mutationResponse } from "@/lib/server/mutations/result";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ monthId: string; groupId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: Record<string, unknown> = await request.json();
  const { monthId, groupId } = await params;

  const result = await withFinancialTransaction(user.id, (db) =>
    updateAdditionalEntryGroup(user.id, parseInt(monthId, 10), parseInt(groupId, 10), body, db)
  );
  return mutationResponse(result);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ monthId: string; groupId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { monthId, groupId } = await params;
  const result = await withFinancialTransaction(user.id, (db) =>
    deleteAdditionalEntryGroup(user.id, parseInt(monthId, 10), parseInt(groupId, 10), db)
  );
  if (!result.ok) return failureResponse(result);
  return new Response(null, { status: 204 });
}
