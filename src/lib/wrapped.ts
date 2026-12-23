import type { AnnualKpiComparisonData } from "./annual-comparisons.ts";
import { calculateInvestmentRate } from "./annual-investment-rate.ts";
import { calculateSavingsRate } from "./annual-savings-rate.ts";
import { round2, totalMonthlyInvestment } from "./calculations.ts";
import { computeFixedStats } from "./fixed-stats.ts";
import { computeTagStats } from "./tag-stats.ts";
import type { Tag, YearData } from "./types.ts";

export type WrappedSlideId =
  | "intro"
  | "overview"
  | "rhythm"
  | "cashflow"
  | "wealth"
  | "spending"
  | "summary";

export type WrappedArchetype =
  | "investor"
  | "consistentSaver"
  | "strongGrowth"
  | "steadyProgress"
  | "rebuilding";

export interface WrappedMonthPoint {
  month: number;
  totalIncome: number;
  totalExpenses: number;
  savings: number;
  endingBalance: number;
  investment: number;
  savingsRate: number | null;
  hasActivity: boolean;
}

export interface WrappedStreak {
  length: number;
  startMonth: number;
  endMonth: number;
}

export interface WrappedTopTagEntry {
  month: number;
  description: string;
  amount: number;
  groupName?: string;
}

export interface WrappedTopTag {
  tag: Tag;
  totalAmount: number;
  entryCount: number;
  shareOfTagged: number;
  shareOfTotalAdditional: number;
  topEntries: WrappedTopTagEntry[];
}

export interface WrappedExpenseHighlight {
  kind: "group" | "entry";
  label: string;
  amount: number;
  month: number;
  entryCount?: number;
  tag: Tag | null;
}

export interface WrappedComparison {
  previousYear: {
    year: number;
    savingsDiff: number;
    balanceGrowthPercent: number | null;
  } | null;
  savingsVsAverageDiff: number | null;
}

export interface YearWrappedData {
  year: number;
  startingBalance: number;
  endingBalance: number;
  balanceDelta: number;
  balanceGrowthPercent: number | null;
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  savingsRate: number | null;
  avgMonthlySavings: number;
  totalInvestment: number;
  investmentRate: number | null;
  investmentMonths: number;
  totalInterests: number;
  interestMonths: number;
  totalWealthAdded: number;
  extraPaysTotal: number;
  extraPaysCount: number;
  personalBudgetSaved: number;
  activeMonthsCount: number;
  totalAdditionalEntriesCount: number;
  positiveMonthsCount: number;
  negativeMonthsCount: number;
  longestPositiveStreak: WrappedStreak | null;
  bestSavingsMonth: {
    month: number;
    savings: number;
    savingsRate: number | null;
  } | null;
  tightestMonth: {
    month: number;
    savings: number;
  } | null;
  monthlySeries: WrappedMonthPoint[];
  fixedVsVariable: {
    fixedTotal: number;
    variableTotal: number;
    investmentTotal: number;
    fixedShare: number;
    variableShare: number;
    investmentShare: number;
  };
  topTags: WrappedTopTag[];
  biggestExpenseMoment: WrappedExpenseHighlight | null;
  comparison: WrappedComparison;
  archetype: WrappedArchetype;
  isPositiveYear: boolean;
  slides: WrappedSlideId[];
}

function findLongestPositiveStreak(series: WrappedMonthPoint[]): WrappedStreak | null {
  let best: WrappedStreak | null = null;
  let currentStart: number | null = null;
  let currentLength = 0;

  for (const point of series) {
    if (point.hasActivity && point.savings > 0) {
      if (currentStart === null) {
        currentStart = point.month;
        currentLength = 1;
      } else {
        currentLength += 1;
      }
      if (!best || currentLength > best.length) {
        best = {
          length: currentLength,
          startMonth: currentStart,
          endMonth: point.month,
        };
      }
    } else {
      currentStart = null;
      currentLength = 0;
    }
  }

  return best && best.length >= 2 ? best : null;
}

function deriveArchetype(input: {
  totalSavings: number;
  savingsRate: number | null;
  totalInvestment: number;
  investmentRate: number | null;
  positiveMonthsCount: number;
}): WrappedArchetype {
  if (input.totalInvestment > 0 && input.investmentRate !== null && input.investmentRate >= 0.15) {
    return "investor";
  }
  if (input.totalSavings > 0 && input.positiveMonthsCount >= 10) {
    return "consistentSaver";
  }
  if (input.totalSavings > 0 && input.savingsRate !== null && input.savingsRate >= 0.25) {
    return "strongGrowth";
  }
  if (input.totalSavings > 0) {
    return "steadyProgress";
  }
  return "rebuilding";
}

