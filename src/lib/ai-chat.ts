import { parseYearRoutePathname, type YearRouteView } from "./year-routes.ts";

export const READ_MCP_TOOL_NAMES = [
  "list_years",
  "get_year_summary",
  "get_month",
  "list_entries",
  "list_tags",
  "get_evolution",
] as const;

export const WRITE_MCP_TOOL_NAMES = [
  "add_entry",
  "update_entry",
  "delete_entry",
  "update_expense_group",
  "update_month",
  "update_recurring_expense",
  "update_year_config",
  "update_recurring_templates",
  "create_tag",
  "create_historical_year",
  "update_historical_year",
  "delete_historical_year",
] as const;

export const HISTORICAL_YEAR_WRITE_TOOL_NAMES = [
  "create_historical_year",
  "update_historical_year",
  "delete_historical_year",
] as const;

export const METRICS_TOOL_NAME = "show_metrics" as const;

export type ReadMcpToolName = (typeof READ_MCP_TOOL_NAMES)[number];
export type WriteMcpToolName = (typeof WRITE_MCP_TOOL_NAMES)[number];

export function isReadMcpTool(name: string): name is ReadMcpToolName {
  return (READ_MCP_TOOL_NAMES as readonly string[]).includes(name);
}

export function isWriteMcpTool(name: string): name is WriteMcpToolName {
  return (WRITE_MCP_TOOL_NAMES as readonly string[]).includes(name);
}

export function isHistoricalYearWriteTool(name: string): boolean {
  return (HISTORICAL_YEAR_WRITE_TOOL_NAMES as readonly string[]).includes(name);
}

/** Where an assistant turn comes from: the in-app chat or the Telegram bot. */
export type AssistantChannel = "web" | "telegram";

export interface ChatScreenContext {
  locale: "es" | "en";
  currentYear: number | null;
  currentMonth: number | null;
  view: YearRouteView | "help";
  availableYears: number[];
}

export interface MetricCardItem {
  label: string;
  value: string;
  tone?: "neutral" | "positive" | "negative";
}

export interface WriteActionFieldChange {
  field: string;
  before: number | boolean | string | null;
  after: number | boolean | string | null;
}

export interface WriteActionTemplateChanges {
  added: Array<{ label: string; amount: number }>;
  updated: Array<{
    label: string;
    beforeLabel?: string;
    beforeAmount?: number;
    afterAmount?: number;
  }>;
  removed: Array<{ label: string; amount: number }>;
}

export interface WriteActionPreview {
  toolName: WriteMcpToolName;
  valid: boolean;
  validationError?: string;
  summary: {
    year?: number;
    month?: number;
    fromMonth?: number;
    toMonth?: number;
    label?: string;
    entryType?: "income" | "expense";
    amount?: number;
    previousAmount?: number;
    tag?: { name: string; color: string } | null;
    group?: string | null;
    isInvestment?: boolean;
    isRecurring?: boolean;
    tagAppliedToWholeSeries?: boolean;
    tagAppliedToGroupEntries?: boolean;
    fieldsChanged?: WriteActionFieldChange[];
    templateChanges?: WriteActionTemplateChanges;
    historicalSummary?: {
      startingBalance: number;
      finalBalance: number;
      savedAmount: number;
      investedAmount: number;
      interestsEarned: number;
      savingsRate: number | null;
    };
    tagName?: string;
    tagColor?: string;
  };
  impact?: {
    scope: "month" | "months" | "historical" | "none";
    year?: number;
    month?: number;
    savingsBefore?: number;
    savingsAfter?: number;
    endingBalanceBefore?: number;
    endingBalanceAfter?: number;
    affectedMonthCount?: number;
    yearFinalBalanceBefore?: number;
    yearFinalBalanceAfter?: number;
  };
  warnings?: string[];
}

