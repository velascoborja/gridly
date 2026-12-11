import { parseMoneyExpression, type MoneyExpressionErrorReason } from "./currency-input.ts";
import type { MonthData } from "./types";

/**
 * Month reconciliation ("Cuadre del mes"): compares what the user really holds
 * (account balances minus pending credit-card debt and the next-month home transfer
 * still in the account, plus income not yet received) with the month's ending balance
 * in Gridly. The draft lives only in memory.
 */

export interface ReconciliationLine {
  id: string;
  label: string;
  amount: string;
}

export interface ReconciliationDraft {
  accounts: ReconciliationLine[];
  cards: ReconciliationLine[];
  payslip: string;
  additionalPayslip: string;
  interests: string;
  /** "Casa (mes siguiente)": recorded this month, leaves the account next month. */
  homeExpense: string;
  /** Salary and extra pay are already included in the account balances. */
  payslipInAccount: boolean;
  /** Interest is already included in the account balances. */
  interestsInAccount: boolean;
  /** The home expense has already left the account. */
  homeExpensePaid: boolean;
  registerAdjustment: boolean;
}

export type ReconciliationMonth = Pick<
  MonthData,
  "month" | "payslip" | "additionalPayslip" | "interests" | "homeExpense" | "endingBalance"
>;

export interface ReconciliationValues {
  accounts: number[];
  cards: number[];
  payslip: number;
  additionalPayslip: number;
  interests: number;
  homeExpense: number;
  payslipInAccount: boolean;
  interestsInAccount: boolean;
  homeExpensePaid: boolean;
}

export interface ReconciliationResult {
  accountsTotal: number;
  cardsTotal: number;
  /** Income still to be received, added on top of the account balances. */
  pendingIncome: number;
  /** Expenses Gridly already counts that have not left the account yet. */
  pendingExpenses: number;
  realBalance: number;
  gridlyBalance: number;
  /** realBalance − gridlyBalance. Positive: more money than Gridly records. */
  difference: number;
  /** Account balance Gridly expects given the cards and pending items entered. */
  expectedAccounts: number;
  /** Account balance Gridly expects once confirmed field edits are applied. */
  expectedAccountsAfterApply: number;
  /** Change to Gridly's ending balance once the confirmed values are applied. */
  gridlyAdjustment: number;
  gridlyBalanceAfterApply: number;
  differenceAfterApply: number;
}

export type ReconciliationIncomeField = "payslip" | "additionalPayslip" | "interests";
export type ReconciliationField = ReconciliationIncomeField | "homeExpense";

export const RECONCILIATION_EXPENSE_FIELDS: readonly ReconciliationField[] = ["homeExpense"];

export interface ReconciliationFieldChange {
  field: ReconciliationField;
  from: number;
  to: number;
}

export interface ReconciliationAdjustment {
  type: "income" | "expense";
  amount: number;
}

export interface ReconciliationApplyPayload {
  payslip?: number;
  additionalPayslip?: number;
  interests?: number;
  homeExpense?: number;
  adjustment?: ReconciliationAdjustment & { label: string };
}

export type ReconciliationFieldError = MoneyExpressionErrorReason;

export interface ParsedReconciliationDraft {
  values: ReconciliationValues;
  errors: Record<string, ReconciliationFieldError>;
}

const CENT = 0.005;

export function roundCents(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function isZeroAmount(value: number): boolean {
  return Math.abs(value) < CENT;
}

export function hasExtraPayField(month: Pick<MonthData, "month" | "additionalPayslip">): boolean {
  return month.month === 6 || month.month === 12 || !isZeroAmount(month.additionalPayslip);
}

/** Text shown in an amount input for a stored amount: no grouping, locale decimal separator. */
export function formatAmountInput(value: number, locale: string): string {
  const rounded = roundCents(value);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return locale.startsWith("en") ? text : text.replace(".", ",");
}

export function formatCurrencyCents(amount: number, locale = "es"): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(isZeroAmount(amount) ? 0 : amount);
}

export function formatSignedCurrencyCents(amount: number, locale = "es"): string {
  const formatted = formatCurrencyCents(amount, locale);
  return amount >= CENT ? `+${formatted}` : formatted;
}

let lineSequence = 0;

export function createReconciliationLine(): ReconciliationLine {
  lineSequence += 1;
  return { id: `line-${lineSequence}`, label: "", amount: "" };
}

/**
 * Starts a draft from the month's forecast: salary already in the account, interest
 * still pending and the next-month home transfer not yet out of the account.
 */
export function createReconciliationDraft(month: ReconciliationMonth, locale: string): ReconciliationDraft {
  return {
    accounts: [createReconciliationLine()],
    cards: [createReconciliationLine()],
    payslip: formatAmountInput(month.payslip, locale),
    additionalPayslip: formatAmountInput(month.additionalPayslip, locale),
    interests: formatAmountInput(month.interests, locale),
    homeExpense: formatAmountInput(month.homeExpense, locale),
    payslipInAccount: true,
    interestsInAccount: false,
    homeExpensePaid: false,
    registerAdjustment: false,
  };
}

function parseOptionalAmount(text: string): { value: number } | { error: ReconciliationFieldError } {
  if (!text.trim()) return { value: 0 };
  const parsed = parseMoneyExpression(text);
  return parsed.ok ? { value: roundCents(parsed.value) } : { error: parsed.reason };
}

