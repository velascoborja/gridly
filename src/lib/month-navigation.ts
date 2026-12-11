import { formatMonthName } from "./utils.ts";

export const YEAR_STEP_CONFIRM_WINDOW_MS = 4000;

export interface MonthNavigationOption {
  month: number;
  label: string;
}

export type MonthStepDirection = "previous" | "next";
export type YearStepTrigger = "keyboard" | "button" | "swipe";

export interface AdjacentYearTarget {
  direction: MonthStepDirection;
  year: number;
  month: 1 | 12;
}

export type MonthStepTarget =
  | { kind: "month"; month: number }
  | ({ kind: "year" } & AdjacentYearTarget);

export type CurrentMonthJumpTarget =
  | { kind: "month"; month: number }
  | { kind: "year"; year: number; month: number };

export interface PendingYearStep extends AdjacentYearTarget {
  trigger: YearStepTrigger;
  armedAt: number;
}

export type YearBoundaryStepResult =
  | { action: "arm"; pending: PendingYearStep }
  | { action: "confirm"; target: AdjacentYearTarget };

function normalizeMonthSearch(value: string, locale: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase(locale)
    .trim();
}

export function buildMonthNavigationOptions(locale: string): MonthNavigationOption[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    return {
      month,
      label: formatMonthName(month, locale),
    };
  });
}

export function filterMonthNavigationOptions(
  options: MonthNavigationOption[],
  query: string,
  locale: string,
): MonthNavigationOption[] {
  const normalizedQuery = normalizeMonthSearch(query, locale);
  if (!normalizedQuery) return options;

  return options.filter((option) =>
    normalizeMonthSearch(option.label, locale).startsWith(normalizedQuery)
  );
}

export function getAdjacentYearTarget(
  currentYear: number,
  availableYears: readonly number[],
  direction: MonthStepDirection,
): AdjacentYearTarget | null {
  const sortedYears = [...new Set(availableYears.filter(Number.isInteger))].sort((a, b) => a - b);

  if (direction === "previous") {
    let previousYear: number | null = null;
    for (const year of sortedYears) {
      if (year < currentYear) {
        previousYear = year;
      } else {
        break;
      }
    }
    return previousYear === null ? null : { direction: "previous", year: previousYear, month: 12 };
  }

  const nextYear = sortedYears.find((year) => year > currentYear);
  return nextYear === undefined ? null : { direction: "next", year: nextYear, month: 1 };
}

export function resolveMonthStep({
  currentYear,
  currentMonth,
  availableMonths,
  availableYears,
  direction,
}: {
  currentYear: number;
  currentMonth: number;
  availableMonths: readonly number[];
  availableYears: readonly number[];
  direction: MonthStepDirection;
}): MonthStepTarget | null {
  const sortedMonths = [...new Set(availableMonths.filter(Number.isInteger))].sort((a, b) => a - b);
  const currentIndex = sortedMonths.indexOf(currentMonth);
  if (currentIndex === -1) return null;

  if (direction === "previous") {
    if (currentIndex > 0) {
      return { kind: "month", month: sortedMonths[currentIndex - 1] };
    }
  } else if (currentIndex < sortedMonths.length - 1) {
    return { kind: "month", month: sortedMonths[currentIndex + 1] };
  }

  const adjacentYear = getAdjacentYearTarget(currentYear, availableYears, direction);
  return adjacentYear ? { kind: "year", ...adjacentYear } : null;
}

export function isPendingYearStepActive(
  pending: PendingYearStep | null,
  target: AdjacentYearTarget,
  now: number,
  windowMs = YEAR_STEP_CONFIRM_WINDOW_MS,
): boolean {
  if (!pending) return false;
  if (
    pending.direction !== target.direction ||
    pending.year !== target.year ||
    pending.month !== target.month
  ) {
    return false;
  }

  const elapsed = now - pending.armedAt;
  return elapsed >= 0 && elapsed <= windowMs;
}

export function advanceYearBoundaryStep(
  pending: PendingYearStep | null,
  target: AdjacentYearTarget,
  trigger: YearStepTrigger,
  now: number,
  windowMs = YEAR_STEP_CONFIRM_WINDOW_MS,
): YearBoundaryStepResult {
  if (isPendingYearStepActive(pending, target, now, windowMs)) {
    return { action: "confirm", target };
  }

  return {
    action: "arm",
    pending: {
      ...target,
      trigger,
      armedAt: now,
    },
  };
}

export function formatMonthStepShortcut(direction: MonthStepDirection, isMac: boolean): string {
  const arrow = direction === "previous" ? "←" : "→";
  return isMac ? `⌘⇧${arrow}` : `Ctrl+⇧+${arrow}`;
}

export function resolveCurrentMonthJump({
  currentYear,
  availableYears,
  calendarYear,
  calendarMonth,
}: {
  currentYear: number;
  availableYears: readonly number[];
  calendarYear: number;
  calendarMonth: number;
}): CurrentMonthJumpTarget | null {
  if (!Number.isInteger(calendarMonth) || calendarMonth < 1 || calendarMonth > 12) {
    return null;
  }
  if (currentYear === calendarYear) {
    return { kind: "month", month: calendarMonth };
  }
  if (availableYears.includes(calendarYear)) {
    return { kind: "year", year: calendarYear, month: calendarMonth };
  }
  return null;
}
