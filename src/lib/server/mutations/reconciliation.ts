import { eq } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { additionalEntries } from "@/db/schema";
import { isValidEntryAmount } from "@/lib/additional-entries";
import { createAdditionalEntry, type AdditionalEntryRow } from "./entries";
import { updateMonthFields, type MonthRow } from "./months";
import { fail, succeed, type MutationResult } from "./result";

export const RECONCILIATION_FIELDS = ["payslip", "additionalPayslip", "interests", "homeExpense"] as const;

export interface MonthReconciliationApplyResult {
  month: MonthRow | null;
  adjustment: AdditionalEntryRow | null;
}

function isValidReconciledAmount(value: unknown): value is number {
  return isValidEntryAmount(value) && value >= 0;
}

/**
 * Applies a month reconciliation draft: confirmed salary, extra pay, interest and
 * next-month home expense become manual month values, and the remaining difference can be recorded as a
 * completed adjustment entry. Both writes commit together on the caller's transaction.
 */
export async function applyMonthReconciliation(
  userId: string,
  monthId: number,
  body: Record<string, unknown>,
  db: FinancialTransaction,
): Promise<MutationResult<MonthReconciliationApplyResult>> {
  const fields: Record<string, number> = {};
  for (const field of RECONCILIATION_FIELDS) {
    const value = body[field];
    if (value === undefined) continue;
    if (!isValidReconciledAmount(value)) {
      return fail(400, `${field} must be a non-negative finite number`);
    }
    fields[field] = value;
  }

  const adjustment = body.adjustment;
  let adjustmentInput: { type: "income" | "expense"; amount: number; label: string } | null = null;
  if (adjustment !== undefined && adjustment !== null) {
    if (typeof adjustment !== "object") return fail(400, "adjustment must be an object");
    const { type, amount, label } = adjustment as Record<string, unknown>;
    if (type !== "income" && type !== "expense") {
      return fail(400, "adjustment.type must be 'income' or 'expense'");
    }
    if (!isValidReconciledAmount(amount) || amount === 0) {
      return fail(400, "adjustment.amount must be a positive finite number");
    }
    if (typeof label !== "string" || !label.trim()) {
      return fail(400, "adjustment.label is required");
    }
    adjustmentInput = { type, amount, label: label.trim() };
  }

  if (Object.keys(fields).length === 0 && !adjustmentInput) {
    return fail(400, "Nothing to apply");
  }

  // Validation failures above and inside the shared mutations happen before any write.
  let month: MonthRow | null = null;
  if (Object.keys(fields).length > 0) {
    const updated = await updateMonthFields(userId, monthId, fields, db);
    if (!updated.ok) return updated;
    month = updated.value;
  }

  let entry: AdditionalEntryRow | null = null;
  if (adjustmentInput) {
    const created = await createAdditionalEntry(userId, monthId, adjustmentInput, db);
    if (!created.ok) {
      if (!month) return created;
      // The month fields are already written: abort the whole transaction.
      throw new Error(`Reconciliation adjustment failed: ${created.error}`);
    }
    const [completed] = await db
      .update(additionalEntries)
      .set({ isCompleted: true })
      .where(eq(additionalEntries.id, created.value.id))
      .returning();
    entry = completed;
  }

  return succeed({ month, adjustment: entry });
}
