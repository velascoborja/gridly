import { isValidEntryAmount } from "./additional-entries.ts";
import { parseMoneyExpression } from "./currency-input.ts";

export const STATEMENT_MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (under Vercel 4.5 MB limit)
export const STATEMENT_MAX_ENTRIES = 250;
export const STATEMENT_MAX_TEXT_CHARS = 120_000;
export const STATEMENT_MAX_TITLE_LENGTH = 120;
export const STATEMENT_MAX_ENTRY_LABEL_LENGTH = 160;

export const STATEMENT_ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".xlsx",
  ".xls",
  ".csv",
  ".md",
  ".txt",
] as const;

export const STATEMENT_ACCEPT_ATTRIBUTE =
  ".pdf,.xlsx,.xls,.csv,.md,.txt,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,text/markdown,text/plain";

export type StatementFileFormat = "pdf" | "xlsx" | "xls" | "html-xls" | "csv" | "markdown";

export type StatementItemKind = "expense" | "refund" | "payment" | "ignored";

export type StatementWarningCode =
  | "non_eur_currency"
  | "total_mismatch"
  | "out_of_month_dates"
  | "possible_duplicates"
  | "truncated_document"
  | "refunds_included"
  | "payments_excluded";

export interface ScannedStatementItem {
  id: string;
  label: string;
  rawDescription: string | null;
  amount: number;
  date: string | null;
  kind: StatementItemKind;
  selected: boolean;
  outsideTargetMonth: boolean;
  possibleDuplicateOf: string | null;
  note: string | null;
}

export interface StatementScanResult {
  suggestedTitle: string;
  suggestedTagId: number | null;
  currency: string;
  reportedTotal: number | null;
  computedTotal: number;
  items: ScannedStatementItem[];
  warnings: StatementWarningCode[];
  fileFormat: StatementFileFormat;
}

export interface StatementImportEntryInput {
  label: string;
  amount: number;
}

export interface StatementImportPayload {
  label: string;
  tagId: number | null;
  entries: StatementImportEntryInput[];
}

export interface ExistingMonthExpenseRef {
  label: string;
  amount: number;
}

export interface StatementScannerTagOption {
  id: number;
  name: string;
}

export interface RawScannedStatementItem {
  label: string;
  rawDescription: string | null;
  amount: number;
  date: string | null;
  kind: StatementItemKind;
  note: string | null;
}

export interface RawScannedStatementOutput {
  suggestedTitle: string | null;
  suggestedTagId: number | null;
  currency: string;
  reportedTotal: number | null;
  items: RawScannedStatementItem[];
}

export interface BuildStatementScanResultInput {
  raw: RawScannedStatementOutput;
  filename: string;
  fileFormat: StatementFileFormat;
  truncated: boolean;
  targetYear: number;
  targetMonth: number;
  monthName: string;
  locale: string;
  availableTags: StatementScannerTagOption[];
  existingExpenses: ExistingMonthExpenseRef[];
}

