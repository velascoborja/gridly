"use client";

import { useLocale, useTranslations } from "next-intl";
import { House, Repeat, TrendingUp, Wallet } from "lucide-react";
import { InlineEditField } from "./inline-edit-field";
import { RecurringExpensesList } from "./recurring-expenses-list";
import { FixedPlanAddon, fixedPlanValueClassName } from "./fixed-plan-addon";
import { buildFixedExpensePlan, type MonthTemporalContext } from "@/lib/fixed-expense-plan";
import { sumRecurringExpenses } from "@/lib/recurring-expenses";
import { cn, formatCurrency } from "@/lib/utils";
import type { MonthData, RecurringExpense, Tag, YearConfig, YearRecurringExpense } from "@/lib/types";

type FixedUpdateOptions = Partial<Pick<
  MonthData,
  "homeExpenseManualOverride" | "personalExpenseManualOverride" | "investmentManualOverride"
>>;

interface Props {
  tags: Tag[];
  onCreateTag: (name: string, color: string) => Promise<Tag>;
  month: MonthData;
  onUpdate: (field: string, value: number, options?: FixedUpdateOptions) => Promise<void>;
  onRecurringEntriesChange: (entries: RecurringExpense[]) => void;
  onRecurringSeriesTagChange?: (yearRecurringExpenseId: number, tagId: number | null, tag: Tag | null) => void;
  annualDefaults: Pick<YearConfig, "monthlyHomeExpense" | "monthlyPersonalBudget" | "monthlyInvestment">;
  recurringTemplates?: Pick<YearRecurringExpense, "id" | "amount">[];
  temporalContext?: MonthTemporalContext;
  readOnly?: boolean;
  highlightId?: string | null;
}

