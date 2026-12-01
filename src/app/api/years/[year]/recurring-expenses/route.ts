import { withFinancialTransaction } from "@/db/financial-transaction";
import { asc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { yearRecurringExpenses } from "@/db/schema";
import { parseYearRecurringExpense, sortRecurringExpensesAsc } from "@/lib/recurring-expenses";
import { getOwnedYear } from "@/lib/server/ownership";
import { getSessionUser } from "@/lib/server/session";
import { getYearData } from "@/lib/server/year-data";
import { failureResponse } from "@/lib/server/mutations/result";
import { parseRecurringTemplateInputs, replaceYearRecurringExpenses } from "@/lib/server/mutations/years";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { year } = await params;
  const yearNum = parseInt(year, 10);
  const yearRow = await getOwnedYear(user.id, yearNum);
  if (!yearRow) return Response.json({ error: "Year not found" }, { status: 404 });

  const rows = await db
    .select()
    .from(yearRecurringExpenses)
    .where(eq(yearRecurringExpenses.yearId, yearRow.id))
    .orderBy(asc(yearRecurringExpenses.sortOrder), asc(yearRecurringExpenses.id));

  return Response.json(sortRecurringExpensesAsc(rows.map(parseYearRecurringExpense)));
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const recurringInputs = parseRecurringTemplateInputs(body.recurringExpenses);
  if (!recurringInputs.ok) return failureResponse(recurringInputs);

  const { year } = await params;
  const yearNum = parseInt(year, 10);

  const result = await withFinancialTransaction(user.id, async (db) => {
    const templates = await replaceYearRecurringExpenses(
      user.id, yearNum, recurringInputs.value, body.applyFromMonth, db,
    );
    if (!templates.ok) return failureResponse(templates);

    const yearData = await getYearData(user.id, yearNum, db);
    return Response.json({ recurringExpenses: templates.value, yearData });
  });
  if (!result.ok) return result;
  revalidatePath(`/${yearNum}/summary`);
  for (const locale of ["es", "en"]) {
    revalidatePath(`/${locale}/${yearNum}/summary`);
  }
  return result;
}
