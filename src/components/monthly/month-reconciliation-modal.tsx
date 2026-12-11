"use client";

import { useId, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Plus, RotateCcw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { parseMoneyExpression, sanitizeMoneyExpressionInput } from "@/lib/currency-input";
import {
  buildReconciliationApplyPayload,
  computeReconciliation,
  createReconciliationLine,
  formatAmountInput,
  formatCurrencyCents,
  formatSignedCurrencyCents,
  getReconciliationAdjustment,
  getReconciliationChanges,
  hasExtraPayField,
  isZeroAmount,
  parseReconciliationDraft,
  roundCents,
  type ReconciliationAdjustment,
  type ReconciliationApplyPayload,
  type ReconciliationDraft,
  type ReconciliationField,
  type ReconciliationFieldChange,
  type ReconciliationFieldError,
  type ReconciliationLine,
  type ReconciliationResult,
  type ReconciliationValues,
} from "@/lib/month-reconciliation";
import { cn, formatMonthName } from "@/lib/utils";
import type { MonthData } from "@/lib/types";

interface MonthReconciliationModalProps {
  month: MonthData;
  year: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  useSheet: boolean;
  draft: ReconciliationDraft | undefined;
  onDraftChange: (draft: ReconciliationDraft) => void;
  onResetDraft: () => void;
  /** Persists the payload; resolves once the month has been updated. */
  onApply: (payload: ReconciliationApplyPayload) => Promise<void>;
}

interface ComputedReconciliation {
  values: ReconciliationValues;
  errors: Record<string, ReconciliationFieldError>;
  result: ReconciliationResult;
  changes: ReconciliationFieldChange[];
  adjustment: ReconciliationAdjustment | null;
  hasAccountBalance: boolean;
  hasChanges: boolean;
  hasErrors: boolean;
  headlineDifference: number;
  payload: ReconciliationApplyPayload | null;
}

function differenceClassName(amount: number): string {
  if (isZeroAmount(amount)) return "text-foreground";
  return amount > 0 ? "finance-number-positive" : "finance-number-negative";
}

interface AmountInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  label: string;
  placeholder?: string;
  describedBy?: string;
  locale: string;
  className?: string;
}

function AmountInput({
  id,
  value,
  onChange,
  invalid,
  label,
  placeholder,
  describedBy,
  locale,
  className,
}: AmountInputProps) {
  const expressionPreview = useMemo(() => {
    if (invalid || !value.trim()) return null;
    const parsed = parseMoneyExpression(value);
    return parsed.ok && parsed.isExpression
      ? `= ${formatCurrencyCents(roundCents(parsed.value), locale)}`
      : null;
  }, [invalid, locale, value]);

  return (
    <div className={cn("w-28 shrink-0 sm:w-32", className)}>
      <div className="relative">
        <Input
          id={id}
          value={value}
          placeholder={placeholder}
          inputMode="text"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(sanitizeMoneyExpressionInput(event.target.value))}
          className="pr-7 text-right finance-number"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground"
        >
          €
        </span>
      </div>
      {expressionPreview ? (
        <p className="mt-1 text-right text-xs text-muted-foreground finance-number">
          {expressionPreview}
        </p>
      ) : null}
    </div>
  );
}

interface LineListProps {
  lines: ReconciliationLine[];
  errors: Record<string, string>;
  locale: string;
  namePlaceholder: (index: number) => string;
  fallbackName: (index: number) => string;
  amountLabel: (name: string) => string;
  removeLabel: (name: string) => string;
  addLabel: string;
  onChange: (lines: ReconciliationLine[]) => void;
}

