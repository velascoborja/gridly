import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function flattenKeys(obj, prefix = "") {
  return Object.entries(obj).flatMap(([key, value]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return flattenKeys(value, next);
    }
    return [next];
  });
}

test("users schema and migration persist last_wrapped_year_seen", () => {
  const schema = read("src/db/schema.ts");
  const migration = read("drizzle/0014_wrapped_year_seen.sql");
  const usersBlock = schema.slice(schema.indexOf("export const users ="), schema.indexOf("export const accounts ="));

  assert.match(usersBlock, /lastWrappedYearSeen: integer\("last_wrapped_year_seen"\)/);
  assert.match(migration, /ALTER TABLE "users" ADD COLUMN "last_wrapped_year_seen" integer;/);
});

test("wrapped seen API authenticates, checks ownership, rejects non-past years, and updates monotonically", () => {
  const route = read("src/app/api/years/[year]/wrapped/seen/route.ts");

  assert.match(route, /getSessionUser\(\)/);
  assert.match(route, /status: 401/);
  assert.match(route, /yearNum >= currentCalendarYear/);
  assert.match(route, /status: 400/);
  assert.match(route, /getOwnedYear\(user\.id, yearNum\)/);
  assert.match(route, /status: 404/);
  assert.match(route, /GREATEST\(COALESCE\(\$\{users\.lastWrappedYearSeen\}, 0\), \$\{yearNum\}\)/);
});

test("wrapped page validates authentication, year ownership, wrapped eligibility, and loading state", () => {
  const page = read("src/app/[locale]/[year]/wrapped/page.tsx");
  const loading = read("src/app/[locale]/[year]/wrapped/loading.tsx");

  assert.match(page, /requireSessionUser\(\)/);
  assert.match(page, /getYearData\(user\.id, year\)/);
  assert.match(page, /getAnnualKpiComparisonContextForUser\(user\.id, year\)/);
  assert.match(page, /if \(!yearData\) notFound\(\)/);
  assert.match(page, /if \(!isYearEligibleForWrapped\(year, calendarYear, calendarMonth\)\)/);
  assert.match(page, /computeYearWrapped\(yearData, comparison\)/);
  assert.match(loading, /aria-busy="true"/);
  assert.match(loading, /motion-reduce:animate-none/);
});

test("wrapped story shell cleans auto marker, supports keyboard/swipe, respects reduced motion, and offers new-year setup + PNG export", () => {
  const shell = read("src/components/wrapped/wrapped-story-shell.tsx");
  const summary = read("src/components/wrapped/slides/wrapped-summary-slide.tsx");
  const globals = read("src/app/globals.css");

  assert.match(shell, /fetch\(`\/api\/years\/\$\{data\.year\}\/wrapped\/seen`/);
  assert.match(shell, /keepalive: true/);
  assert.match(shell, /url\.searchParams\.delete\("auto"\)/);
  assert.match(shell, /window\.history\.replaceState/);
  assert.match(shell, /ArrowRight/);
  assert.match(shell, /ArrowLeft/);
  assert.match(shell, /Escape/);
  assert.match(shell, /getSwipeAxis/);
  assert.match(shell, /getSwipeReleaseDirection/);
  assert.match(shell, /prefers-reduced-motion: reduce/);

  assert.match(summary, /renderWrappedCardPng/);
  assert.match(summary, /useLinkStatus/);
  assert.match(summary, /buildSetupHref\(/);
  assert.match(summary, /navigator\.share/);
  assert.match(globals, /@media \(prefers-reduced-motion: reduce\)/);
});

test("annual summary exposes a replay link on eligible editable years", () => {
  const kpiCards = read("src/components/annual/kpi-cards.tsx");

  assert.match(kpiCards, /buildYearWrappedHref/);
  assert.match(kpiCards, /isYearEligibleForWrapped\(config\.year, now\.getFullYear\(\), now\.getMonth\(\) \+ 1\)/);
  assert.match(kpiCards, /tAnnual\("wrappedButton", \{ year: config\.year \}\)/);
});

test("Wrapped translations are complete and in parity across es and en, and feature docs are linked", () => {
  const es = JSON.parse(read("messages/es.json"));
  const en = JSON.parse(read("messages/en.json"));

  assert.ok(es.Wrapped && en.Wrapped, "Wrapped namespace must exist in both locales");
  assert.deepEqual(flattenKeys(es.Wrapped).sort(), flattenKeys(en.Wrapped).sort());
  assert.ok(es.Annual.wrappedButton && en.Annual.wrappedButton);
  assert.ok(es.Help.wrappedTitle && en.Help.wrappedTitle);
  assert.ok(es.Help.wrappedSummary && en.Help.wrappedSummary);
  assert.ok(es.Help.wrappedDetail && en.Help.wrappedDetail);
  assert.match(read("AGENTS.md"), /docs\/features\/year-wrapped\.md/);
});
