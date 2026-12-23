import type { YearOption } from "@/lib/types";

export function getNextCreatableYear(existingYears: number[], fallbackYear: number): number {
  if (existingYears.length === 0) {
    return fallbackYear;
  }

  return Math.max(fallbackYear, Math.max(...existingYears) + 1);
}

export function pickDefaultYear(availableYears: number[], currentYear: number): number {
  if (availableYears.includes(currentYear)) return currentYear;
  if (availableYears.length === 0) return currentYear;

  return Math.max(...availableYears);
}

export function getGridlyYears(options: YearOption[]): number[] {
  return options.filter((option) => option.source === "gridly").map((option) => option.year);
}

export function getNextCreatableYearFromOptions(options: YearOption[], fallbackYear: number): number {
  return getNextCreatableYear(getGridlyYears(options), fallbackYear);
}

export function pickDefaultYearOption(options: YearOption[], currentYear: number): YearOption {
  const current = options.find((option) => option.year === currentYear && option.source === "gridly");
  if (current) return current;

  const gridlyOptions = options.filter((option) => option.source === "gridly");
  if (gridlyOptions.length > 0) {
    return gridlyOptions.reduce((latest, option) => option.year > latest.year ? option : latest);
  }

  return { year: currentYear, source: "gridly" };
}

export interface AppRedirectInput {
  userYears: number[];
  currentYear: number;
  currentMonth: number;
  lastWrappedYearSeen: number | null;
}

export function shouldAutoOpenWrapped({
  userYears,
  currentYear,
  currentMonth,
  lastWrappedYearSeen,
}: AppRedirectInput): boolean {
  const previousYear = currentYear - 1;
  const inWrappedWindow = currentMonth <= 3 || !userYears.includes(currentYear);
  return (
    inWrappedWindow &&
    userYears.includes(previousYear) &&
    (lastWrappedYearSeen === null || lastWrappedYearSeen < previousYear)
  );
}

export function resolveAppRedirectPath(input: AppRedirectInput): string {
  const { userYears, currentYear, currentMonth } = input;
  if (userYears.length === 0) {
    return `/setup/${currentYear}`;
  }

  if (shouldAutoOpenWrapped(input)) {
    return `/${currentYear - 1}/wrapped?auto=1`;
  }

  const targetYear = pickDefaultYear(userYears, currentYear);
  if (targetYear !== currentYear) {
    return `/${targetYear}/summary${targetYear < currentYear ? "?yearEnded=1" : ""}`;
  }
  return `/${targetYear}/${currentMonth}`;
}
