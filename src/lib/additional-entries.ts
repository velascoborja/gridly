import type { AdditionalEntry, MonthData } from "@/lib/types";

export const ENTRY_AMOUNT_ERROR = "amount must be a finite number";

// `additional_entries.amount` is numeric(12, 2): anything at or above 1e10 overflows.
const MAX_ENTRY_AMOUNT = 1e10;

export function isValidEntryAmount(amount: unknown): amount is number {
  return typeof amount === "number" && Number.isFinite(amount) && Math.abs(amount) < MAX_ENTRY_AMOUNT;
}

export function sortAdditionalEntriesDesc(entries: AdditionalEntry[]) {
  return [...entries].sort((a, b) => {
    const amountDiff = b.amount - a.amount;
    return amountDiff !== 0 ? amountDiff : b.id - a.id;
  });
}

export function sumAdditionalEntries(entries: AdditionalEntry[]) {
  return entries.reduce((sum, entry) => sum + entry.amount, 0);
}

export function avgAdditionalEntriesPerMonth(
  months: MonthData[],
  type: "expense" | "income"
): number {
  const total = months.reduce((sum, m) => {
    if (type === "income") {
      return sum + sumAdditionalEntries(m.additionalIncomes);
    }
    const ungrouped = sumAdditionalEntries(m.additionalExpenses);
    const grouped = m.additionalExpenseGroups.reduce(
      (s, g) => s + sumAdditionalEntries(g.entries),
      0
    );
    return sum + ungrouped + grouped;
  }, 0);
  return total / 12;
}
