import type { EvolutionYearMetric } from "./evolution";
import type { AdditionalEntry, HistoricalYear, MonthData, YearData } from "./types";
import { round2, totalMonthlyInvestment } from "./calculations.ts";
import { ENTRY_AMOUNT_ERROR } from "./additional-entries.ts";
import { COMPLETED_LOCK_ERROR } from "./additional-entry-completion.ts";
import {
  GROUPED_ENTRY_MONTH_ERROR,
  GROUPED_ENTRY_RECURRING_ERROR,
  GROUPED_ENTRY_TAG_ERROR,
  GROUPED_ENTRY_TYPE_ERROR,
} from "./additional-entry-grouping.ts";
import { PERSONAL_REMAINING_OUT_OF_RANGE } from "./personal-remaining.ts";
import { RECURRING_EXPENSE_AMOUNT_ERROR, RECURRING_EXPENSE_IDENTITY_ERROR } from "./recurring-expenses.ts";
import { APPLY_FROM_MONTH_ERROR } from "./apply-from-month.ts";

export type McpEntryKind = "additional" | "recurring";

export interface McpEntry {
  id: number;
  year: number;
  month: number;
  type: "income" | "expense";
  kind: McpEntryKind;
  label: string;
  amount: number;
  tag: string | null;
  group: string | null;
  groupId: number | null;
  isInvestment: boolean;
  isRecurring: boolean;
  isCompleted: boolean;
}

export interface McpExpenseGroup {
  id: number;
  year: number;
  month: number;
  label: string;
  tag: string | null;
  isCompleted: boolean;
  entryCount: number;
  totalAmount: number;
}

export interface McpEntryFilter {
  month?: number;
  type?: "income" | "expense";
  tag?: string;
  search?: string;
}

function additionalEntryToMcp(
  year: number,
  month: number,
  entry: AdditionalEntry,
  group: string | null,
  groupId: number | null
): McpEntry {
  return {
    id: entry.id,
    year,
    month,
    type: entry.type,
    kind: "additional",
    label: entry.label,
    amount: round2(entry.amount),
    tag: entry.tag?.name ?? null,
    group,
    groupId,
    isInvestment: entry.isInvestment === true,
    isRecurring: entry.isRecurring,
    isCompleted: entry.isCompleted === true,
  };
}

export function monthGroups(year: number, month: MonthData): McpExpenseGroup[] {
  return month.additionalExpenseGroups.map((group) => ({
    id: group.id,
    year,
    month: month.month,
    label: group.label,
    tag: group.tag?.name ?? null,
    isCompleted: group.isCompleted === true,
    entryCount: group.entries.length,
    totalAmount: round2(group.entries.reduce((sum, entry) => sum + entry.amount, 0)),
  }));
}

export function monthEntries(year: number, month: MonthData): McpEntry[] {
  return [
    ...month.additionalIncomes.map((entry) => additionalEntryToMcp(year, month.month, entry, null, null)),
    ...month.additionalExpenses.map((entry) => additionalEntryToMcp(year, month.month, entry, null, null)),
    ...month.additionalExpenseGroups.flatMap((group) =>
      group.entries.map((entry) =>
        additionalEntryToMcp(year, month.month, { ...entry, tag: group.tag ?? null }, group.label, group.id)
      )
    ),
    ...month.recurringExpenses.map((entry): McpEntry => ({
      id: entry.id,
      year,
      month: month.month,
      type: "expense",
      kind: "recurring",
      label: entry.label,
      amount: round2(entry.amount),
      tag: entry.tag?.name ?? null,
      group: null,
      groupId: null,
      isInvestment: false,
      isRecurring: true,
      isCompleted: false,
    })),
  ];
}

/** Case- and accent-insensitive form used to match tag, group and entry names. */
export function normalizeMcpText(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es-ES").trim();
}

const normalize = normalizeMcpText;

/** Items whose name matches `name`, ignoring case and accents. */
export function findByName<T>(items: T[], name: string, getName: (item: T) => string): T[] {
  const target = normalizeMcpText(name);
  return items.filter((item) => normalizeMcpText(getName(item)) === target);
}

export function filterYearEntries(yearData: YearData, filter: McpEntryFilter = {}): McpEntry[] {
  const tag = filter.tag ? normalize(filter.tag) : null;
  const search = filter.search ? normalize(filter.search) : null;

  return yearData.months
    .filter((month) => filter.month === undefined || month.month === filter.month)
    .flatMap((month) => monthEntries(yearData.config.year, month))
    .filter((entry) => filter.type === undefined || entry.type === filter.type)
    .filter((entry) => tag === null || (entry.tag !== null && normalize(entry.tag) === tag))
    .filter(
      (entry) =>
        search === null ||
        normalize(entry.label).includes(search) ||
        (entry.group !== null && normalize(entry.group).includes(search))
    );
}

