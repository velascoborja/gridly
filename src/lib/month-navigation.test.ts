import test from "node:test";
import assert from "node:assert/strict";
import {
  YEAR_STEP_CONFIRM_WINDOW_MS,
  advanceYearBoundaryStep,
  buildMonthNavigationOptions,
  filterMonthNavigationOptions,
  formatMonthStepShortcut,
  getAdjacentYearTarget,
  isPendingYearStepActive,
  resolveCurrentMonthJump,
  resolveMonthStep,
} from "./month-navigation.ts";

test("buildMonthNavigationOptions returns all months in calendar order", () => {
  const options = buildMonthNavigationOptions("es");

  assert.strictEqual(options.length, 12);
  assert.deepStrictEqual(options.map((option) => option.month), [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
  ]);
  assert.strictEqual(options[0].label, "enero");
  assert.strictEqual(options[8].label, "septiembre");
});

test("filterMonthNavigationOptions matches Spanish month prefixes", () => {
  const options = buildMonthNavigationOptions("es");

  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "ene", "es").map((option) => option.month),
    [1],
  );
  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "sep", "es").map((option) => option.month),
    [9],
  );
});

test("filterMonthNavigationOptions uses the active locale", () => {
  const options = buildMonthNavigationOptions("en");

  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "jan", "en").map((option) => option.month),
    [1],
  );
  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "ene", "en"),
    [],
  );
});

test("filterMonthNavigationOptions ignores casing and diacritics", () => {
  const options = buildMonthNavigationOptions("es");

  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "ÉNE", "es").map((option) => option.month),
    [1],
  );
});

test("filterMonthNavigationOptions returns all months for an empty query", () => {
  const options = buildMonthNavigationOptions("es");

  assert.strictEqual(filterMonthNavigationOptions(options, "   ", "es"), options);
});

test("filterMonthNavigationOptions returns no matches for an unknown prefix", () => {
  const options = buildMonthNavigationOptions("es");

  assert.deepStrictEqual(
    filterMonthNavigationOptions(options, "zzz", "es"),
    [],
  );
});

test("getAdjacentYearTarget finds nearest previous and next registered years", () => {
  assert.deepStrictEqual(
    getAdjacentYearTarget(2026, [2027, 2025, 2026, 2025], "previous"),
    { direction: "previous", year: 2025, month: 12 },
  );
  assert.deepStrictEqual(
    getAdjacentYearTarget(2026, [2027, 2025, 2026], "next"),
    { direction: "next", year: 2027, month: 1 },
  );
  assert.deepStrictEqual(
    getAdjacentYearTarget(2025, [2025, 2028], "next"),
    { direction: "next", year: 2028, month: 1 },
  );
  assert.deepStrictEqual(
    getAdjacentYearTarget(2028, [2025, 2028], "previous"),
    { direction: "previous", year: 2025, month: 12 },
  );
  assert.strictEqual(getAdjacentYearTarget(2025, [2025, 2026], "previous"), null);
  assert.strictEqual(getAdjacentYearTarget(2026, [2025, 2026], "next"), null);
  assert.strictEqual(getAdjacentYearTarget(2026, [2026], "previous"), null);
  assert.strictEqual(getAdjacentYearTarget(2026, [2026], "next"), null);
});

test("resolveMonthStep moves within the year first and crosses years only at boundaries", () => {
  const allMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const years = [2025, 2026, 2027];

  assert.deepStrictEqual(
    resolveMonthStep({
      currentYear: 2026,
      currentMonth: 2,
      availableMonths: allMonths,
      availableYears: years,
      direction: "previous",
    }),
    { kind: "month", month: 1 },
  );
  assert.deepStrictEqual(
    resolveMonthStep({
      currentYear: 2026,
      currentMonth: 11,
      availableMonths: allMonths,
      availableYears: years,
      direction: "next",
    }),
    { kind: "month", month: 12 },
  );
  assert.deepStrictEqual(
    resolveMonthStep({
      currentYear: 2026,
      currentMonth: 1,
      availableMonths: allMonths,
      availableYears: years,
      direction: "previous",
    }),
    { kind: "year", direction: "previous", year: 2025, month: 12 },
  );
  assert.deepStrictEqual(
    resolveMonthStep({
      currentYear: 2026,
      currentMonth: 12,
      availableMonths: allMonths,
      availableYears: years,
      direction: "next",
    }),
    { kind: "year", direction: "next", year: 2027, month: 1 },
  );
  assert.strictEqual(
    resolveMonthStep({
      currentYear: 2027,
      currentMonth: 12,
      availableMonths: allMonths,
      availableYears: years,
      direction: "next",
    }),
    null,
  );
  assert.strictEqual(
    resolveMonthStep({
      currentYear: 2026,
      currentMonth: 99,
      availableMonths: allMonths,
      availableYears: years,
      direction: "next",
    }),
    null,
  );
});

