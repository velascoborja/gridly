import { totalMonthlyInvestment } from "./calculations.ts";
import { calculateSavingsRate } from "./annual-savings-rate.ts";
import { calculateInvestmentRate } from "./annual-investment-rate.ts";
import type { MonthData } from "./types";

export type ExpenseBreakdownKey =
  | "home"
  | "personal"
  | "investment"
  | "recurring"
  | "additional";

export interface ExpenseBreakdownItem {
  label: string;
  amount: number;
  groupEntryCount?: number;
  kind?: "programmed" | "additional";
}

export interface ExpenseBreakdownRow {
  key: ExpenseBreakdownKey;
  amount: number;
  shareOfExpenses: number | null;
  barPercent: number;
  items: ExpenseBreakdownItem[];
}

export interface MonthStats {
  totalIncome: number;
  totalExpenses: number;
  savings: number;
  savingsRate: number | null;
  expenseToIncomeRatio: number | null;
  incomeBarPercent: number;
  expensesBarPercent: number;
  totalInvestment: number;
  programmedInvestment: number;
  additionalInvestment: number;
  investmentRate: number | null;
  fixedExpensesTotal: number;
  variableExpensesTotal: number;
  fixedShare: number | null;
  variableShare: number | null;
  fixedBarPercent: number;
  variableBarPercent: number;
  personalBudget: number;
  personalRemaining: number;
  personalNet: number;
  expenseBreakdown: ExpenseBreakdownRow[];
  stackedSegments: Array<{ key: ExpenseBreakdownKey; barPercent: number }>;
}

function sortItemsDesc(items: ExpenseBreakdownItem[]): ExpenseBreakdownItem[] {
  return [...items].sort((a, b) => b.amount - a.amount);
}

