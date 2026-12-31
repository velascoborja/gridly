import type { YearData } from "./types";
import { totalMonthlyInvestment } from "./calculations.ts";
import { calculateInvestmentRate } from "./annual-investment-rate.ts";
import {
  computeAnnualIncomeAllocation,
  type IncomeAllocationSummary,
} from "./income-allocation.ts";

export type EvolutionMetricSource =
  | { source: "gridly"; yearData: YearData }
  | {
      source: "historical";
      year: number;
      startingBalance: number;
      finalBalance: number;
      investedAmount: number;
      savingsRate: number | null;
      interestsEarned: number;
    };

export interface EvolutionYearMetric {
  source: "gridly" | "historical";
  year: number;
  startingBalance: number;
  finalBalance: number;
  savedAmount: number;
  investedAmount: number;
  interestsEarned: number;
  accumulatedInvested: number;
  totalIncome: number | null;
  totalExpenses: number | null;
  savingsRate: number | null;
  incomeAllocation?: IncomeAllocationSummary | null;
}

export interface EvolutionSummary {
  latestFinalBalance: number;
  totalSaved: number;
  averageSavingsPerYear: number;
  averageSavingsRate: number | null;
  averageInvestmentPerYear: number;
  averageInvestmentRate: number | null;
  accumulatedInvested: number;
  totalInterestsEarned: number;
  totalWealth: number;
  topYears: Array<{
    year: number;
    savedAmount: number;
  }>;
  topInvestmentYears: Array<{
    year: number;
    investedAmount: number;
  }>;
}

export function deriveEvolutionMetrics(sources: EvolutionMetricSource[]): EvolutionYearMetric[] {
  const sortedSources = [...sources].sort((a, b) => {
    const aYear = a.source === "gridly" ? a.yearData.config.year : a.year;
    const bYear = b.source === "gridly" ? b.yearData.config.year : b.year;
    return aYear - bYear;
  });
  let accumulatedInvested = 0;
  const metrics: EvolutionYearMetric[] = [];

  for (const source of sortedSources) {
    if (source.source === "historical") {
      accumulatedInvested += source.investedAmount;
      metrics.push({
        source: "historical",
        year: source.year,
        startingBalance: source.startingBalance,
        finalBalance: source.finalBalance,
        savedAmount: source.finalBalance - source.startingBalance,
        investedAmount: source.investedAmount,
        interestsEarned: source.interestsEarned,
        accumulatedInvested,
        totalIncome: null,
        totalExpenses: null,
        savingsRate: source.savingsRate,
        incomeAllocation: null,
      });
      continue;
    }

    const yearData = source.yearData;
    const december = yearData.months.find((month) => month.month === 12);
    if (!december) continue;

    const investedAmount = yearData.months.reduce((sum, month) => sum + totalMonthlyInvestment(month), 0);
    const interestsEarned = yearData.months.reduce((sum, month) => sum + month.interests, 0);
    const totalIncome = yearData.months.reduce((sum, month) => sum + month.totalIncome, 0);
    const totalExpenses = yearData.months.reduce((sum, month) => sum + month.totalExpenses, 0);
    const savedAmount = december.endingBalance - yearData.config.startingBalance;
    accumulatedInvested += investedAmount;

    metrics.push({
      source: "gridly",
      year: yearData.config.year,
      startingBalance: yearData.config.startingBalance,
      finalBalance: december.endingBalance,
      savedAmount,
      investedAmount,
      interestsEarned,
      accumulatedInvested,
      totalIncome,
      totalExpenses,
      savingsRate: totalIncome > 0 ? savedAmount / totalIncome : null,
      incomeAllocation: computeAnnualIncomeAllocation(yearData.months),
    });
  }

  return metrics;
}

export function calcEstimatedPortfolioValues(
  metrics: EvolutionYearMetric[],
  annualReturnRatePct: number
): { year: number; estimatedPortfolioValue: number }[] {
  return metrics.map((_, idx) => {
    const viewYear = metrics[idx].year;
    const estimatedPortfolioValue = metrics.slice(0, idx + 1).reduce((sum, m) => {
      const yearsGrown = viewYear - m.year;
      return sum + m.investedAmount * Math.pow(1 + annualReturnRatePct / 100, yearsGrown);
    }, 0);
    return { year: viewYear, estimatedPortfolioValue };
  });
}

export function summarizeEvolutionMetrics(metrics: EvolutionYearMetric[]): EvolutionSummary {
  const latest = metrics.at(-1);
  const topYears = [...metrics]
    .sort((a, b) => b.savedAmount - a.savedAmount)
    .slice(0, 3)
    .map(({ year, savedAmount }) => ({ year, savedAmount }));
  const topInvestmentYears = [...metrics]
    .filter((m) => m.investedAmount > 0)
    .sort((a, b) => b.investedAmount - a.investedAmount || b.year - a.year)
    .slice(0, 3)
    .map(({ year, investedAmount }) => ({ year, investedAmount }));

  const latestFinalBalance = latest?.finalBalance ?? 0;
  const accumulatedInvested = latest?.accumulatedInvested ?? 0;
  const totalSaved = metrics.reduce((sum, metric) => sum + metric.savedAmount, 0);
  const totalInvested = metrics.reduce((sum, metric) => sum + metric.investedAmount, 0);
  const totalInterestsEarned = metrics.reduce((sum, metric) => sum + metric.interestsEarned, 0);
  const ratedMetrics = metrics.filter((m) => m.savingsRate !== null);
  const averageSavingsRate =
    ratedMetrics.length > 0
      ? ratedMetrics.reduce((sum, m) => sum + (m.savingsRate as number), 0) / ratedMetrics.length
      : null;
  const investmentRates = metrics
    .map((m) => calculateInvestmentRate(m.investedAmount, m.totalIncome))
    .filter((rate): rate is number => rate !== null);
  const averageInvestmentRate =
    investmentRates.length > 0
      ? investmentRates.reduce((sum, rate) => sum + rate, 0) / investmentRates.length
      : null;
  return {
    latestFinalBalance,
    totalSaved,
    averageSavingsPerYear: metrics.length > 0 ? totalSaved / metrics.length : 0,
    averageSavingsRate,
    averageInvestmentPerYear: metrics.length > 0 ? totalInvested / metrics.length : 0,
    averageInvestmentRate,
    accumulatedInvested,
    totalInterestsEarned,
    totalWealth: latestFinalBalance + accumulatedInvested,
    topYears,
    topInvestmentYears,
  };
}
