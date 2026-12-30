// Pure Markdown formatters for Telegram write-action confirmations, results
// and compact conversation history notes. Reuses the same WriteActionPreview
// and Assistant.actions translation keys as the web WriteConfirmationCard.

import {
  formatExactCurrency,
  isHistoricalYearWriteTool,
  parseMcpToolOutput,
  type WriteActionPreview,
  type WriteMcpToolName,
} from "./ai-chat.ts";
import { formatMonthName } from "./utils.ts";
import { buildEvolutionHref, buildYearMonthHref, buildYearSummaryHref } from "./year-routes.ts";

export type ActionTranslator = (key: string, values?: Record<string, string | number>) => string;

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

export function getTelegramWriteActionTitle(
  tActions: ActionTranslator,
  toolName: WriteMcpToolName,
  entryType?: "income" | "expense"
): string {
  switch (toolName) {
    case "add_entry":
      return entryType === "income" ? tActions("addIncome") : tActions("addExpense");
    case "update_entry":
      return tActions("updateEntry");
    case "delete_entry":
      return tActions("deleteEntry");
    case "update_expense_group":
      return tActions("updateExpenseGroup");
    case "update_month":
      return tActions("updateMonth");
    case "update_recurring_expense":
      return tActions("updateRecurringExpense");
    case "update_year_config":
      return tActions("updateYearConfig");
    case "update_recurring_templates":
      return tActions("updateRecurringTemplates");
    case "create_tag":
      return tActions("createTag");
    case "create_historical_year":
      return tActions("createHistoricalYear");
    case "update_historical_year":
      return tActions("updateHistoricalYear");
    case "delete_historical_year":
      return tActions("deleteHistoricalYear");
  }
}

function formatFieldValue(
  tActions: ActionTranslator,
  field: string,
  value: number | boolean | string | null,
  locale: "es" | "en"
): string {
  if (value === null || value === "") return tActions("fields.none");
  if (typeof value === "boolean") return value ? tActions("fields.yes") : tActions("fields.no");
  if (typeof value === "number") {
    if (field === "interestRate" || field === "savingsRate") {
      return `${(value * 100).toLocaleString(locale === "en" ? "en-US" : "es-ES", {
        maximumFractionDigits: 2,
      })} %`;
    }
    if (field === "month") {
      return capitalize(formatMonthName(value, locale));
    }
    if (field === "year") {
      return String(value);
    }
    return formatExactCurrency(value, locale);
  }
  return value;
}

function resolveHeadlineDetails(
  preview: WriteActionPreview,
  rawInput: Record<string, unknown>,
  locale: "es" | "en",
  tActions: ActionTranslator
): {
  title: string;
  label?: string;
  amount?: number;
  year?: number;
  month?: number;
  fromMonthName?: string;
} {
  const entryType =
    preview.summary.entryType ??
    (rawInput.type === "income" || rawInput.type === "expense" ? rawInput.type : undefined);
  const title = getTelegramWriteActionTitle(tActions, preview.toolName, entryType);
  const label =
    preview.summary.label ??
    preview.summary.tagName ??
    (typeof rawInput.label === "string" ? rawInput.label : undefined) ??
    (typeof rawInput.name === "string" ? rawInput.name : undefined);
  const amount =
    preview.summary.amount ?? (typeof rawInput.amount === "number" ? rawInput.amount : undefined);
  const year =
    preview.summary.year ?? (typeof rawInput.year === "number" ? rawInput.year : undefined);
  const month =
    preview.summary.month ?? (typeof rawInput.month === "number" ? rawInput.month : undefined);
  const fromMonthName =
    preview.summary.fromMonth !== undefined
      ? formatMonthName(preview.summary.fromMonth, locale)
      : undefined;

  return { title, label, amount, year, month, fromMonthName };
}

function buildCompactDescriptor(
  preview: WriteActionPreview,
  rawInput: Record<string, unknown>,
  locale: "es" | "en",
  tActions: ActionTranslator
): string {
  const { label, amount, year, month, fromMonthName } = resolveHeadlineDetails(
    preview,
    rawInput,
    locale,
    tActions
  );
  const parts: string[] = [];
  if (label) parts.push(`**${label}**`);
  if (amount !== undefined) parts.push(`**${formatExactCurrency(amount, locale)}**`);
  if (
    preview.summary.fromMonth !== undefined &&
    year !== undefined &&
    fromMonthName &&
    (preview.toolName === "update_year_config" ||
      preview.toolName === "update_recurring_templates")
  ) {
    parts.push(tActions("monthsRange", { fromMonth: fromMonthName, year }));
  } else if (month !== undefined && year !== undefined) {
    parts.push(`${capitalize(formatMonthName(month, locale))} ${year}`);
  } else if (isHistoricalYearWriteTool(preview.toolName) && year !== undefined) {
    parts.push(`**${year}**`);
  }
  return parts.join(" · ");
}

