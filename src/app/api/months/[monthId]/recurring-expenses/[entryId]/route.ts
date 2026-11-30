import { withFinancialTransaction } from "@/db/financial-transaction";
import { getSessionUser } from "@/lib/server/session";
import {
  deleteMonthlyRecurringExpense,
  updateMonthlyRecurringExpense,
} from "@/lib/server/mutations/recurring";
import { failureResponse, mutationResponse } from "@/lib/server/mutations/result";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ monthId: string; entryId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { monthId, entryId } = await params;

  const result = await withFinancialTransaction(user.id, (db) =>
    updateMonthlyRecurringExpense(user.id, parseInt(monthId, 10), parseInt(entryId, 10), body, db)
  );
  return mutationResponse(result);
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ monthId: string; entryId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { monthId, entryId } = await params;
  const result = await withFinancialTransaction(user.id, (db) =>
    deleteMonthlyRecurringExpense(user.id, parseInt(monthId, 10), parseInt(entryId, 10), db)
  );
  if (!result.ok) return failureResponse(result);
  return new Response(null, { status: 204 });
}
