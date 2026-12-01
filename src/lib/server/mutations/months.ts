import { eq } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { months } from "@/db/schema";
import { isPersonalRemainingValid, PERSONAL_REMAINING_OUT_OF_RANGE } from "@/lib/personal-remaining";
import { getOwnedMonth } from "@/lib/server/ownership";
import { getYearNumberForYearId, propagateYearCarryOver } from "@/lib/server/year-carry-over";
import { fail, succeed, type MutationResult } from "./result";

export type MonthRow = typeof months.$inferSelect;

export const MONTH_AMOUNT_FIELDS = [
  "homeExpense", "personalExpense", "investment",
  "payslip", "additionalPayslip", "interests", "personalRemaining",
] as const;

export type MonthAmountField = (typeof MONTH_AMOUNT_FIELDS)[number];

/**
 * Updates a month's fixed fields. A value sent for a field the annual config
 * estimates marks it as a manual override, unless the caller sends the override flag.
 */
export async function updateMonthFields(
  userId: string,
  monthId: number,
  body: Record<string, unknown>,
  db: FinancialTransaction,
): Promise<MutationResult<MonthRow>> {
  const fields = MONTH_AMOUNT_FIELDS;
  const manualOverrideFields = {
    homeExpense: "homeExpenseManualOverride",
    personalExpense: "personalExpenseManualOverride",
    investment: "investmentManualOverride",
    payslip: "payslipManualOverride",
    additionalPayslip: "additionalPayslipManualOverride",
  } as const;
  const explicitManualOverrideFields = [
    "homeExpenseManualOverride",
    "personalExpenseManualOverride",
    "investmentManualOverride",
    "payslipManualOverride",
    "additionalPayslipManualOverride",
  ] as const;

  const updates: Partial<typeof months.$inferInsert> = {};
  for (const field of fields) {
    if (body[field] !== undefined) {
      (updates as Record<string, string>)[field] = String(body[field]);
      const manualOverrideField = manualOverrideFields[field as keyof typeof manualOverrideFields];
      if (manualOverrideField && body[manualOverrideField] === undefined) {
        updates[manualOverrideField] = true;
      }
    }
  }
  for (const field of explicitManualOverrideFields) {
    if (body[field] !== undefined) {
      updates[field] = Boolean(body[field]);
    }
  }
  if (body.interestsManualOverride !== undefined) {
    updates.interestsManualOverride = Boolean(body.interestsManualOverride);
  } else if (body.interests !== undefined) {
    updates.interestsManualOverride = true;
  }

  if (Object.keys(updates).length === 0) {
    return fail(400, "No fields to update");
  }

  const ownedMonth = await getOwnedMonth(userId, monthId, db);
  if (!ownedMonth) return fail(404, "Month not found");

  if ((body.personalExpense !== undefined || body.personalRemaining !== undefined)
    && !isPersonalRemainingValid(
      body.personalExpense !== undefined ? body.personalExpense : Number(ownedMonth.personalExpense),
      body.personalRemaining !== undefined ? body.personalRemaining : Number(ownedMonth.personalRemaining),
    )) {
    return fail(400, PERSONAL_REMAINING_OUT_OF_RANGE,
      { code: PERSONAL_REMAINING_OUT_OF_RANGE, months: [ownedMonth.month] });
  }

  const [updated] = await db.update(months).set(updates).where(eq(months.id, ownedMonth.id)).returning();
  const yearNumber = await getYearNumberForYearId(ownedMonth.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed(updated);
}