/**
 * Formats a WriteActionPreview into a concise mobile-friendly Telegram message.
 * When `preview.valid` is false, renders the validation error without an expiry note.
 */
export function formatTelegramWritePreviewMarkdown(input: {
  preview: WriteActionPreview;
  rawInput: Record<string, unknown>;
  locale: "es" | "en";
  tActions: ActionTranslator;
  expiresNote?: string;
}): string {
  const { preview, rawInput, locale, tActions, expiresNote } = input;
  const { title, label, amount, year, month, fromMonthName } = resolveHeadlineDetails(
    preview,
    rawInput,
    locale,
    tActions
  );

  if (!preview.valid) {
    const lines = [`⚠️ **${title} · ${tActions("failed")}**`];
    if (preview.validationError) {
      lines.push("", preview.validationError);
    }
    return lines.join("\n");
  }

  const lines: string[] = [`**${title} · ${tActions("needsConfirmation")}**`];

  const headlineParts: string[] = [];
  if (label) headlineParts.push(`**${label}**`);
  if (amount !== undefined) headlineParts.push(`**${formatExactCurrency(amount, locale)}**`);
  if (headlineParts.length === 0 && isHistoricalYearWriteTool(preview.toolName) && year !== undefined) {
    headlineParts.push(`**${year}**`);
  }
  if (headlineParts.length > 0) {
    lines.push("", headlineParts.join(" · "));
  }

  const bullets: string[] = [];
  if (
    preview.summary.fromMonth !== undefined &&
    year !== undefined &&
    fromMonthName &&
    (preview.toolName === "update_year_config" ||
      preview.toolName === "update_recurring_templates")
  ) {
    bullets.push(`- ${tActions("monthsRange", { fromMonth: fromMonthName, year })}`);
  } else if (month !== undefined && year !== undefined) {
    bullets.push(`- ${tActions("fields.month")}: ${capitalize(formatMonthName(month, locale))} ${year}`);
  }

  if (preview.summary.group) {
    bullets.push(`- ${preview.summary.group}`);
  }
  if (preview.summary.tag) {
    bullets.push(`- ${tActions("fields.tag")}: ${preview.summary.tag.name}`);
  }
  if (preview.toolName === "add_entry" && preview.summary.isInvestment) {
    bullets.push(`- ${tActions("fields.isInvestment")}: ${tActions("fields.yes")}`);
  }
  if (preview.toolName === "add_entry" && preview.summary.isRecurring) {
    bullets.push(`- ${tActions("fields.isRecurring")}: ${tActions("fields.yes")}`);
  }

  if (preview.summary.historicalSummary) {
    const hs = preview.summary.historicalSummary;
    bullets.push(`- ${tActions("fields.startingBalance")}: **${formatExactCurrency(hs.startingBalance, locale)}**`);
    bullets.push(`- ${tActions("fields.finalBalance")}: **${formatExactCurrency(hs.finalBalance, locale)}**`);
    bullets.push(`- ${tActions("fields.investedAmount")}: **${formatExactCurrency(hs.investedAmount, locale)}**`);
    if (hs.interestsEarned > 0) {
      bullets.push(`- ${tActions("fields.interestsEarned")}: **${formatExactCurrency(hs.interestsEarned, locale)}**`);
    }
    if (hs.savingsRate !== null) {
      bullets.push(`- ${tActions("fields.savingsRate")}: **${formatFieldValue(tActions, "savingsRate", hs.savingsRate, locale)}**`);
    }
  }

  if (preview.summary.fieldsChanged && preview.summary.fieldsChanged.length > 0) {
    for (const change of preview.summary.fieldsChanged) {
      const before = formatFieldValue(tActions, change.field, change.before, locale);
      const after = formatFieldValue(tActions, change.field, change.after, locale);
      bullets.push(`- ${tActions(`fields.${change.field}`)}: ~~${before}~~ → **${after}**`);
    }
  }

  if (preview.summary.templateChanges) {
    for (const item of preview.summary.templateChanges.added) {
      bullets.push(
        `- ${tActions("templateAdded", { label: item.label })}: **${formatExactCurrency(item.amount, locale)}**`
      );
    }
    for (const item of preview.summary.templateChanges.updated) {
      const amountPart =
        item.afterAmount !== undefined
          ? item.beforeAmount !== undefined
            ? `: ~~${formatExactCurrency(item.beforeAmount, locale)}~~ → **${formatExactCurrency(item.afterAmount, locale)}**`
            : `: **${formatExactCurrency(item.afterAmount, locale)}**`
          : "";
      bullets.push(`- ${tActions("templateUpdated", { label: item.label })}${amountPart}`);
    }
    for (const item of preview.summary.templateChanges.removed) {
      bullets.push(
        `- ${tActions("templateRemoved", { label: item.label })}: ~~${formatExactCurrency(item.amount, locale)}~~`
      );
    }
  }

  const impact = preview.impact;
  if (
    impact?.scope === "month" &&
    impact.month !== undefined &&
    impact.savingsBefore !== undefined &&
    impact.savingsAfter !== undefined
  ) {
    bullets.push(
      `- ${tActions("monthSavingsImpact", { month: formatMonthName(impact.month, locale) })} ${formatExactCurrency(impact.savingsBefore, locale)} → **${formatExactCurrency(impact.savingsAfter, locale)}**`
    );
  } else if (
    impact?.scope === "months" &&
    impact.year !== undefined &&
    impact.yearFinalBalanceBefore !== undefined &&
    impact.yearFinalBalanceAfter !== undefined
  ) {
    bullets.push(
      `- ${tActions("yearBalanceImpact", { year: impact.year })} ${formatExactCurrency(impact.yearFinalBalanceBefore, locale)} → **${formatExactCurrency(impact.yearFinalBalanceAfter, locale)}**`
    );
  } else if (
    impact?.scope === "historical" &&
    impact.year !== undefined &&
    impact.savingsAfter !== undefined
  ) {
    const valuePart =
      impact.savingsBefore !== undefined
        ? `${formatExactCurrency(impact.savingsBefore, locale)} → **${formatExactCurrency(impact.savingsAfter, locale)}**`
        : `**${formatExactCurrency(impact.savingsAfter, locale)}**`;
    bullets.push(`- ${tActions("yearSavingsImpact", { year: impact.year })} ${valuePart}`);
  }

  if (bullets.length > 0) {
    if (headlineParts.length === 0) lines.push("");
    lines.push(...bullets);
  }

  const notes: string[] = [];
  if (preview.summary.tagAppliedToWholeSeries) {
    notes.push(`*${tActions("tagSeriesNote")}*`);
  }
  if (preview.summary.tagAppliedToGroupEntries) {
    notes.push(`*${tActions("tagGroupNote")}*`);
  }
  if (preview.warnings && preview.warnings.length > 0 && fromMonthName) {
    for (const warningKey of preview.warnings) {
      if (warningKey === "overwritesManualMonthEdits") {
        notes.push(`*${tActions("warningOverwritesManual", { fromMonth: fromMonthName })}*`);
      } else if (warningKey === "recreatesMonthlyRecurringCopies") {
        notes.push(`*${tActions("warningRecreatesRecurring", { fromMonth: fromMonthName })}*`);
      } else {
        notes.push(`*${warningKey}*`);
      }
    }
  }
  if (expiresNote) {
    notes.push(`*${expiresNote}*`);
  }
  if (notes.length > 0) {
    lines.push("", ...notes);
  }

  return lines.join("\n");
}

