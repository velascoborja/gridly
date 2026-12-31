import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthChain } from "./calculations.ts";
import { deriveEvolutionMetrics } from "./evolution.ts";
import {
  computeAnnualIncomeAllocation,
  computeMonthIncomeAllocation,
  evaluateAllocationStatus,
  summarizeEvolutionIncomeAllocation,
} from "./income-allocation.ts";
import type { MonthData, YearData } from "./types";

function makeMonth(overrides: Partial<MonthData> = {}): MonthData {
  const [computed] = computeMonthChain(
    [
      {
        id: overrides.id ?? overrides.month ?? 1,
        yearId: overrides.yearId ?? 1,
        month: overrides.month ?? 4,
        homeExpense: overrides.homeExpense ?? 900,
        personalExpense: overrides.personalExpense ?? 400,
        personalRemaining: overrides.personalRemaining ?? 50,
        investment: overrides.investment ?? 300,
        payslip: overrides.payslip ?? 2500,
        additionalPayslip: overrides.additionalPayslip ?? 0,
        interests: overrides.interests ?? 0,
        interestsManualOverride: overrides.interestsManualOverride ?? true,
        recurringExpenses: overrides.recurringExpenses ?? [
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
        additionalExpenses: overrides.additionalExpenses ?? [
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
        additionalExpenseGroups: overrides.additionalExpenseGroups ?? [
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
        additionalIncomes: overrides.additionalIncomes ?? [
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
      },
    ],
    5000,
    0,
  );

  return computed;
}

function makeYearData(year: number, months: MonthData[]): YearData {
  return {
    config: {
      id: year,
      year,
      startingBalance: 5000,
      estimatedSalary: 2500,
      hasExtraPayments: false,
      estimatedExtraPayment: 0,
      monthlyInvestment: 300,
      monthlyHomeExpense: 900,
      monthlyPersonalBudget: 400,
      interestRate: 0,
    },
    recurringExpenses: [],
    months,
  };
}

test("computeMonthIncomeAllocation splits income into exact 100% buckets with benchmark statuses", () => {
  // Income: 3000
  // Home: 900 (30.0% -> on_target at boundary <= 30%)
  // Discretionary: 350 (personalNet) + 60 + 200 = 610 (20.33% -> on_target <= 30%)
  // Recurring: 90 (3.0% -> neutral)
  // Savings + Investment: 1100 (savings) + 300 (investment) = 1400 (46.67% -> on_target >= 20%)
  const month = makeMonth();
  const allocation = computeMonthIncomeAllocation(month);

  assert.equal(allocation.totalIncome, 3000);
  assert.equal(allocation.home, 900);
  assert.equal(allocation.personalNet, 350);
  assert.equal(allocation.additionalNonInvestment, 260);
  assert.equal(allocation.discretionary, 610);
  assert.equal(allocation.recurring, 90);
  assert.equal(allocation.savings, 1100);
  assert.equal(allocation.investment, 300);
  assert.equal(allocation.savingsAndInvestment, 1400);
  assert.equal(allocation.spendingExceedsIncome, false);

  const amountSum = allocation.buckets.reduce((sum, bucket) => sum + bucket.amount, 0);
  assert.equal(amountSum, allocation.totalIncome);

  const shareSum = allocation.buckets.reduce((sum, bucket) => sum + (bucket.share ?? 0), 0);
  assert.ok(Math.abs(shareSum - 1) < 1e-9);

  const stackedSum = allocation.stackedSegments.reduce((sum, seg) => sum + seg.barPercent, 0);
  assert.ok(Math.abs(stackedSum - 100) < 1e-9);

  assert.deepEqual(
    allocation.buckets.map((bucket) => ({ key: bucket.key, status: bucket.status })),
    [
      { key: "home", status: "on_target" },
      { key: "discretionary", status: "on_target" },
      { key: "recurring", status: "neutral" },
      { key: "savingsAndInvestment", status: "on_target" },
    ],
  );
});

test("computeMonthIncomeAllocation counts additional investments in savingsAndInvestment without double counting discretionary", () => {
  const month = makeMonth({
    payslip: 2000,
    additionalIncomes: [],
    homeExpense: 700, // 35% -> off_target (> 30%)
    personalExpense: 500,
    personalRemaining: 0,
    investment: 200,
    recurringExpenses: [],
    additionalExpenses: [
      {
        id: 21,
        monthId: 1,
        type: "expense",
        label: "ETF extra",
        amount: 250,
        isRecurring: false,
        isInvestment: true,
        isCompleted: false,
        tagId: null,
        tag: null,
      },
      {
        id: 22,
        monthId: 1,
        type: "expense",
        label: "Ocio",
        amount: 200,
        isRecurring: false,
        isInvestment: false,
        isCompleted: false,
        tagId: null,
        tag: null,
      },
    ],
    additionalExpenseGroups: [],
  });

  const allocation = computeMonthIncomeAllocation(month);
  // Income: 2000
  // Home: 700 (35% -> off_target)
  // Discretionary: 500 + 200 = 700 (35% -> off_target)
  // Recurring: 0 (0% -> neutral)
  // Total expenses = 700 + 500 + 200 + 250 + 200 = 1850 -> savings = 150
  // Investment = 200 + 250 = 450
  // Savings + investment = 150 + 450 = 600 (30% -> on_target)
  assert.equal(allocation.home, 700);
  assert.equal(allocation.discretionary, 700);
  assert.equal(allocation.investment, 450);
  assert.equal(allocation.savings, 150);
  assert.equal(allocation.savingsAndInvestment, 600);
  assert.equal(
    allocation.buckets.reduce((sum, bucket) => sum + bucket.amount, 0),
    allocation.totalIncome,
  );

  assert.deepEqual(
    allocation.buckets.map((b) => ({ key: b.key, status: b.status })),
    [
      { key: "home", status: "off_target" },
      { key: "discretionary", status: "off_target" },
      { key: "recurring", status: "neutral" },
      { key: "savingsAndInvestment", status: "on_target" },
    ],
  );
});

test("computeMonthIncomeAllocation handles zero income and overspending safely", () => {
  const zeroIncomeMonth = makeMonth({
    payslip: 0,
    additionalPayslip: 0,
    interests: 0,
    additionalIncomes: [],
  });
  const zeroResult = computeMonthIncomeAllocation(zeroIncomeMonth);
  assert.equal(zeroResult.totalIncome, 0);
  assert.equal(zeroResult.spendingExceedsIncome, false);
  assert.deepEqual(zeroResult.stackedSegments, []);
  for (const bucket of zeroResult.buckets) {
    assert.equal(bucket.share, null);
    assert.equal(bucket.barPercent, 0);
    assert.equal(bucket.status, "unavailable");
  }

  const overspendMonth = makeMonth({
    payslip: 1000,
    additionalIncomes: [],
    homeExpense: 700,
    personalExpense: 500,
    personalRemaining: 0,
    investment: 100,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });
  const overspend = computeMonthIncomeAllocation(overspendMonth);
  // Income: 1000, non-investment spending = 1200 -> savingsAndInvestment = -200 (-20%)
  assert.equal(overspend.savingsAndInvestment, -200);
  assert.equal(overspend.spendingExceedsIncome, true);
  const savBucket = overspend.buckets.find((b) => b.key === "savingsAndInvestment");
  assert.ok(savBucket);
  assert.equal(savBucket.barPercent, 0);
  assert.equal(savBucket.status, "off_target");

  const stackedSum = overspend.stackedSegments.reduce((sum, seg) => sum + seg.barPercent, 0);
  assert.ok(Math.abs(stackedSum - 100) < 1e-9);
});

test("evaluateAllocationStatus handles exact 30% and 20% boundaries", () => {
  assert.equal(evaluateAllocationStatus(0.3, { kind: "max", rate: 0.3 }), "on_target");
  assert.equal(evaluateAllocationStatus(0.3001, { kind: "max", rate: 0.3 }), "off_target");
  assert.equal(evaluateAllocationStatus(0.2, { kind: "min", rate: 0.2 }), "on_target");
  assert.equal(evaluateAllocationStatus(0.1999, { kind: "min", rate: 0.2 }), "off_target");
  assert.equal(evaluateAllocationStatus(0.15, null), "neutral");
  assert.equal(evaluateAllocationStatus(null, { kind: "min", rate: 0.2 }), "unavailable");
});

test("computeAnnualIncomeAllocation sums all months cleanly", () => {
  const jan = makeMonth({
    month: 1,
    payslip: 2000,
    additionalIncomes: [],
    homeExpense: 600,
    personalExpense: 300,
    personalRemaining: 0,
    investment: 200,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });
  const dec = makeMonth({
    month: 12,
    payslip: 2000,
    additionalPayslip: 2000,
    additionalIncomes: [],
    homeExpense: 600,
    personalExpense: 500,
    personalRemaining: 0,
    investment: 400,
    recurringExpenses: [],
    additionalExpenses: [],
    additionalExpenseGroups: [],
  });

  const annual = computeAnnualIncomeAllocation([jan, dec]);
  // Income: 6000, Home: 1200 (20%), Discretionary: 800 (13.33%), Recurring: 0, Savings+Inv: 4000 (66.67%)
  assert.equal(annual.totalIncome, 6000);
  assert.equal(annual.home, 1200);
  assert.equal(annual.discretionary, 800);
  assert.equal(annual.recurring, 0);
  assert.equal(annual.savingsAndInvestment, 4000);
  assert.equal(annual.investment, 600);
  assert.equal(annual.savings, 3400);
  assert.ok(Math.abs((annual.buckets[0].share ?? 0) - 0.2) < 1e-9);
});

test("summarizeEvolutionIncomeAllocation excludes historical years and averages annual Gridly shares", () => {
  const year2024 = makeYearData(2024, [
    makeMonth({
      month: 12,
      payslip: 2000,
      additionalIncomes: [],
      homeExpense: 600, // 30%
      personalExpense: 400, // 20%
      personalRemaining: 0,
      investment: 200,
      recurringExpenses: [
        {
          id: 1,
          monthId: 12,
          yearRecurringExpenseId: 1,
          label: "Fibra",
          amount: 200, // 10%
          sortOrder: 0,
          tagId: null,
          tag: null,
        },
      ],
      additionalExpenses: [],
      additionalExpenseGroups: [],
    }), // savings = 600, investment = 200 -> savingsAndInvestment = 800 (40%)
  ]);
  const year2025 = makeYearData(2025, [
    makeMonth({
      month: 12,
      payslip: 4000,
      additionalIncomes: [],
      homeExpense: 800, // 20%
      personalExpense: 1200, // 30%
      personalRemaining: 0,
      investment: 400,
      recurringExpenses: [
        {
          id: 2,
          monthId: 12,
          yearRecurringExpenseId: 1,
          label: "Fibra",
          amount: 400, // 10%
          sortOrder: 0,
          tagId: null,
          tag: null,
        },
      ],
      additionalExpenses: [],
      additionalExpenseGroups: [],
    }), // savings = 1200, investment = 400 -> savingsAndInvestment = 1600 (40%)
  ]);

  const metrics = deriveEvolutionMetrics([
    {
      source: "historical",
      year: 2023,
      startingBalance: 1000,
      finalBalance: 3000,
      investedAmount: 500,
      savingsRate: 0.2,
      interestsEarned: 0,
    },
    { source: "gridly", yearData: year2024 },
    { source: "gridly", yearData: year2025 },
  ]);

  const result = summarizeEvolutionIncomeAllocation(metrics);

  assert.equal(result.yearCount, 2);
  assert.equal(result.excludedYearCount, 1);
  assert.equal(result.hasExcludedHistorical, true);
  assert.equal(result.yearlyPoints.length, 2);
  assert.deepEqual(
    result.yearlyPoints.map((p) => p.year),
    [2024, 2025],
  );

  assert.ok(result.average);
  // Mean annual rates: home (30% + 20%)/2 = 25%, discretionary (20% + 30%)/2 = 25%, recurring 10%, savings+inv 40%
  assert.ok(Math.abs((result.average.buckets[0].share ?? 0) - 0.25) < 1e-9);
  assert.ok(Math.abs((result.average.buckets[1].share ?? 0) - 0.25) < 1e-9);
  assert.ok(Math.abs((result.average.buckets[2].share ?? 0) - 0.1) < 1e-9);
  assert.ok(Math.abs((result.average.buckets[3].share ?? 0) - 0.4) < 1e-9);
  // Mean annual amounts
  assert.equal(result.average.totalIncome, 3000);
  assert.equal(result.average.home, 700);
  assert.equal(result.average.discretionary, 800);
  assert.equal(result.average.recurring, 300);
  assert.equal(result.average.savingsAndInvestment, 1200);
});

test("summarizeEvolutionIncomeAllocation returns null average when no Gridly years have positive income", () => {
  const metrics = deriveEvolutionMetrics([
    {
      source: "historical",
      year: 2023,
      startingBalance: 1000,
      finalBalance: 2000,
      investedAmount: 0,
      savingsRate: null,
      interestsEarned: 0,
    },
  ]);

  const result = summarizeEvolutionIncomeAllocation(metrics);
  assert.equal(result.yearCount, 0);
  assert.equal(result.excludedYearCount, 1);
  assert.equal(result.hasExcludedHistorical, true);
  assert.equal(result.average, null);
  assert.deepEqual(result.yearlyPoints, []);
});