/**
 * Parses the draft's text inputs. Empty account and card rows count as 0; an empty
 * confirmed value falls back to the month's forecast so it changes nothing.
 */
export function parseReconciliationDraft(
  draft: ReconciliationDraft,
  month: ReconciliationMonth,
): ParsedReconciliationDraft {
  const errors: Record<string, ReconciliationFieldError> = {};

  const parseLines = (lines: ReconciliationLine[]) => lines.map((line) => {
    const parsed = parseOptionalAmount(line.amount);
    if ("error" in parsed) {
      errors[line.id] = parsed.error;
      return 0;
    }
    return parsed.value;
  });

  const parseConfirmed = (field: ReconciliationField) => {
    const text = draft[field];
    if (!text.trim()) return roundCents(month[field]);
    const parsed = parseOptionalAmount(text);
    if ("error" in parsed) {
      errors[field] = parsed.error;
      return roundCents(month[field]);
    }
    return parsed.value;
  };

  return {
    values: {
      accounts: parseLines(draft.accounts),
      cards: parseLines(draft.cards),
      payslip: parseConfirmed("payslip"),
      additionalPayslip: hasExtraPayField(month) ? parseConfirmed("additionalPayslip") : roundCents(month.additionalPayslip),
      interests: parseConfirmed("interests"),
      homeExpense: parseConfirmed("homeExpense"),
      payslipInAccount: draft.payslipInAccount,
      interestsInAccount: draft.interestsInAccount,
      homeExpensePaid: draft.homeExpensePaid,
    },
    errors,
  };
}

function sum(values: number[]): number {
  return roundCents(values.reduce((total, value) => total + value, 0));
}

export function computeReconciliation(
  month: ReconciliationMonth,
  values: ReconciliationValues,
): ReconciliationResult {
  const accountsTotal = sum(values.accounts);
  const cardsTotal = sum(values.cards);
  const pendingIncome = roundCents(
    (values.payslipInAccount ? 0 : values.payslip + values.additionalPayslip)
    + (values.interestsInAccount ? 0 : values.interests)
  );
  const pendingExpenses = roundCents(values.homeExpensePaid ? 0 : values.homeExpense);
  const realBalance = roundCents(accountsTotal - cardsTotal - pendingExpenses + pendingIncome);
  const gridlyBalance = roundCents(month.endingBalance);
  const difference = roundCents(realBalance - gridlyBalance);
  const gridlyAdjustment = roundCents(
    getReconciliationChanges(month, values).reduce((total, change) => total + balanceEffect(change), 0)
  );
  const gridlyBalanceAfterApply = roundCents(gridlyBalance + gridlyAdjustment);
  const expectedAccounts = roundCents(gridlyBalance + cardsTotal + pendingExpenses - pendingIncome);
  const expectedAccountsAfterApply = roundCents(
    gridlyBalanceAfterApply + cardsTotal + pendingExpenses - pendingIncome,
  );

  return {
    accountsTotal,
    cardsTotal,
    pendingIncome,
    pendingExpenses,
    realBalance,
    gridlyBalance,
    difference,
    expectedAccounts,
    expectedAccountsAfterApply,
    gridlyAdjustment,
    gridlyBalanceAfterApply,
    differenceAfterApply: roundCents(realBalance - gridlyBalanceAfterApply),
  };
}

/** How a confirmed change moves Gridly's ending balance: income raises it, expenses lower it. */
export function balanceEffect(change: ReconciliationFieldChange): number {
  const delta = change.to - change.from;
  return RECONCILIATION_EXPENSE_FIELDS.includes(change.field) ? -delta : delta;
}

/** Confirmed values that differ from what the month currently records. */
export function getReconciliationChanges(
  month: ReconciliationMonth,
  values: Pick<ReconciliationValues, ReconciliationField>,
): ReconciliationFieldChange[] {
  const fields: ReconciliationField[] = ["payslip", "additionalPayslip", "interests", "homeExpense"];
  return fields.flatMap((field) => {
    const from = roundCents(month[field]);
    const to = roundCents(values[field]);
    return isZeroAmount(to - from) ? [] : [{ field, from, to }];
  });
}

/** The entry that absorbs whatever difference remains once the confirmed values are applied. */
export function getReconciliationAdjustment(result: ReconciliationResult): ReconciliationAdjustment | null {
  if (isZeroAmount(result.differenceAfterApply)) return null;
  return {
    type: result.differenceAfterApply > 0 ? "income" : "expense",
    amount: roundCents(Math.abs(result.differenceAfterApply)),
  };
}

export function buildReconciliationApplyPayload(
  month: ReconciliationMonth,
  values: ReconciliationValues,
  options: { registerAdjustment: boolean; adjustmentLabel: string },
): ReconciliationApplyPayload | null {
  const payload: ReconciliationApplyPayload = {};
  for (const change of getReconciliationChanges(month, values)) {
    payload[change.field] = change.to;
  }
  if (options.registerAdjustment) {
    const adjustment = getReconciliationAdjustment(computeReconciliation(month, values));
    if (adjustment) payload.adjustment = { ...adjustment, label: options.adjustmentLabel };
  }
  return Object.keys(payload).length > 0 ? payload : null;
}
