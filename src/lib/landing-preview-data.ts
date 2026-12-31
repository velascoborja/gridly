import { calculateInvestmentRate } from "./annual-investment-rate.ts";
import { calculateSavingsRate } from "./annual-savings-rate.ts";
import { computeMonthChain, estimatedMonthData, round2, totalMonthlyInvestment } from "./calculations.ts";
import {
  calcEstimatedPortfolioValues,
  deriveEvolutionMetrics,
  summarizeEvolutionMetrics,
  type EvolutionMetricSource,
  type EvolutionSummary,
  type EvolutionYearMetric,
} from "./evolution.ts";
import {
  computeReconciliation,
  roundCents,
  type ReconciliationResult,
} from "./month-reconciliation.ts";
import { computeSelectedStatementSummary } from "./statement-import.ts";
import type { AdditionalEntry, AdditionalEntryGroup, MonthData, RecurringExpense, YearConfig, YearData, YearRecurringExpense } from "./types";

export const LANDING_PREVIEW_YEAR = 2026;
export const LANDING_CURRENT_MONTH = 4;
export const LANDING_HERO_MONTHS = [3, 4, 6, 12] as const;
export const LANDING_AI_EXPENSE_AMOUNT = 84;
export const LANDING_TELEGRAM_EXPENSE_AMOUNT = 42;
export const LANDING_EVOLUTION_ESTIMATED_RETURN = 6;

export interface LandingMonthBar {
  month: number;
  savings: number;
  endingBalance: number;
  isExtraPay: boolean;
  heightPercent: number;
}

export interface LandingYearPreview {
  yearData: YearData;
  currentMonth: MonthData;
  heroMonths: MonthData[];
  decemberMonth: MonthData;
  annualIncome: number;
  annualExpenses: number;
  annualSavings: number;
  annualInvestment: number;
  annualInterests: number;
  savingsRate: number | null;
  investmentRate: number | null;
  monthBars: LandingMonthBar[];
}

export interface LandingStatementPreviewItem {
  id: string;
  labelKey: "mercadona" | "repsol" | "zaraRefund" | "cardPayment";
  date: string;
  amount: number;
  kind: "expense" | "refund" | "payment";
  defaultSelected: boolean;
}

export interface LandingAiWritePreview {
  monthNumber: number;
  year: number;
  webExpenseAmount: number;
  webSavingsBefore: number;
  webSavingsAfter: number;
  webEndingBalanceBefore: number;
  webEndingBalanceAfter: number;
  telegramExpenseAmount: number;
  telegramSavingsBefore: number;
  telegramSavingsAfter: number;
  statementItems: LandingStatementPreviewItem[];
  statementReportedTotal: number;
  statementSelectedTotal: number;
  statementSavingsBefore: number;
  statementSavingsAfter: number;
}

export interface LandingReconciliationPreview {
  monthNumber: number;
  year: number;
  checkingAccount: number;
  savingsAccount: number;
  creditCardDebt: number;
  pendingHomeExpense: number;
  pendingInterests: number;
  result: ReconciliationResult;
}

export interface LandingEvolutionRow {
  year: number;
  source: "gridly" | "historical";
  finalBalance: number;
  savedAmount: number;
  investedAmount: number;
  accumulatedInvested: number;
  estimatedPortfolioValue: number;
  savingsRate: number | null;
  barPercent: number;
}

export interface LandingEvolutionPreview {
  metrics: EvolutionYearMetric[];
  summary: EvolutionSummary;
  estimatedReturnRate: number;
  estimatedPortfolioValue: number;
  estimatedTotalWealth: number;
  rows: LandingEvolutionRow[];
}

interface RawMonthData {
  id: number;
  yearId: number;
  month: number;
  homeExpense: number;
  homeExpenseManualOverride?: boolean;
  personalExpense: number;
  personalExpenseManualOverride?: boolean;
  investment: number;
  investmentManualOverride?: boolean;
  payslip: number;
  payslipManualOverride?: boolean;
  additionalPayslip: number;
  additionalPayslipManualOverride?: boolean;
  interests: number;
  interestsManualOverride: boolean;
  personalRemaining: number;
  recurringExpenses: RecurringExpense[];
  additionalExpenses: AdditionalEntry[];
  additionalExpenseGroups: AdditionalEntryGroup[];
  additionalIncomes: AdditionalEntry[];
}