/** Formats the edited confirmation message after a write succeeds. */
export function formatTelegramWriteAppliedMarkdown(input: {
  preview: WriteActionPreview;
  rawInput: Record<string, unknown>;
  toolOutput: unknown;
  locale: "es" | "en";
  tActions: ActionTranslator;
}): string {
  const { preview, rawInput, toolOutput, locale, tActions } = input;
  const { title } = resolveHeadlineDetails(preview, rawInput, locale, tActions);
  const descriptor = buildCompactDescriptor(preview, rawInput, locale, tActions);
  const parsed = parseMcpToolOutput(toolOutput);
  const data = parsed.data;

  const isHistorical = isHistoricalYearWriteTool(preview.toolName);
  const historicalObj =
    data?.historicalYear && typeof data.historicalYear === "object"
      ? (data.historicalYear as Record<string, unknown>)
      : data?.deleted && typeof data.deleted === "object"
        ? (data.deleted as Record<string, unknown>)
        : null;

  const monthsList = Array.isArray(data?.months)
    ? (data.months as Array<Record<string, unknown>>)
    : [];
  const firstMonth = monthsList[0];
  const singleMonthObj =
    (data?.month && typeof data.month === "object"
      ? (data.month as Record<string, unknown>)
      : null) ?? firstMonth;

  const savedYear =
    (typeof historicalObj?.year === "number" ? historicalObj.year : undefined) ??
    (typeof singleMonthObj?.year === "number" ? singleMonthObj.year : undefined) ??
    (typeof data?.year === "number" ? data.year : undefined) ??
    preview.summary.year ??
    (typeof rawInput.newYear === "number" ? rawInput.newYear : undefined) ??
    (typeof rawInput.year === "number" ? rawInput.year : undefined);
  const savedMonth =
    (typeof singleMonthObj?.month === "number" ? singleMonthObj.month : undefined) ??
    preview.summary.month ??
    (typeof rawInput.month === "number" ? rawInput.month : undefined);

  const savedSavings =
    typeof singleMonthObj?.savings === "number" ? singleMonthObj.savings : undefined;
  const savedHistoricalSavings =
    preview.toolName !== "delete_historical_year" && typeof historicalObj?.savedAmount === "number"
      ? historicalObj.savedAmount
      : undefined;
  const savedYearBalance =
    typeof data?.yearFinalBalance === "number" ? data.yearFinalBalance : undefined;

  const lines: string[] = [`✅ **${title} · ${tActions("saved")}**`];
  if (descriptor) {
    lines.push("", descriptor);
  }

  const bullets: string[] = [];
  if (savedSavings !== undefined && savedMonth !== undefined && monthsList.length <= 1) {
    bullets.push(
      `- ${tActions("monthSavingsImpact", { month: formatMonthName(savedMonth, locale) })} **${formatExactCurrency(savedSavings, locale)}**`
    );
  }
  if (savedHistoricalSavings !== undefined && savedYear !== undefined) {
    bullets.push(
      `- ${tActions("yearSavingsImpact", { year: savedYear })} **${formatExactCurrency(savedHistoricalSavings, locale)}**`
    );
  }
  if (savedYearBalance !== undefined && savedYear !== undefined) {
    bullets.push(
      `- ${tActions("yearBalanceImpact", { year: savedYear })} **${formatExactCurrency(savedYearBalance, locale)}**`
    );
  }
  if (bullets.length > 0) {
    if (!descriptor) lines.push("");
    lines.push(...bullets);
  }

  if (isHistorical) {
    const href = buildEvolutionHref(undefined);
    lines.push("", `[${tActions("viewEvolution")}](${href})`);
  } else if (savedYear !== undefined && savedMonth !== undefined && monthsList.length <= 1) {
    const href = buildYearMonthHref(undefined, savedYear, savedMonth);
    lines.push("", `[${tActions("viewMonth", { month: formatMonthName(savedMonth, locale) })}](${href})`);
  } else if (savedYear !== undefined) {
    const href = buildYearSummaryHref(undefined, savedYear);
    lines.push("", `[${tActions("viewYear", { year: savedYear })}](${href})`);
  }

  return lines.join("\n");
}

