import { withFinancialTransaction } from "@/db/financial-transaction";
import { importStatementExpenseGroup } from "@/lib/server/mutations/entry-groups";
import { mutationResponse } from "@/lib/server/mutations/result";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ monthId: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { monthId } = await params;
  const id = parseInt(monthId, 10);

  const result = await withFinancialTransaction(user.id, (db) =>
    importStatementExpenseGroup(user.id, id, body, db)
  );
  return mutationResponse(result, 201);
}
