import { withFinancialTransaction } from "@/db/financial-transaction";
import { years } from "@/db/schema";
import { eq } from "drizzle-orm";
import { propagateYearCarryOver } from "@/lib/server/year-carry-over";
import { getYearData, getYearsForUser } from "@/lib/server/year-data";
import { getSessionUser } from "@/lib/server/session";
import { getOwnedYear } from "@/lib/server/ownership";
import { failureResponse } from "@/lib/server/mutations/result";
import { updateYearConfig } from "@/lib/server/mutations/years";

function toPublicYearRow(row: typeof years.$inferSelect) {
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => key !== "carryOverVersion")
  );
}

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
  const yearData = await getYearData(user.id, yearNum);
  if (!yearData) return Response.json({ error: "Year not found" }, { status: 404 });
  return Response.json(yearData);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { year } = await params;
  const yearNum = parseInt(year, 10);

  const result = await withFinancialTransaction(user.id, (db) =>
    updateYearConfig(user.id, yearNum, body, db)
  );
  if (!result.ok) return failureResponse(result);
  return Response.json(toPublicYearRow(result.value));
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ year: string }> }
) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await withFinancialTransaction(user.id, async (db) => {
    const { year } = await params;
    const yearNum = parseInt(year, 10);

    if (yearNum <= new Date().getFullYear()) {
      return Response.json({ error: "Only future years can be deleted" }, { status: 403 });
    }

    const yearRow = await getOwnedYear(user.id, yearNum, db);
    if (!yearRow) return Response.json({ error: "Year not found" }, { status: 404 });

    await db.delete(years).where(eq(years.id, yearRow.id));

    const remainingYears = (await getYearsForUser(user.id, db)).sort((a, b) => a - b);
    const precedingYear = remainingYears.filter((y) => y < yearNum).at(-1);
    if (precedingYear !== undefined) {
      await propagateYearCarryOver(user.id, precedingYear, db);
    }

    return Response.json({ ok: true });
  });
  return result;
}
