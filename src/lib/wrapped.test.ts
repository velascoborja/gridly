import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthChain } from "./calculations.ts";
import { computeYearWrapped, isYearEligibleForWrapped } from "./wrapped.ts";
import type { AdditionalEntry, AdditionalEntryGroup, RecurringExpense, Tag, YearData } from "./types.ts";

function buildYearData(options: {
  year?: number;
  startingBalance?: number;
  interestRate?: number;
  monthsOverride?: Partial<
    Record<
      number,
      {
        payslip?: number;
        additionalPayslip?: number;
        homeExpense?: number;
        personalExpense?: number;
        personalRemaining?: number;
        investment?: number;
        interests?: number;
        interestsManualOverride?: boolean;
        recurringExpenses?: RecurringExpense[];
        additionalExpenses?: AdditionalEntry[];
        additionalExpenseGroups?: AdditionalEntryGroup[];
        additionalIncomes?: AdditionalEntry[];
      }
    >
  >;
}): YearData {
  const year = options.year ?? 2026;
  const startingBalance = options.startingBalance ?? 10000;
  const interestRate = options.interestRate ?? 0;

  const rawMonths = Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const override = options.monthsOverride?.[month] ?? {};
    return {
      id: month,
      yearId: 1,
      month,
      homeExpense: override.homeExpense ?? 0,
      personalExpense: override.personalExpense ?? 0,
      investment: override.investment ?? 0,
      payslip: override.payslip ?? 0,
      additionalPayslip: override.additionalPayslip ?? 0,
      interests: override.interests ?? 0,
      interestsManualOverride: override.interestsManualOverride ?? false,
      personalRemaining: override.personalRemaining ?? 0,
      recurringExpenses: override.recurringExpenses ?? [],
      additionalExpenses: override.additionalExpenses ?? [],
      additionalExpenseGroups: override.additionalExpenseGroups ?? [],
      additionalIncomes: override.additionalIncomes ?? [],
    };
  });

  return {
    config: {
      id: 1,
      year,
      startingBalance,
      estimatedSalary: 0,
      hasExtraPayments: false,
      estimatedExtraPayment: 0,
      monthlyInvestment: 0,
      monthlyHomeExpense: 0,
      monthlyPersonalBudget: 0,
      interestRate,
    },
    recurringExpenses: [],
    months: computeMonthChain(rawMonths, startingBalance, interestRate),
  };
}

