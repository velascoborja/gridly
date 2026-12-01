import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthChain } from "./calculations.ts";
import { computeMonthStats } from "./month-stats.ts";
import type { MonthData } from "./types";

function makeMonth(overrides: Partial<MonthData> = {}): MonthData {
  const [computed] = computeMonthChain(
    [
      {
        id: 1,
        yearId: 1,
        month: 4,
        homeExpense: 900,
        personalExpense: 400,
        personalRemaining: 50,
        investment: 300,
        payslip: 2500,
        additionalPayslip: 0,
        interests: 0,
        interestsManualOverride: true,
        recurringExpenses: [
          {
            id: 10,
            monthId: 1,
            yearRecurringExpenseId: 1,
            label: "Gimnasio",
            amount: 50,
            sortOrder: 0,
            tagId: null,
            tag: null,
          },
          {
            id: 11,
            monthId: 1,
            yearRecurringExpenseId: 2,
            label: "Internet",
            amount: 40,
            sortOrder: 1,
            tagId: null,
            tag: null,
          },
        ],
        additionalExpenses: [
          {
            id: 20,
            monthId: 1,
            type: "expense",
            label: "Cena",
            amount: 60,
            isRecurring: false,
            isInvestment: false,
            isCompleted: false,
            tagId: null,
            tag: null,
          },
        ],
        additionalExpenseGroups: [
          {
            id: 30,
            monthId: 1,
            label: "Viaje",
            isCompleted: false,
            tagId: null,
            tag: null,
            entries: [
              {
                id: 31,
                monthId: 1,
                type: "expense",
                label: "Hotel",
                amount: 120,
                isRecurring: false,
                isInvestment: false,
                isCompleted: false,
                tagId: null,
                tag: null,
              },
              {
                id: 32,
                monthId: 1,
                type: "expense",
                label: "Tren",
                amount: 80,
                isRecurring: false,
                isInvestment: false,
                isCompleted: false,
                tagId: null,
                tag: null,
              },
            ],
          },
        ],
        additionalIncomes: [
          {
            id: 40,
            monthId: 1,
            type: "income",
            label: "Reembolso",
            amount: 500,
            isRecurring: false,
            isInvestment: false,
            isCompleted: false,
            tagId: null,
            tag: null,
          },
        ],
        ...overrides,
      },
    ],
    5000,
    0,
  );

  return computed;
}

test("computeMonthStats calculates rates, fixed/variable split, and sorted 5-category breakdown", () => {
  // Income: 2500 + 500 = 3000
  // Fixed: 900 (home) + 350 (personal net) + 300 (investment) + 90 (recurring) = 1640
  // Variable: 60 (ungrouped) + 200 (group) = 260
  // Total expenses: 1900, Savings: 1100
  const month = makeMonth();
  const stats = computeMonthStats(month);

  assert.equal(stats.totalIncome, 3000);
  assert.equal(stats.totalExpenses, 1900);
  assert.equal(stats.savings, 1100);
  assert.ok(Math.abs((stats.savingsRate ?? 0) - 1100 / 3000) < 1e-9);
  assert.ok(Math.abs((stats.expenseToIncomeRatio ?? 0) - 1900 / 3000) < 1e-9);
  assert.equal(stats.incomeBarPercent, 100);
  assert.ok(Math.abs(stats.expensesBarPercent - (1900 / 3000) * 100) < 1e-9);
  assert.equal(stats.totalInvestment, 300);
  assert.ok(Math.abs((stats.investmentRate ?? 0) - 300 / 3000) < 1e-9);

  assert.equal(stats.fixedExpensesTotal, 1640);
  assert.equal(stats.variableExpensesTotal, 260);
  assert.ok(Math.abs((stats.fixedShare ?? 0) + (stats.variableShare ?? 0) - 1) < 1e-9);
  assert.ok(Math.abs(stats.fixedBarPercent + stats.variableBarPercent - 100) < 1e-9);

  assert.deepEqual(
    stats.expenseBreakdown.map((row) => row.key),
    ["home", "personal", "investment", "additional", "recurring"],
  );

  const breakdownSum = stats.expenseBreakdown.reduce((sum, row) => sum + row.amount, 0);
  assert.equal(breakdownSum, month.totalExpenses);

  const stackedSum = stats.stackedSegments.reduce((sum, seg) => sum + seg.barPercent, 0);
  assert.ok(Math.abs(stackedSum - 100) < 1e-9);

  const additionalRow = stats.expenseBreakdown.find((row) => row.key === "additional");
  assert.ok(additionalRow);
  assert.deepEqual(additionalRow.items, [
    { label: "Viaje", amount: 200, groupEntryCount: 2 },
    { label: "Cena", amount: 60 },
  ]);

  const recurringRow = stats.expenseBreakdown.find((row) => row.key === "recurring");
  assert.ok(recurringRow);
  assert.deepEqual(recurringRow.items, [
    { label: "Gimnasio", amount: 50 },
    { label: "Internet", amount: 40 },
  ]);

  // Programmed-only investment should not expose a redundant drilldown
  const investmentRow = stats.expenseBreakdown.find((row) => row.key === "investment");
  assert.ok(investmentRow);
  assert.deepEqual(investmentRow.items, []);
});

