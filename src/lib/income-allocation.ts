import { totalMonthlyInvestment } from "./calculations.ts";
import type { MonthData } from "./types";

export type IncomeAllocationKey =
  | "home"
  | "discretionary"
  | "recurring"
  | "savingsAndInvestment";

export type IncomeAllocationTarget =
  | { kind: "max"; rate: number }
  | { kind: "min"; rate: number };

export type IncomeAllocationStatus =
  | "on_target"
  | "off_target"
  | "neutral"
  | "unavailable";

export interface IncomeAllocationBucket {
  key: IncomeAllocationKey;
  amount: number;
  /** Fraction of income (e.g. 0.28 for 28%), or null when totalIncome <= 0 */
  share: number | null;
  /** Clamped 0-100 width on the 0%-100% income scale */
  barPercent: number;
  target: IncomeAllocationTarget | null;
  status: IncomeAllocationStatus;
}

export interface IncomeAllocationSummary {
  totalIncome: number;
  home: number;
  discretionary: number;
  personalNet: number;
  additionalNonInvestment: number;
  recurring: number;
  savings: number;
  investment: number;
  savingsAndInvestment: number;
  /** True when non-investment spending exceeds income (savings + investment < 0) */
  spendingExceedsIncome: boolean;
  buckets: IncomeAllocationBucket[];
  stackedSegments: Array<{ key: IncomeAllocationKey; barPercent: number }>;
}

export interface EvolutionIncomeAllocationPoint {
  year: number;
  totalIncome: number;
  home: number;
  discretionary: number;
  recurring: number;
  savingsAndInvestment: number;
  homeRate: number;
  discretionaryRate: number;
  recurringRate: number;
  savingsAndInvestmentRate: number;
}

export interface EvolutionIncomeAllocationSource {
  source: "gridly" | "historical";
  year: number;
  incomeAllocation?: IncomeAllocationSummary | null;
}

export interface EvolutionIncomeAllocationResult {
  yearCount: number;
  excludedYearCount: number;
  hasExcludedHistorical: boolean;
  average: IncomeAllocationSummary | null;
  yearlyPoints: EvolutionIncomeAllocationPoint[];
}

export const INCOME_ALLOCATION_ORDER: readonly IncomeAllocationKey[] = [
  "home",
  "discretionary",
  "recurring",
  "savingsAndInvestment",
];

export const INCOME_ALLOCATION_TARGETS: Record<
  IncomeAllocationKey,
  IncomeAllocationTarget | null
> = {
  home: { kind: "max", rate: 0.3 },
  discretionary: { kind: "max", rate: 0.3 },
  recurring: null,
  savingsAndInvestment: { kind: "min", rate: 0.2 },
};

const TARGET_EPSILON = 1e-9;

interface AllocationComponents {
  totalIncome: number;
  home: number;
  discretionary: number;
  personalNet: number;
  additionalNonInvestment: number;
  recurring: number;
  savings: number;
  investment: number;
  savingsAndInvestment: number;
}

export function evaluateAllocationStatus(
  share: number | null,
  target: IncomeAllocationTarget | null,
): IncomeAllocationStatus {
  if (share === null) return "unavailable";
  if (target === null) return "neutral";
  if (target.kind === "max") {
    return share <= target.rate + TARGET_EPSILON ? "on_target" : "off_target";
  }
  return share >= target.rate - TARGET_EPSILON ? "on_target" : "off_target";
}

function clampBarPercent(share: number | null): number {
  if (share === null) return 0;
  return Math.min(100, Math.max(0, share * 100));
}

function buildStackedSegments(
  buckets: IncomeAllocationBucket[],
): Array<{ key: IncomeAllocationKey; barPercent: number }> {
  const positiveBuckets = buckets.filter(
    (bucket): bucket is IncomeAllocationBucket & { share: number } =>
      bucket.share !== null && bucket.share > 0,
  );
  const totalPositiveShare = positiveBuckets.reduce((sum, bucket) => sum + bucket.share, 0);
  if (totalPositiveShare <= 0) return [];

  return positiveBuckets.map((bucket) => ({
    key: bucket.key,
    barPercent: (bucket.share / totalPositiveShare) * 100,
  }));
}

function buildIncomeAllocationSummary(
  components: AllocationComponents,
  explicitShares?: Record<IncomeAllocationKey, number | null>,
): IncomeAllocationSummary {
  const amountsByKey: Record<IncomeAllocationKey, number> = {
    home: components.home,
    discretionary: components.discretionary,
    recurring: components.recurring,
    savingsAndInvestment: components.savingsAndInvestment,
  };

  const buckets: IncomeAllocationBucket[] = INCOME_ALLOCATION_ORDER.map((key) => {
    const amount = amountsByKey[key];
    const share = explicitShares
      ? explicitShares[key]
      : components.totalIncome > 0
        ? amount / components.totalIncome
        : null;
    const target = INCOME_ALLOCATION_TARGETS[key];

    return {
      key,
      amount,
      share,
      barPercent: clampBarPercent(share),
      target,
      status: evaluateAllocationStatus(share, target),
    };
  });

  const savingsAndInvestmentShare =
    buckets.find((bucket) => bucket.key === "savingsAndInvestment")?.share ?? null;

  return {
    ...components,
    spendingExceedsIncome:
      savingsAndInvestmentShare !== null && savingsAndInvestmentShare < -TARGET_EPSILON,
    buckets,
    stackedSegments: buildStackedSegments(buckets),
  };
}