function LineList({
  lines,
  errors,
  locale,
  namePlaceholder,
  fallbackName,
  amountLabel,
  removeLabel,
  addLabel,
  onChange,
}: LineListProps) {
  const t = useTranslations("Monthly.reconciliation");
  const zeroPlaceholder = formatAmountInput(0, locale);
  const updateLine = (id: string, patch: Partial<ReconciliationLine>) =>
    onChange(lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));

  return (
    <div className="mt-3 space-y-2">
      {lines.map((line, index) => {
        const name = line.label.trim() || fallbackName(index);
        const errorId = `${line.id}-error`;
        return (
          <div key={line.id}>
            <div className="flex items-start gap-2">
              <Input
                value={line.label}
                placeholder={namePlaceholder(index)}
                aria-label={namePlaceholder(index)}
                autoComplete="off"
                onChange={(event) => updateLine(line.id, { label: event.target.value })}
                className="min-w-0 flex-1"
              />
              <AmountInput
                id={`${line.id}-amount`}
                value={line.amount}
                placeholder={zeroPlaceholder}
                invalid={Boolean(errors[line.id])}
                describedBy={errors[line.id] ? errorId : undefined}
                label={amountLabel(name)}
                locale={locale}
                onChange={(amount) => updateLine(line.id, { amount })}
              />
              {lines.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={removeLabel(name)}
                  onClick={() => onChange(lines.filter((item) => item.id !== line.id))}
                  className="mt-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X />
                </Button>
              ) : null}
            </div>
            {errors[line.id] ? (
              <p id={errorId} className="mt-1 text-xs text-destructive">{t("amountInvalid")}</p>
            ) : null}
          </div>
        );
      })}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="-ml-2 text-muted-foreground hover:text-foreground"
        onClick={() => onChange([...lines, createReconciliationLine()])}
      >
        <Plus />
        {addLabel}
      </Button>
    </div>
  );
}

interface StatusSegmentedControlProps {
  settled: boolean;
  pendingLabel: string;
  settledLabel: string;
  groupAriaLabel: string;
  onChange: (settled: boolean) => void;
}

