"use client";

import { useId, useMemo, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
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
import { sanitizeMoneyExpressionInput } from "@/lib/currency-input";
import {
  buildReconciliationApplyPayload,
  computeReconciliation,
  createReconciliationLine,
  formatCurrencyCents,
  formatSignedCurrencyCents,
  getReconciliationAdjustment,
  getReconciliationChanges,
  hasExtraPayField,
  isZeroAmount,
  parseReconciliationDraft,
  type ReconciliationApplyPayload,
  type ReconciliationDraft,
  type ReconciliationField,
  type ReconciliationLine,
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
  describedBy?: string;
  className?: string;
}

function AmountInput({ id, value, onChange, invalid, label, describedBy, className }: AmountInputProps) {
  return (
    <div className={cn("relative w-32 shrink-0", className)}>
      <Input
        id={id}
        value={value}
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
  );
}

interface LineListProps {
  lines: ReconciliationLine[];
  errors: Record<string, string>;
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
  namePlaceholder,
  fallbackName,
  amountLabel,
  removeLabel,
  addLabel,
  onChange,
}: LineListProps) {
  const t = useTranslations("Monthly.reconciliation");
  const updateLine = (id: string, patch: Partial<ReconciliationLine>) =>
    onChange(lines.map((line) => (line.id === id ? { ...line, ...patch } : line)));

  return (
    <div className="mt-3 space-y-2">
      {lines.map((line, index) => {
        const name = line.label.trim() || fallbackName(index);
        const errorId = `${line.id}-error`;
        return (
          <div key={line.id}>
            <div className="flex items-center gap-2">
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
                invalid={Boolean(errors[line.id])}
                describedBy={errors[line.id] ? errorId : undefined}
                label={amountLabel(name)}
                onChange={(amount) => updateLine(line.id, { amount })}
              />
              {lines.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={removeLabel(name)}
                  onClick={() => onChange(lines.filter((item) => item.id !== line.id))}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X />
                </Button>
              ) : (
                <span aria-hidden="true" className="size-7 shrink-0" />
              )}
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

interface InAccountToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  ariaLabel: string;
}

function InAccountToggle({ checked, onChange, label, ariaLabel }: InAccountToggleProps) {
  return (
    <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
      <input
        type="checkbox"
        checked={checked}
        aria-label={ariaLabel}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 rounded border-border accent-primary"
      />
      <span>{label}</span>
    </label>
  );
}

interface ReconciliationBodyProps {
  month: MonthData;
  draft: ReconciliationDraft;
  onDraftChange: (draft: ReconciliationDraft) => void;
  onResetDraft: () => void;
  onApply: (payload: ReconciliationApplyPayload) => Promise<void>;
}

function useReconciliation(month: MonthData, draft: ReconciliationDraft) {
  return useMemo(() => {
    const parsed = parseReconciliationDraft(draft, month);
    const result = computeReconciliation(month, parsed.values);
    return {
      ...parsed,
      result,
      changes: getReconciliationChanges(month, parsed.values),
      adjustment: getReconciliationAdjustment(result),
    };
  }, [draft, month]);
}

function ReconciliationForm({ month, draft, onDraftChange }: Omit<ReconciliationBodyProps, "onApply" | "onResetDraft">) {
  const t = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const fieldId = useId();
  const { errors, values, result } = useReconciliation(month, draft);
  const showExtraPay = hasExtraPayField(month);
  const update = (patch: Partial<ReconciliationDraft>) => onDraftChange({ ...draft, ...patch });

  const renderForecastField = (field: ReconciliationField) => {
    const inputId = `${fieldId}-${field}`;
    const hintId = `${inputId}-hint`;
    const errorId = `${inputId}-error`;
    const forecast = formatCurrencyCents(month[field], locale);
    const change = values[field] - month[field];
    return (
      <div key={field}>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={inputId} className="text-sm font-medium text-foreground">
            {t(field)}
          </label>
          <AmountInput
            id={inputId}
            value={draft[field]}
            invalid={Boolean(errors[field])}
            describedBy={errors[field] ? `${hintId} ${errorId}` : hintId}
            label={t(field)}
            onChange={(value) => update({ [field]: value })}
            className="mr-9"
          />
        </div>
        <p id={hintId} className="mt-1 text-xs text-muted-foreground finance-number">
          {isZeroAmount(change)
            ? t("forecast", { amount: forecast })
            : t("forecastChange", { amount: forecast, change: formatSignedCurrencyCents(change, locale) })}
        </p>
        {errors[field] ? (
          <p id={errorId} className="mt-1 text-xs text-destructive">{t("amountInvalid")}</p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <section aria-labelledby={`${fieldId}-accounts`}>
        <h3 id={`${fieldId}-accounts`} className="text-sm font-medium text-foreground">
          {t("accountsHeading")}
        </h3>
        <LineList
          lines={draft.accounts}
          errors={errors}
          namePlaceholder={(index) => (index === 0 ? t("defaultAccountName") : t("accountNamePlaceholder"))}
          fallbackName={(index) => (index === 0 ? t("defaultAccountName") : `${t("accountNamePlaceholder")} ${index + 1}`)}
          amountLabel={(name) => t("accountAmountAria", { name })}
          removeLabel={(name) => t("removeAccountAria", { name })}
          addLabel={t("addAccount")}
          onChange={(accounts) => update({ accounts })}
        />
        <p className="mt-1 text-xs text-muted-foreground finance-number">
          {t("expectedAccounts", { amount: formatCurrencyCents(result.expectedAccounts, locale) })}
        </p>
      </section>

      <section aria-labelledby={`${fieldId}-cards`} className="border-t border-border/60 pt-5">
        <h3 id={`${fieldId}-cards`} className="text-sm font-medium text-foreground">
          {t("cardsHeading")}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("cardsDescription")}</p>
        <LineList
          lines={draft.cards}
          errors={errors}
          namePlaceholder={() => t("cardNamePlaceholder")}
          fallbackName={(index) => t("cardFallbackName", { number: index + 1 })}
          amountLabel={(name) => t("cardAmountAria", { name })}
          removeLabel={(name) => t("removeCardAria", { name })}
          addLabel={t("addCard")}
          onChange={(cards) => update({ cards })}
        />
      </section>

      <section aria-labelledby={`${fieldId}-pending`} className="border-t border-border/60 pt-5">
        <h3 id={`${fieldId}-pending`} className="text-sm font-medium text-foreground">
          {t("pendingHeading")}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("pendingDescription")}</p>
        <div className="mt-3 space-y-3">
          {renderForecastField("homeExpense")}
          <InAccountToggle
            checked={draft.homeExpensePaid}
            label={t("alreadyPaid")}
            ariaLabel={t("homeExpensePaidAria")}
            onChange={(homeExpensePaid) => update({ homeExpensePaid })}
          />
        </div>
      </section>

      <section aria-labelledby={`${fieldId}-income`} className="border-t border-border/60 pt-5">
        <h3 id={`${fieldId}-income`} className="text-sm font-medium text-foreground">
          {t("incomeHeading")}
        </h3>
        <div className="mt-3 space-y-3">
          {renderForecastField("payslip")}
          {showExtraPay ? renderForecastField("additionalPayslip") : null}
          <InAccountToggle
            checked={draft.payslipInAccount}
            label={t("inAccount")}
            ariaLabel={t("payslipInAccountAria")}
            onChange={(payslipInAccount) => update({ payslipInAccount })}
          />
        </div>
        <div className="mt-4 space-y-3 border-t border-border/60 pt-4">
          {renderForecastField("interests")}
          <InAccountToggle
            checked={draft.interestsInAccount}
            label={t("inAccount")}
            ariaLabel={t("interestsInAccountAria")}
            onChange={(interestsInAccount) => update({ interestsInAccount })}
          />
        </div>
      </section>
    </div>
  );
}

function ReconciliationSummary({ month, draft, onDraftChange, onResetDraft, onApply }: ReconciliationBodyProps) {
  const t = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const { errors, values, result, changes, adjustment: remainingAdjustment } = useReconciliation(month, draft);
  const [applying, setApplying] = useState(false);
  // Without an account balance the difference means nothing yet.
  const hasAccountBalance = draft.accounts.some((line) => line.amount.trim() !== "");
  const adjustment = hasAccountBalance ? remainingAdjustment : null;
  const [applyError, setApplyError] = useState(false);
  const hasErrors = Object.keys(errors).length > 0;
  const payload = buildReconciliationApplyPayload(month, values, {
    registerAdjustment: draft.registerAdjustment && hasAccountBalance,
    adjustmentLabel: t("adjustmentLabel"),
  });

  const handleApply = async () => {
    if (!payload || hasErrors || applying) return;
    setApplying(true);
    setApplyError(false);
    try {
      await onApply(payload);
    } catch {
      setApplyError(true);
    } finally {
      setApplying(false);
    }
  };

  const absoluteDifference = formatCurrencyCents(Math.abs(result.difference), locale);

  return (
    <section aria-label={t("resultHeading")} aria-live="polite" className="space-y-3">
      <dl className="space-y-1.5 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{t("realBalance")}</dt>
          <dd className={cn("finance-number", hasAccountBalance ? "text-foreground" : "text-muted-foreground")}>
            {hasAccountBalance ? formatCurrencyCents(result.realBalance, locale) : "—"}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted-foreground">{t("gridlyBalance")}</dt>
          <dd className="finance-number text-foreground">{formatCurrencyCents(result.gridlyBalance, locale)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-border/60 pt-1.5">
          <dt className="font-medium text-foreground">{t("difference")}</dt>
          <dd
            className={cn(
              "text-base font-medium finance-number",
              hasAccountBalance ? differenceClassName(result.difference) : "text-muted-foreground",
            )}
          >
            {hasAccountBalance ? formatSignedCurrencyCents(result.difference, locale) : "—"}
          </dd>
        </div>
      </dl>
      <div className="space-y-0.5 text-xs text-muted-foreground finance-number">
        <p>
          {!hasAccountBalance
            ? t("enterAccountBalance")
            : isZeroAmount(result.difference)
            ? t("balanced")
            : result.difference > 0
              ? t("moreThanGridly", { amount: absoluteDifference })
              : t("lessThanGridly", { amount: absoluteDifference })}
        </p>
        {hasAccountBalance && !isZeroAmount(result.gridlyAdjustment) ? (
          <p>{t("afterApply", { amount: formatSignedCurrencyCents(result.differenceAfterApply, locale) })}</p>
        ) : null}
      </div>

      {changes.length > 0 ? (
        <div className="rounded-md bg-muted/60 px-3 py-2 text-xs">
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

      <div>
        <label
          className={cn(
            "inline-flex items-center gap-2 text-sm text-foreground",
            adjustment ? "cursor-pointer" : "cursor-not-allowed opacity-50",
          )}
        >
          <input
            type="checkbox"
            checked={draft.registerAdjustment && adjustment !== null}
            disabled={!adjustment}
            onChange={(event) => onDraftChange({ ...draft, registerAdjustment: event.target.checked })}
            className="size-4 rounded border-border accent-primary"
          />
          <span>{t("adjustmentToggle")}</span>
        </label>
        <p className="mt-0.5 pl-6 text-xs text-muted-foreground finance-number">
          {!hasAccountBalance
            ? t("adjustmentNeedsBalance")
            : !adjustment
            ? t("adjustmentNone")
            : t(adjustment.type === "income" ? "adjustmentIncome" : "adjustmentExpense", {
                amount: formatCurrencyCents(adjustment.amount, locale),
              })}
        </p>
      </div>

      {!payload && !hasErrors ? (
        <p className="text-xs text-muted-foreground">{t("nothingToApply")}</p>
      ) : null}
      {applyError ? (
        <p role="alert" className="text-xs text-destructive">{t("applyError")}</p>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onResetDraft} disabled={applying}>
          {t("resetDraft")}
        </Button>
        <Button type="button" onClick={handleApply} disabled={!payload || hasErrors || applying}>
          {applying ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {applying ? t("applying") : t("apply")}
        </Button>
      </div>
    </section>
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
          <SheetBody>
            {draft ? (
              <div key={month.id} className="space-y-5">
                <ReconciliationForm {...bodyProps} draft={draft} />
                <div className="border-t border-border/60 pt-5">
                  <ReconciliationSummary {...bodyProps} draft={draft} />
                </div>
              </div>
            ) : null}
          </SheetBody>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <DialogHeader className="shrink-0 border-b border-border/50 px-5 pt-5 pr-14 pb-4 md:px-6 md:pt-6 md:pr-16 md:pb-5">
            <DialogTitle className="first-letter:uppercase">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {draft ? (
            <>
              <div key={`form-${month.id}`} className="min-h-0 flex-1 overflow-y-auto px-5 py-5 md:px-6">
                <ReconciliationForm {...bodyProps} draft={draft} />
              </div>
              <div key={`summary-${month.id}`} className="shrink-0 border-t border-border/60 px-5 py-4 md:px-6">
                <ReconciliationSummary {...bodyProps} draft={draft} />
              </div>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
