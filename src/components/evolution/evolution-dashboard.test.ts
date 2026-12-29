import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("evolution dashboard composes KPI cards, charts, and detail table", () => {
  const source = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");

  assert.match(source, /EvolutionKpiCards/);
  assert.match(source, /EvolutionCharts/);
  assert.match(source, /EvolutionDetailTable/);
  assert.match(source, /summarizeEvolutionMetrics/);
});

test("evolution loading state keeps the app shell and mirrors dashboard sections", () => {
  const source = readFileSync(new URL("../../app/[locale]/evolution/loading.tsx", import.meta.url), "utf8");

  assert.match(source, /BaseAppShell/);
  assert.match(source, /aria-busy="true"/);
  assert.match(source, /surface-depth-floating/);
  assert.match(source, /xl:grid-cols-5/);
  assert.match(source, /length: 5/);
  assert.match(source, /md:grid-cols-2/);
  assert.match(source, /min-w-\[1040px\]/);
});

test("evolution charts include final balance, savings, and investment series", () => {
  const source = readFileSync(new URL("./evolution-charts.tsx", import.meta.url), "utf8");

  assert.match(source, /LineChart/);
  assert.match(source, /BarChart/);
  assert.match(source, /dataKey="finalBalance"/);
  assert.match(source, /dataKey="savedAmount"/);
  assert.match(source, /dataKey="investedAmount"/);
});

test("evolution chart containers guard against invalid responsive dimensions", () => {
  const source = readFileSync(new URL("./evolution-charts.tsx", import.meta.url), "utf8");

  assert.match(source, /chartFrameClassName = "min-w-0 overflow-hidden"/);
  assert.match(source, /ResponsiveContainer width="100%" height="100%" minWidth=\{0\} minHeight=\{0\}/);
});

test("evolution detail table renders savings rate with neutral fallback", () => {
  const source = readFileSync(new URL("./evolution-detail-table.tsx", import.meta.url), "utf8");

  assert.match(source, /formatPercent/);
  assert.match(source, /metric\.savingsRate === null \? t\("notAvailable"\)/);
  assert.match(source, /accumulatedInvested/);
});

test("evolution dashboard exposes historical year create dialog and passes row actions to the detail table", () => {
  const dashboard = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");
  const table = readFileSync(new URL("./evolution-detail-table.tsx", import.meta.url), "utf8");
  const dialog = readFileSync(new URL("./historical-year-dialog.tsx", import.meta.url), "utf8");

  assert.match(dashboard, /HistoricalYearDialog/);
  assert.match(dashboard, /t\("addHistoricalYear"\)/);
  assert.match(table, /metric\.source === "historical"/);
  assert.match(table, /onEditHistoricalYear/);
  assert.match(table, /deleteHistoricalYear/);
  assert.match(dialog, /parseLocalizedNumber/);
  assert.match(dialog, /sanitizeNumericInput/);
  assert.match(dialog, /router\.refresh\(\)/);
});

test("evolution messages include historical year import copy in both locales", () => {
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.equal(spanish.Evolution.addHistoricalYear, "Añadir año histórico");
  assert.equal(english.Evolution.addHistoricalYear, "Add historical year");
  assert.equal(spanish.Evolution.source.historical, "Histórico");
  assert.equal(english.Evolution.source.historical, "Historical");
});

