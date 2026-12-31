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

test("Monthly.stats income vs. expenses and income allocation keys exist in both locales", () => {
  const requiredKeys = [
    "incomeVsExpensesHeading",
    "incomeLabel",
    "expensesLabel",
    "expensesShareOfIncome",
    "expensesExceedIncome",
    "emptyIncomeVsExpenses",
    "incomeAllocationHeading",
    "emptyIncomeAllocation",
  ];

  for (const key of requiredKeys) {
    assert.ok(esMessages.Monthly?.stats?.[key], `es.json Monthly.stats.${key} missing`);
    assert.ok(enMessages.Monthly?.stats?.[key], `en.json Monthly.stats.${key} missing`);
  }
});

test("MonthStatsModal integrates income allocation without pulling Recharts", () => {
  const modalSource = readFileSync(new URL("./month-stats-modal.tsx", import.meta.url), "utf8");
  const contentSource = readFileSync(
    new URL("../annual/income-allocation-content.tsx", import.meta.url),
    "utf8",
  );

  assert.match(modalSource, /computeMonthIncomeAllocation/);
  assert.match(modalSource, /<IncomeAllocationContent/);
  assert.match(modalSource, /incomeAllocationHeading/);
  assert.doesNotMatch(modalSource, /from "recharts"/);
  assert.doesNotMatch(contentSource, /from "recharts"/);
});

test("Annual and Evolution views integrate income allocation with localized strings", () => {
  const annualViewSource = readFileSync(new URL("../annual/annual-view.tsx", import.meta.url), "utf8");
  const evolutionSource = readFileSync(
    new URL("../evolution/evolution-dashboard.tsx", import.meta.url),
    "utf8",
  );
  const evolutionAllocSource = readFileSync(
    new URL("../evolution/evolution-income-allocation.tsx", import.meta.url),
    "utf8",
  );

  assert.match(annualViewSource, /<AnnualIncomeAllocationCard months=\{months\} \/>/);
  assert.match(evolutionSource, /<EvolutionIncomeAllocation metrics=\{visibleMetrics\} \/>/);
  assert.match(evolutionAllocSource, /summarizeEvolutionIncomeAllocation/);
  assert.match(evolutionAllocSource, /<BarChart/);
  assert.match(evolutionAllocSource, /minWidth=\{0\} minHeight=\{0\}/);

  const allocationKeys = [
    "rateUnavailable",
    "emptyNoIncome",
    "discretionaryDetail",
    "savingsAndInvestmentDetail",
    "statusOnTargetMax",
    "statusOnTargetMin",
    "statusAboveTarget",
    "statusBelowTarget",
    "targetMaxAria",
    "targetMinAria",
    "spendingExceedsIncome",
    "referenceFootnote",
  ];
  for (const key of allocationKeys) {
    assert.ok(esMessages.IncomeAllocation?.[key], `es.json IncomeAllocation.${key} missing`);
    assert.ok(enMessages.IncomeAllocation?.[key], `en.json IncomeAllocation.${key} missing`);
  }

  for (const bucket of ["home", "discretionary", "recurring", "savingsAndInvestment"]) {
    assert.ok(esMessages.IncomeAllocation?.buckets?.[bucket], `es.json bucket ${bucket} missing`);
    assert.ok(enMessages.IncomeAllocation?.buckets?.[bucket], `en.json bucket ${bucket} missing`);
  }

  for (const key of ["title", "description", "totalIncomeLabel", "empty"]) {
    assert.ok(esMessages.Annual?.incomeAllocation?.[key], `es.json Annual.incomeAllocation.${key} missing`);
    assert.ok(enMessages.Annual?.incomeAllocation?.[key], `en.json Annual.incomeAllocation.${key} missing`);
  }

  for (const key of [
    "averageTitle",
    "averageIncomeLabel",
    "averageDescription",
    "averageDescriptionExcludingHistorical",
    "perYearSuffix",
    "chartTitle",
    "chartDescription",
    "chartDescriptionExcludingHistorical",
    "empty",
  ]) {
    assert.ok(
      esMessages.Evolution?.incomeAllocation?.[key],
      `es.json Evolution.incomeAllocation.${key} missing`,
    );
    assert.ok(
      enMessages.Evolution?.incomeAllocation?.[key],
      `en.json Evolution.incomeAllocation.${key} missing`,
    );
  }
});
