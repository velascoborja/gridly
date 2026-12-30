"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatExactCurrency,
  isHistoricalYearWriteTool,
  parseMcpToolOutput,
  resolveSafeGridlyHref,
  type ResolvedGridlyLink,
  type WriteActionPreview,
  type WriteMcpToolName,
} from "@/lib/ai-chat";
import { TAG_COLORS } from "@/lib/tags";
import { buildEvolutionHref, buildYearMonthHref, buildYearSummaryHref } from "@/lib/year-routes";
import { cn, formatMonthName } from "@/lib/utils";

const previewCache = new Map<string, WriteActionPreview>();

interface ToolPartLike {
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: {
    id: string;
    approved?: boolean;
    reason?: string;
  };
}

interface Props {
  toolName: WriteMcpToolName;
  part: ToolPartLike;
  onRespond: (approvalId: string, approved: boolean, reason?: string) => void;
  onNavigate: (link: ResolvedGridlyLink) => void;
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function getActionTitle(
  t: ReturnType<typeof useTranslations<"Assistant">>,
  toolName: WriteMcpToolName,
  entryType?: "income" | "expense"
): string {
  switch (toolName) {
    case "add_entry":
      return entryType === "income" ? t("actions.addIncome") : t("actions.addExpense");
    case "update_entry":
      return t("actions.updateEntry");
    case "delete_entry":
      return t("actions.deleteEntry");
    case "update_expense_group":
      return t("actions.updateExpenseGroup");
    case "update_month":
      return t("actions.updateMonth");
    case "update_recurring_expense":
      return t("actions.updateRecurringExpense");
    case "update_year_config":
      return t("actions.updateYearConfig");
    case "update_recurring_templates":
      return t("actions.updateRecurringTemplates");
    case "create_tag":
      return t("actions.createTag");
    case "create_historical_year":
      return t("actions.createHistoricalYear");
    case "update_historical_year":
      return t("actions.updateHistoricalYear");
    case "delete_historical_year":
      return t("actions.deleteHistoricalYear");
  }
}

function formatFieldValue(
  t: ReturnType<typeof useTranslations<"Assistant">>,
  field: string,
  value: number | boolean | string | null,
  locale: string
): string {
  if (value === null || value === "") return t("actions.fields.none");
  if (typeof value === "boolean") return value ? t("actions.fields.yes") : t("actions.fields.no");
  if (typeof value === "number") {
    if (field === "interestRate" || field === "savingsRate") {
      return `${(value * 100).toLocaleString(locale === "en" ? "en-US" : "es-ES", { maximumFractionDigits: 2 })} %`;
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

export function WriteConfirmationCard({ toolName, part, onRespond, onNavigate }: Props) {
  const t = useTranslations("Assistant");
  const locale = useLocale();
  const cacheKey = part.toolCallId;

  const [preview, setPreview] = useState<WriteActionPreview | null>(
    () => previewCache.get(cacheKey) ?? null
  );
  const [loadingPreview, setLoadingPreview] = useState(
    () => part.state === "approval-requested" && !previewCache.has(cacheKey)
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (part.state !== "approval-requested" && part.state !== "approval-responded") return;
    if (previewCache.has(cacheKey)) {
      setPreview(previewCache.get(cacheKey)!);
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);

    async function fetchPreview() {
      try {
        const response = await fetch("/api/chat/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ toolName, input: part.input }),
        });
        if (!response.ok) return;
        const data = (await response.json()) as WriteActionPreview;
        previewCache.set(cacheKey, data);
        if (!cancelled) setPreview(data);
      } catch {
        // Fallback to raw input display if preview fails transiently.
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    }

    void fetchPreview();
    return () => {
      cancelled = true;
    };
  }, [cacheKey, part.input, part.state, toolName]);

  const rawInput = (part.input && typeof part.input === "object" ? part.input : {}) as Record<string, unknown>;
  const entryType =
    preview?.summary.entryType ??
    (rawInput.type === "income" || rawInput.type === "expense" ? rawInput.type : undefined);
  const actionTitle = getActionTitle(t, toolName, entryType);

  // Cancelled state
  if (part.state === "output-denied") {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
        <X className="size-3.5 shrink-0" aria-hidden="true" />
        <span>
          {actionTitle} · {t("actions.cancelled")}
        </span>
      </div>
    );
  }

  // Completed state (either saved or failed)
  if (part.state === "output-available" || part.state === "output-error") {
    const parsed = parseMcpToolOutput(part.output);
    const isError = part.state === "output-error" || parsed.isError;
    const errorMessage = part.errorText ?? parsed.errorText;

    if (isError) {
      return (
        <div className="rounded-lg border border-destructive/30 bg-destructive/[0.04] px-4 py-3 text-xs text-destructive">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {actionTitle} · {t("actions.failed")}
            </span>
          </div>
          {errorMessage && <p className="mt-1 text-destructive/90">{errorMessage}</p>}
        </div>
      );
    }

    const data = parsed.data;
    const isHistorical = isHistoricalYearWriteTool(toolName);
    const historicalObj =
      data?.historicalYear && typeof data.historicalYear === "object"
        ? (data.historicalYear as Record<string, unknown>)
        : data?.deleted && typeof data.deleted === "object"
          ? (data.deleted as Record<string, unknown>)
          : null;
    const monthsList = Array.isArray(data?.months) ? (data.months as Array<Record<string, unknown>>) : [];
    const firstMonth = monthsList[0];
    const singleMonthObj =
      (data?.month && typeof data.month === "object" ? (data.month as Record<string, unknown>) : null) ??
      firstMonth;

    const savedYear =
      (typeof historicalObj?.year === "number" ? historicalObj.year : undefined) ??
      (typeof singleMonthObj?.year === "number" ? singleMonthObj.year : undefined) ??
      (typeof data?.year === "number" ? data.year : undefined) ??
      preview?.summary.year ??
      (typeof rawInput.newYear === "number" ? rawInput.newYear : undefined) ??
      (typeof rawInput.year === "number" ? rawInput.year : undefined);
    const savedMonth =
      (typeof singleMonthObj?.month === "number" ? singleMonthObj.month : undefined) ??
      preview?.summary.month ??
      (typeof rawInput.month === "number" ? rawInput.month : undefined);

    const savedSavings =
      typeof singleMonthObj?.savings === "number" ? singleMonthObj.savings : undefined;
    const savedHistoricalSavings =
      toolName !== "delete_historical_year" && typeof historicalObj?.savedAmount === "number"
        ? historicalObj.savedAmount
        : undefined;
    const savedYearBalance =
      typeof data?.yearFinalBalance === "number" ? data.yearFinalBalance : undefined;

    const targetHref = isHistorical
      ? resolveSafeGridlyHref(buildEvolutionHref(undefined))
      : savedYear !== undefined && savedMonth !== undefined && monthsList.length <= 1
        ? resolveSafeGridlyHref(buildYearMonthHref(undefined, savedYear, savedMonth))
        : savedYear !== undefined
          ? resolveSafeGridlyHref(buildYearSummaryHref(undefined, savedYear))
          : null;

    const detailLabel =
      preview?.summary.label ??
      preview?.summary.tagName ??
      (typeof rawInput.label === "string" ? rawInput.label : undefined) ??
      (typeof rawInput.name === "string" ? rawInput.name : undefined) ??
      (isHistorical && savedYear !== undefined ? String(savedYear) : undefined);

    return (
      <div className="rounded-lg border border-border/80 bg-card px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
            <Check className="size-4 shrink-0 text-financial-positive" aria-hidden="true" />
            <span className="truncate">
              {actionTitle}
              {detailLabel ? ` · ${detailLabel}` : ""}
            </span>
            <span className="rounded-full bg-financial-positive/10 px-2 py-0.5 text-xs font-medium text-financial-positive">
              {t("actions.saved")}
            </span>
          </div>

          {targetHref && (
            <button
              type="button"
              onClick={() => onNavigate(targetHref)}
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              {isHistorical
                ? t("actions.viewEvolution")
                : savedMonth !== undefined && monthsList.length <= 1
                  ? t("actions.viewMonth", { month: formatMonthName(savedMonth, locale) })
                  : savedYear !== undefined
                    ? t("actions.viewYear", { year: savedYear })
                    : null}
            </button>
          )}
        </div>

        {savedSavings !== undefined && savedMonth !== undefined && monthsList.length <= 1 ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("actions.monthSavingsImpact", { month: formatMonthName(savedMonth, locale) })}{" "}
            <span className="finance-number font-medium text-foreground">
              {formatExactCurrency(savedSavings, locale)}
            </span>
          </p>
        ) : savedHistoricalSavings !== undefined && savedYear !== undefined ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("actions.yearSavingsImpact", { year: savedYear })}{" "}
            <span className="finance-number font-medium text-foreground">
              {formatExactCurrency(savedHistoricalSavings, locale)}
            </span>
          </p>
        ) : savedYearBalance !== undefined && savedYear !== undefined ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t("actions.yearBalanceImpact", { year: savedYear })}{" "}
            <span className="finance-number font-medium text-foreground">
              {formatExactCurrency(savedYearBalance, locale)}
            </span>
          </p>
        ) : null}
      </div>
    );
  }

  // Input still streaming before approval prompt arrives
  if (part.state === "input-streaming" || part.state === "input-available") {
    return (
      <div className="rounded-lg border border-border/70 bg-card px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <span>{actionTitle}…</span>
        </div>
      </div>
    );
  }

  // Pending approval or approval-responded (executing)
  const isExecuting = part.state === "approval-responded" || submitting;
  const approvalId = part.approval?.id;
  const isDestructive = toolName === "delete_entry" || toolName === "delete_historical_year";
  const isHistorical = isHistoricalYearWriteTool(toolName);
  const isInvalid = preview !== null && !preview.valid;

  const summary = preview?.summary;
  const displayLabel =
    summary?.label ??
    summary?.tagName ??
    (typeof rawInput.label === "string" ? rawInput.label : undefined) ??
    (typeof rawInput.name === "string" ? rawInput.name : undefined);
  const displayYear = summary?.year ?? (typeof rawInput.year === "number" ? rawInput.year : undefined);
  const displayMonth = summary?.month ?? (typeof rawInput.month === "number" ? rawInput.month : undefined);
  const displayAmount =
    summary?.amount ?? (typeof rawInput.amount === "number" ? rawInput.amount : undefined);
  const displayTag = summary?.tag ?? null;
  const tagStyle = displayTag ? TAG_COLORS[displayTag.color] ?? TAG_COLORS.slate : null;
  const createTagStyle =
    toolName === "create_tag" && (summary?.tagColor ?? typeof rawInput.color === "string")
      ? TAG_COLORS[summary?.tagColor ?? String(rawInput.color)] ?? TAG_COLORS.slate
      : null;

  const impact = preview?.impact;
  const fromMonthName =
    summary?.fromMonth !== undefined ? formatMonthName(summary.fromMonth, locale) : undefined;

  return (
    <div className="overflow-hidden rounded-lg border border-primary/35 bg-card shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-xs font-medium text-primary">
            {actionTitle} · {t("actions.needsConfirmation")}
          </span>

          <div className="flex flex-wrap items-center gap-1.5 text-sm text-foreground">
            {displayLabel && <span className="font-medium">{displayLabel}</span>}
            {isHistorical && displayYear !== undefined && !displayLabel && (
              <span className="font-medium finance-number">{displayYear}</span>
            )}
            {displayMonth !== undefined && displayYear !== undefined && (
              <>
                {displayLabel && <span className="text-muted-foreground">·</span>}
                <span>
                  {capitalize(formatMonthName(displayMonth, locale))} {displayYear}
                </span>
              </>
            )}
            {summary?.fromMonth !== undefined &&
              displayYear !== undefined &&
              fromMonthName &&
              (toolName === "update_year_config" || toolName === "update_recurring_templates") && (
                <span>
                  {t("actions.monthsRange", {
                    fromMonth: fromMonthName,
                    year: displayYear,
                  })}
                </span>
              )}
            {summary?.group && (
              <>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">{summary.group}</span>
              </>
            )}
            {displayTag && tagStyle && (
              <span
                className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: tagStyle.bg,
                  borderColor: tagStyle.border,
                  color: tagStyle.text,
                }}
              >
                {displayTag.name}
              </span>
            )}
            {toolName === "create_tag" && createTagStyle && displayLabel && (
              <span
                className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium"
                style={{
                  backgroundColor: createTagStyle.bg,
                  borderColor: createTagStyle.border,
                  color: createTagStyle.text,
                }}
              >
                {displayLabel}
              </span>
            )}
          </div>

          {summary?.historicalSummary && (
            <div className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
              <div className="flex items-center justify-between gap-4">
                <span>{t("actions.fields.startingBalance")}:</span>
                <span className="finance-number font-medium text-foreground">
                  {formatExactCurrency(summary.historicalSummary.startingBalance, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>{t("actions.fields.finalBalance")}:</span>
                <span className="finance-number font-medium text-foreground">
                  {formatExactCurrency(summary.historicalSummary.finalBalance, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>{t("actions.fields.investedAmount")}:</span>
                <span className="finance-number font-medium text-foreground">
                  {formatExactCurrency(summary.historicalSummary.investedAmount, locale)}
                </span>
              </div>
              {summary.historicalSummary.interestsEarned > 0 && (
                <div className="flex items-center justify-between gap-4">
                  <span>{t("actions.fields.interestsEarned")}:</span>
                  <span className="finance-number font-medium text-foreground">
                    {formatExactCurrency(summary.historicalSummary.interestsEarned, locale)}
                  </span>
                </div>
              )}
              {summary.historicalSummary.savingsRate !== null && (
                <div className="flex items-center justify-between gap-4">
                  <span>{t("actions.fields.savingsRate")}:</span>
                  <span className="finance-number font-medium text-foreground">
                    {formatFieldValue(t, "savingsRate", summary.historicalSummary.savingsRate, locale)}
                  </span>
                </div>
              )}
            </div>
          )}

          {summary?.fieldsChanged && summary.fieldsChanged.length > 0 && (
            <div className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
              {summary.fieldsChanged.map((change) => (
                <div key={change.field} className="flex flex-wrap items-center gap-1.5">
                  <span>{t(`actions.fields.${change.field}` as never)}:</span>
                  <span className="finance-number line-through">
                    {formatFieldValue(t, change.field, change.before, locale)}
                  </span>
                  <span>→</span>
                  <span className="finance-number font-medium text-foreground">
                    {formatFieldValue(t, change.field, change.after, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {summary?.templateChanges && (
            <div className="mt-1 flex flex-col gap-1 text-xs text-muted-foreground">
              {summary.templateChanges.added.map((item, idx) => (
                <div key={`add-${idx}`} className="flex items-center justify-between gap-2">
                  <span className="text-financial-positive">
                    {t("actions.templateAdded", { label: item.label })}
                  </span>
                  <span className="finance-number text-foreground">
                    {formatExactCurrency(item.amount, locale)}
                  </span>
                </div>
              ))}
              {summary.templateChanges.updated.map((item, idx) => (
                <div key={`upd-${idx}`} className="flex items-center justify-between gap-2">
                  <span>{t("actions.templateUpdated", { label: item.label })}</span>
                  {item.afterAmount !== undefined && (
                    <span className="finance-number text-foreground">
                      {item.beforeAmount !== undefined
                        ? `${formatExactCurrency(item.beforeAmount, locale)} → `
                        : ""}
                      {formatExactCurrency(item.afterAmount, locale)}
                    </span>
                  )}
                </div>
              ))}
              {summary.templateChanges.removed.map((item, idx) => (
                <div key={`rem-${idx}`} className="flex items-center justify-between gap-2">
                  <span className="text-destructive">
                    {t("actions.templateRemoved", { label: item.label })}
                  </span>
                  <span className="finance-number line-through">
                    {formatExactCurrency(item.amount, locale)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {summary?.tagAppliedToWholeSeries && (
            <p className="mt-1 text-xs text-muted-foreground">{t("actions.tagSeriesNote")}</p>
          )}

          {summary?.tagAppliedToGroupEntries && (
            <p className="mt-1 text-xs text-muted-foreground">{t("actions.tagGroupNote")}</p>
          )}

          {preview?.warnings && preview.warnings.length > 0 && fromMonthName && (
            <div className="mt-1 flex flex-col gap-0.5 text-xs text-warning">
              {preview.warnings.map((warningKey) => (
                <span key={warningKey}>
                  {warningKey === "overwritesManualMonthEdits"
                    ? t("actions.warningOverwritesManual", { fromMonth: fromMonthName })
                    : warningKey === "recreatesMonthlyRecurringCopies"
                      ? t("actions.warningRecreatesRecurring", { fromMonth: fromMonthName })
                      : warningKey}
                </span>
              ))}
            </div>
          )}

          {isInvalid && preview.validationError && (
            <p className="mt-1 text-xs text-destructive">{preview.validationError}</p>
          )}
        </div>

        {displayAmount !== undefined && (
          <span
            className={cn(
              "shrink-0 text-xl font-light finance-number",
              entryType === "income" ? "finance-number-positive" : "text-foreground"
            )}
          >
            {formatExactCurrency(displayAmount, locale)}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-primary/[0.03] px-4 py-2.5">
        <div className="min-w-0 text-xs text-muted-foreground">
          {loadingPreview ? (
            <div className="flex items-center gap-2">
              <Skeleton className="h-3.5 w-44" />
            </div>
          ) : impact?.scope === "month" &&
            impact.month !== undefined &&
            impact.savingsBefore !== undefined &&
            impact.savingsAfter !== undefined ? (
            <span>
              {t("actions.monthSavingsImpact", { month: formatMonthName(impact.month, locale) })}{" "}
              <span className="finance-number">
                {formatExactCurrency(impact.savingsBefore, locale)}
              </span>{" "}
              →{" "}
              <span className="finance-number font-medium text-foreground">
                {formatExactCurrency(impact.savingsAfter, locale)}
              </span>
            </span>
          ) : impact?.scope === "months" &&
            impact.year !== undefined &&
            impact.yearFinalBalanceBefore !== undefined &&
            impact.yearFinalBalanceAfter !== undefined ? (
            <span>
              {t("actions.yearBalanceImpact", { year: impact.year })}{" "}
              <span className="finance-number">
                {formatExactCurrency(impact.yearFinalBalanceBefore, locale)}
              </span>{" "}
              →{" "}
              <span className="finance-number font-medium text-foreground">
                {formatExactCurrency(impact.yearFinalBalanceAfter, locale)}
              </span>
            </span>
          ) : impact?.scope === "historical" &&
            impact.year !== undefined &&
            impact.savingsAfter !== undefined ? (
            <span>
              {t("actions.yearSavingsImpact", { year: impact.year })}{" "}
              {impact.savingsBefore !== undefined && (
                <>
                  <span className="finance-number">
                    {formatExactCurrency(impact.savingsBefore, locale)}
                  </span>{" "}
                  →{" "}
                </>
              )}
              <span className="finance-number font-medium text-foreground">
                {formatExactCurrency(impact.savingsAfter, locale)}
              </span>
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={isExecuting || !approvalId}
            onClick={() => {
              if (!approvalId) return;
              setSubmitting(true);
              onRespond(approvalId, false, "User cancelled");
            }}
          >
            {t("actions.cancel")}
          </Button>
          <Button
            type="button"
            variant={isDestructive ? "destructive" : "default"}
            size="lg"
            disabled={isExecuting || isInvalid || !approvalId}
            onClick={() => {
              if (!approvalId) return;
              setSubmitting(true);
              onRespond(approvalId, true);
            }}
            className="gap-1.5"
          >
            {isExecuting && (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            )}
            {isExecuting ? t("actions.confirming") : t("actions.confirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}