function makeExpense(
  id: number,
  monthId: number,
  label: string,
  amount: number,
  options?: { isCompleted?: boolean; isInvestment?: boolean }
): AdditionalEntry {
  return {
    id,
    monthId,
    type: "expense",
    label,
    amount,
    isRecurring: false,
    isInvestment: options?.isInvestment ?? false,
    isCompleted: options?.isCompleted ?? false,
    tagId: null,
    tag: null,
  };
}

function makeIncome(id: number, monthId: number, label: string, amount: number): AdditionalEntry {
  return {
    id,
    monthId,
    type: "income",
    label,
    amount,
    isRecurring: false,
    isInvestment: false,
    isCompleted: false,
    tagId: null,
    tag: null,
  };
}

function buildLandingYearData(): YearData {
  const config: YearConfig = {
    id: 0,
    year: LANDING_PREVIEW_YEAR,
    startingBalance: 12400,
    estimatedSalary: 2850,
    hasExtraPayments: true,
    estimatedExtraPayment: 2850,
    monthlyInvestment: 400,
    monthlyHomeExpense: 980,
    monthlyPersonalBudget: 420,
    interestRate: 0.018,
  };

  const recurringTemplates: YearRecurringExpense[] = [
    { id: 1, yearId: 0, label: "gym", amount: 45, sortOrder: 0, tagId: null },
    { id: 2, yearId: 0, label: "fiber", amount: 38, sortOrder: 1, tagId: null },
    { id: 3, yearId: 0, label: "subscriptions", amount: 17, sortOrder: 2, tagId: null },
  ];

  const baseMonths: RawMonthData[] = Array.from({ length: 12 }, (_, index) => {
    const monthNumber = index + 1;
    const recurringExpenses: RecurringExpense[] = recurringTemplates.map((template) => ({
      id: monthNumber * 100 + template.id,
      monthId: monthNumber,
      yearRecurringExpenseId: template.id,
      label: template.label,
      amount: template.amount,
      sortOrder: template.sortOrder,
      tagId: null,
      tag: null,
    }));

    return {
      id: monthNumber,
      yearId: 0,
      ...estimatedMonthData(monthNumber, config),
      recurringExpenses,
      additionalExpenses: [],
      additionalExpenseGroups: [],
      additionalIncomes: [],
    };
  });

  // January
  baseMonths[0].additionalExpenses = [makeExpense(101, 1, "insurance", 320, { isCompleted: true })];

  // February
  baseMonths[1].additionalExpenses = [makeExpense(201, 2, "home", 110, { isCompleted: true })];

  // March (past month featured in hero rail)
  baseMonths[2].personalRemaining = 45;
  baseMonths[2].additionalExpenses = [
    makeExpense(301, 3, "dentist", 140, { isCompleted: true }),
    makeExpense(302, 3, "dinner", 68, { isCompleted: true }),
  ];

  // April (current month featured in hero rail & reconciliation)
  baseMonths[3].personalRemaining = 60;
  baseMonths[3].additionalExpenseGroups = [
    {
      id: 400,
      monthId: 4,
      label: "lisbon",
      isCompleted: false,
      tagId: null,
      tag: null,
      entries: [
        makeExpense(401, 4, "flights", 140),
        makeExpense(402, 4, "hotel", 87.5),
      ],
    },
  ];
  baseMonths[3].additionalExpenses = [
    makeExpense(403, 4, "carService", 125, { isCompleted: true }),
  ];
  baseMonths[3].additionalIncomes = [
    makeIncome(404, 4, "taxRefund", 210),
  ];

  // May
  baseMonths[4].additionalExpenses = [makeExpense(501, 5, "clothing", 160)];

  // June (extra pay month featured in hero rail)
  baseMonths[5].additionalExpenses = [
    makeExpense(601, 6, "summerBooking", 580),
    makeExpense(602, 6, "indexFund", 500, { isInvestment: true }),
  ];

  // July
  baseMonths[6].additionalExpenses = [makeExpense(701, 7, "flights", 340)];

  // August
  baseMonths[7].additionalExpenses = [makeExpense(801, 8, "holidays", 460)];

  // September
  baseMonths[8].additionalExpenses = [makeExpense(901, 9, "courses", 180)];

  // October
  baseMonths[9].additionalExpenses = [makeExpense(1001, 10, "home", 145)];

  // November
  baseMonths[10].additionalExpenses = [makeExpense(1101, 11, "gifts", 210)];

  // December (extra pay + year close featured in hero rail)
  baseMonths[11].additionalExpenses = [
    makeExpense(1201, 12, "christmas", 480),
    makeExpense(1202, 12, "indexFund", 500, { isInvestment: true }),
  ];

  const months = computeMonthChain(baseMonths, config.startingBalance, config.interestRate);
  return {
    config,
    recurringExpenses: recurringTemplates,
    months,
  };
}