export function isYearEligibleForWrapped(
  year: number,
  calendarYear: number,
  calendarMonth: number
): boolean {
  if (!Number.isInteger(year)) return false;
  if (year < calendarYear) return true;
  return year === calendarYear && calendarMonth === 12;
}

export function computeYearWrapped(
  yearData: YearData,
  annualComparison?: AnnualKpiComparisonData
): YearWrappedData {
  const sortedMonths = [...yearData.months].sort((a, b) => a.month - b.month);
  const startingBalance = round2(yearData.config.startingBalance);
  const endingBalance = round2(
    sortedMonths.length > 0 ? sortedMonths[sortedMonths.length - 1].endingBalance : startingBalance
  );
  const balanceDelta = round2(endingBalance - startingBalance);
  const balanceGrowthPercent =
    startingBalance !== 0 ? balanceDelta / Math.abs(startingBalance) : null;

  const monthlySeries: WrappedMonthPoint[] = sortedMonths.map((month) => {
    const hasActivity =
      month.totalIncome !== 0 || month.totalExpenses !== 0 || month.savings !== 0;
    return {
      month: month.month,
      totalIncome: round2(month.totalIncome),
      totalExpenses: round2(month.totalExpenses),
      savings: round2(month.savings),
      endingBalance: round2(month.endingBalance),
      investment: round2(totalMonthlyInvestment(month)),
      savingsRate: hasActivity ? calculateSavingsRate(month.savings, month.totalIncome) : null,
      hasActivity,
    };
  });

  const populated = monthlySeries.filter((point) => point.hasActivity);
  const totalIncome = round2(monthlySeries.reduce((sum, point) => sum + point.totalIncome, 0));
  const totalExpenses = round2(monthlySeries.reduce((sum, point) => sum + point.totalExpenses, 0));
  const totalSavings = round2(populated.reduce((sum, point) => sum + point.savings, 0));
  const savingsRate = calculateSavingsRate(totalSavings, totalIncome);
  const avgMonthlySavings = populated.length > 0 ? round2(totalSavings / populated.length) : 0;

  const totalInvestment = round2(monthlySeries.reduce((sum, point) => sum + point.investment, 0));
  const investmentRate = calculateInvestmentRate(totalInvestment, totalIncome);
  const investmentMonths = monthlySeries.filter((point) => point.investment > 0).length;

  const totalInterests = round2(sortedMonths.reduce((sum, month) => sum + month.interests, 0));
  const interestMonths = sortedMonths.filter((month) => month.interests > 0).length;
  const totalWealthAdded = round2(totalSavings + totalInvestment);

  const extraPaysTotal = round2(
    sortedMonths.reduce((sum, month) => sum + month.additionalPayslip, 0)
  );
  const extraPaysCount = sortedMonths.filter((month) => month.additionalPayslip > 0).length;
  const personalBudgetSaved = round2(
    sortedMonths.reduce((sum, month) => sum + (month.personalRemaining > 0 ? month.personalRemaining : 0), 0)
  );

  let totalAdditionalEntriesCount = 0;
  let variableTotal = 0;
  let biggestExpenseMoment: WrappedExpenseHighlight | null = null;

  for (const month of sortedMonths) {
    totalAdditionalEntriesCount += month.additionalIncomes.length;
    totalAdditionalEntriesCount += month.additionalExpenses.length;

    for (const entry of month.additionalExpenses) {
      if (!entry.isInvestment) {
        variableTotal += entry.amount;
        if (entry.amount > 0 && (!biggestExpenseMoment || entry.amount > biggestExpenseMoment.amount)) {
          biggestExpenseMoment = {
            kind: "entry",
            label: entry.label,
            amount: round2(entry.amount),
            month: month.month,
            tag: entry.tag,
          };
        }
      }
    }

    for (const group of month.additionalExpenseGroups) {
      totalAdditionalEntriesCount += group.entries.length;
      const groupSum = group.entries.reduce((sum, entry) => sum + entry.amount, 0);
      variableTotal += groupSum;
      if (groupSum > 0 && (!biggestExpenseMoment || groupSum > biggestExpenseMoment.amount)) {
        biggestExpenseMoment = {
          kind: "group",
          label: group.label,
          amount: round2(groupSum),
          month: month.month,
          entryCount: group.entries.length,
          tag: group.tag,
        };
      }
    }
  }

  variableTotal = round2(variableTotal);
  const fixedStats = computeFixedStats(yearData);
  const fixedTotal = round2(fixedStats.grandTotal);
  const expenseDenominator = Math.max(0, fixedTotal) + Math.max(0, variableTotal) + Math.max(0, totalInvestment);
  const fixedVsVariable = {
    fixedTotal,
    variableTotal,
    investmentTotal: totalInvestment,
    fixedShare: expenseDenominator > 0 ? Math.max(0, fixedTotal) / expenseDenominator : 0,
    variableShare: expenseDenominator > 0 ? Math.max(0, variableTotal) / expenseDenominator : 0,
    investmentShare: expenseDenominator > 0 ? Math.max(0, totalInvestment) / expenseDenominator : 0,
  };

  const positiveMonthsCount = populated.filter((point) => point.savings > 0).length;
  const negativeMonthsCount = populated.filter((point) => point.savings < 0).length;
  const longestPositiveStreak = findLongestPositiveStreak(monthlySeries);

  const bestSavingsPoint =
    populated.length > 0
      ? populated.reduce((best, point) => (point.savings > best.savings ? point : best))
      : null;
  const tightestPoint =
    populated.length > 1
      ? populated.reduce((lowest, point) => (point.savings < lowest.savings ? point : lowest))
      : null;

  const bestSavingsMonth = bestSavingsPoint
    ? {
        month: bestSavingsPoint.month,
        savings: bestSavingsPoint.savings,
        savingsRate: bestSavingsPoint.savingsRate,
      }
    : null;
  const tightestMonth =
    tightestPoint && bestSavingsPoint && tightestPoint.month !== bestSavingsPoint.month
      ? {
          month: tightestPoint.month,
          savings: tightestPoint.savings,
        }
      : null;

  const tagStats = computeTagStats(yearData);
  const taggedStats = tagStats.stats.filter(
    (stat): stat is typeof stat & { tag: Tag } => stat.tag !== null && stat.totalAmount > 0
  );
  const taggedTotal = taggedStats.reduce((sum, stat) => sum + stat.totalAmount, 0);
  const topTags: WrappedTopTag[] = taggedStats.slice(0, 4).map((stat) => ({
    tag: stat.tag,
    totalAmount: round2(stat.totalAmount),
    entryCount: stat.entryCount,
    shareOfTagged: taggedTotal > 0 ? stat.totalAmount / taggedTotal : 0,
    shareOfTotalAdditional: stat.shareOfTotal,
    topEntries: [...stat.entries]
      .sort((a, b) => b.amount - a.amount || a.month - b.month)
      .slice(0, 3)
      .map((entry) => ({
        month: entry.month,
        description: entry.description,
        amount: round2(entry.amount),
        ...(entry.groupName ? { groupName: entry.groupName } : {}),
      })),
  }));

  const comparison: WrappedComparison = {
    previousYear: annualComparison?.previousYear
      ? {
          year: annualComparison.previousYear.year,
          savingsDiff: round2(totalSavings - annualComparison.previousYear.savedAmount),
          balanceGrowthPercent:
            annualComparison.previousYear.finalBalance !== 0
              ? (endingBalance - annualComparison.previousYear.finalBalance) /
                Math.abs(annualComparison.previousYear.finalBalance)
              : null,
        }
      : null,
    savingsVsAverageDiff:
      annualComparison?.averageSavings !== null && annualComparison?.averageSavings !== undefined
        ? round2(totalSavings - annualComparison.averageSavings)
        : null,
  };

  const archetype = deriveArchetype({
    totalSavings,
    savingsRate,
    totalInvestment,
    investmentRate,
    positiveMonthsCount,
  });

  const slides: WrappedSlideId[] = ["intro", "overview", "rhythm", "cashflow"];
  if (totalInvestment > 0 || totalInterests > 0) {
    slides.push("wealth");
  }
  if (topTags.length > 0 || biggestExpenseMoment !== null) {
    slides.push("spending");
  }
  slides.push("summary");

  return {
    year: yearData.config.year,
    startingBalance,
    endingBalance,
    balanceDelta,
    balanceGrowthPercent,
    totalIncome,
    totalExpenses,
    totalSavings,
    savingsRate,
    avgMonthlySavings,
    totalInvestment,
    investmentRate,
    investmentMonths,
    totalInterests,
    interestMonths,
    totalWealthAdded,
    extraPaysTotal,
    extraPaysCount,
    personalBudgetSaved,
    activeMonthsCount: populated.length,
    totalAdditionalEntriesCount,
    positiveMonthsCount,
    negativeMonthsCount,
    longestPositiveStreak,
    bestSavingsMonth,
    tightestMonth,
    monthlySeries,
    fixedVsVariable,
    topTags,
    biggestExpenseMoment,
    comparison,
    archetype,
    isPositiveYear: totalSavings > 0,
    slides,
  };
}
