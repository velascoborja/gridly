import { and, eq } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { monthlyRecurringExpenses, tags, yearRecurringExpenses } from "@/db/schema";
import {
  isValidRecurringExpenseAmount,
  parseMonthlyRecurringExpense,
  RECURRING_EXPENSE_AMOUNT_ERROR,
} from "@/lib/recurring-expenses";
import { getOwnedMonth, getOwnedRecurringExpense } from "@/lib/server/ownership";
import { getYearNumberForYearId, propagateYearCarryOver } from "@/lib/server/year-carry-over";
import type { RecurringExpense } from "@/lib/types";
import { fail, succeed, type MutationResult } from "./result";

export type MonthlyRecurringExpenseRow = typeof monthlyRecurringExpenses.$inferSelect;

/**
 * Updates one month's copy of a recurring expense. A tag change on a copy linked to an
 * annual template applies to the template and every monthly copy of it.
 */
export async function updateMonthlyRecurringExpense(
  userId: string,
  monthId: number,
  entryId: number,
  body: Record<string, unknown>,
  db: FinancialTransaction,
): Promise<MutationResult<RecurringExpense>> {
  if (body.amount !== undefined && !isValidRecurringExpenseAmount(body.amount)) {
    return fail(400, RECURRING_EXPENSE_AMOUNT_ERROR);
  }

  const month = await getOwnedMonth(userId, monthId, db);
  const entry = await getOwnedRecurringExpense(userId, entryId, db);
  if (!month || !entry || entry.monthId !== month.id) {
    return fail(404, "Recurring expense not found");
  }

  const updates: Partial<typeof monthlyRecurringExpenses.$inferInsert> = {};
  if (body.label !== undefined) updates.label = String(body.label).trim();
  const nextAmount = body.amount !== undefined ? body.amount : undefined;
  if (nextAmount !== undefined) updates.amount = String(nextAmount);
  if (body.sortOrder !== undefined) updates.sortOrder = Number(body.sortOrder) || 0;
  const affectsCarryOver =
    nextAmount !== undefined && nextAmount !== Number(entry.amount);

  const tagChange = body.tagId !== undefined;
  const newTagId: number | null = body.tagId === null ? null : Number(body.tagId);

  if (tagChange && newTagId !== null && !(Number.isInteger(newTagId) && newTagId > 0)) {
    return fail(404, "Tag not found");
  }

  if (tagChange && newTagId !== null) {
    const owned = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.id, newTagId), eq(tags.userId, userId)));
    if (owned.length === 0) {
      return fail(404, "Tag not found");
    }
  }

  if (tagChange) {
    if (entry.yearRecurringExpenseId !== null) {
      await db
        .update(yearRecurringExpenses)
        .set({ tagId: newTagId })
        .where(eq(yearRecurringExpenses.id, entry.yearRecurringExpenseId));
      await db
        .update(monthlyRecurringExpenses)
        .set({ tagId: newTagId })
        .where(eq(monthlyRecurringExpenses.yearRecurringExpenseId, entry.yearRecurringExpenseId));
    } else {
      updates.tagId = newTagId;
    }
  }

  let updated;
  if (Object.keys(updates).length > 0) {
    [updated] = await db
      .update(monthlyRecurringExpenses)
      .set(updates)
      .where(eq(monthlyRecurringExpenses.id, entry.id))
      .returning();
  } else {
    [updated] = await db
      .select()
      .from(monthlyRecurringExpenses)
      .where(eq(monthlyRecurringExpenses.id, entry.id));
  }

  if (affectsCarryOver) {
    const yearNumber = await getYearNumberForYearId(month.yearId, db);
    if (yearNumber !== null) {
      await propagateYearCarryOver(userId, yearNumber, db);
    }
  }

  return succeed(parseMonthlyRecurringExpense(updated));
}

export async function deleteMonthlyRecurringExpense(
  userId: string,
  monthId: number,
  entryId: number,
  db: FinancialTransaction,
): Promise<MutationResult<MonthlyRecurringExpenseRow>> {
  const month = await getOwnedMonth(userId, monthId, db);
  const entry = await getOwnedRecurringExpense(userId, entryId, db);
  if (!month || !entry || entry.monthId !== month.id) {
    return fail(404, "Recurring expense not found");
  }

  await db.delete(monthlyRecurringExpenses).where(eq(monthlyRecurringExpenses.id, entry.id));

  const yearNumber = await getYearNumberForYearId(month.yearId, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed(entry);
}
