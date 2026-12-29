import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readSource(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("annual savings rate uses displayed savings and adjusted full-year income only on the savings metric", async () => {
  const source = await readSource("src/components/annual/kpi-cards.tsx");

  assert.match(source, /const totalIncome = months\.reduce\(\(sum, month\) => sum \+ month\.totalIncome, 0\)/);
  assert.match(source, /const adjustedTotalIncome = totalIncome \+ \(hasExpected \? expectedIncome : 0\)/);
  assert.match(source, /calculateSavingsRate\(displayedTotalSavings, adjustedTotalIncome\)/);
  assert.match(source, /label: t\("totalSavings"\),[\s\S]*?comparisonLines: savingsComparisonLines,\s+savingsRate,/);
  assert.equal((source.match(/^      savingsRate,/gm) ?? []).length, 1);
  assert.match(source, /metric\.savingsRate !== undefined/);
  assert.match(source, /metric\.savingsRate === null\s+\? t\("savingsRateUnavailable"\)\s+: formatSavingsRate\(metric\.savingsRate, locale\)/);
  assert.match(source, /t\(metric\.isEstimate \? "estimatedSavingsRate" : "savingsRate"\)/);
  assert.match(source, /getComparisonColorClassName\(metric\.savingsRate \?\? 0\)/);
  assert.doesNotMatch(source, /t\("activeMonths"/);
  assert.ok(source.indexOf('metric.savingsRate !== undefined') > source.indexOf('{metric.note}'));
  assert.ok(source.indexOf('metric.savingsRate !== undefined') < source.indexOf('{metric.comparison}'));
});

test("annual investment rate shares Evolution's calculation and lives inside the primary investment metric", async () => {
  const annual = await readSource("src/components/annual/kpi-cards.tsx");
  const evolution = await readSource("src/components/evolution/evolution-charts.tsx");
  const primaryMetrics = annual.match(/const primaryMetrics[^\n]*: KpiMetric\[\] = \[[\s\S]*?\n  \];/)?.[0] ?? "";

  for (const source of [annual, evolution]) {
    assert.match(source, /import \{ calculateInvestmentRate \} from "@\/lib\/annual-investment-rate"/);
  }
  assert.match(evolution, /investmentRate: calculateInvestmentRate\(metric\.investedAmount, metric\.totalIncome\)/);
  assert.match(annual, /const investmentRate = calculateInvestmentRate\(totalInvestment, adjustedTotalIncome\)/);
  assert.match(primaryMetrics, /label: t\("totalInvestment"\),[\s\S]*?investmentRate,/);
  assert.doesNotMatch(primaryMetrics, /label: t\("totalSavings"\),[\s\S]*?savingsRate,\s+investmentRate,/);
  assert.equal((annual.match(/^      investmentRate,/gm) ?? []).length, 1);
  assert.ok(annual.indexOf('metric.investmentRate !== undefined') > annual.indexOf('metric.savingsRate !== undefined'));
  assert.ok(annual.indexOf('metric.investmentRate !== undefined') < annual.indexOf('{metric.comparison}'));
  assert.match(annual, /t\(metric\.isEstimate \? "estimatedInvestmentRate" : "investmentRate"\)/);
  assert.match(annual, /getComparisonColorClassName\(metric\.investmentRate \?\? 0\)/);
  assert.match(annual, /metric\.investmentRate === null\s+\? t\("investmentRateUnavailable"\)\s+: formatSavingsRate\(metric\.investmentRate, locale\)/);
});

test("annual rate labels and unavailable values are localized", async () => {
  const es = JSON.parse(await readSource("messages/es.json"));
  const en = JSON.parse(await readSource("messages/en.json"));

  assert.equal(es.Annual.kpis.savingsRate, "Tasa de ahorro:");
  assert.equal(es.Annual.kpis.estimatedSavingsRate, "Tasa de ahorro estimada:");
  assert.equal(en.Annual.kpis.savingsRate, "Savings rate:");
  assert.equal(en.Annual.kpis.estimatedSavingsRate, "Estimated savings rate:");
  assert.equal(es.Annual.kpis.savingsRateUnavailable, "—");
  assert.equal(en.Annual.kpis.savingsRateUnavailable, "—");
  assert.equal(es.Annual.kpis.investmentRate, "Tasa de inversión:");
  assert.equal(es.Annual.kpis.estimatedInvestmentRate, "Tasa de inversión estimada:");
  assert.equal(en.Annual.kpis.investmentRate, "Investment rate:");
  assert.equal(en.Annual.kpis.estimatedInvestmentRate, "Estimated investment rate:");
  assert.equal(es.Annual.kpis.investmentRateUnavailable, "—");
  assert.equal(en.Annual.kpis.investmentRateUnavailable, "—");
  assert.equal(es.Annual.kpis.combinedRate, "Tasa conjunta:");
  assert.equal(es.Annual.kpis.estimatedCombinedRate, "Tasa conjunta estimada:");
  assert.equal(en.Annual.kpis.combinedRate, "Combined rate:");
  assert.equal(en.Annual.kpis.estimatedCombinedRate, "Estimated combined rate:");
});

test("annual KPI cards promote total investment to the hero and place combined savings + investment in the supporting card", async () => {
  const source = await readSource("src/components/annual/kpi-cards.tsx");
  const primaryMetrics = source.match(/const primaryMetrics[^\n]*: KpiMetric\[\] = \[[\s\S]*?\n  \];/)?.[0] ?? "";
  const supportingMetrics = source.match(/const supportingMetrics[^\n]*: KpiMetric\[\] = \[[\s\S]*?\n  \];/)?.[0] ?? "";

  assert.match(
    source,
    /totalInvestment\s*=\s*months\.reduce\(\(sum,\s*month\)\s*=>\s*sum\s*\+\s*totalMonthlyInvestment\(month\),\s*0\)/,
    "total investment should use the shared monthly total",
  );
  assert.match(
    source,
    /additionalInvestment\s*=\s*months\.reduce\(\(sum,\s*month\)\s*=>\s*sum\s*\+\s*additionalMonthlyInvestment\(month\),\s*0\)/,
    "additional investment should use the shared monthly helper",
  );
  assert.match(source, /months\.filter\(\(month\) => totalMonthlyInvestment\(month\) > 0\)/);
  assert.match(source, /t\("totalInvestment"\)/, "component should render the total investment label");
  assert.match(source, /t\("totalInvestmentNote"\)/, "component should render the total investment note");
  assert.match(primaryMetrics, /t\("totalInvestment"\)/, "investment should be a primary annual KPI");
  assert.doesNotMatch(supportingMetrics, /t\("totalInvestment"\)/, "investment should no longer live in the supporting card");
  assert.match(supportingMetrics, /t\("combinedSavingsAndInvestment"\)/, "combined savings + investment should live in the supporting card");
  assert.match(source, /const displayedCombinedSavingsAndInvestment = displayedTotalSavings \+ totalInvestment/);
  assert.match(source, /const combinedRate = calculateSavingsRate\(displayedCombinedSavingsAndInvestment, adjustedTotalIncome\)/);
  assert.match(source, /md:grid-cols-3/, "primary annual KPIs should render as three equal columns");
  assert.match(
    source,
    /md:grid-cols-3 md:grid-rows-\[auto_auto_auto_1fr_auto\]/,
    "primary annual KPI grid should define shared row tracks on desktop so all bands align across columns",
  );
  assert.match(
    source,
    /md:row-span-5 md:grid md:grid-rows-subgrid/,
    "each primary annual KPI column should participate in the shared subgrid rows on desktop",
  );
  assert.match(
    source,
    /flex items-center justify-between gap-2/,
    "primary annual KPI headers should vertically center labels alongside optional badges",
  );
  assert.doesNotMatch(
    source,
    /getMetricTone\(totalInvestment/,
    "investment should use a fixed neutral/brand tone, not positive/negative trend coloring",
  );
});

test("annual KPI investment labels are localized", async () => {
  const es = JSON.parse(await readSource("messages/es.json"));
  const en = JSON.parse(await readSource("messages/en.json"));

  assert.equal(es.Annual.kpis.totalInvestment, "Inversión total");
  assert.equal(es.Annual.kpis.totalInvestmentNote, "Inversiones mensuales y aportaciones adicionales");
  assert.equal(es.Annual.kpis.heroTitle, "Saldo final, ahorro e inversión");
  assert.equal(es.Annual.kpis.combinedSavingsAndInvestment, "Ahorro + inversión");
  assert.match(es.Annual.kpis.investmentMonths, /mes(?:es)? con inversión/);
  assert.match(es.Annual.kpis.investmentBadge, /mes/);

  assert.equal(en.Annual.kpis.totalInvestment, "Total invested");
  assert.equal(en.Annual.kpis.totalInvestmentNote, "Monthly investments and additional contributions");
  assert.equal(en.Annual.kpis.heroTitle, "Final balance, savings, and investment");
  assert.equal(en.Annual.kpis.combinedSavingsAndInvestment, "Savings + investment");
  assert.match(en.Annual.kpis.investmentMonths, /month(?:s)? invested/);
  assert.match(en.Annual.kpis.investmentBadge, /month/);
});