export function computeMonthStats(month: MonthData): MonthStats {
  const personalNet = month.personalExpense - month.personalRemaining;
  const recurringTotal = month.recurringExpenses.reduce((sum, entry) => sum + entry.amount, 0);

  const additionalInvestmentEntries = month.additionalExpenses.filter(
    (entry) => entry.type === "expense" && entry.isInvestment,
  );
  const nonInvestmentAdditionalEntries = month.additionalExpenses.filter(
    (entry) => !(entry.type === "expense" && entry.isInvestment),
  );

  const additionalInvestment = additionalInvestmentEntries.reduce((sum, entry) => sum + entry.amount, 0);
  const totalInvestment = totalMonthlyInvestment(month);

  const nonInvestmentAdditionalTotal = nonInvestmentAdditionalEntries.reduce(
    (sum, entry) => sum + entry.amount,
    0,
  );
  const groupedAdditionalTotal = month.additionalExpenseGroups.reduce(
    (sum, group) => sum + group.entries.reduce((groupSum, entry) => groupSum + entry.amount, 0),
    0,
  );
  const additionalNonInvestmentTotal = nonInvestmentAdditionalTotal + groupedAdditionalTotal;

  const fixedExpensesTotal = month.homeExpense + personalNet + month.investment + recurringTotal;
  const variableExpensesTotal = additionalInvestment + additionalNonInvestmentTotal;

  const savingsRate = calculateSavingsRate(month.savings, month.totalIncome);
  const investmentRate = calculateInvestmentRate(totalInvestment, month.totalIncome);
  const expenseToIncomeRatio =
    month.totalIncome > 0 ? month.totalExpenses / month.totalIncome : null;

  const positiveIncome = Math.max(0, month.totalIncome);
  const positiveExpenses = Math.max(0, month.totalExpenses);
  const comparisonMax = Math.max(positiveIncome, positiveExpenses);
  const incomeBarPercent = comparisonMax > 0 ? (positiveIncome / comparisonMax) * 100 : 0;
  const expensesBarPercent = comparisonMax > 0 ? (positiveExpenses / comparisonMax) * 100 : 0;

  const fixedShare = month.totalExpenses > 0 ? fixedExpensesTotal / month.totalExpenses : null;
  const variableShare = month.totalExpenses > 0 ? variableExpensesTotal / month.totalExpenses : null;

  const positiveFixed = Math.max(0, fixedExpensesTotal);
  const positiveVariable = Math.max(0, variableExpensesTotal);
  const positiveSplitTotal = positiveFixed + positiveVariable;
  const fixedBarPercent = positiveSplitTotal > 0 ? (positiveFixed / positiveSplitTotal) * 100 : 0;
  const variableBarPercent = positiveSplitTotal > 0 ? (positiveVariable / positiveSplitTotal) * 100 : 0;

  const rawRows: Array<{
    key: ExpenseBreakdownKey;
    amount: number;
    items: ExpenseBreakdownItem[];
  }> = [];

  if (month.homeExpense !== 0) {
    rawRows.push({
      key: "home",
      amount: month.homeExpense,
      items: [],
    });
  }

  if (personalNet !== 0 || month.personalExpense !== 0) {
    rawRows.push({
      key: "personal",
      amount: personalNet,
      items: [],
    });
  }

  if (totalInvestment !== 0 || additionalInvestmentEntries.length > 0) {
    const investmentItems: ExpenseBreakdownItem[] = [];
    if (additionalInvestmentEntries.length > 0) {
      if (month.investment !== 0) {
        investmentItems.push({
          label: "",
          amount: month.investment,
          kind: "programmed",
        });
      }
      for (const entry of additionalInvestmentEntries) {
        investmentItems.push({
          label: entry.label,
          amount: entry.amount,
          kind: "additional",
        });
      }
    }
    rawRows.push({
      key: "investment",
      amount: totalInvestment,
      items: sortItemsDesc(investmentItems),
    });
  }

  const recurringItems: ExpenseBreakdownItem[] = sortItemsDesc(
    month.recurringExpenses
      .filter((entry) => entry.amount !== 0)
      .map((entry) => ({ label: entry.label, amount: entry.amount })),
  );
  if (recurringTotal !== 0 || recurringItems.length > 0) {
    rawRows.push({
      key: "recurring",
      amount: recurringTotal,
      items: recurringItems,
    });
  }

  const additionalItems: ExpenseBreakdownItem[] = [];
  for (const entry of nonInvestmentAdditionalEntries) {
    if (entry.amount !== 0) {
      additionalItems.push({ label: entry.label, amount: entry.amount });
    }
  }
  for (const group of month.additionalExpenseGroups) {
    const groupTotal = group.entries.reduce((sum, entry) => sum + entry.amount, 0);
    if (groupTotal !== 0 || group.entries.length > 0) {
      additionalItems.push({
        label: group.label,
        amount: groupTotal,
        groupEntryCount: group.entries.length,
      });
    }
  }
  const sortedAdditionalItems = sortItemsDesc(additionalItems);
  if (additionalNonInvestmentTotal !== 0 || sortedAdditionalItems.length > 0) {
    rawRows.push({
      key: "additional",
      amount: additionalNonInvestmentTotal,
      items: sortedAdditionalItems,
    });
  }

  rawRows.sort((a, b) => b.amount - a.amount);

  const positiveBreakdownTotal = rawRows.reduce((sum, row) => sum + Math.max(0, row.amount), 0);

  const expenseBreakdown: ExpenseBreakdownRow[] = rawRows.map((row) => ({
    key: row.key,
    amount: row.amount,
    shareOfExpenses: month.totalExpenses > 0 ? row.amount / month.totalExpenses : null,
    barPercent:
      positiveBreakdownTotal > 0
        ? Math.min(100, Math.max(0, (row.amount / positiveBreakdownTotal) * 100))
        : 0,
    items: row.items,
  }));

  const stackedSegments = expenseBreakdown
    .filter((row) => row.barPercent > 0)
    .map(({ key, barPercent }) => ({ key, barPercent }));

  return {
    totalIncome: month.totalIncome,
    totalExpenses: month.totalExpenses,
    savings: month.savings,
    savingsRate,
    expenseToIncomeRatio,
    incomeBarPercent,
    expensesBarPercent,
    totalInvestment,
    programmedInvestment: month.investment,
    additionalInvestment,
    investmentRate,
    fixedExpensesTotal,
    variableExpensesTotal,
    fixedShare,
    variableShare,
    fixedBarPercent,
    variableBarPercent,
    personalBudget: month.personalExpense,
    personalRemaining: month.personalRemaining,
    personalNet,
    expenseBreakdown,
    stackedSegments,
  };
}