test("historical year delete uses confirmation copy and refreshes after delete", () => {
  const table = readFileSync(new URL("./evolution-detail-table.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(table, /AlertDialog/);
  assert.match(table, /DELETE/);
  assert.match(table, /router\.refresh\(\)/);
  assert.equal(spanish.Evolution.deleteHistoricalYear.title, "¿Eliminar año histórico?");
  assert.equal(english.Evolution.deleteHistoricalYear.title, "Delete historical year?");
});

test("evolution dashboard shows an empty state while historical imports are needed", () => {
  const dashboard = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(dashboard, /const showEmptyState = visibleMetrics\.length < 2/);
  assert.match(dashboard, /emptyState/);
  assert.match(dashboard, /setDialogOpen\(true\)/);
  assert.equal(spanish.Evolution.emptyState.title, "Añade años históricos para comparar");
  assert.equal(english.Evolution.emptyState.title, "Add historical years to compare");
});

test("historical year dialog uses compact form spacing", () => {
  const dialog = readFileSync(new URL("./historical-year-dialog.tsx", import.meta.url), "utf8");

  assert.match(dialog, /DialogContent className="gap-5 p-5 sm:max-w-md sm:p-6"/);
  assert.match(dialog, /className="space-y-3"/);
  assert.match(dialog, /className="h-9"/);
  assert.match(dialog, /DialogFooter className="-mx-5 -mb-5 px-5 py-3 sm:-mx-6 sm:-mb-6 sm:px-6"/);
});

test("historical year dialog money inputs show a persistent Euro hint", () => {
  const dialog = readFileSync(new URL("./historical-year-dialog.tsx", import.meta.url), "utf8");

  assert.match(dialog, /function MoneyInput/);
  assert.match(dialog, /aria-hidden="true"/);
  assert.match(dialog, />\s*€\s*</);
  assert.match(dialog, /placeholder\s*=\s*["']0\.00["']/);
  assert.match(dialog, /text-muted-foreground\/70/);
  assert.doesNotMatch(dialog, /opacity-0/);
  assert.match(dialog, /pr-8/);
});

test("evolution categories button and dialog title keys exist in both locales", () => {
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.equal(spanish.Evolution.categoriesButton, "Ver categorías");
  assert.equal(english.Evolution.categoriesButton, "View categories");
  assert.equal(spanish.Evolution.categoriesTitle, "Categorías");
  assert.equal(english.Evolution.categoriesTitle, "Categories");
});

test("evolution tags pager keys exist in both locales", () => {
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.equal(spanish.Evolution.tagsPager.allYears, "Todos los años");
  assert.equal(english.Evolution.tagsPager.allYears, "All years");
  assert.equal(spanish.Evolution.tagsPager.prevYear, "Año anterior");
  assert.equal(english.Evolution.tagsPager.prevYear, "Previous year");
  assert.equal(spanish.Evolution.tagsPager.nextYear, "Año siguiente");
  assert.equal(english.Evolution.tagsPager.nextYear, "Next year");
});

test("evolution dashboard accepts tag year metadata and renders Tags button with dialog", () => {
  const source = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");

  assert.match(source, /tagYears/);
  assert.match(source, /TagStatRow/);
  assert.match(source, /Tags/);
  assert.match(source, /t\("categoriesButton"\)/);
  assert.match(source, /t\("categoriesTitle"\)/);
});

test("evolution dashboard loads the selected tag pager page on demand", () => {
  const source = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");

  assert.match(source, /useEvolutionDrilldown\("tags"/);
  assert.match(source, /tagsPager\.allYears/);
  assert.match(source, /tagsPager\.prevYear/);
  assert.match(source, /tagsPager\.nextYear/);
  assert.match(source, /ChevronLeft/);
  assert.match(source, /ChevronRight/);
});

test("evolution drilldowns provide immediate loading feedback and retry errors", () => {
  const dashboard = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");
  const loader = readFileSync(new URL("./use-evolution-drilldown.ts", import.meta.url), "utf8");

  assert.match(dashboard, /aria-busy="true"/);
  assert.match(dashboard, /drilldown\.loadError/);
  assert.match(dashboard, /drilldown\.retry/);
  assert.match(loader, /AbortController/);
  assert.match(loader, /cache\.current/);
  assert.match(loader, /cache: "no-store"/);
});

test("evolution page serializes drilldown year metadata without entry details", () => {
  const page = readFileSync(new URL("../../app/[locale]/evolution/page.tsx", import.meta.url), "utf8");

  assert.match(page, /tagYears=\{tagYears\}/);
  assert.match(page, /fixedYears=\{fixedYears\}/);
  assert.doesNotMatch(page, /tagStatsByYear/);
  assert.doesNotMatch(page, /fixedStatsByYear/);
  assert.doesNotMatch(page, /computeTagStats/);
  assert.doesNotMatch(page, /computeFixedStats/);
});

test("evolution dashboard only shows tags button when there are visible tag years", () => {
  const source = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");

  assert.match(source, /hasTagData/);
  assert.match(source, /visibleTagYears/);
});

test("evolution charts savings and investment rate labels and descriptions exist in both locales", () => {
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.equal(spanish.Evolution.charts.savingsRateLabel, "Tasa de ahorro");
  assert.equal(english.Evolution.charts.savingsRateLabel, "Savings rate");
  assert.equal(spanish.Evolution.charts.investmentRateLabel, "Tasa de inversión");
  assert.equal(english.Evolution.charts.investmentRateLabel, "Investment rate");
  assert.equal(
    spanish.Evolution.charts.savedDescription,
    "Variación entre saldo inicial y final, con tasas de ahorro e inversión sobre ingresos."
  );
  assert.equal(
    english.Evolution.charts.savedDescription,
    "Difference between starting and final balance, with savings and investment rates over income."
  );
});

test("evolution charts savings bar includes savings and investment rate lines with dual Y-axis", () => {
  const source = readFileSync(new URL("./evolution-charts.tsx", import.meta.url), "utf8");

  assert.match(source, /dataKey="savingsRate"/);
  assert.match(source, /dataKey="investmentRate"/);
  assert.match(source, /yAxisId="right"/);
  assert.match(source, /orientation="right"/);
  assert.match(source, /connectNulls=\{false\}/);
  assert.match(source, /savingsRateLabel/);
  assert.match(source, /investmentRateLabel/);
  assert.match(source, /ComposedChart/);
});

test("evolution dashboard header shows liquid vs invested breakdown in both locales", () => {
  const source = readFileSync(new URL("./evolution-dashboard.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(source, /t\("wealthBreakdown\.liquid"\)/);
  assert.match(source, /t\("wealthBreakdown\.estimatedPortfolio"\)/);
  assert.match(source, /t\("wealthBreakdown\.invested"\)/);
  assert.match(source, /t\("wealthBreakdown\.estimatedPortfolioInvested"/);
  assert.match(source, /bg-chart-2/);

  assert.equal(spanish.Evolution.wealthBreakdown.liquid, "Dinero líquido");
  assert.equal(english.Evolution.wealthBreakdown.liquid, "Liquid cash");
  assert.equal(spanish.Evolution.wealthBreakdown.estimatedPortfolio, "Cartera estimada");
  assert.equal(english.Evolution.wealthBreakdown.estimatedPortfolio, "Estimated portfolio");
  assert.equal(spanish.Evolution.wealthBreakdown.invested, "Inversión acumulada");
  assert.equal(english.Evolution.wealthBreakdown.invested, "Accumulated investment");
});

test("evolution KPI cards render five cards with average investment and split best years", () => {
  const source = readFileSync(new URL("./evolution-kpi-cards.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(source, /t\("averageSavingsPerYear"\)/);
  assert.match(source, /t\("averageInvestmentPerYear"\)/);
  assert.match(source, /t\("bestSavingsYear"\)/);
  assert.match(source, /t\("bestInvestmentYear"\)/);
  assert.match(source, /t\("totalInterestEarned"\)/);
  assert.match(source, /grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5/);
  assert.doesNotMatch(source, /t\("latestFinalBalance"\)/);
  assert.doesNotMatch(source, /t\("accumulatedInvested"\)/);
  assert.doesNotMatch(source, /t\("estimatedPortfolioValue"\)/);
  assert.doesNotMatch(source, /t\("totalSaved"\)/);
  assert.doesNotMatch(source, /summary\.totalSaved/);

  for (const removedKey of [
    "totalSaved",
    "totalSavedNote",
    "latestFinalBalance",
    "latestFinalBalanceNote",
    "accumulatedInvested",
    "accumulatedInvestedNote",
    "estimatedPortfolioValue",
    "estimatedPortfolioValueNote",
    "estimatedPortfolioInvestedTag",
    "bestYear",
    "bestYearNote",
    "bestYearEmpty",
  ]) {
    assert.equal(removedKey in spanish.Evolution.kpis, false, `es.json still has ${removedKey}`);
    assert.equal(removedKey in english.Evolution.kpis, false, `en.json still has ${removedKey}`);
  }

  assert.equal(spanish.Evolution.kpis.averageInvestmentPerYear, "Inversión promedio anual");
  assert.equal(english.Evolution.kpis.averageInvestmentPerYear, "Average annual investment");
  assert.equal(spanish.Evolution.kpis.bestSavingsYear, "Mejor año de ahorro en cuenta");
  assert.equal(english.Evolution.kpis.bestSavingsYear, "Best account savings year");
  assert.equal(spanish.Evolution.kpis.bestInvestmentYear, "Mejor año de inversiones");
  assert.equal(english.Evolution.kpis.bestInvestmentYear, "Best investment year");
  assert.ok(spanish.Evolution.kpis.totalSavedSavingsRate);
  assert.ok(english.Evolution.kpis.totalSavedSavingsRate);
  assert.ok(spanish.Evolution.kpis.averageInvestmentRate);
  assert.ok(english.Evolution.kpis.averageInvestmentRate);
});
