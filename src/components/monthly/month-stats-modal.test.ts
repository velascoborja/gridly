import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const esMessages = JSON.parse(
  readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"),
);
const enMessages = JSON.parse(
  readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"),
);

test("MonthStatsModal renders income vs. expenses comparison with semantic tokens", () => {
  const source = readFileSync(new URL("./month-stats-modal.tsx", import.meta.url), "utf8");

  assert.match(source, /incomeVsExpensesHeading/);
  assert.match(source, /incomeLabel/);
  assert.match(source, /expensesLabel/);
  assert.match(source, /stats\.incomeBarPercent/);
  assert.match(source, /stats\.expensesBarPercent/);
  assert.match(source, /stats\.expenseToIncomeRatio/);
  assert.match(source, /bg-financial-positive/);
  assert.match(source, /bg-financial-negative/);
  assert.match(source, /expensesShareOfIncome/);
  assert.match(source, /expensesExceedIncome/);
  assert.match(source, /emptyIncomeVsExpenses/);
});

test("Monthly.stats income vs. expenses keys exist in both locales", () => {
  const requiredKeys = [
    "incomeVsExpensesHeading",
    "incomeLabel",
    "expensesLabel",
    "expensesShareOfIncome",
    "expensesExceedIncome",
    "emptyIncomeVsExpenses",
  ];

  for (const key of requiredKeys) {
    assert.ok(esMessages.Monthly?.stats?.[key], `es.json Monthly.stats.${key} missing`);
    assert.ok(enMessages.Monthly?.stats?.[key], `en.json Monthly.stats.${key} missing`);
  }
});