export function sumEntries(entries: McpEntry[]) {
  const income = entries.filter((e) => e.type === "income").reduce((sum, e) => sum + e.amount, 0);
  const expense = entries.filter((e) => e.type === "expense").reduce((sum, e) => sum + e.amount, 0);
  return { income: round2(income), expense: round2(expense), count: entries.length };
}

/** A month's balances and fixed amounts, without its entries. */
export function describeMonthTotals(year: number, month: MonthData) {
  return {
    year,
    month: month.month,
    startingBalance: round2(month.startingBalance),
    endingBalance: round2(month.endingBalance),
    totalIncome: round2(month.totalIncome),
    totalExpenses: round2(month.totalExpenses),
    savings: round2(month.savings),
    income: {
      payslip: round2(month.payslip),
      additionalPayslip: round2(month.additionalPayslip),
      interests: round2(month.interests),
    },
    fixedExpenses: {
      home: round2(month.homeExpense),
      personalBudget: round2(month.personalExpense),
      personalBudgetRemaining: round2(month.personalRemaining),
      investment: round2(month.investment),
    },
    totalInvestment: round2(totalMonthlyInvestment(month)),
  };
}

export function describeMonth(year: number, month: MonthData) {
  return {
    ...describeMonthTotals(year, month),
    groups: monthGroups(year, month),
    entries: monthEntries(year, month),
  };
}

/** Balances of one month after a write, plus the year's resulting final balance. */
export function describeBalancesAfterWrite(yearData: YearData, monthNumbers: number[]) {
  const lastMonth = yearData.months.at(-1);
  return {
    months: yearData.months
      .filter((month) => monthNumbers.includes(month.month))
      .map((month) => ({
        year: yearData.config.year,
        month: month.month,
        startingBalance: round2(month.startingBalance),
        totalIncome: round2(month.totalIncome),
        totalExpenses: round2(month.totalExpenses),
        savings: round2(month.savings),
        endingBalance: round2(month.endingBalance),
      })),
    yearFinalBalance: round2(lastMonth ? lastMonth.endingBalance : yearData.config.startingBalance),
  };
}

const MUTATION_ERROR_HINTS: Record<string, string> = {
  [COMPLETED_LOCK_ERROR]:
    "The entry or its group is marked as completed and can't be changed. Reopen it first with update_entry or update_expense_group using only isCompleted: false.",
  investment_requires_ungrouped_expense: "Only expenses that are not in a group can be marked as investments.",
  [GROUPED_ENTRY_TYPE_ERROR]: "Only expenses can belong to a group.",
  [GROUPED_ENTRY_RECURRING_ERROR]: "Entries inside a group can't be recurring.",
  [GROUPED_ENTRY_MONTH_ERROR]:
    "An entry inside a group can't move to another month alone. Use update_expense_group to move the full group, or remove the entry from the group first in the app.",
  [GROUPED_ENTRY_TAG_ERROR]:
    "An entry inside a group inherits the group's tag and can't have its own tag changed. Use update_expense_group to change the group's tag.",
  [PERSONAL_REMAINING_OUT_OF_RANGE]:
    "personalRemaining must be between 0 and the month's personalExpense budget. A new monthly personal budget can't be lower than the unspent personal budget already recorded in a month.",
  [RECURRING_EXPENSE_AMOUNT_ERROR]: "Recurring expense amounts must be zero or positive.",
  [ENTRY_AMOUNT_ERROR]: "amount must be a number below 10,000,000,000.",
  [RECURRING_EXPENSE_IDENTITY_ERROR]: "One of the recurring template ids doesn't belong to this year. Use get_year_summary to see recurringTemplates.",
  [APPLY_FROM_MONTH_ERROR]: "applyFromMonth must be a month number from 1 to 12.",
  "Starting balance can only be edited on the earliest year":
    "startingBalance can only be changed on the earliest Gridly year; later years take it from the previous year's final balance.",
  "Target month must be in the same year": "Entries can only move to another month of the same year.",
  missingGridlyYear:
    "You need at least one full Gridly year before creating or editing a historical year.",
  invalidYear: "year must be a valid calendar year.",
  yearNotBeforeFirstGridlyYear:
    "A historical year must be earlier than your earliest full Gridly year.",
  yearAlreadyExistsAsGridly: "That year is already tracked as a full Gridly year.",
  duplicateHistoricalYear: "A historical year for that calendar year already exists.",
  invalidStartingBalance: "startingBalance must be a finite number.",
  invalidFinalBalance: "finalBalance must be a finite number.",
  invalidInvestedAmount: "investedAmount must be zero or positive.",
  invalidInterestsEarned: "interestsEarned must be zero or positive.",
  invalidSavingsRate:
    "savingsRate must be a fraction between 0 and 1 (e.g. 0.25 for 25%), or null.",
};