export function buildStatementScanResult(
  input: BuildStatementScanResultInput
): StatementScanResult {
  const validTagIds = new Set(input.availableTags.map((t) => t.id));
  const suggestedTagId =
    input.raw.suggestedTagId !== null && validTagIds.has(input.raw.suggestedTagId)
      ? input.raw.suggestedTagId
      : null;

  const trimmedTitle = input.raw.suggestedTitle?.trim() ?? "";
  const suggestedTitle = trimmedTitle
    ? trimmedTitle.slice(0, STATEMENT_MAX_TITLE_LENGTH)
    : buildFallbackSectionTitle(input.filename, input.monthName, input.locale);

  const currency = (input.raw.currency?.trim().toUpperCase() || "EUR").slice(0, 10);
  const reportedTotal =
    input.raw.reportedTotal !== null &&
    Number.isFinite(input.raw.reportedTotal) &&
    input.raw.reportedTotal !== 0
      ? roundMoney(Math.abs(input.raw.reportedTotal))
      : null;

  const items: ScannedStatementItem[] = [];
  let hasPayments = false;
  let hasRefunds = false;
  let hasOutOfMonth = false;
  let hasDuplicates = false;

  for (const rawItem of input.raw.items) {
    if (items.length >= STATEMENT_MAX_ENTRIES) break;
    const cleanedLabel = rawItem.label
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, STATEMENT_MAX_ENTRY_LABEL_LENGTH);
    if (!cleanedLabel) continue;
    if (!Number.isFinite(rawItem.amount) || Math.abs(rawItem.amount) < 0.005) continue;

    const absAmount = roundMoney(Math.abs(rawItem.amount));
    if (absAmount === 0) continue;

    const amount = rawItem.kind === "refund" ? -absAmount : absAmount;
    const selected = rawItem.kind === "expense" || rawItem.kind === "refund";
    const date = normalizeStatementDate(rawItem.date);
    const outsideTargetMonth = isDateOutsideMonth(date, input.targetYear, input.targetMonth);
    const rawDescription = rawItem.rawDescription?.replace(/\s+/g, " ").trim() || null;
    const note = rawItem.note?.replace(/\s+/g, " ").trim() || null;

    const possibleDuplicateOf =
      rawItem.kind === "expense"
        ? findPossibleDuplicateLabel(
            { label: cleanedLabel, rawDescription, amount },
            input.existingExpenses
          )
        : null;

    if (rawItem.kind === "payment") hasPayments = true;
    if (rawItem.kind === "refund") hasRefunds = true;
    if (selected && outsideTargetMonth) hasOutOfMonth = true;
    if (selected && possibleDuplicateOf !== null) hasDuplicates = true;

    items.push({
      id: `stmt-${items.length + 1}`,
      label: cleanedLabel,
      rawDescription:
        rawDescription && rawDescription.toLowerCase() !== cleanedLabel.toLowerCase()
          ? rawDescription
          : null,
      amount,
      date,
      kind: rawItem.kind,
      selected,
      outsideTargetMonth,
      possibleDuplicateOf,
      note,
    });
  }

  const summary = computeSelectedStatementSummary(items, reportedTotal);

  const warnings: StatementWarningCode[] = [];
  if (currency !== "EUR") warnings.push("non_eur_currency");
  if (input.truncated) warnings.push("truncated_document");
  if (summary.matchesReportedTotal === false) warnings.push("total_mismatch");
  if (hasOutOfMonth) warnings.push("out_of_month_dates");
  if (hasDuplicates) warnings.push("possible_duplicates");
  if (hasRefunds) warnings.push("refunds_included");
  if (hasPayments) warnings.push("payments_excluded");

  return {
    suggestedTitle,
    suggestedTagId,
    currency,
    reportedTotal,
    computedTotal: summary.selectedTotal,
    items,
    warnings,
    fileFormat: input.fileFormat,
  };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Evaluates a statement row amount input, supporting expressions and negative
 * values (for card refunds/credits), while rejecting zero and invalid syntax.
 */
export function parseStatementAmountInput(
  raw: string
): { ok: true; value: number } | { ok: false } {
  const direct = parseMoneyExpression(raw);
  if (direct.ok) {
    const rounded = roundMoney(direct.value);
    return rounded !== 0 && isValidEntryAmount(rounded)
      ? { ok: true, value: rounded }
      : { ok: false };
  }
  if (direct.reason === "negative") {
    const negated = parseMoneyExpression(`-(${raw})`);
    if (negated.ok) {
      const rounded = roundMoney(-negated.value);
      return rounded !== 0 && isValidEntryAmount(rounded)
        ? { ok: true, value: rounded }
        : { ok: false };
    }
  }
  return { ok: false };
}

/**
 * Masks likely payment card numbers (13–19 digits, keeping last 4) and IBAN-like
 * identifiers in plain-text statement content before sending it to an LLM.
 */
export function redactSensitiveStatementText(text: string): string {
  // Mask IBAN patterns (e.g. ES91 2100 0418 4502 0005 1332)
  const withoutIbans = text.replace(
    /\b[A-Z]{2}\d{2}(?:[\s-]?[A-Z0-9]{4}){3,7}(?:[\s-]?[A-Z0-9]{1,4})?\b/g,
    "[IBAN]"
  );

  // Mask 13–19 digit card numbers separated by spaces, dashes, or contiguous digits, preserving last 4
  return withoutIbans.replace(
    /(?<!\d)(?:\d[\s-]?){9,15}(\d{4})(?!\d)/g,
    (match, last4: string) => {
      const digitsOnly = match.replace(/\D/g, "");
      if (digitsOnly.length < 13 || digitsOnly.length > 19) return match;
      return `****${last4}`;
    }
  );
}

export function normalizeStatementDate(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return trimmed;
}

export function isDateOutsideMonth(
  isoDate: string | null,
  targetYear: number,
  targetMonth: number
): boolean {
  if (!isoDate) return false;
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(isoDate);
  if (!match) return false;
  return Number(match[1]) !== targetYear || Number(match[2]) !== targetMonth;
}

