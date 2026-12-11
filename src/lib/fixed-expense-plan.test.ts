import test from "node:test";
import assert from "node:assert/strict";
import { buildFixedExpensePlan } from "./fixed-expense-plan.ts";
import type { RecurringExpense } from "./types.ts";

const defaults = { monthlyHomeExpense: 850, monthlyPersonalBudget: 400, monthlyInvestment: 300 };

function recurring(id: number, amount: number, yearRecurringExpenseId: number | null): RecurringExpense {
  return { id, monthId: 1, yearRecurringExpenseId, label: `R${id}`, amount, sortOrder: id, tagId: null, tag: null };
}

function month(overrides: Partial<Parameters<typeof buildFixedExpensePlan>[0]> = {}) {
  return {
    homeExpense: 850,
    homeExpenseManualOverride: false,
    personalExpense: 400,
    personalExpenseManualOverride: false,
    personalRemaining: 0,
    investment: 300,
    investmentManualOverride: false,
    recurringExpenses: [recurring(1, 60, 10), recurring(2, 39.9, 11)],
    ...overrides,
  };
}

const templates = [{ id: 10, amount: 60 }, { id: 11, amount: 39.9 }];

test("a month that follows the plan has no adjustments and equal totals", () => {
  const plan = buildFixedExpensePlan(month(), defaults, templates);
  assert.equal(plan.adjustmentCount, 0);
  assert.equal(plan.actualTotal, plan.planTotal);
  assert.equal(plan.plannedMonthTotal, 850 + 400 + 300 + 99.9);
});

test("manual overrides count as adjustments and keep the annual default as plan", () => {
  const plan = buildFixedExpensePlan(
    month({ investment: 350, investmentManualOverride: true }),
    defaults,
    templates
  );
  assert.deepEqual(plan.investment, { actual: 350, plan: 300, adjusted: true });
  assert.equal(plan.adjustmentCount, 1);
  assert.ok(Math.abs(plan.actualTotal - plan.planTotal - 50) < 1e-9);
});

test("values without a manual override are not adjustments even if they differ from today's default", () => {
  const plan = buildFixedExpensePlan(month({ homeExpense: 800 }), defaults, templates);
  assert.equal(plan.home.adjusted, false);
  assert.equal(plan.home.plan, 800);
});

test("recurring copies compare with their template; orphans have no plan", () => {
  const plan = buildFixedExpensePlan(
    month({ recurringExpenses: [recurring(1, 60, 10), recurring(2, 45, 11), recurring(3, 20, null)] }),
    defaults,
    templates
  );
  assert.deepEqual(plan.recurring.get(2), { actual: 45, plan: 39.9, adjusted: true });
  assert.deepEqual(plan.recurring.get(3), { actual: 20, plan: 20, adjusted: false });
  assert.equal(plan.adjustmentCount, 1);
});

test("the actual total uses the net personal spend", () => {
  const plan = buildFixedExpensePlan(month({ personalRemaining: 37.6 }), defaults, templates);
  assert.ok(Math.abs(plan.personalNet - 362.4) < 1e-9);
  assert.ok(Math.abs(plan.planTotal - plan.actualTotal - 37.6) < 1e-9);
});
