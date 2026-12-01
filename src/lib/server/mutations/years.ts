import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import type { FinancialTransaction } from "@/db/financial-transaction";
import { monthlyRecurringExpenses, months, yearRecurringExpenses, years } from "@/db/schema";
import { APPLY_FROM_MONTH_ERROR, parseApplyFromMonth } from "@/lib/apply-from-month";
import { personalRemainingConflicts, PERSONAL_REMAINING_OUT_OF_RANGE } from "@/lib/personal-remaining";
import {
  hasInvalidRecurringExpenseAmounts,
  normalizeRecurringExpenseInputs,
  parseYearRecurringExpense,
  RECURRING_EXPENSE_AMOUNT_ERROR,
  RECURRING_EXPENSE_IDENTITY_ERROR,
  sortRecurringExpensesAsc,
} from "@/lib/recurring-expenses";
import type { YearRecurringExpense } from "@/lib/types";
import { getOwnedYear } from "@/lib/server/ownership";
import { getYearNumberForYearId, propagateYearCarryOver } from "@/lib/server/year-carry-over";
import { getYearsForUser } from "@/lib/server/year-data";
import { fail, succeed, type MutationResult } from "./result";

export type YearRow = typeof years.$inferSelect;

export const STARTING_BALANCE_EARLIEST_YEAR_ERROR = "Starting balance can only be edited on the earliest year";

/** Year config fields that can be changed after creation. */
export const YEAR_CONFIG_FIELDS = [
  "startingBalance",
  "estimatedSalary",
  "hasExtraPayments",
  "estimatedExtraPayment",
  "monthlyInvestment",
  "monthlyHomeExpense",
  "monthlyPersonalBudget",
  "interestRate",
] as const;

function applyYearConfigToStoredMonths(yearId: number, applyFromMonth: number, db: FinancialTransaction) {
  return db
    .update(months)
    .set({
      homeExpense: years.monthlyHomeExpense,
      homeExpenseManualOverride: false,
      personalExpense: years.monthlyPersonalBudget,
      personalExpenseManualOverride: false,
      investment: years.monthlyInvestment,
      investmentManualOverride: false,
      payslip: years.estimatedSalary,
      payslipManualOverride: false,
      additionalPayslip: sql`case
        when ${years.hasExtraPayments} and ${months.month} in (6, 12)
          then ${years.estimatedExtraPayment}
        else 0
      end`,
      additionalPayslipManualOverride: false,
      interests: "0",
      interestsManualOverride: false,
    })
    .from(years)
    .where(
      and(
        eq(years.id, yearId),
        eq(months.yearId, years.id),
        gte(months.month, applyFromMonth),
      ),
    );
}

/**
 * Updates the year configuration and reapplies its monthly baseline (salary, extra pay,
 * home, personal budget, investment, interests) to every month from `applyFromMonth`
 * through December, clearing those months' manual overrides.
 */
export async function updateYearConfig(
  userId: string,
  yearNum: number,
  body: Record<string, unknown>,
  db: FinancialTransaction,
): Promise<MutationResult<YearRow>> {
  const applyFromMonth = parseApplyFromMonth(body.applyFromMonth);
  if (applyFromMonth === null) {
    return fail(400, APPLY_FROM_MONTH_ERROR);
  }

  const yearRow = await getOwnedYear(userId, yearNum, db);
  if (!yearRow) return fail(404, "Year not found");

  if (body.startingBalance !== undefined) {
    const userYears = await getYearsForUser(userId, db);
    const earliestYear = userYears[0];

    if (earliestYear !== yearNum) {
      return fail(400, STARTING_BALANCE_EARLIEST_YEAR_ERROR);
    }
  }

  const updates: Partial<typeof years.$inferInsert> = {};
  if (body.startingBalance !== undefined) updates.startingBalance = String(body.startingBalance);
  if (body.estimatedSalary !== undefined) updates.estimatedSalary = String(body.estimatedSalary);
  if (body.hasExtraPayments !== undefined) updates.hasExtraPayments = Boolean(body.hasExtraPayments);
  if (body.estimatedExtraPayment !== undefined) updates.estimatedExtraPayment = String(body.estimatedExtraPayment);
  if (body.monthlyInvestment !== undefined) updates.monthlyInvestment = String(body.monthlyInvestment);
  if (body.monthlyHomeExpense !== undefined) updates.monthlyHomeExpense = String(body.monthlyHomeExpense);
  if (body.monthlyPersonalBudget !== undefined) updates.monthlyPersonalBudget = String(body.monthlyPersonalBudget);
  if (body.interestRate !== undefined) updates.interestRate = String(body.interestRate);

  const affectedMonths = await db.select({ month: months.month, personalRemaining: months.personalRemaining })
    .from(months).where(and(eq(months.yearId, yearRow.id), gte(months.month, applyFromMonth)));
  const budget = body.monthlyPersonalBudget !== undefined
    ? body.monthlyPersonalBudget : Number(yearRow.monthlyPersonalBudget);
  const conflicts = personalRemainingConflicts(affectedMonths.map((month) => ({
    month: month.month, personalRemaining: Number(month.personalRemaining),
  })), budget, applyFromMonth);
  if (conflicts.length > 0 || typeof budget !== "number" || !Number.isFinite(budget) || budget < 0) {
    return fail(400, PERSONAL_REMAINING_OUT_OF_RANGE,
      { code: PERSONAL_REMAINING_OUT_OF_RANGE, months: conflicts });
  }

  const updatedRows = await db.update(years).set(updates).where(eq(years.id, yearRow.id)).returning();
  await applyYearConfigToStoredMonths(yearRow.id, applyFromMonth, db);
  const [updated] = updatedRows;

  await propagateYearCarryOver(userId, yearNum, db);
  return succeed(updated);
}

