"use client";

import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { computeMonthIncomeAllocation } from "@/lib/income-allocation";
import {
  computeMonthStats,
  type ExpenseBreakdownKey,
  type ExpenseBreakdownRow,
} from "@/lib/month-stats";
import { IncomeAllocationContent } from "@/components/annual/income-allocation-content";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { MonthData } from "@/lib/types";

interface MonthStatsModalProps {
  month: MonthData;
  year: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  useSheet: boolean;
}

const CATEGORY_BAR_CLASS: Record<ExpenseBreakdownKey, string> = {
  home: "bg-chart-1",
  investment: "bg-chart-2",
  personal: "bg-chart-3",
  additional: "bg-chart-4",
  recurring: "bg-chart-5",
};

function getRateColorClassName(rate: number | null): string {
  if (rate === null || rate === 0) return "text-muted-foreground";
  return rate > 0 ? "finance-number-positive" : "finance-number-negative";
}

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

function formatSharePercent(share: number | null, fallback: string): string {
  if (share === null) return fallback;
  return `${Math.round(share * 100)}%`;
}

function MonthStatsContent({ month }: { month: MonthData }) {
  const t = useTranslations("Monthly.stats");
  const locale = useLocale();
  const stats = useMemo(() => computeMonthStats(month), [month]);
  const incomeAllocation = useMemo(() => computeMonthIncomeAllocation(month), [month]);
  const [expandedRows, setExpandedRows] = useState<Set<ExpenseBreakdownKey>>(() => new Set());

  const toggleRow = (key: ExpenseBreakdownKey) => {
    setExpandedRows((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const renderRowMeta = (row: ExpenseBreakdownRow) => {
    if (row.key === "personal" && stats.personalRemaining !== 0) {
      return t("personalBudgetDetail", {
        budget: formatCurrency(stats.personalBudget, locale),
        remaining: formatCurrency(stats.personalRemaining, locale),
      });
    }

    if (row.key === "investment" && stats.additionalInvestment !== 0) {
      return t("investmentSplitDetail", {
        programmed: formatCurrency(stats.programmedInvestment, locale),
        additional: formatCurrency(stats.additionalInvestment, locale),
      });
    }

    if (row.key === "recurring" && row.items.length > 0) {
      return t("entryCount", { count: row.items.length });
    }

    if (row.key === "additional" && row.items.length > 0) {
      return stats.additionalInvestment !== 0
        ? t("additionalExcludingInvestment", { count: row.items.length })
        : t("entryCount", { count: row.items.length });
    }

    return null;
  };

  const unavailable = t("rateUnavailable");
  const hasIncomeOrExpenses = stats.totalIncome !== 0 || stats.totalExpenses !== 0;

  return (
    <div className="space-y-5">
      {/* Section 1: Key monthly ratios */}
      <section aria-label={t("ratiosHeading")}>
        <div className="grid grid-cols-2 gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("savingsRate")}</p>
            <p
              className={cn(
                "mt-1.5 text-3xl font-light leading-none tracking-[-0.04em] finance-number",
                getRateColorClassName(stats.savingsRate),
              )}
            >
              {stats.savingsRate === null ? unavailable : formatSavingsRate(stats.savingsRate, locale)}
            </p>
            <p className="mt-2 truncate text-xs text-muted-foreground finance-number">
              {stats.totalIncome > 0
                ? t("savingsRateContext", {
                    savings: formatSignedCurrency(stats.savings, locale),
                    income: formatCurrency(stats.totalIncome, locale),
                  })
                : t("noIncomeContext")}
            </p>
          </div>

          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{t("investmentRate")}</p>
            <p
              className={cn(
                "mt-1.5 text-3xl font-light leading-none tracking-[-0.04em] finance-number",
                getRateColorClassName(stats.investmentRate),
              )}
            >
              {stats.investmentRate === null
                ? unavailable
                : formatSavingsRate(stats.investmentRate, locale)}
            </p>
            <p className="mt-2 truncate text-xs text-muted-foreground finance-number">
              {stats.totalInvestment !== 0 || stats.totalIncome > 0
                ? t("investmentRateContext", {
                    amount: formatCurrency(stats.totalInvestment, locale),
                  })
                : t("noIncomeContext")}
            </p>
          </div>
        </div>
      </section>

      {/* Section 2: Income vs. expenses */}
      <section className="border-t border-border/60 pt-5" aria-label={t("incomeVsExpensesHeading")}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-foreground">{t("incomeVsExpensesHeading")}</p>
          <span
            className={cn(
              "text-sm font-medium finance-number",
              getRateColorClassName(stats.savings),
            )}
          >
            {formatSignedCurrency(stats.savings, locale)}
          </span>
        </div>

        {!hasIncomeOrExpenses ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("emptyIncomeVsExpenses")}</p>
        ) : (
          <>
            <div className="mt-3 space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-financial-positive"
                    />
                    <span className="truncate font-medium text-foreground">{t("incomeLabel")}</span>
                  </span>
                  <span className="shrink-0 font-medium text-foreground finance-number">
                    {formatCurrency(stats.totalIncome, locale)}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-financial-positive transition-[width] duration-200 motion-reduce:transition-none"
                    style={{ width: `${stats.incomeBarPercent}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-financial-negative"
                    />
                    <span className="truncate font-medium text-foreground">{t("expensesLabel")}</span>
                  </span>
                  <span className="shrink-0 font-medium text-foreground finance-number">
                    {formatCurrency(stats.totalExpenses, locale)}
                  </span>
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-financial-negative transition-[width] duration-200 motion-reduce:transition-none"
                    style={{ width: `${stats.expensesBarPercent}%` }}
                  />
                </div>
              </div>
            </div>

            <p className="mt-3 text-xs text-muted-foreground finance-number">
              {stats.expenseToIncomeRatio === null
                ? t("noIncomeContext")
                : stats.expenseToIncomeRatio > 1
                  ? t("expensesExceedIncome", {
                      percent: formatSavingsRate(stats.expenseToIncomeRatio, locale),
                    })
                  : t("expensesShareOfIncome", {
                      percent: formatSavingsRate(stats.expenseToIncomeRatio, locale),
                    })}
            </p>
          </>
        )}
      </section>

      {/* Section 3: Income allocation */}
      <section className="border-t border-border/60 pt-5" aria-label={t("incomeAllocationHeading")}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-foreground">{t("incomeAllocationHeading")}</p>
          {incomeAllocation.totalIncome > 0 ? (
            <span className="text-xs font-medium text-muted-foreground finance-number">
              {formatCurrency(incomeAllocation.totalIncome, locale)}
            </span>
          ) : null}
        </div>
        <div className="mt-3">
          <IncomeAllocationContent
            allocation={incomeAllocation}
            layout="stacked"
            emptyMessage={t("emptyIncomeAllocation")}
          />
        </div>
      </section>

      {/* Section 4: Expense breakdown */}
      <section className="border-t border-border/60 pt-5" aria-label={t("breakdownHeading")}>
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-foreground">{t("breakdownHeading")}</p>
          <span className="text-sm font-medium text-foreground finance-number">
            {formatCurrency(stats.totalExpenses, locale)}
          </span>
        </div>

        {stats.expenseBreakdown.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("emptyExpenses")}</p>
        ) : (
          <>
            {stats.stackedSegments.length > 0 ? (
              <div
                aria-hidden="true"
                className="mt-3 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
              >
                {stats.stackedSegments.map((segment) => (
                  <div
                    key={segment.key}
                    className={cn(
                      "h-full transition-[width] duration-200 motion-reduce:transition-none",
                      CATEGORY_BAR_CLASS[segment.key],
                    )}
                    style={{ width: `${segment.barPercent}%` }}
                  />
                ))}
              </div>
            ) : null}

            <div className="mt-4 divide-y divide-border/50">
              {stats.expenseBreakdown.map((row) => {
                const isExpandable = row.items.length > 0;
                const isOpen = expandedRows.has(row.key);
                const meta = renderRowMeta(row);

                const rowHeaderContent = (
                  <>
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn("size-2 shrink-0 rounded-full", CATEGORY_BAR_CLASS[row.key])}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                        {t(`categories.${row.key}`)}
                      </span>
                      <span className="shrink-0 text-sm font-medium text-foreground finance-number">
                        {formatCurrency(row.amount, locale)}
                      </span>
                      <span className="w-10 shrink-0 text-right text-xs text-muted-foreground finance-number">
                        {formatSharePercent(row.shareOfExpenses, unavailable)}
                      </span>
                      <span className="flex w-4 shrink-0 items-center justify-center">
                        {isExpandable ? (
                          <ChevronRight
                            aria-hidden="true"
                            className={cn(
                              "size-4 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                              isOpen && "rotate-90",
                            )}
                          />
                        ) : null}
                      </span>
                    </div>

                    <div
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                          CATEGORY_BAR_CLASS[row.key],
                        )}
                        style={{ width: `${row.barPercent}%` }}
                      />
                    </div>

                    {meta ? (
                      <p className="mt-1.5 text-xs text-muted-foreground finance-number">{meta}</p>
                    ) : null}
                  </>
                );

                return (
                  <div key={row.key} className="py-3 first:pt-1 last:pb-0">
                    {isExpandable ? (
                      <button
                        type="button"
                        onClick={() => toggleRow(row.key)}
                        aria-expanded={isOpen}
                        className="w-full rounded-md text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {rowHeaderContent}
                      </button>
                    ) : (
                      <div>{rowHeaderContent}</div>
                    )}

                    {isExpandable ? (
                      <div
                        className={cn(
                          "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
                          isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                        )}
                      >
                        <div className="overflow-hidden">
                          <ul className="mt-2.5 ml-4 divide-y divide-border/40 border-l border-border/60 pl-3">
                            {row.items.map((item, index) => (
                              <li
                                key={`${row.key}-${index}-${item.label}`}
                                className="flex items-baseline justify-between gap-3 py-1.5 text-xs first:pt-0.5 last:pb-0.5"
                              >
                                <span className="min-w-0 flex-1 truncate text-foreground">
                                  {item.kind === "programmed"
                                    ? t("programmedInvestment")
                                    : item.label}
                                  {item.groupEntryCount !== undefined ? (
                                    <span className="ml-1.5 text-muted-foreground">
                                      ({t("groupEntryCount", { count: item.groupEntryCount })})
                                    </span>
                                  ) : null}
                                </span>
                                <span className="shrink-0 text-foreground finance-number">
                                  {formatCurrency(item.amount, locale)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {/* Fixed vs Variable split */}
            <div className="mt-4 border-t border-border/60 pt-4">
              <p className="text-xs font-medium text-muted-foreground">{t("fixedVsVariable")}</p>

              <div
                aria-hidden="true"
                className="mt-2.5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
              >
                {stats.fixedBarPercent > 0 ? (
                  <div
                    className="h-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                    style={{ width: `${stats.fixedBarPercent}%` }}
                  />
                ) : null}
                {stats.variableBarPercent > 0 ? (
                  <div
                    className="h-full bg-chart-4 transition-[width] duration-200 motion-reduce:transition-none"
                    style={{ width: `${stats.variableBarPercent}%` }}
                  />
                ) : null}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" />
                  <span className="text-muted-foreground">{t("fixedLabel")}</span>
                  <span className="font-medium text-foreground finance-number">
                    {formatSharePercent(stats.fixedShare, unavailable)}
                  </span>
                  <span className="text-muted-foreground finance-number">
                    ({formatCurrency(stats.fixedExpensesTotal, locale)})
                  </span>
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-chart-4" />
                  <span className="text-muted-foreground">{t("variableLabel")}</span>
                  <span className="font-medium text-foreground finance-number">
                    {formatSharePercent(stats.variableShare, unavailable)}
                  </span>
                  <span className="text-muted-foreground finance-number">
                    ({formatCurrency(stats.variableExpensesTotal, locale)})
                  </span>
                </span>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export function MonthStatsModal({
  month,
  year,
  open,
  onOpenChange,
  useSheet,
}: MonthStatsModalProps) {
  const t = useTranslations("Monthly.stats");
  const locale = useLocale();
  const monthName = formatMonthName(month.month, locale);
  const title = t("title", { month: monthName, year });
  const description = t("description");

  if (useSheet) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent closeLabel={t("closeAria")}>
          <SheetHeader>
            <SheetTitle className="first-letter:uppercase">{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          <SheetBody>
            <MonthStatsContent key={month.id} month={month} />
          </SheetBody>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
            <DialogTitle className="first-letter:uppercase">{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="px-5 py-5 md:px-6">
            <MonthStatsContent key={month.id} month={month} />
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