export function FixedExpensesCard({
  tags,
  onCreateTag,
  month,
  onUpdate,
  onRecurringEntriesChange,
  onRecurringSeriesTagChange,
  annualDefaults,
  recurringTemplates = [],
  temporalContext = "current",
  readOnly = false,
  highlightId = null,
}: Props) {
  const t = useTranslations("Monthly.fixedExpenses");
  const locale = useLocale();
  const recurringTotal = sumRecurringExpenses(month.recurringExpenses);
  const plan = buildFixedExpensePlan(month, annualDefaults, recurringTemplates);
  const isPast = temporalContext === "past";
  const isFuture = temporalContext === "future";
  const planDelta = plan.actualTotal - plan.planTotal;
  const hasPlanDelta = Math.abs(planDelta) > 0.005;
  const personalLeftOver = month.personalRemaining;
  const personalSpentRatio = month.personalExpense > 0
    ? Math.min(Math.max(plan.personalNet / month.personalExpense, 0), 1)
    : 0;

  return (
    <div className="flex min-w-0 flex-col gap-1 p-4">
      {isPast ? (
        <div className="flex items-start justify-between gap-3 px-2 pb-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("titlePast")}</p>
            <p className="text-2xl font-light tracking-[-0.04em] finance-number text-foreground">
              {formatCurrency(plan.actualTotal, locale)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
            <span className="text-xs text-muted-foreground finance-number">
              {t("planTotal", { amount: formatCurrency(plan.planTotal, locale) })}
            </span>
            {hasPlanDelta ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-medium leading-none finance-number",
                  planDelta > 0
                    ? "bg-financial-negative/10 finance-number-negative"
                    : "bg-financial-positive/10 finance-number-positive"
                )}
                aria-label={t("planDeltaAria", { amount: formatCurrency(planDelta, locale) })}
              >
                {planDelta > 0 ? "+" : "−"}{formatCurrency(Math.abs(planDelta), locale)}
              </span>
            ) : null}
          </div>
        </div>
      ) : isFuture ? (
        <div className="flex items-start justify-between gap-3 px-2 pb-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("titleFuture")}</p>
            <p className="text-2xl font-light tracking-[-0.04em] finance-number text-month-future">
              {formatCurrency(plan.plannedMonthTotal, locale)}
            </p>
          </div>
          <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">
            {t("adjustmentCount", { count: plan.adjustmentCount })}
          </span>
        </div>
      ) : (
        <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">
          {t("title")}
        </p>
      )}
      <InlineEditField
        label={t("homeExpense")}
        icon={<House />}
        value={month.homeExpense}
        onSave={(v) => onUpdate("homeExpense", v)}
        readOnly={readOnly}
        activateOnRowPress
        resetValue={annualDefaults.monthlyHomeExpense}
        showReset={month.homeExpenseManualOverride}
        onReset={(v) => onUpdate("homeExpense", v, { homeExpenseManualOverride: false })}
        valueAddon={<FixedPlanAddon line={plan.home} temporalContext={temporalContext} />}
        valueClassName={fixedPlanValueClassName(plan.home, temporalContext)}
      />
      <InlineEditField
        label={t("personalExpense")}
        icon={<Wallet />}
        value={month.personalExpense}
        onSave={(v) => onUpdate("personalExpense", v)}
        readOnly={readOnly}
        activateOnRowPress
        resetValue={annualDefaults.monthlyPersonalBudget}
        showReset={month.personalExpenseManualOverride}
        onReset={(v) => onUpdate("personalExpense", v, { personalExpenseManualOverride: false })}
        valueAddon={<FixedPlanAddon line={plan.personal} temporalContext={temporalContext} />}
        valueClassName={fixedPlanValueClassName(plan.personal, temporalContext)}
      />
      {isPast ? (
        <div className="-mt-1 flex flex-col gap-1.5 pl-11.5 pr-2 pb-1">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-primary/10"
            role="img"
            aria-label={t("personalSpentOf", {
              spent: formatCurrency(plan.personalNet, locale),
              budget: formatCurrency(month.personalExpense, locale),
            })}
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${personalSpentRatio * 100}%` }} />
          </div>
          <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground finance-number">
            <span>
              {t("personalSpentOf", {
                spent: formatCurrency(plan.personalNet, locale),
                budget: formatCurrency(month.personalExpense, locale),
              })}
            </span>
            {Math.abs(personalLeftOver) > 0.005 ? (
              <span className={personalLeftOver > 0 ? "finance-number-positive" : "finance-number-negative"}>
                {t(personalLeftOver > 0 ? "personalLeftOver" : "personalOverspent", {
                  amount: formatCurrency(Math.abs(personalLeftOver), locale),
                })}
              </span>
            ) : null}
          </p>
        </div>
      ) : (
        <p className="-mt-2 pl-11.5 pr-2 text-xs text-muted-foreground tabular-nums">
          {t("personalNet", { amount: formatCurrency(plan.personalNet, locale) })}
        </p>
      )}
      <InlineEditField
        label={t("investment")}
        icon={<TrendingUp />}
        value={month.investment}
        onSave={(v) => onUpdate("investment", v)}
        readOnly={readOnly}
        activateOnRowPress
        resetValue={annualDefaults.monthlyInvestment}
        showReset={month.investmentManualOverride}
        onReset={(v) => onUpdate("investment", v, { investmentManualOverride: false })}
        valueAddon={<FixedPlanAddon line={plan.investment} temporalContext={temporalContext} />}
        valueClassName={fixedPlanValueClassName(plan.investment, temporalContext)}
      />
      <div
        className={cn(
          "mt-3 border-t pt-3",
          isPast ? "border-month-past/15" : isFuture ? "border-month-future/15" : "border-primary/15"
        )}
      >
        <div className="mb-2 flex items-center justify-between gap-3 px-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Repeat aria-hidden="true" className="size-3" />
            {t("recurringExpensesTitle")}
          </p>
          <span className="whitespace-nowrap text-xs font-medium finance-number finance-number-negative">
            {formatCurrency(recurringTotal, locale)}
          </span>
        </div>
        <RecurringExpensesList
          tags={tags}
          onCreateTag={onCreateTag}
          monthId={month.id}
          entries={month.recurringExpenses}
          onEntriesChange={onRecurringEntriesChange}
          onSeriesTagChange={onRecurringSeriesTagChange}
          planLines={plan.recurring}
          temporalContext={temporalContext}
          readOnly={readOnly}
          highlightId={highlightId}
        />
      </div>
    </div>
  );
}