export function getLandingYearPreview(): LandingYearPreview {
  const yearData = buildLandingYearData();
  const currentMonth = yearData.months.find((m) => m.month === LANDING_CURRENT_MONTH)!;
  const decemberMonth = yearData.months.find((m) => m.month === 12)!;
  const heroMonths = LANDING_HERO_MONTHS.map(
    (monthNumber) => yearData.months.find((m) => m.month === monthNumber)!
  );

  const annualIncome = round2(yearData.months.reduce((sum, m) => sum + m.totalIncome, 0));
  const annualExpenses = round2(yearData.months.reduce((sum, m) => sum + m.totalExpenses, 0));
  const annualSavings = round2(yearData.months.reduce((sum, m) => sum + m.savings, 0));
  const annualInvestment = round2(yearData.months.reduce((sum, m) => sum + totalMonthlyInvestment(m), 0));
  const annualInterests = round2(yearData.months.reduce((sum, m) => sum + m.interests, 0));
  const maxSavings = Math.max(...yearData.months.map((m) => Math.max(m.savings, 0)), 1);

  const monthBars: LandingMonthBar[] = yearData.months.map((m) => ({
    month: m.month,
    savings: round2(m.savings),
    endingBalance: round2(m.endingBalance),
    isExtraPay: m.additionalPayslip > 0,
    heightPercent: Math.max(16, Math.round((Math.max(m.savings, 0) / maxSavings) * 100)),
  }));

  return {
    yearData,
    currentMonth,
    heroMonths,
    decemberMonth,
    annualIncome,
    annualExpenses,
    annualSavings,
    annualInvestment,
    annualInterests,
    savingsRate: calculateSavingsRate(annualSavings, annualIncome),
    investmentRate: calculateInvestmentRate(annualInvestment, annualIncome),
    monthBars,
  };
}

export function getLandingAiWritePreview(yearPreview: LandingYearPreview = getLandingYearPreview()): LandingAiWritePreview {
  const april = yearPreview.currentMonth;
  const webSavingsBefore = round2(april.savings);
  const webSavingsAfter = round2(april.savings - LANDING_AI_EXPENSE_AMOUNT);
  const webEndingBalanceBefore = round2(april.endingBalance);
  const webEndingBalanceAfter = round2(april.endingBalance - LANDING_AI_EXPENSE_AMOUNT);
  const telegramSavingsBefore = round2(april.savings);
  const telegramSavingsAfter = round2(april.savings - LANDING_TELEGRAM_EXPENSE_AMOUNT);

  const statementItems: LandingStatementPreviewItem[] = [
    {
      id: "stmt-1",
      labelKey: "mercadona",
      date: "2026-04-06",
      amount: 64.8,
      kind: "expense",
      defaultSelected: true,
    },
    {
      id: "stmt-2",
      labelKey: "repsol",
      date: "2026-04-11",
      amount: 52.4,
      kind: "expense",
      defaultSelected: true,
    },
    {
      id: "stmt-3",
      labelKey: "zaraRefund",
      date: "2026-04-15",
      amount: -19.2,
      kind: "refund",
      defaultSelected: true,
    },
    {
      id: "stmt-4",
      labelKey: "cardPayment",
      date: "2026-04-01",
      amount: 340,
      kind: "payment",
      defaultSelected: false,
    },
  ];
  const statementReportedTotal = 98;
  const statementSummary = computeSelectedStatementSummary(
    statementItems.map((item) => ({ selected: item.defaultSelected, amount: item.amount })),
    statementReportedTotal
  );
  const statementSavingsBefore = round2(april.savings);
  const statementSavingsAfter = round2(april.savings - statementSummary.selectedTotal);

  return {
    monthNumber: april.month,
    year: LANDING_PREVIEW_YEAR,
    webExpenseAmount: LANDING_AI_EXPENSE_AMOUNT,
    webSavingsBefore,
    webSavingsAfter,
    webEndingBalanceBefore,
    webEndingBalanceAfter,
    telegramExpenseAmount: LANDING_TELEGRAM_EXPENSE_AMOUNT,
    telegramSavingsBefore,
    telegramSavingsAfter,
    statementItems,
    statementReportedTotal,
    statementSelectedTotal: statementSummary.selectedTotal,
    statementSavingsBefore,
    statementSavingsAfter,
  };
}