function extractMonthAllocationComponents(month: MonthData): AllocationComponents {
  const home = month.homeExpense;
  const personalNet = month.personalExpense - month.personalRemaining;
  const ungroupedNonInvestment = month.additionalExpenses.reduce(
    (sum, entry) => sum + (entry.type === "expense" && entry.isInvestment ? 0 : entry.amount),
    0,
  );
  const groupedExpenses = month.additionalExpenseGroups.reduce(
    (sum, group) => sum + group.entries.reduce((groupSum, entry) => groupSum + entry.amount, 0),
    0,
  );
  const additionalNonInvestment = ungroupedNonInvestment + groupedExpenses;
  const discretionary = personalNet + additionalNonInvestment;
  const recurring = month.recurringExpenses.reduce((sum, entry) => sum + entry.amount, 0);
  const investment = totalMonthlyInvestment(month);
  const savings = month.savings;
  const savingsAndInvestment = savings + investment;

  return {
    totalIncome: month.totalIncome,
    home,
    discretionary,
    personalNet,
    additionalNonInvestment,
    recurring,
    savings,
    investment,
    savingsAndInvestment,
  };
}

export function computeMonthIncomeAllocation(month: MonthData): IncomeAllocationSummary {
  return buildIncomeAllocationSummary(extractMonthAllocationComponents(month));
}

export function computeAnnualIncomeAllocation(months: MonthData[]): IncomeAllocationSummary {
  const totals: AllocationComponents = {
    totalIncome: 0,
    home: 0,
    discretionary: 0,
    personalNet: 0,
    additionalNonInvestment: 0,
    recurring: 0,
    savings: 0,
    investment: 0,
    savingsAndInvestment: 0,
  };

  for (const month of months) {
    const c = extractMonthAllocationComponents(month);
    totals.totalIncome += c.totalIncome;
    totals.home += c.home;
    totals.discretionary += c.discretionary;
    totals.personalNet += c.personalNet;
    totals.additionalNonInvestment += c.additionalNonInvestment;
    totals.recurring += c.recurring;
    totals.savings += c.savings;
    totals.investment += c.investment;
    totals.savingsAndInvestment += c.savingsAndInvestment;
  }

  return buildIncomeAllocationSummary(totals);
}

export function summarizeEvolutionIncomeAllocation(
  metrics: EvolutionIncomeAllocationSource[],
): EvolutionIncomeAllocationResult {
  const yearlyPoints: EvolutionIncomeAllocationPoint[] = [];
  const eligibleAllocations: IncomeAllocationSummary[] = [];
  let excludedYearCount = 0;
  let hasExcludedHistorical = false;

  for (const metric of metrics) {
    const alloc = metric.incomeAllocation ?? null;
    if (
      metric.source !== "gridly" ||
      alloc === null ||
      alloc.totalIncome <= 0
    ) {
      excludedYearCount += 1;
      if (metric.source === "historical") {
        hasExcludedHistorical = true;
      }
      continue;
    }

    eligibleAllocations.push(alloc);
    yearlyPoints.push({
      year: metric.year,
      totalIncome: alloc.totalIncome,
      home: alloc.home,
      discretionary: alloc.discretionary,
      recurring: alloc.recurring,
      savingsAndInvestment: alloc.savingsAndInvestment,
      homeRate: alloc.home / alloc.totalIncome,
      discretionaryRate: alloc.discretionary / alloc.totalIncome,
      recurringRate: alloc.recurring / alloc.totalIncome,
      savingsAndInvestmentRate: alloc.savingsAndInvestment / alloc.totalIncome,
    });
  }

  const yearCount = eligibleAllocations.length;
  if (yearCount === 0) {
    return {
      yearCount: 0,
      excludedYearCount,
      hasExcludedHistorical,
      average: null,
      yearlyPoints: [],
    };
  }

  const meanAmount = (selector: (alloc: IncomeAllocationSummary) => number) =>
    eligibleAllocations.reduce((sum, alloc) => sum + selector(alloc), 0) / yearCount;

  const meanRate = (selector: (point: EvolutionIncomeAllocationPoint) => number) =>
    yearlyPoints.reduce((sum, point) => sum + selector(point), 0) / yearCount;

  const average = buildIncomeAllocationSummary(
    {
      totalIncome: meanAmount((a) => a.totalIncome),
      home: meanAmount((a) => a.home),
      discretionary: meanAmount((a) => a.discretionary),
      personalNet: meanAmount((a) => a.personalNet),
      additionalNonInvestment: meanAmount((a) => a.additionalNonInvestment),
      recurring: meanAmount((a) => a.recurring),
      savings: meanAmount((a) => a.savings),
      investment: meanAmount((a) => a.investment),
      savingsAndInvestment: meanAmount((a) => a.savingsAndInvestment),
    },
    {
      home: meanRate((p) => p.homeRate),
      discretionary: meanRate((p) => p.discretionaryRate),
      recurring: meanRate((p) => p.recurringRate),
      savingsAndInvestment: meanRate((p) => p.savingsAndInvestmentRate),
    },
  );

  return {
    yearCount,
    excludedYearCount,
    hasExcludedHistorical,
    average,
    yearlyPoints,
  };
}