test("computeMonthStats includes additional investments in investment bucket without double counting", () => {
  const month = makeMonth({
    additionalExpenses: [
      {
        id: 20,
        monthId: 1,
        type: "expense",
        label: "ETF extra",
        amount: 200,
        isRecurring: false,
        isInvestment: true,
        isCompleted: false,
        tagId: null,
        tag: null,
      },
      {
        id: 21,
        monthId: 1,
        type: "expense",
        label: "Cena",
        amount: 60,
        isRecurring: false,
        isInvestment: false,
        isCompleted: false,
        tagId: null,
        tag: null,
      },
    ],
    additionalExpenseGroups: [],
  });

  const stats = computeMonthStats(month);

  assert.equal(stats.programmedInvestment, 300);
  assert.equal(stats.additionalInvestment, 200);
  assert.equal(stats.totalInvestment, 500);
  assert.ok(Math.abs((stats.investmentRate ?? 0) - 500 / 3000) < 1e-9);

  // Fixed = 900 + 350 + 300 + 90 = 1640; Variable = 200 + 60 = 260; Total = 1900
  assert.equal(stats.fixedExpensesTotal, 1640);
  assert.equal(stats.variableExpensesTotal, 260);
  assert.equal(stats.totalExpenses, 1900);

  const investmentRow = stats.expenseBreakdown.find((row) => row.key === "investment");
  const additionalRow = stats.expenseBreakdown.find((row) => row.key === "additional");
  assert.ok(investmentRow);
  assert.ok(additionalRow);
  assert.equal(investmentRow.amount, 500);
  assert.equal(additionalRow.amount, 60);
  assert.deepEqual(investmentRow.items, [
    { label: "", amount: 300, kind: "programmed" },
    { label: "ETF extra", amount: 200, kind: "additional" },
  ]);

  const breakdownSum = stats.expenseBreakdown.reduce((sum, row) => sum + row.amount, 0);
  assert.equal(breakdownSum, month.totalExpenses);
});

test("computeMonthStats returns null rates when totalIncome is zero or negative", () => {
  const month = makeMonth({
    payslip: 0,
    additionalPayslip: 0,
    interests: 0,
    additionalIncomes: [],
  });

  const stats = computeMonthStats(month);
  assert.equal(stats.savingsRate, null);
  assert.equal(stats.investmentRate, null);
  assert.equal(stats.expenseToIncomeRatio, null);
  assert.equal(stats.incomeBarPercent, 0);
  assert.equal(stats.expensesBarPercent, 100);
});

test("computeMonthStats handles an empty month with zero income and zero expenses", () => {
  const month = makeMonth({
    homeExpense: 0,
    personalExpense: 0,
    personalRemaining: 0,
    investment: 0,
    payslip: 0,
    additionalPayslip: 0,
    interests: 0,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
    additionalIncomes: [],
  });

  const stats = computeMonthStats(month);
  assert.equal(stats.savingsRate, null);
  assert.equal(stats.investmentRate, null);
  assert.equal(stats.expenseToIncomeRatio, null);
  assert.equal(stats.incomeBarPercent, 0);
  assert.equal(stats.expensesBarPercent, 0);
  assert.equal(stats.fixedShare, null);
  assert.equal(stats.variableShare, null);
  assert.equal(stats.fixedBarPercent, 0);
  assert.equal(stats.variableBarPercent, 0);
  assert.deepEqual(stats.expenseBreakdown, []);
  assert.deepEqual(stats.stackedSegments, []);
});

test("computeMonthStats retains negative legacy personal net and clamps bar widths to 0..100", () => {
  const month = makeMonth({
    homeExpense: 500,
    personalExpense: 200,
    personalRemaining: 350, // legacy out-of-range -> personalNet = -150
    investment: 0,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });

  const stats = computeMonthStats(month);
  const personalRow = stats.expenseBreakdown.find((row) => row.key === "personal");
  assert.ok(personalRow);
  assert.equal(personalRow.amount, -150);
  assert.equal(personalRow.barPercent, 0);

  const breakdownSum = stats.expenseBreakdown.reduce((sum, row) => sum + row.amount, 0);
  assert.equal(breakdownSum, month.totalExpenses);

  // Stacked segments only include positive categories
  assert.deepEqual(stats.stackedSegments, [{ key: "home", barPercent: 100 }]);
});

test("computeMonthStats keeps personal row when budget is fully offset by surplus", () => {
  const month = makeMonth({
    personalExpense: 300,
    personalRemaining: 300,
  });

  const stats = computeMonthStats(month);
  const personalRow = stats.expenseBreakdown.find((row) => row.key === "personal");
  assert.ok(personalRow);
  assert.equal(personalRow.amount, 0);
  assert.equal(stats.personalBudget, 300);
  assert.equal(stats.personalRemaining, 300);
  assert.equal(stats.personalNet, 0);
});

test("computeMonthStats scales income and expenses bars when expenses exceed income", () => {
  const month = makeMonth({
    payslip: 1500,
    additionalIncomes: [],
    homeExpense: 1200,
    personalExpense: 500,
    personalRemaining: 0,
    investment: 300,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });

  const stats = computeMonthStats(month);
  assert.equal(stats.totalIncome, 1500);
  assert.equal(stats.totalExpenses, 2000);
  assert.equal(stats.savings, -500);
  assert.ok(Math.abs((stats.expenseToIncomeRatio ?? 0) - 2000 / 1500) < 1e-9);
  assert.equal(stats.incomeBarPercent, 75);
  assert.equal(stats.expensesBarPercent, 100);
});

test("computeMonthStats clamps negative legacy totalExpenses bar width to zero", () => {
  const month = makeMonth({
    payslip: 2000,
    additionalIncomes: [],
    homeExpense: 0,
    personalExpense: 100,
    personalRemaining: 250, // legacy out-of-range -> totalExpenses = -150
    investment: 0,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });

  const stats = computeMonthStats(month);
  assert.equal(stats.totalExpenses, -150);
  assert.equal(stats.incomeBarPercent, 100);
  assert.equal(stats.expensesBarPercent, 0);
  assert.ok(Math.abs((stats.expenseToIncomeRatio ?? 0) - -150 / 2000) < 1e-9);
});