export function getLandingReconciliationPreview(
  yearPreview: LandingYearPreview = getLandingYearPreview()
): LandingReconciliationPreview {
  const april = yearPreview.currentMonth;
  const creditCardDebt = 340;
  const pendingHomeExpense = roundCents(april.homeExpense);
  const pendingInterests = roundCents(april.interests);
  // Real accounts hold what Gridly expects once pending card debt, next-month home transfer,
  // and not-yet-credited monthly interest are accounted for, resulting in a 0.00 EUR difference.
  const targetAccountsTotal = roundCents(
    april.endingBalance + creditCardDebt + pendingHomeExpense - pendingInterests
  );
  const savingsAccount = 11500;
  const checkingAccount = roundCents(targetAccountsTotal - savingsAccount);

  const result = computeReconciliation(april, {
    accounts: [checkingAccount, savingsAccount],
    cards: [creditCardDebt],
    payslip: april.payslip,
    additionalPayslip: april.additionalPayslip,
    interests: april.interests,
    homeExpense: april.homeExpense,
    payslipInAccount: true,
    interestsInAccount: false,
    homeExpensePaid: false,
  });

  return {
    monthNumber: april.month,
    year: LANDING_PREVIEW_YEAR,
    checkingAccount,
    savingsAccount,
    creditCardDebt,
    pendingHomeExpense,
    pendingInterests,
    result,
  };
}

export function getLandingEvolutionPreview(
  yearPreview: LandingYearPreview = getLandingYearPreview()
): LandingEvolutionPreview {
  const sources: EvolutionMetricSource[] = [
    {
      source: "historical",
      year: 2023,
      startingBalance: 2600,
      finalBalance: 5800,
      investedAmount: 3000,
      savingsRate: 0.145,
      interestsEarned: 62,
    },
    {
      source: "historical",
      year: 2024,
      startingBalance: 5800,
      finalBalance: 8950,
      investedAmount: 4200,
      savingsRate: 0.194,
      interestsEarned: 124,
    },
    {
      source: "historical",
      year: 2025,
      startingBalance: 8950,
      finalBalance: 12400,
      investedAmount: 4800,
      savingsRate: 0.228,
      interestsEarned: 192,
    },
    {
      source: "gridly",
      yearData: yearPreview.yearData,
    },
  ];

  const metrics = deriveEvolutionMetrics(sources);
  const summary = summarizeEvolutionMetrics(metrics);
  const portfolioSeries = calcEstimatedPortfolioValues(metrics, LANDING_EVOLUTION_ESTIMATED_RETURN);
  const latestEstimatedPortfolio = round2(portfolioSeries.at(-1)?.estimatedPortfolioValue ?? summary.accumulatedInvested);
  const estimatedTotalWealth = round2(summary.latestFinalBalance + latestEstimatedPortfolio);
  const maxWealth = Math.max(
    ...metrics.map((metric, idx) => metric.finalBalance + (portfolioSeries[idx]?.estimatedPortfolioValue ?? metric.accumulatedInvested)),
    1
  );

  const rows: LandingEvolutionRow[] = metrics.map((metric, idx) => {
    const estimatedPortfolio = round2(portfolioSeries[idx]?.estimatedPortfolioValue ?? metric.accumulatedInvested);
    const total = metric.finalBalance + estimatedPortfolio;
    return {
      year: metric.year,
      source: metric.source,
      finalBalance: round2(metric.finalBalance),
      savedAmount: round2(metric.savedAmount),
      investedAmount: round2(metric.investedAmount),
      accumulatedInvested: round2(metric.accumulatedInvested),
      estimatedPortfolioValue: estimatedPortfolio,
      savingsRate: metric.savingsRate,
      barPercent: Math.max(20, Math.round((total / maxWealth) * 100)),
    };
  });

  return {
    metrics,
    summary,
    estimatedReturnRate: LANDING_EVOLUTION_ESTIMATED_RETURN,
    estimatedPortfolioValue: latestEstimatedPortfolio,
    estimatedTotalWealth,
    rows,
  };
}