test("computeYearWrapped computes totals, rates, streaks, top tags, biggest moment and comparisons", () => {
  const travelTag: Tag = { id: 1, name: "Viajes", color: "blue" };
  const techTag: Tag = { id: 2, name: "Tecnología", color: "violet" };

  const monthsOverride: Parameters<typeof buildYearData>[0]["monthsOverride"] = {};
  for (let m = 1; m <= 12; m++) {
    monthsOverride[m] = {
      payslip: 3000,
      additionalPayslip: m === 6 || m === 12 ? 3000 : 0,
      homeExpense: 900,
      personalExpense: 400,
      personalRemaining: m <= 4 ? 50 : 0,
      investment: 500,
      interests: 20,
      interestsManualOverride: true,
      additionalExpenses: [],
      additionalExpenseGroups: [],
      additionalIncomes: [],
    };
  }

  // Month 3: big negative month due to a grouped vacation expense
  monthsOverride[3]!.additionalExpenseGroups = [
    {
      id: 10,
      monthId: 3,
      label: "Viaje a Japón",
      isCompleted: true,
      tagId: travelTag.id,
      tag: travelTag,
      entries: [
        {
          id: 101,
          monthId: 3,
          type: "expense",
          label: "Vuelos",
          amount: 1400,
          isRecurring: false,
          isInvestment: false,
          isCompleted: true,
          tagId: null,
          tag: null,
        },
        {
          id: 102,
          monthId: 3,
          type: "expense",
          label: "Hoteles",
          amount: 1100,
          isRecurring: false,
          isInvestment: false,
          isCompleted: true,
          tagId: null,
          tag: null,
        },
      ],
    },
  ];

  // Month 8: additional investment (excluded from variable spend & biggest expense moment) + tech purchase
  monthsOverride[8]!.additionalExpenses = [
    {
      id: 201,
      monthId: 8,
      type: "expense",
      label: "Aportación ETF",
      amount: 3000,
      isRecurring: false,
      isInvestment: true,
      isCompleted: true,
      tagId: null,
      tag: null,
    },
    {
      id: 202,
      monthId: 8,
      type: "expense",
      label: "Portátil",
      amount: 1200,
      isRecurring: false,
      isInvestment: false,
      isCompleted: true,
      tagId: techTag.id,
      tag: techTag,
    },
  ];

  const yearData = buildYearData({
    year: 2026,
    startingBalance: 10000,
    monthsOverride,
  });

  const wrapped = computeYearWrapped(yearData, {
    previousYear: { year: 2025, savedAmount: 10000, finalBalance: 10000 },
    averageSavings: 11000,
  });

  assert.equal(wrapped.year, 2026);
  assert.equal(wrapped.startingBalance, 10000);
  assert.equal(wrapped.extraPaysTotal, 6000);
  assert.equal(wrapped.extraPaysCount, 2);
  assert.equal(wrapped.personalBudgetSaved, 200);
  assert.equal(wrapped.totalInterests, 240);
  assert.equal(wrapped.interestMonths, 12);
  assert.equal(wrapped.totalInvestment, 9000); // 12*500 + 3000 ETF
  assert.equal(wrapped.investmentMonths, 12);
  assert.equal(wrapped.totalAdditionalEntriesCount, 4); // 2 group entries + 2 ungrouped
  assert.equal(wrapped.bestSavingsMonth?.month, 6); // June has extra pay and 0 variable spend
  assert.deepEqual(wrapped.longestPositiveStreak, { length: 4, startMonth: 4, endMonth: 7 });
  assert.equal(wrapped.biggestExpenseMoment?.kind, "group");
  assert.equal(wrapped.biggestExpenseMoment?.label, "Viaje a Japón");
  assert.equal(wrapped.biggestExpenseMoment?.amount, 2500);
  assert.equal(wrapped.biggestExpenseMoment?.entryCount, 2);
  assert.equal(wrapped.topTags.length, 2);
  assert.equal(wrapped.topTags[0].tag.name, "Viajes");
  assert.equal(wrapped.topTags[0].totalAmount, 2500);
  assert.equal(wrapped.topTags[0].topEntries[0].description, "Vuelos");
  assert.equal(wrapped.comparison.previousYear?.year, 2025);
  assert.equal(wrapped.isPositiveYear, true);
  assert.equal(wrapped.archetype, "investor");
  assert.deepEqual(wrapped.slides, [
    "intro",
    "overview",
    "rhythm",
    "cashflow",
    "wealth",
    "spending",
    "summary",
  ]);
  // Partition invariant: fixed + variable + investment === totalExpenses
  assert.equal(
    wrapped.fixedVsVariable.fixedTotal +
      wrapped.fixedVsVariable.variableTotal +
      wrapped.fixedVsVariable.investmentTotal,
    wrapped.totalExpenses
  );
});

test("computeYearWrapped omits wealth and spending slides on sparse/empty years without NaN", () => {
  const yearData = buildYearData({ year: 2025, startingBalance: 0 });
  const wrapped = computeYearWrapped(yearData);

  assert.equal(wrapped.endingBalance, 0);
  assert.equal(wrapped.totalSavings, 0);
  assert.equal(wrapped.savingsRate, null);
  assert.equal(wrapped.investmentRate, null);
  assert.equal(wrapped.balanceGrowthPercent, null);
  assert.equal(wrapped.bestSavingsMonth, null);
  assert.equal(wrapped.longestPositiveStreak, null);
  assert.equal(wrapped.topTags.length, 0);
  assert.equal(wrapped.biggestExpenseMoment, null);
  assert.equal(wrapped.isPositiveYear, false);
  assert.equal(wrapped.archetype, "rebuilding");
  assert.deepEqual(wrapped.slides, ["intro", "overview", "rhythm", "cashflow", "summary"]);
});

test("computeYearWrapped classifies negative-savings years as rebuilding", () => {
  const yearData = buildYearData({
    year: 2025,
    startingBalance: 5000,
    monthsOverride: {
      1: { payslip: 1500, homeExpense: 2000 },
      2: { payslip: 1500, homeExpense: 1800 },
    },
  });

  const wrapped = computeYearWrapped(yearData);
  assert.equal(wrapped.totalSavings, -800);
  assert.equal(wrapped.endingBalance, 4200);
  assert.equal(wrapped.isPositiveYear, false);
  assert.equal(wrapped.archetype, "rebuilding");
  assert.equal(wrapped.negativeMonthsCount, 2);
});

test("isYearEligibleForWrapped allows past years and the current year starting in December", () => {
  assert.equal(isYearEligibleForWrapped(2025, 2026, 1), true);
  assert.equal(isYearEligibleForWrapped(2026, 2026, 11), false);
  assert.equal(isYearEligibleForWrapped(2026, 2026, 12), true);
  assert.equal(isYearEligibleForWrapped(2027, 2026, 12), false);
  assert.equal(isYearEligibleForWrapped(2026, 2027, 1), true);
});