export function formatExactCurrency(amount: number, locale = "es"): string {
  const intlLocale = locale === "en" ? "en-US" : "es-ES";
  return new Intl.NumberFormat(intlLocale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export interface ResolvedGridlyLink {
  href: string;
  parsed: NonNullable<ReturnType<typeof parseYearRoutePathname>>;
}

/**
 * Accepts only safe internal Gridly routes matching `parseYearRoutePathname`
 * (optionally prefixed with `/es` or `/en`). Blocks external URLs, protocol
 * links (`javascript:`, `mailto:`, etc.) and protocol-relative links (`//`).
 */
export function resolveSafeGridlyHref(rawHref: string | undefined): ResolvedGridlyLink | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (/[\s<>]/.test(trimmed)) return null;

  const [pathnameOnly] = trimmed.split(/[?#]/);
  const withoutLocale = pathnameOnly.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";
  const parsed = parseYearRoutePathname(withoutLocale);
  if (!parsed) return null;

  if (parsed.month !== null && (parsed.month < 1 || parsed.month > 12)) return null;
  if (parsed.year !== null && (parsed.year < 1900 || parsed.year > 2200)) return null;

  return { href: withoutLocale, parsed };
}

/**
 * Extracts normalized tool name from an AI SDK UIMessage part (`tool-<name>` or `dynamic-tool`).
 */
export function getToolNameFromPart(part: { type: string; toolName?: string }): string | null {
  if (part.type === "dynamic-tool" && typeof part.toolName === "string") {
    return part.toolName;
  }
  if (part.type.startsWith("tool-") && part.type.length > 5) {
    return part.type.slice(5);
  }
  return null;
}

/**
 * Extracts structured JSON payload from an MCP tool result returned through `@ai-sdk/mcp`.
 * MCP tools return `{ content: [{ type: "text", text: "..." }], isError?: boolean }`.
 */
export function parseMcpToolOutput(output: unknown): { isError: boolean; data: Record<string, unknown> | null; errorText: string | null } {
  if (!output || typeof output !== "object") {
    return { isError: false, data: null, errorText: null };
  }
  const obj = output as Record<string, unknown>;
  const isError = obj.isError === true;

  if (Array.isArray(obj.content)) {
    const firstText = obj.content.find(
      (item): item is { type: string; text: string } =>
        Boolean(item) && typeof item === "object" && (item as Record<string, unknown>).type === "text" && typeof (item as Record<string, unknown>).text === "string"
    );
    if (firstText) {
      if (isError) {
        return { isError: true, data: null, errorText: firstText.text };
      }
      try {
        const parsed = JSON.parse(firstText.text);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return { isError: false, data: parsed as Record<string, unknown>, errorText: null };
        }
      } catch {
        return { isError, data: null, errorText: isError ? firstText.text : null };
      }
    }
  }

  return { isError, data: obj, errorText: isError && typeof obj.error === "string" ? obj.error : null };
}

export function extractAffectedYearsFromWrite(
  toolName: string,
  input: unknown,
  output: unknown
): { years: number[]; tagCreated: boolean } {
  const years = new Set<number>();
  if (toolName === "create_tag") {
    return { years: [], tagCreated: true };
  }
  if (isHistoricalYearWriteTool(toolName)) {
    return { years: [], tagCreated: false };
  }

  if (input && typeof input === "object") {
    const y = (input as Record<string, unknown>).year;
    if (typeof y === "number" && Number.isInteger(y)) years.add(y);
  }

  const parsed = parseMcpToolOutput(output);
  if (parsed.data) {
    const data = parsed.data;
    if (typeof data.year === "number") years.add(data.year);
    const entry = data.entry as Record<string, unknown> | undefined;
    if (entry && typeof entry.year === "number") years.add(entry.year);
    const deleted = data.deleted as Record<string, unknown> | undefined;
    if (deleted && typeof deleted.year === "number") years.add(deleted.year);
    const group = data.group as Record<string, unknown> | undefined;
    if (group && typeof group.year === "number") years.add(group.year);
    const monthObj = data.month as Record<string, unknown> | undefined;
    if (monthObj && typeof monthObj.year === "number") years.add(monthObj.year);
    const recurring = data.recurringExpense as Record<string, unknown> | undefined;
    if (recurring && typeof recurring.year === "number") years.add(recurring.year);
    if (Array.isArray(data.months)) {
      for (const m of data.months) {
        if (m && typeof m === "object" && typeof (m as Record<string, unknown>).year === "number") {
          years.add((m as Record<string, unknown>).year as number);
        }
      }
    }
  }

  return { years: [...years].sort((a, b) => a - b), tagCreated: false };
}

export interface StarterSuggestion {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  mobileLabel: string;
}

export function getSuggestedPreviousMonth(
  currentYear: number,
  currentMonth: number
): { year: number; month: number } {
  if (currentMonth > 1) return { year: currentYear, month: currentMonth - 1 };
  return { year: currentYear, month: 1 };
}
