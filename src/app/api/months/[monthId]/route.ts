import { withFinancialTransaction } from "@/db/financial-transaction";
import { getSessionUser } from "@/lib/server/session";
import { updateMonthFields } from "@/lib/server/mutations/months";
import { mutationResponse } from "@/lib/server/mutations/result";

export async function PATCH(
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
    updateMonthFields(user.id, id, body, db)
  );
  return mutationResponse(result);
}
