import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("create year navigation derives its redirect from the current browser path", () => {
  const source = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");

  assert.match(source, /buildSetupHrefFromPathname/);
  assert.match(source, /const pathname = usePathname\(\)/);
  assert.match(source, /const createYearHref = buildSetupHrefFromPathname\(nextCreatableYear, pathname/);
});

test("year selector marks the real current year when multiple years are available", () => {
  const source = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(source, /const now = new Date\(\)/);
  assert.match(source, /const calendarYear = now\.getFullYear\(\)/);
  assert.match(source, /const showCurrentYearMarker = yearOptions\.length > 1/);
  assert.match(source, /option\.year === calendarYear/);
  assert.match(source, /t\("currentYear"\)/);
  assert.equal(spanish.Nav.currentYear, "Actual");
  assert.equal(english.Nav.currentYear, "Current");
});

test("public hero composes the full product landing structure", () => {
  const source = readFileSync(new URL("../landing/public-hero.tsx", import.meta.url), "utf8");

  assert.match(source, /LandingHeroPreview/);
  assert.match(source, /LandingAiChannels/);
  assert.match(source, /LandingMonthlySection/);
  assert.match(source, /LandingAnnualEvolution/);
});

test("landing messages include localized public copy for web, AI, Telegram and MCP", () => {
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.equal(spanish.Landing.heroTitle, "Tus finanzas mes a mes, en la web o hablando con tus números.");
  assert.equal(english.Landing.heroTitle, "Your finances month by month, on the web or talking to your numbers.");
  assert.equal(spanish.Landing.annualEvolution.annual.extraPayMarker, "Pagas extra en junio y diciembre");
  assert.equal(english.Landing.annualEvolution.annual.extraPayMarker, "Extra pay in June and December");
});

test("navigation keeps evolution tab enabled for single-year users", () => {
  const navSource = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");

  assert.match(navSource, /buildEvolutionHref/);
  assert.match(navSource, /const evolutionHref = buildEvolutionHref/);
  assert.doesNotMatch(navSource, /disabled: evolutionYears\.length < 2/);
  assert.doesNotMatch(navSource, /evolutionUnavailable/);
});

test("navigation handles evolution active state and hides year selector", () => {
  const navSource = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");

  assert.match(navSource, /const annualView = view === "movements" \? "summary" : view/);
  assert.match(navSource, /annualView === "summary" \? "summary" : view === "evolution" \? "evolution"/);
  assert.match(navSource, /const showYearControls = !hideYearSelector && view !== "evolution"/);
});

test("year changes open January unless the target is the current calendar year", () => {
  const navSource = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");
  const mobileSource = readFileSync(new URL("./mobile-year-menu.tsx", import.meta.url), "utf8");
  const summarySource = readFileSync(new URL("../../app/[locale]/[year]/summary/page.tsx", import.meta.url), "utf8");

  assert.match(navSource, /const calendarMonth = now\.getMonth\(\) \+ 1/);
  assert.match(navSource, /buildYearMonthHref\(monthPathPrefix, y, y === calendarYear \? calendarMonth : 1\)/);
  assert.match(mobileSource, /const calendarMonth = now\.getMonth\(\) \+ 1/);
  assert.match(mobileSource, /buildYearMonthHref\(undefined, year, year === calendarYear \? calendarMonth : 1\)/);
  assert.match(summarySource, /const defaultMonth = now\.getFullYear\(\) === year \? now\.getMonth\(\) \+ 1 : 1/);
  assert.match(summarySource, /initialMonth=\{defaultMonth\}/);
});

test("evolution page loads sources and allows single-year access for historical imports", () => {
  const source = readFileSync(new URL("../../app/[locale]/evolution/page.tsx", import.meta.url), "utf8");

  assert.match(source, /const calendarYear = now\.getFullYear\(\)/);
  assert.match(source, /getEvolutionSourcesForUser\(user\.id\)/);
  assert.match(source, /getHistoricalYearsForUser\(user\.id\)/);
  assert.match(source, /deriveEvolutionMetrics/);
  assert.doesNotMatch(source, /metrics\.length < 2/);
  assert.doesNotMatch(source, /redirect\(/);
  assert.match(source, /view="evolution"/);
  assert.match(source, /calendarYear=\{calendarYear\}/);
});

test("navigation accepts sourced year options and disables full-year views for historical selections", () => {
  const source = readFileSync(new URL("./nav-selectors.tsx", import.meta.url), "utf8");
  const spanish = JSON.parse(readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"));
  const english = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"));

  assert.match(source, /YearOption/);
  assert.match(source, /selectedYearOption\?\.source === "historical"/);
  assert.match(source, /historicalYearUnavailable/);
  assert.match(source, /getGridlyYears/);
  assert.equal(spanish.Nav.historicalYearUnavailable, "Disponible solo para años añadidos con seguimiento mensual en Gridly.");
  assert.equal(english.Nav.historicalYearUnavailable, "Available only for years added with monthly tracking in Gridly.");
});

test("all-year data loader can ignore future years", () => {
  const source = readFileSync(new URL("../../lib/server/year-data.ts", import.meta.url), "utf8");

  assert.match(source, /options: \{ maxYear\?: number \} = \{\}/);
  assert.match(source, /year <= options\.maxYear/);
});

test("feature docs include evolution dashboard documentation", () => {
  const agents = readFileSync(new URL("../../../AGENTS.md", import.meta.url), "utf8");
  const docs = readFileSync(new URL("../../../docs/features/evolution-dashboard.md", import.meta.url), "utf8");

  assert.match(agents, /docs\/features\/evolution-dashboard\.md/);
  assert.match(docs, /# Feature: Evolution Dashboard/);
  assert.match(docs, /Evolución/);
  assert.match(docs, /`savedAmount`: `finalBalance - startingBalance`/);
  assert.match(docs, /all eligible Evolution sources/);
});
