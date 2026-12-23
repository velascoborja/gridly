import type { DatabaseExecutor } from "@/db/financial-transaction";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db as defaultDb } from "@/db";
import { additionalEntries, additionalEntryGroups, monthlyRecurringExpenses, months, tags, users, yearRecurringExpenses, years } from "@/db/schema";
import { sortAdditionalEntriesDesc } from "@/lib/additional-entries";
import { computeMonthChain } from "@/lib/calculations";
import {
  parseMonthlyRecurringExpense,
  parseYearRecurringExpense,
  sortRecurringExpensesAsc,
} from "@/lib/recurring-expenses";
import type { AdditionalEntryGroup, Tag, YearData } from "@/lib/types";
import { resolveAppRedirectPath } from "./year-navigation";

export interface YearDataSnapshot {
  data: YearData;
  carryOverVersion: number;
}

async function loadYearData(userId: string, year: number, db: DatabaseExecutor = defaultDb): Promise<YearDataSnapshot | null> {
  const yearRow = await db.query.years.findFirst({
    where: and(eq(years.userId, userId), eq(years.year, year)),
  });
  if (!yearRow) return null;

  const [monthRows, recurringTemplates] = await Promise.all([
    db
      .select()
      .from(months)
      .where(eq(months.yearId, yearRow.id))
      .orderBy(asc(months.month)),
    db
      .select()
      .from(yearRecurringExpenses)
      .where(eq(yearRecurringExpenses.yearId, yearRow.id))
      .orderBy(asc(yearRecurringExpenses.sortOrder), asc(yearRecurringExpenses.id)),
  ]);

  const [allEntries, allGroups, allRecurringExpenses] =
    monthRows.length > 0
      ? await Promise.all([
          db
            .select()
            .from(additionalEntries)
            .where(inArray(additionalEntries.monthId, monthRows.map((month) => month.id))),
          db
            .select()
            .from(additionalEntryGroups)
            .where(inArray(additionalEntryGroups.monthId, monthRows.map((month) => month.id))),
          db
            .select()
            .from(monthlyRecurringExpenses)
            .where(inArray(monthlyRecurringExpenses.monthId, monthRows.map((month) => month.id))),
        ])
      : [[], [], []];

  const usedTagIds = [...new Set([
    ...allEntries.map((e) => e.tagId).filter((id): id is number => id !== null),
    ...allGroups.map((g) => g.tagId).filter((id): id is number => id !== null),
    ...allRecurringExpenses.map((e) => e.tagId).filter((id): id is number => id !== null),
  ])];
  const tagRows = usedTagIds.length > 0
    ? await db
        .select()
        .from(tags)
        .where(and(eq(tags.userId, userId), inArray(tags.id, usedTagIds)))
    : [];
  const tagsById = new Map<number, Tag>(
    tagRows.map((t) => [t.id, { id: t.id, name: t.name, color: t.color }])
  );

  const resolveTag = (tagId: number | null | undefined): Tag | null =>
    tagId != null ? (tagsById.get(tagId) ?? null) : null;

  const entriesByMonthId = new Map<number, typeof allEntries>();
  const entriesByGroupId = new Map<number, typeof allEntries>();
  for (const entry of allEntries) {
    if (!entriesByMonthId.has(entry.monthId)) entriesByMonthId.set(entry.monthId, []);
    entriesByMonthId.get(entry.monthId)!.push(entry);

    if (entry.type === "expense" && entry.groupId !== null) {
      if (!entriesByGroupId.has(entry.groupId)) entriesByGroupId.set(entry.groupId, []);
      entriesByGroupId.get(entry.groupId)!.push(entry);
    }
  }

  const groupsByMonthId = new Map<number, typeof allGroups>();
  for (const group of allGroups) {
    if (!groupsByMonthId.has(group.monthId)) groupsByMonthId.set(group.monthId, []);
    groupsByMonthId.get(group.monthId)!.push(group);
  }

  const recurringExpensesByMonthId = new Map<number, typeof allRecurringExpenses>();
  for (const entry of allRecurringExpenses) {
    if (!recurringExpensesByMonthId.has(entry.monthId)) recurringExpensesByMonthId.set(entry.monthId, []);
    recurringExpensesByMonthId.get(entry.monthId)!.push(entry);
  }

  const rawMonths = monthRows.map((month) => {
    const entries = entriesByMonthId.get(month.id) ?? [];
    const groups = groupsByMonthId.get(month.id) ?? [];
    const recurringExpenses = recurringExpensesByMonthId.get(month.id) ?? [];

    const expenseEntries = entries.filter((e) => e.type === "expense");

    const additionalExpenseGroups: AdditionalEntryGroup[] = groups.map((group) => ({
      id: group.id,
      monthId: group.monthId,
      label: group.label,
      isCompleted: group.isCompleted,
      tagId: group.tagId ?? null,
      tag: resolveTag(group.tagId),
      entries: sortAdditionalEntriesDesc(
        (entriesByGroupId.get(group.id) ?? [])
          .map((e) => ({
            id: e.id,
            monthId: e.monthId,
            type: "expense" as const,
            label: e.label,
            amount: parseFloat(e.amount),
            isRecurring: e.isRecurring,
            isInvestment: e.isInvestment,
            isCompleted: e.isCompleted,
            tagId: e.tagId ?? null,
            tag: resolveTag(e.tagId),
          }))
      ),
    }));

    const groupedEntryIds = new Set(
      additionalExpenseGroups.flatMap((g) => g.entries.map((e) => e.id))
    );

    return {
      id: month.id,
      yearId: month.yearId,
      month: month.month,
      homeExpense: parseFloat(month.homeExpense),
      homeExpenseManualOverride: month.homeExpenseManualOverride,
      personalExpense: parseFloat(month.personalExpense),
      personalExpenseManualOverride: month.personalExpenseManualOverride,
      investment: parseFloat(month.investment),
      investmentManualOverride: month.investmentManualOverride,
      payslip: parseFloat(month.payslip),
      payslipManualOverride: month.payslipManualOverride,
      additionalPayslip: parseFloat(month.additionalPayslip),
      additionalPayslipManualOverride: month.additionalPayslipManualOverride,
      interests: parseFloat(month.interests),
      interestsManualOverride: month.interestsManualOverride,
      personalRemaining: parseFloat(month.personalRemaining),
      recurringExpenses: sortRecurringExpensesAsc(
        recurringExpenses.map((r) => parseMonthlyRecurringExpense(r, resolveTag(r.tagId)))
      ),
      additionalExpenses: sortAdditionalEntriesDesc(
        expenseEntries
          .filter((e) => !groupedEntryIds.has(e.id))
          .map((e) => ({
            id: e.id,
            monthId: e.monthId,
            type: "expense" as const,
            label: e.label,
            amount: parseFloat(e.amount),
            isRecurring: e.isRecurring,
            isInvestment: e.isInvestment,
            isCompleted: e.isCompleted,
            tagId: e.tagId ?? null,
            tag: resolveTag(e.tagId),
          }))
      ),
      additionalExpenseGroups,
      additionalIncomes: sortAdditionalEntriesDesc(
        entries
          .filter((e) => e.type === "income")
          .map((e) => ({
            id: e.id,
            monthId: e.monthId,
            type: "income" as const,
            label: e.label,
            amount: parseFloat(e.amount),
            isRecurring: e.isRecurring,
            isInvestment: e.isInvestment,
            isCompleted: e.isCompleted,
            tagId: e.tagId ?? null,
            tag: resolveTag(e.tagId),
          }))
      ),
    };
  });

  return {
    data: {
      config: {
        id: yearRow.id,
        year: yearRow.year,
        startingBalance: parseFloat(yearRow.startingBalance),
        estimatedSalary: parseFloat(yearRow.estimatedSalary),
        hasExtraPayments: yearRow.hasExtraPayments,
        estimatedExtraPayment: parseFloat(yearRow.estimatedExtraPayment),
        monthlyInvestment: parseFloat(yearRow.monthlyInvestment),
        monthlyHomeExpense: parseFloat(yearRow.monthlyHomeExpense),
        monthlyPersonalBudget: parseFloat(yearRow.monthlyPersonalBudget),
        interestRate: parseFloat(yearRow.interestRate),
      },
      recurringExpenses: sortRecurringExpensesAsc(recurringTemplates.map(parseYearRecurringExpense)),
      months: computeMonthChain(
        rawMonths,
        parseFloat(yearRow.startingBalance),
        parseFloat(yearRow.interestRate)
      ),
    },
    carryOverVersion: yearRow.carryOverVersion,
  };
}