/** Formats the edited confirmation message when the user taps Cancel. */
export function formatTelegramWriteCancelledMarkdown(input: {
  preview: WriteActionPreview;
  rawInput: Record<string, unknown>;
  locale: "es" | "en";
  tActions: ActionTranslator;
}): string {
  const { preview, rawInput, locale, tActions } = input;
  const { title } = resolveHeadlineDetails(preview, rawInput, locale, tActions);
  const descriptor = buildCompactDescriptor(preview, rawInput, locale, tActions);
  const lines = [`❌ **${title} · ${tActions("cancelled")}**`];
  if (descriptor) lines.push("", descriptor);
  return lines.join("\n");
}

/** Formats the edited confirmation message when executing the write returns an error. */
export function formatTelegramWriteFailedMarkdown(input: {
  preview: WriteActionPreview;
  rawInput: Record<string, unknown>;
  errorMessage: string | null;
  locale: "es" | "en";
  tActions: ActionTranslator;
}): string {
  const { preview, rawInput, errorMessage, locale, tActions } = input;
  const { title } = resolveHeadlineDetails(preview, rawInput, locale, tActions);
  const lines = [`⚠️ **${title} · ${tActions("failed")}**`];
  if (errorMessage) lines.push("", errorMessage);
  return lines.join("\n");
}

/** Plain-text single-line summary saved in conversation history so follow-up turns have context. */
export function summarizeTelegramWriteForHistory(input: {
  status: "proposed" | "applied" | "cancelled" | "failed";
  preview: WriteActionPreview;
  rawInput: Record<string, unknown>;
  locale: "es" | "en";
  tActions: ActionTranslator;
  errorMessage?: string | null;
}): string {
  const { status, preview, rawInput, locale, tActions, errorMessage } = input;
  const { title } = resolveHeadlineDetails(preview, rawInput, locale, tActions);
  const descriptor = buildCompactDescriptor(preview, rawInput, locale, tActions).replace(/\*\*/g, "");
  const statusLabel =
    status === "proposed"
      ? tActions("needsConfirmation")
      : status === "applied"
        ? tActions("saved")
        : status === "cancelled"
          ? tActions("cancelled")
          : tActions("failed");
  const base = descriptor ? `${title} (${statusLabel}): ${descriptor}` : `${title} (${statusLabel})`;
  return errorMessage ? `${base} — ${errorMessage}` : base;
}