function normalizeTextForComparison(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DUPLICATE_STOP_WORDS = new Set([
  "compra",
  "tarj",
  "tarjeta",
  "pago",
  "recibo",
  "cargo",
  "madrid",
  "barcelona",
  "espana",
  "spain",
  "paypal",
  "stripe",
  "apple",
  "google",
]);

function significantTokens(text: string): string[] {
  return normalizeTextForComparison(text)
    .split(" ")
    .filter((token) => token.length >= 3 && !DUPLICATE_STOP_WORDS.has(token));
}

export function findPossibleDuplicateLabel(
  candidate: { label: string; rawDescription?: string | null; amount: number },
  existingExpenses: ExistingMonthExpenseRef[]
): string | null {
  if (existingExpenses.length === 0) return null;
  const candidateNorm = normalizeTextForComparison(candidate.label);
  const candidateTokens = new Set([
    ...significantTokens(candidate.label),
    ...(candidate.rawDescription ? significantTokens(candidate.rawDescription) : []),
  ]);

  for (const existing of existingExpenses) {
    if (Math.abs(existing.amount - candidate.amount) > 0.01) continue;
    const existingNorm = normalizeTextForComparison(existing.label);
    if (!existingNorm) continue;

    if (
      candidateNorm &&
      (candidateNorm === existingNorm ||
        candidateNorm.includes(existingNorm) ||
        existingNorm.includes(candidateNorm))
    ) {
      return existing.label;
    }

    const existingTokens = significantTokens(existing.label);
    if (existingTokens.some((token) => candidateTokens.has(token))) {
      return existing.label;
    }
  }

  return null;
}

export interface StatementSummaryStats {
  selectedCount: number;
  selectedTotal: number;
  differenceFromReported: number | null;
  matchesReportedTotal: boolean | null;
}

export function computeSelectedStatementSummary(
  items: Array<{ selected: boolean; amount: number }>,
  reportedTotal: number | null
): StatementSummaryStats {
  let selectedCount = 0;
  let sum = 0;
  for (const item of items) {
    if (!item.selected) continue;
    selectedCount += 1;
    if (Number.isFinite(item.amount)) {
      sum += item.amount;
    }
  }
  const selectedTotal = roundMoney(sum);
  if (reportedTotal === null || !Number.isFinite(reportedTotal)) {
    return {
      selectedCount,
      selectedTotal,
      differenceFromReported: null,
      matchesReportedTotal: null,
    };
  }
  const differenceFromReported = roundMoney(selectedTotal - reportedTotal);
  return {
    selectedCount,
    selectedTotal,
    differenceFromReported,
    matchesReportedTotal: Math.abs(differenceFromReported) <= 0.01,
  };
}

export function buildFallbackSectionTitle(
  filename: string,
  monthName: string,
  locale: string
): string {
  const stem = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const basePrefix = locale === "en" ? "Card statement" : "Extracto tarjeta";
  const capitalizedMonth = monthName
    ? monthName.charAt(0).toUpperCase() + monthName.slice(1)
    : "";

  if (stem.length >= 3 && stem.length <= 48 && !/^(extracto|statement|movimientos|descarga|export|file|document)\d*$/i.test(stem)) {
    return stem.slice(0, STATEMENT_MAX_TITLE_LENGTH);
  }
  return capitalizedMonth ? `${basePrefix} · ${capitalizedMonth}` : basePrefix;
}

export function isSupportedStatementFilename(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return STATEMENT_ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export type ParseStatementImportPayloadResult =
  | { ok: true; value: StatementImportPayload }
  | { ok: false; error: string };

export function parseStatementImportPayload(
  body: unknown
): ParseStatementImportPayloadResult {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid request body" };
  }
  const raw = body as Record<string, unknown>;
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  if (!label) {
    return { ok: false, error: "label is required" };
  }
  if (label.length > STATEMENT_MAX_TITLE_LENGTH) {
    return { ok: false, error: `label must be at most ${STATEMENT_MAX_TITLE_LENGTH} characters` };
  }

  let tagId: number | null = null;
  if (raw.tagId !== undefined && raw.tagId !== null) {
    if (typeof raw.tagId !== "number" || !Number.isInteger(raw.tagId) || raw.tagId <= 0) {
      return { ok: false, error: "Invalid tagId" };
    }
    tagId = raw.tagId;
  }

  if (!Array.isArray(raw.entries) || raw.entries.length === 0) {
    return { ok: false, error: "At least one entry is required" };
  }
  if (raw.entries.length > STATEMENT_MAX_ENTRIES) {
    return { ok: false, error: `At most ${STATEMENT_MAX_ENTRIES} entries can be imported at once` };
  }

  const entries: StatementImportEntryInput[] = [];
  for (let i = 0; i < raw.entries.length; i++) {
    const item = raw.entries[i];
    if (!item || typeof item !== "object") {
      return { ok: false, error: `entries[${i}] must be an object` };
    }
    const itemObj = item as Record<string, unknown>;
    const entryLabel = typeof itemObj.label === "string" ? itemObj.label.trim() : "";
    if (!entryLabel) {
      return { ok: false, error: `entries[${i}].label is required` };
    }
    if (entryLabel.length > STATEMENT_MAX_ENTRY_LABEL_LENGTH) {
      return {
        ok: false,
        error: `entries[${i}].label must be at most ${STATEMENT_MAX_ENTRY_LABEL_LENGTH} characters`,
      };
    }
    if (!isValidEntryAmount(itemObj.amount) || itemObj.amount === 0) {
      return { ok: false, error: `entries[${i}].amount must be a non-zero finite number` };
    }
    entries.push({
      label: entryLabel,
      amount: roundMoney(itemObj.amount),
    });
  }

  return { ok: true, value: { label, tagId, entries } };
}