/** A readable explanation of a shared mutation error for an MCP client. */
export function describeMutationError(error: string): string {
  return MUTATION_ERROR_HINTS[error] ?? error;
}

/** The year's recurring expense templates with the tag their monthly copies carry. */
export function describeRecurringTemplates(yearData: YearData) {
  const copies = yearData.months.flatMap((month) => month.recurringExpenses);
  return yearData.recurringExpenses.map((template) => ({
    id: template.id,
    label: template.label,
    amount: round2(template.amount),
    tag: copies.find((copy) => copy.yearRecurringExpenseId === template.id)?.tag?.name ?? null,
  }));
}

export function summarizeYear(yearData: YearData) {
  const { config, months } = yearData;
  const totalIncome = months.reduce((sum, m) => sum + m.totalIncome, 0);
  const totalExpenses = months.reduce((sum, m) => sum + m.totalExpenses, 0);
  const investedAmount = months.reduce((sum, m) => sum + totalMonthlyInvestment(m), 0);
  const interestsEarned = months.reduce((sum, m) => sum + m.interests, 0);
  const lastMonth = months.at(-1);
  const finalBalance = lastMonth ? lastMonth.endingBalance : config.startingBalance;
  const savedAmount = finalBalance - config.startingBalance;

  return {
    year: config.year,
    config: {
      startingBalance: round2(config.startingBalance),
      estimatedSalary: round2(config.estimatedSalary),
      hasExtraPayments: config.hasExtraPayments,
      estimatedExtraPayment: round2(config.estimatedExtraPayment),
      monthlyInvestment: round2(config.monthlyInvestment),
      monthlyHomeExpense: round2(config.monthlyHomeExpense),
      monthlyPersonalBudget: round2(config.monthlyPersonalBudget),
      annualInterestRate: config.interestRate,
    },
    recurringTemplates: describeRecurringTemplates(yearData),
    totals: {
      startingBalance: round2(config.startingBalance),
      finalBalance: round2(finalBalance),
      totalIncome: round2(totalIncome),
      totalExpenses: round2(totalExpenses),
      savedAmount: round2(savedAmount),
      savingsRate: totalIncome > 0 ? Number((savedAmount / totalIncome).toFixed(4)) : null,
      investedAmount: round2(investedAmount),
      interestsEarned: round2(interestsEarned),
    },
    months: months.map((m) => ({
      month: m.month,
      totalIncome: round2(m.totalIncome),
      totalExpenses: round2(m.totalExpenses),
      savings: round2(m.savings),
      endingBalance: round2(m.endingBalance),
    })),
  };
}

export function describeHistoricalYear(
  row: Pick<
    HistoricalYear,
    "year" | "startingBalance" | "finalBalance" | "investedAmount" | "interestsEarned" | "savingsRate"
  >
) {
  return {
    year: row.year,
    startingBalance: round2(row.startingBalance),
    finalBalance: round2(row.finalBalance),
    savedAmount: round2(row.finalBalance - row.startingBalance),
    investedAmount: round2(row.investedAmount),
    interestsEarned: round2(row.interestsEarned),
    savingsRate: row.savingsRate === null ? null : Number(row.savingsRate.toFixed(4)),
  };
}

export function describeEvolutionMetric(metric: EvolutionYearMetric) {
  return {
    year: metric.year,
    source: metric.source,
    startingBalance: round2(metric.startingBalance),
    finalBalance: round2(metric.finalBalance),
    savedAmount: round2(metric.savedAmount),
    investedAmount: round2(metric.investedAmount),
    accumulatedInvested: round2(metric.accumulatedInvested),
    interestsEarned: round2(metric.interestsEarned),
    totalIncome: metric.totalIncome === null ? null : round2(metric.totalIncome),
    totalExpenses: metric.totalExpenses === null ? null : round2(metric.totalExpenses),
    savingsRate: metric.savingsRate === null ? null : Number(metric.savingsRate.toFixed(4)),
  };
}