export async function getYearData(userId: string, year: number, db: DatabaseExecutor = defaultDb): Promise<YearData | null> {
  const snapshot = await loadYearData(userId, year, db);
  return snapshot?.data ?? null;
}

export async function getYearDataSnapshot(userId: string, year: number, db: DatabaseExecutor = defaultDb): Promise<YearDataSnapshot | null> {
  return loadYearData(userId, year, db);
}

export async function getYears(): Promise<number[]> {
  throw new Error("getYears(userId) must be used with an authenticated user");
}

export async function getYearsForUser(userId: string, db: DatabaseExecutor = defaultDb): Promise<number[]> {
  const rows = await db
    .select({ year: years.year })
    .from(years)
    .where(eq(years.userId, userId))
    .orderBy(asc(years.year));
  return rows.map((row) => row.year);
}

export async function getAllYearDataForUser(
  userId: string,
  options: { maxYear?: number } = {}
): Promise<YearData[]> {
  const userYears = (await getYearsForUser(userId)).filter(
    (year) => options.maxYear === undefined || year <= options.maxYear
  );
  const yearData = await Promise.all(userYears.map((year) => getYearData(userId, year)));
  return yearData.filter((data): data is YearData => data !== null);
}

export async function getLastWrappedYearSeenForUser(
  userId: string,
  db: DatabaseExecutor = defaultDb
): Promise<number | null> {
  const [row] = await db
    .select({ lastWrappedYearSeen: users.lastWrappedYearSeen })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.lastWrappedYearSeen ?? null;
}

export async function getAppRedirectPath(userId: string, currentYear: number) {
  const [userYears, lastWrappedYearSeen] = await Promise.all([
    getYearsForUser(userId),
    getLastWrappedYearSeenForUser(userId),
  ]);

  return resolveAppRedirectPath({
    userYears,
    currentYear,
    currentMonth: new Date().getMonth() + 1,
    lastWrappedYearSeen,
  });
}
