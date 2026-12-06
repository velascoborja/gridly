import { withFinancialTransaction } from "@/db/financial-transaction";
import { getSessionUser } from "@/lib/server/session";
import { applyMonthReconciliation } from "@/lib/server/mutations/reconciliation";
import { mutationResponse } from "@/lib/server/mutations/result";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ monthId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { monthId } = await params;
  const id = parseInt(monthId, 10);

  const result = await withFinancialTransaction(user.id, (db) =>
    applyMonthReconciliation(user.id, id, body, db)
  );
  return mutationResponse(result);
}