test("advanceYearBoundaryStep arms on first trigger and confirms within the window across triggers", () => {
  const nextTarget = { direction: "next" as const, year: 2027, month: 1 as const };
  const prevTarget = { direction: "previous" as const, year: 2025, month: 12 as const };

  const first = advanceYearBoundaryStep(null, nextTarget, "keyboard", 1000);
  assert.deepStrictEqual(first, {
    action: "arm",
    pending: { ...nextTarget, trigger: "keyboard", armedAt: 1000 },
  });
  assert.strictEqual(isPendingYearStepActive(first.pending, nextTarget, 1000 + YEAR_STEP_CONFIRM_WINDOW_MS), true);
  assert.strictEqual(isPendingYearStepActive(first.pending, nextTarget, 1000 + YEAR_STEP_CONFIRM_WINDOW_MS + 1), false);

  // Confirming within the window works from any trigger (e.g. keyboard -> button or swipe)
  const second = advanceYearBoundaryStep(first.pending, nextTarget, "button", 2500);
  assert.deepStrictEqual(second, { action: "confirm", target: nextTarget });

  // After the confirmation window expires, the next trigger re-arms instead of confirming
  const expired = advanceYearBoundaryStep(
    first.pending,
    nextTarget,
    "swipe",
    1000 + YEAR_STEP_CONFIRM_WINDOW_MS + 1,
  );
  assert.deepStrictEqual(expired, {
    action: "arm",
    pending: { ...nextTarget, trigger: "swipe", armedAt: 1000 + YEAR_STEP_CONFIRM_WINDOW_MS + 1 },
  });

  // A different target or direction re-arms instead of confirming
  const mismatched = advanceYearBoundaryStep(first.pending, prevTarget, "button", 1500);
  assert.deepStrictEqual(mismatched, {
    action: "arm",
    pending: { ...prevTarget, trigger: "button", armedAt: 1500 },
  });
});

test("formatMonthStepShortcut formats Mac and Windows/Linux shortcuts", () => {
  assert.strictEqual(formatMonthStepShortcut("previous", true), "⌘⇧←");
  assert.strictEqual(formatMonthStepShortcut("next", true), "⌘⇧→");
  assert.strictEqual(formatMonthStepShortcut("previous", false), "Ctrl+⇧+←");
  assert.strictEqual(formatMonthStepShortcut("next", false), "Ctrl+⇧+→");
});

test("resolveCurrentMonthJump handles local jumps, cross-year jumps, and unregistered years", () => {
  assert.deepStrictEqual(
    resolveCurrentMonthJump({
      currentYear: 2026,
      availableYears: [2025, 2026, 2027],
      calendarYear: 2026,
      calendarMonth: 12,
    }),
    { kind: "month", month: 12 },
  );
  assert.deepStrictEqual(
    resolveCurrentMonthJump({
      currentYear: 2025,
      availableYears: [2025, 2026, 2027],
      calendarYear: 2026,
      calendarMonth: 12,
    }),
    { kind: "year", year: 2026, month: 12 },
  );
  assert.strictEqual(
    resolveCurrentMonthJump({
      currentYear: 2025,
      availableYears: [2024, 2025],
      calendarYear: 2026,
      calendarMonth: 12,
    }),
    null,
  );
  assert.strictEqual(
    resolveCurrentMonthJump({
      currentYear: 2026,
      availableYears: [2026],
      calendarYear: 2026,
      calendarMonth: 13,
    }),
    null,
  );
});
