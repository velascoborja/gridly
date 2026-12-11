import type { MonthData, YearConfig, YearRecurringExpense } from "./types";

export type MonthTemporalContext = "past" | "current" | "future";

type PlanDefaults = Pick<YearConfig, "monthlyHomeExpense" | "monthlyPersonalBudget" | "monthlyInvestment">;

export interface FixedPlanLine {
  actual: number;
  plan: number;
  /** True when the month's value was set by hand instead of following the annual plan. */
  adjusted: boolean;
}

export interface FixedExpensePlan {
  home: FixedPlanLine;
  personal: FixedPlanLine;
  investment: FixedPlanLine;
  /** Planned amount per monthly recurring expense id. */
  recurring: Map<number, FixedPlanLine>;
  /** Budget minus what the user reported as left over. */
  personalNet: number;
  /** Fixed expenses as they count towards the month: home + net personal + investment + recurring. */
  actualTotal: number;
  /** Fixed expenses the annual plan expected: home + personal budget + investment + recurring templates. */
  planTotal: number;
  /** Fixed expenses expected for the month as currently configured (personal budget counted in full). */
  plannedMonthTotal: number;
  adjustmentCount: number;
}

const EPSILON = 0.005;

function differs(a: number, b: number) {
  return Math.abs(a - b) > EPSILON;
}

function scalarLine(actual: number, manualOverride: boolean, annualDefault: number): FixedPlanLine {
  const adjusted = manualOverride && differs(actual, annualDefault);
  return { actual, plan: adjusted ? annualDefault : actual, adjusted };
}

/**
 * Compares a month's fixed expenses with the year's plan (annual config and
 * recurring templates). Scalar fields only count as adjusted when they carry a
 * manual override; recurring copies count as adjusted when their amount differs
 * from their linked template. Copies without a template have no plan to compare.
 */
export function buildFixedExpensePlan(
  month: Pick<
    MonthData,
    | "homeExpense"
    | "homeExpenseManualOverride"
    | "personalExpense"
    | "personalExpenseManualOverride"
    | "personalRemaining"
    | "investment"
    | "investmentManualOverride"
    | "recurringExpenses"
  >,
  defaults: PlanDefaults,
  templates: Pick<YearRecurringExpense, "id" | "amount">[]
): FixedExpensePlan {
  const templateAmounts = new Map(templates.map((template) => [template.id, template.amount]));
  const home = scalarLine(month.homeExpense, month.homeExpenseManualOverride, defaults.monthlyHomeExpense);
  const personal = scalarLine(month.personalExpense, month.personalExpenseManualOverride, defaults.monthlyPersonalBudget);
  const investment = scalarLine(month.investment, month.investmentManualOverride, defaults.monthlyInvestment);

  const recurring = new Map<number, FixedPlanLine>();
  let recurringActual = 0;
  let recurringPlan = 0;
  for (const entry of month.recurringExpenses) {
    const templateAmount = entry.yearRecurringExpenseId !== null
      ? templateAmounts.get(entry.yearRecurringExpenseId)
      : undefined;
    const adjusted = templateAmount !== undefined && differs(entry.amount, templateAmount);
    const plan = adjusted ? templateAmount : entry.amount;
    recurring.set(entry.id, { actual: entry.amount, plan, adjusted });
    recurringActual += entry.amount;
    recurringPlan += plan;
  }

  const personalNet = month.personalExpense - month.personalRemaining;
  const adjustmentCount =
    [home, personal, investment].filter((line) => line.adjusted).length +
    [...recurring.values()].filter((line) => line.adjusted).length;

  return {
    home,
    personal,
    investment,
    recurring,
    personalNet,
    actualTotal: home.actual + personalNet + investment.actual + recurringActual,
    planTotal: home.plan + personal.plan + investment.plan + recurringPlan,
    plannedMonthTotal: home.actual + personal.actual + investment.actual + recurringActual,
    adjustmentCount,
  };
}