function StatusSegmentedControl({
  settled,
  pendingLabel,
  settledLabel,
  groupAriaLabel,
  onChange,
}: StatusSegmentedControlProps) {
  return (
    <div
      role="group"
      aria-label={groupAriaLabel}
      className="inline-flex shrink-0 items-center rounded-md border border-border/60 bg-muted/60 p-0.5"
    >
      <button
        type="button"
        aria-pressed={!settled}
        onClick={() => onChange(false)}
        className={cn(
          "rounded-sm px-2 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          !settled
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        {pendingLabel}
      </button>
      <button
        type="button"
        aria-pressed={settled}
        onClick={() => onChange(true)}
        className={cn(
          "rounded-sm px-2 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          settled
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        {settledLabel}
      </button>
    </div>
  );
}

function useReconciliation(month: MonthData, draft: ReconciliationDraft, adjustmentLabel: string): ComputedReconciliation {
  return useMemo(() => {
    const parsed = parseReconciliationDraft(draft, month);
    const result = computeReconciliation(month, parsed.values);
    const changes = getReconciliationChanges(month, parsed.values);
    const remainingAdjustment = getReconciliationAdjustment(result);
    // Without an account balance the difference means nothing yet.
    const hasAccountBalance = draft.accounts.some((line) => line.amount.trim() !== "");
    const hasChanges = changes.length > 0;
    const hasErrors = Object.keys(parsed.errors).length > 0;
    const headlineDifference = hasChanges ? result.differenceAfterApply : result.difference;
    const adjustment = hasAccountBalance ? remainingAdjustment : null;
    const payload = buildReconciliationApplyPayload(month, parsed.values, {
      registerAdjustment: draft.registerAdjustment && hasAccountBalance,
      adjustmentLabel,
    });

    return {
      values: parsed.values,
      errors: parsed.errors,
      result,
      changes,
      adjustment,
      hasAccountBalance,
      hasChanges,
      hasErrors,
      headlineDifference,
      payload,
    };
  }, [adjustmentLabel, draft, month]);
}

function useVerdictCopy(computed: ComputedReconciliation, locale: string) {
  const t = useTranslations("Monthly.reconciliation");
  const { hasAccountBalance, hasChanges, headlineDifference } = computed;
  const isBalanced = hasAccountBalance && isZeroAmount(headlineDifference);
  const absHeadline = formatCurrencyCents(Math.abs(headlineDifference), locale);

  const headlineLabel = hasChanges ? t("differenceAfterApply") : t("difference");
  const headlineValue = !hasAccountBalance
    ? "—"
    : isBalanced
      ? formatCurrencyCents(0, locale)
      : formatSignedCurrencyCents(headlineDifference, locale);
  const headlineValueClass = hasAccountBalance
    ? differenceClassName(headlineDifference)
    : "text-muted-foreground";

  const statusText = !hasAccountBalance
    ? t("enterAccountBalance")
    : isBalanced
      ? hasChanges
        ? t("balancedAfterApply")
        : t("balanced")
      : headlineDifference > 0
        ? hasChanges
          ? t("moreAfterApply", { amount: absHeadline })
          : t("moreThanGridly", { amount: absHeadline })
        : hasChanges
          ? t("lessAfterApply", { amount: absHeadline })
          : t("lessThanGridly", { amount: absHeadline });

  const mobileStatusText = !hasAccountBalance
    ? t("enterAccountBalanceShort")
    : statusText;

  return {
    headlineLabel,
    headlineValue,
    headlineValueClass,
    isBalanced,
    statusText,
    mobileStatusText,
  };
}

interface ReconciliationFormProps {
  month: MonthData;
  draft: ReconciliationDraft;
  computed: ComputedReconciliation;
  onDraftChange: (draft: ReconciliationDraft) => void;
}

function ReconciliationForm({ month, draft, computed, onDraftChange }: ReconciliationFormProps) {
  const t = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const fieldId = useId();
  const { errors, values, result, hasAccountBalance } = computed;
  const showExtraPay = hasExtraPayField(month);
  const update = (patch: Partial<ReconciliationDraft>) => onDraftChange({ ...draft, ...patch });

  const renderForecastRow = (
    field: ReconciliationField,
    options: { kind: "expense" | "income"; settled: boolean; showLabel?: boolean },
  ) => {
    const inputId = `${fieldId}-${field}`;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    const amount = values[field];
    const forecast = formatCurrencyCents(month[field], locale);
    const change = amount - month[field];
    const isModified = !isZeroAmount(change);

    const effect = options.settled
      ? {
          text: options.kind === "expense" ? t("effectAlreadyPaid") : t("effectInAccount"),
          className: "text-muted-foreground",
        }
      : isZeroAmount(amount)
        ? {
            text: t("effectZero"),
            className: "text-muted-foreground",
          }
        : options.kind === "expense"
          ? {
              text: t("effectSubtracts", { amount: formatCurrencyCents(amount, locale) }),
              className: "font-medium finance-number finance-number-negative",
            }
          : {
              text: t("effectAdds", { amount: formatCurrencyCents(amount, locale) }),
              className: "font-medium finance-number finance-number-positive",
            };

    return (
      <div key={field}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5 pt-0.5">
            {options.showLabel ? (
              <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
                {t(field)}
              </label>
            ) : null}
            <p className={cn("text-xs", effect.className)}>{effect.text}</p>
            <div className="flex flex-wrap items-center gap-1">
              <p id={hintId} className="text-xs text-muted-foreground finance-number">
                {!isModified
                  ? t("forecast", { amount: forecast })
                  : t("forecastChange", {
                      amount: forecast,
                      change: formatSignedCurrencyCents(change, locale),
                    })}
              </p>
              {isModified ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("resetFieldAria", { field: t(field) })}
                  onClick={() => update({ [field]: formatAmountInput(month[field], locale) })}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw />
                </Button>
              ) : null}
            </div>
          </div>
          <AmountInput
            id={inputId}
            value={draft[field]}
            invalid={Boolean(errors[field])}
            describedBy={errors[field] ? `${hintId} ${errorId}` : hintId}
            label={t(field)}
            locale={locale}
            onChange={(value) => update({ [field]: value })}
          />
        </div>
        {errors[field] ? (
          <p id={errorId} className="mt-1 text-xs text-destructive">{t("amountInvalid")}</p>
        ) : null}
      </div>
    );
  };

  const homeInputId = `${fieldId}-homeExpense`;
  const payslipInputId = `${fieldId}-payslip`;
  const interestsInputId = `${fieldId}-interests`;

  return (
    <div className="space-y-5">
      <section aria-labelledby={`${fieldId}-accounts`}>
        <div className="flex items-baseline justify-between gap-2">
          <h3 id={`${fieldId}-accounts`} className="text-sm font-medium text-foreground">
            {t("accountsHeading")}
          </h3>
          <span
            className={cn(
              "text-sm finance-number",
              hasAccountBalance && !isZeroAmount(result.accountsTotal)
                ? "font-medium text-foreground"
                : "text-muted-foreground",
            )}
          >
            {hasAccountBalance && !isZeroAmount(result.accountsTotal)
              ? formatSignedCurrencyCents(result.accountsTotal, locale)
              : formatCurrencyCents(0, locale)}
          </span>
        </div>
        <LineList
          lines={draft.accounts}
          errors={errors}
          locale={locale}
          namePlaceholder={(index) => (index === 0 ? t("defaultAccountName") : t("accountNamePlaceholder"))}
          fallbackName={(index) =>
            index === 0 ? t("defaultAccountName") : `${t("accountNamePlaceholder")} ${index + 1}`
          }
          amountLabel={(name) => t("accountAmountAria", { name })}
          removeLabel={(name) => t("removeAccountAria", { name })}
          addLabel={t("addAccount")}
          onChange={(accounts) => update({ accounts })}
        />
        <p className="mt-1.5 text-xs text-muted-foreground finance-number">
          {t("expectedAccounts", { amount: formatCurrencyCents(result.expectedAccountsAfterApply, locale) })}
        </p>
      </section>

      <section aria-labelledby={`${fieldId}-cards`} className="border-t border-border/60 pt-5">
        <div className="flex items-baseline justify-between gap-2">
          <h3 id={`${fieldId}-cards`} className="text-sm font-medium text-foreground">
            {t("cardsHeading")}
          </h3>
          <span
            className={cn(
              "text-sm finance-number",
              !isZeroAmount(result.cardsTotal)
                ? "font-medium finance-number-negative"
                : "text-muted-foreground",
            )}
          >
            {!isZeroAmount(result.cardsTotal)
              ? formatSignedCurrencyCents(-result.cardsTotal, locale)
              : formatCurrencyCents(0, locale)}
          </span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("cardsDescription")}</p>
        <LineList
          lines={draft.cards}
          errors={errors}
          locale={locale}
          namePlaceholder={() => t("cardNamePlaceholder")}
          fallbackName={(index) => t("cardFallbackName", { number: index + 1 })}
          amountLabel={(name) => t("cardAmountAria", { name })}
          removeLabel={(name) => t("removeCardAria", { name })}
          addLabel={t("addCard")}
          onChange={(cards) => update({ cards })}
        />
      </section>

      <section aria-labelledby={`${fieldId}-calendar`} className="border-t border-border/60 pt-5">
        <h3 id={`${fieldId}-calendar`} className="text-sm font-medium text-foreground">
          {t("calendarHeading")}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("calendarDescription")}</p>

        <div className="mt-3 divide-y divide-border/60">
          <div className="py-3 first:pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={homeInputId} className="text-sm font-medium text-foreground">
                {t("homeExpense")}
              </label>
              <StatusSegmentedControl
                settled={draft.homeExpensePaid}
                pendingLabel={t("statusPending")}
                settledLabel={t("statusPaid")}
                groupAriaLabel={t("homeStatusGroupAria")}
                onChange={(homeExpensePaid) => update({ homeExpensePaid })}
              />
            </div>
            <div className="mt-2">
              {renderForecastRow("homeExpense", { kind: "expense", settled: draft.homeExpensePaid })}
            </div>
          </div>

          <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {showExtraPay ? (
                <span className="text-sm font-medium text-foreground">{t("payslipGroupLabel")}</span>
              ) : (
                <label htmlFor={payslipInputId} className="text-sm font-medium text-foreground">
                  {t("payslip")}
                </label>
              )}
              <StatusSegmentedControl
                settled={draft.payslipInAccount}
                pendingLabel={t("statusPending")}
                settledLabel={t("statusInAccount")}
                groupAriaLabel={t("payslipStatusGroupAria")}
                onChange={(payslipInAccount) => update({ payslipInAccount })}
              />
            </div>
            {showExtraPay ? (
              <div className="mt-2.5 space-y-2.5">
                {renderForecastRow("payslip", {
                  kind: "income",
                  settled: draft.payslipInAccount,
                  showLabel: true,
                })}
                {renderForecastRow("additionalPayslip", {
                  kind: "income",
                  settled: draft.payslipInAccount,
                  showLabel: true,
                })}
              </div>
            ) : (
              <div className="mt-2">
                {renderForecastRow("payslip", { kind: "income", settled: draft.payslipInAccount })}
              </div>
            )}
          </div>

          <div className="py-3 last:pb-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={interestsInputId} className="text-sm font-medium text-foreground">
                {t("interests")}
              </label>
              <StatusSegmentedControl
                settled={draft.interestsInAccount}
                pendingLabel={t("statusPending")}
                settledLabel={t("statusInAccount")}
                groupAriaLabel={t("interestsStatusGroupAria")}
                onChange={(interestsInAccount) => update({ interestsInAccount })}
              />
            </div>
            <div className="mt-2">
              {renderForecastRow("interests", { kind: "income", settled: draft.interestsInAccount })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function MobileResultStrip({ computed }: { computed: ComputedReconciliation }) {
  const locale = useLocale();
  const { headlineLabel, headlineValue, headlineValueClass, isBalanced, mobileStatusText } =
    useVerdictCopy(computed, locale);

  return (
    <div
      aria-live="polite"
      className="shrink-0 border-y border-border/60 bg-muted/40 px-4 py-2.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{headlineLabel}</p>
          <p className="truncate text-xs text-muted-foreground finance-number">{mobileStatusText}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isBalanced ? (
            <CheckCircle2 className="size-4 text-financial-positive" aria-hidden="true" />
          ) : null}
          <span
            className={cn(
              "text-xl font-light leading-none tracking-[-0.04em] finance-number",
              headlineValueClass,
            )}
          >
            {headlineValue}
          </span>
        </div>
      </div>
    </div>
  );
}

interface ReconciliationSummaryPanelProps {
  draft: ReconciliationDraft;
  computed: ComputedReconciliation;
  onDraftChange: (draft: ReconciliationDraft) => void;
  onResetDraft: () => void;
  onApply: () => Promise<void>;
  applying: boolean;
  applyError: boolean;
  showHero: boolean;
}

function ReconciliationSummaryPanel({
  draft,
  computed,
  onDraftChange,
  onResetDraft,
  onApply,
  applying,
  applyError,
  showHero,
}: ReconciliationSummaryPanelProps) {
  const t = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const { result, changes, adjustment, hasAccountBalance, hasChanges, hasErrors, payload } = computed;
  const { headlineLabel, headlineValue, headlineValueClass, isBalanced, statusText } =
    useVerdictCopy(computed, locale);
  const showBeforeApply = hasAccountBalance && hasChanges && !isZeroAmount(result.gridlyAdjustment);

  return (
    <section
      aria-label={t("resultHeading")}
      aria-live="polite"
      className="flex flex-1 flex-col space-y-4"
    >
      {showHero ? (
        <div>
          <p className="text-xs font-medium text-muted-foreground">{headlineLabel}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <p
              className={cn(
                "text-3xl font-light leading-none tracking-[-0.04em] finance-number",
                headlineValueClass,
              )}
            >
              {headlineValue}
            </p>
            {isBalanced ? (
              <CheckCircle2 className="size-5 shrink-0 text-financial-positive" aria-hidden="true" />
            ) : null}
          </div>
          <p className="mt-2 text-xs text-muted-foreground finance-number">{statusText}</p>
          {showBeforeApply ? (
            <p className="mt-1 text-xs text-muted-foreground finance-number">
              {t("beforeApply", { amount: formatSignedCurrencyCents(result.difference, locale) })}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className={cn(showHero && "border-t border-border/60 pt-4")}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">{t("breakdownHeading")}</p>
          {!showHero && showBeforeApply ? (
            <p className="text-xs text-muted-foreground finance-number">
              {t("beforeApply", { amount: formatSignedCurrencyCents(result.difference, locale) })}
            </p>
          ) : null}
        </div>

        <dl className="mt-2.5 space-y-1.5 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("breakdownAccounts")}</dt>
            <dd className={cn("finance-number", hasAccountBalance ? "text-foreground" : "text-muted-foreground")}>
              {hasAccountBalance ? formatCurrencyCents(result.accountsTotal, locale) : "—"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("breakdownCards")}</dt>
            <dd
              className={cn(
                "finance-number",
                !isZeroAmount(result.cardsTotal) ? "finance-number-negative" : "text-muted-foreground",
              )}
            >
              {!isZeroAmount(result.cardsTotal)
                ? formatSignedCurrencyCents(-result.cardsTotal, locale)
                : formatCurrencyCents(0, locale)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("breakdownPendingPayments")}</dt>
            <dd
              className={cn(
                "finance-number",
                !isZeroAmount(result.pendingExpenses) ? "finance-number-negative" : "text-muted-foreground",
              )}
            >
              {!isZeroAmount(result.pendingExpenses)
                ? formatSignedCurrencyCents(-result.pendingExpenses, locale)
                : formatCurrencyCents(0, locale)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("breakdownPendingIncome")}</dt>
            <dd
              className={cn(
                "finance-number",
                !isZeroAmount(result.pendingIncome) ? "finance-number-positive" : "text-muted-foreground",
              )}
            >
              {!isZeroAmount(result.pendingIncome)
                ? formatSignedCurrencyCents(result.pendingIncome, locale)
                : formatCurrencyCents(0, locale)}
            </dd>
          </div>
        </dl>

        <dl className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="font-medium text-foreground">{t("realBalance")}</dt>
            <dd
              className={cn(
                "font-medium finance-number",
                hasAccountBalance ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {hasAccountBalance ? formatCurrencyCents(result.realBalance, locale) : "—"}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-muted-foreground">{t("gridlyBalance")}</dt>
            <dd className="finance-number text-foreground">
              {formatCurrencyCents(result.gridlyBalance, locale)}
            </dd>
          </div>
          {hasChanges ? (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="font-medium text-foreground">{t("gridlyBalanceAfterApply")}</dt>
              <dd className="font-medium finance-number text-foreground">
                {formatCurrencyCents(result.gridlyBalanceAfterApply, locale)}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {hasChanges ? (
        <div className="rounded-md bg-muted/60 px-3 py-2.5 text-xs">
          <p className="font-medium text-foreground">{t("changesHeading")}</p>
          <ul className="mt-1 space-y-0.5 text-muted-foreground finance-number">
            {changes.map((change) => (
              <li key={change.field}>
                {t("changeLine", {
                  field: t(change.field),
                  from: formatCurrencyCents(change.from, locale),
                  to: formatCurrencyCents(change.to, locale),
                })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasAccountBalance && adjustment !== null ? (
        <div className="border-t border-border/60 pt-4">
          <label className="flex cursor-pointer items-start justify-between gap-3">
            <span className="min-w-0 space-y-0.5">
              <span className="block text-sm font-medium text-foreground">
                {t("adjustmentToggle")}
              </span>
              <span className="block text-xs text-muted-foreground finance-number">
                {t(adjustment.type === "income" ? "adjustmentIncome" : "adjustmentExpense", {
                  amount: formatCurrencyCents(adjustment.amount, locale),
                })}
              </span>
            </span>
            <span className="relative mt-0.5 inline-flex shrink-0 items-center">
              <input
                type="checkbox"
                role="switch"
                checked={draft.registerAdjustment}
                onChange={(event) => onDraftChange({ ...draft, registerAdjustment: event.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "inline-flex h-5 w-9 items-center rounded-full border p-0.5 transition-[background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none peer-focus-visible:ring-4 peer-focus-visible:ring-ring/30",
                  draft.registerAdjustment
                    ? "border-primary/70 bg-primary shadow-sm"
                    : "border-border bg-card",
                )}
              >
                <span
                  className={cn(
                    "block size-4 rounded-full bg-background shadow-sm transition-transform duration-150 ease-out motion-reduce:transition-none",
                    draft.registerAdjustment ? "translate-x-4" : "translate-x-0",
                  )}
                />
              </span>
            </span>
          </label>
        </div>
      ) : null}

      {applyError ? (
        <p role="alert" className="text-xs text-destructive">{t("applyError")}</p>
      ) : null}

      <div className={cn("flex items-center justify-between gap-2 border-t border-border/60 pt-4", showHero && "mt-auto")}>
        <Button type="button" variant="ghost" size="sm" onClick={onResetDraft} disabled={applying}>
          {t("resetDraft")}
        </Button>
        <Button type="button" onClick={onApply} disabled={!payload || hasErrors || applying}>
          {applying ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {applying ? t("applying") : t("apply")}
        </Button>
      </div>
    </section>
  );
}

interface ReconciliationWorkspaceProps {
  month: MonthData;
  draft: ReconciliationDraft;
  useSheet: boolean;
  onDraftChange: (draft: ReconciliationDraft) => void;
  onResetDraft: () => void;
  onApply: (payload: ReconciliationApplyPayload) => Promise<void>;
}

function ReconciliationWorkspace({
  month,
  draft,
  useSheet,
  onDraftChange,
  onResetDraft,
  onApply,
}: ReconciliationWorkspaceProps) {
  const t = useTranslations("Monthly.reconciliation");
  const computed = useReconciliation(month, draft, t("adjustmentLabel"));
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState(false);

  const handleApply = async () => {
    if (!computed.payload || computed.hasErrors || applying) return;
    setApplying(true);
    setApplyError(false);
    try {
      await onApply(computed.payload);
    } catch {
      setApplyError(true);
    } finally {
      setApplying(false);
    }
  };

  if (useSheet) {
    return (
      <>
        <MobileResultStrip computed={computed} />
        <SheetBody>
          <div className="space-y-5 pt-4">
            <ReconciliationForm
              month={month}
              draft={draft}
              computed={computed}
              onDraftChange={onDraftChange}
            />
            <div className="border-t border-border/60 pt-5">
              <ReconciliationSummaryPanel
                draft={draft}
                computed={computed}
                onDraftChange={onDraftChange}
                onResetDraft={onResetDraft}
                onApply={handleApply}
                applying={applying}
                applyError={applyError}
                showHero={false}
              />
            </div>
          </div>
        </SheetBody>
      </>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 overflow-hidden md:grid-cols-[minmax(0,1fr)_20rem] lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-h-0 overflow-y-auto px-5 py-5 md:px-6">
        <ReconciliationForm
          month={month}
          draft={draft}
          computed={computed}
          onDraftChange={onDraftChange}
        />
      </div>
      <aside className="flex min-h-0 flex-col overflow-y-auto border-t border-border/60 bg-muted/25 px-5 py-5 md:border-t-0 md:border-l">
        <ReconciliationSummaryPanel
          draft={draft}
          computed={computed}
          onDraftChange={onDraftChange}
          onResetDraft={onResetDraft}
          onApply={handleApply}
          applying={applying}
          applyError={applyError}
          showHero
        />
      </aside>
    </div>
  );
}

export function MonthReconciliationModal({
  month,
  year,
  open,
  onOpenChange,
  useSheet,
  draft,
  onDraftChange,
  onResetDraft,
  onApply,
}: MonthReconciliationModalProps) {
  const t = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const title = t("title", { month: formatMonthName(month.month, locale), year });
  const description = t("description");
  const bodyProps = { month, onDraftChange, onResetDraft, onApply };

  if (useSheet) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent closeLabel={t("closeAria")}>
          <SheetHeader>
            <SheetTitle className="first-letter:uppercase">{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {draft ? <ReconciliationWorkspace key={month.id} {...bodyProps} draft={draft} useSheet /> : null}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-4xl">
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <DialogHeader className="shrink-0 border-b border-border/50 px-5 pt-5 pr-14 pb-4 md:px-6 md:pt-5 md:pr-16 md:pb-4">
            <DialogTitle className="first-letter:uppercase">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {draft ? (
            <ReconciliationWorkspace key={month.id} {...bodyProps} draft={draft} useSheet={false} />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
