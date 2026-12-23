import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  getGridlyYears,
  getNextCreatableYearFromOptions,
  pickDefaultYearOption,
  resolveAppRedirectPath,
  shouldAutoOpenWrapped,
} from "./year-navigation.ts";

test("historical year server helper scopes queries to the authenticated user and merges evolution sources", () => {
  const source = readFileSync(new URL("./historical-years.ts", import.meta.url), "utf8");

  assert.match(source, /eq\(historicalYears\.userId, userId\)/);
  assert.match(source, /parseHistoricalYearRow/);
  assert.match(source, /getEvolutionSourcesForUser/);
  assert.match(source, /source: "historical"/);
  assert.match(source, /source: "gridly"/);
});

test("year option helpers keep creation and default selection tied to Gridly years", () => {
  const options = [
    { year: 2021, source: "historical" as const },
    { year: 2022, source: "historical" as const },
    { year: 2024, source: "gridly" as const },
  ];

  assert.deepEqual(getGridlyYears(options), [2024]);
  assert.equal(getNextCreatableYearFromOptions(options, 2026), 2026);
  assert.deepEqual(pickDefaultYearOption(options, 2026), { year: 2024, source: "gridly" });
});

test("resolveAppRedirectPath triggers Wrapped once after a year change and preserves rollover fallback", () => {
  // Brand new account goes to initial setup
  assert.equal(
    resolveAppRedirectPath({ userYears: [], currentYear: 2027, currentMonth: 1, lastWrappedYearSeen: null }),
    "/setup/2027"
  );

  // First visit in Jan 2027 without 2027 created -> opens 2026 Wrapped
  assert.equal(
    resolveAppRedirectPath({ userYears: [2025, 2026], currentYear: 2027, currentMonth: 1, lastWrappedYearSeen: null }),
    "/2026/wrapped?auto=1"
  );

  // First visit in Jan 2027 when user ALREADY created 2027 early -> still opens 2026 Wrapped
  assert.equal(
    resolveAppRedirectPath({ userYears: [2025, 2026, 2027], currentYear: 2027, currentMonth: 1, lastWrappedYearSeen: 2025 }),
    "/2026/wrapped?auto=1"
  );

  // Second visit in Jan 2027 after seeing 2026 Wrapped, still missing 2027 -> falls back to YearRolloverDialog
  assert.equal(
    resolveAppRedirectPath({ userYears: [2025, 2026], currentYear: 2027, currentMonth: 1, lastWrappedYearSeen: 2026 }),
    "/2026/summary?yearEnded=1"
  );

  // Second visit in Jan 2027 after seeing 2026 Wrapped, with 2027 created -> enters current month
  assert.equal(
    resolveAppRedirectPath({ userYears: [2025, 2026, 2027], currentYear: 2027, currentMonth: 1, lastWrappedYearSeen: 2026 }),
    "/2027/1"
  );

  // Late-year active user (e.g., Dec 2026 with 2025 & 2026) does NOT receive a stale 2025 Wrapped
  assert.equal(
    shouldAutoOpenWrapped({ userYears: [2025, 2026], currentYear: 2026, currentMonth: 12, lastWrappedYearSeen: null }),
    false
  );
  assert.equal(
    resolveAppRedirectPath({ userYears: [2025, 2026], currentYear: 2026, currentMonth: 12, lastWrappedYearSeen: null }),
    "/2026/12"
  );

  // Late first visit in May 2027 when 2027 is still missing -> still opens 2026 Wrapped
  assert.equal(
    resolveAppRedirectPath({ userYears: [2026], currentYear: 2027, currentMonth: 5, lastWrappedYearSeen: null }),
    "/2026/wrapped?auto=1"
  );

  // Multi-year gap (missing 2027 when entering in 2028) -> skips Wrapped and opens rollover dialog
  assert.equal(
    resolveAppRedirectPath({ userYears: [2024, 2025], currentYear: 2028, currentMonth: 1, lastWrappedYearSeen: null }),
    "/2025/summary?yearEnded=1"
  );
});