export interface RecurringTemplateInput {
  id: number | null;
  label: string;
  amount: number;
}

/**
 * Validates a submitted recurring template list without touching the database.
 * Every entry needs a string label, a non-negative amount and an `id` key (null for new ones).
 */
export function parseRecurringTemplateInputs(raw: unknown): MutationResult<RecurringTemplateInput[]> {
  if (!Array.isArray(raw) || hasInvalidRecurringExpenseAmounts(raw)) {
    return fail(400, RECURRING_EXPENSE_AMOUNT_ERROR);
  }
  if (raw.some((entry) => !("id" in (entry as object)))) {
    return fail(409, RECURRING_EXPENSE_IDENTITY_ERROR);
  }
  return succeed(raw as RecurringTemplateInput[]);
}

/**
 * Replaces the year's recurring expense templates with the submitted list (authoritative:
 * missing ids are deleted), then recreates the monthly copies from `applyFromMonth` through December.
 */
export async function replaceYearRecurringExpenses(
  userId: string,
  yearNum: number,
  recurringInputs: RecurringTemplateInput[],
  rawApplyFromMonth: unknown,
  db: FinancialTransaction,
): Promise<MutationResult<YearRecurringExpense[]>> {
  const yearRow = await getOwnedYear(userId, yearNum, db);
  if (!yearRow) return fail(404, "Year not found");

  const applyFromMonth = parseApplyFromMonth(rawApplyFromMonth);
  if (applyFromMonth === null) {
    return fail(400, APPLY_FROM_MONTH_ERROR);
  }
  const normalized = normalizeRecurringExpenseInputs(recurringInputs);

  const existingTemplates = await db
    .select()
    .from(yearRecurringExpenses)
    .where(eq(yearRecurringExpenses.yearId, yearRow.id));
  const existingById = new Map(existingTemplates.map((template) => [template.id, template]));
  const submittedIds = normalized.flatMap((entry) => entry.id === null ? [] : [entry.id]);
  if (
    submittedIds.some((id) => !Number.isInteger(id) || id <= 0 || !existingById.has(id)) ||
    new Set(submittedIds).size !== submittedIds.length
  ) {
    return fail(409, RECURRING_EXPENSE_IDENTITY_ERROR);
  }

  const retainedTemplates: typeof existingTemplates = [];
  for (const entry of normalized) {
    if (entry.id === null) continue;
    const [updated] = await db
      .update(yearRecurringExpenses)
      .set({
        label: entry.label,
        amount: String(entry.amount),
        sortOrder: entry.sortOrder,
      })
      .where(and(eq(yearRecurringExpenses.id, entry.id), eq(yearRecurringExpenses.yearId, yearRow.id)))
      .returning();
    retainedTemplates.push(updated);
  }

  const newInputs = normalized.filter((entry) => entry.id === null);
  const newTemplates = newInputs.length > 0
    ? await db
        .insert(yearRecurringExpenses)
        .values(newInputs.map((entry) => ({
          yearId: yearRow.id,
          label: entry.label,
          amount: String(entry.amount),
          sortOrder: entry.sortOrder,
          tagId: null,
        })))
        .returning()
    : [];
  const templates = sortRecurringExpensesAsc([...retainedTemplates, ...newTemplates]);

  const monthRows = await db
    .select()
    .from(months)
    .where(eq(months.yearId, yearRow.id))
    .orderBy(asc(months.month));

  const targetMonthRows = monthRows.filter((month) => month.month >= applyFromMonth);

  if (targetMonthRows.length > 0) {
    await db
      .delete(monthlyRecurringExpenses)
      .where(inArray(monthlyRecurringExpenses.monthId, targetMonthRows.map((month) => month.id)));

    if (templates.length > 0) {
      await db.insert(monthlyRecurringExpenses).values(
        targetMonthRows.flatMap((month) =>
          templates.map((template) => ({
            monthId: month.id,
            yearRecurringExpenseId: template.id,
            label: template.label,
            amount: template.amount,
            sortOrder: template.sortOrder,
            tagId: template.tagId,
          }))
        )
      );
    }
  }

  const removedTemplateIds = existingTemplates
    .filter((template) => !submittedIds.includes(template.id))
    .map((template) => template.id);
  if (removedTemplateIds.length > 0) {
    await db
      .delete(yearRecurringExpenses)
      .where(inArray(yearRecurringExpenses.id, removedTemplateIds));
  }

  const yearNumber = await getYearNumberForYearId(yearRow.id, db);
  if (yearNumber !== null) {
    await propagateYearCarryOver(userId, yearNumber, db);
  }

  return succeed(sortRecurringExpensesAsc(templates.map(parseYearRecurringExpense)));
}
