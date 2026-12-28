"use client";

import { useState } from "react";
import { ArrowUpRight, BotMessageSquare, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { LANDING_CURRENT_MONTH, type LandingYearPreview } from "@/lib/landing-preview-data";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";

interface LandingHeroPreviewProps {
  yearPreview: LandingYearPreview;
}

interface HighlightRow {
  label: string;
  amount: number;
  tone: "positive" | "negative" | "neutral";
  tag?: { name: string; color: keyof typeof TAG_COLORS };
  locked?: boolean;
}

export function LandingHeroPreview({ yearPreview }: LandingHeroPreviewProps) {
  const t = useTranslations("Landing.heroPreview");
  const locale = useLocale();
  const [selectedMonthNumber, setSelectedMonthNumber] = useState<number>(LANDING_CURRENT_MONTH);

  const selectedMonth =
    yearPreview.heroMonths.find((month) => month.month === selectedMonthNumber) ??
    yearPreview.currentMonth;

  const isPast = selectedMonth.month < LANDING_CURRENT_MONTH;
  const isCurrent = selectedMonth.month === LANDING_CURRENT_MONTH;
  const savingsPositive = selectedMonth.savings >= 0;
  const hasExtraPay = selectedMonth.additionalPayslip > 0;

  const recurringTotal = selectedMonth.recurringExpenses.reduce((sum, entry) => sum + entry.amount, 0);
  const fixedAndInvestment =
    selectedMonth.homeExpense +
    (selectedMonth.personalExpense - selectedMonth.personalRemaining) +
    selectedMonth.investment +
    recurringTotal;

  const highlightRows: HighlightRow[] = (() => {
    if (selectedMonth.month === 3) {
      return [
        { label: t("payslipRow"), amount: selectedMonth.payslip, tone: "positive" },
        { label: t("fixedPlanRow"), amount: -fixedAndInvestment, tone: "neutral" },
        {
          label: t("dentistRow"),
          amount: -140,
          tone: "neutral",
          tag: { name: t("healthTag"), color: "emerald" },
          locked: true,
        },
      ];
    }
    if (selectedMonth.month === 6) {
      return [
        { label: t("extraPayRow"), amount: selectedMonth.additionalPayslip, tone: "positive" },
        { label: t("payslipRow"), amount: selectedMonth.payslip, tone: "positive" },
        {
          label: t("indexFundRow"),
          amount: -500,
          tone: "neutral",
          tag: { name: t("investmentTag"), color: "violet" },
        },
      ];
    }
    if (selectedMonth.month === 12) {
      return [
        { label: t("extraPayRow"), amount: selectedMonth.additionalPayslip, tone: "positive" },
        { label: t("fixedPlanRow"), amount: -fixedAndInvestment, tone: "neutral" },
        {
          label: t("indexFundRow"),
          amount: -500,
          tone: "neutral",
          tag: { name: t("investmentTag"), color: "violet" },
        },
      ];
    }
    return [
      { label: t("taxRefundRow"), amount: 210, tone: "positive" },
      { label: t("fixedPlanRow"), amount: -fixedAndInvestment, tone: "neutral" },
      {
        label: t("groupLisbonRow"),
        amount: -228,
        tone: "neutral",
        tag: { name: t("groupLisbonTag"), color: "blue" },
      },
    ];
  })();

  return (
    <div className="min-w-0 space-y-2.5">
      {/* Interactive month rail matching MonthOverview temporal tokens */}
      <div
        role="tablist"
        aria-label={t("railAria")}
        className="grid grid-cols-4 gap-1.5 rounded-lg border border-border bg-muted/45 p-1"
      >
        {yearPreview.heroMonths.map((item) => {
          const isActive = item.month === selectedMonth.month;
          const isItemPast = item.month < LANDING_CURRENT_MONTH;
          const isItemCurrent = item.month === LANDING_CURRENT_MONTH;
          const isItemExtra = item.additionalPayslip > 0;

          return (
            <button
              key={item.month}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedMonthNumber(item.month)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium capitalize transition-colors",
                isActive
                  ? isItemPast
                    ? "border-month-past bg-month-past text-month-past-foreground"
                    : isItemCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-month-future bg-month-future text-month-future-foreground"
                  : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground"
              )}
            >
              <span>{formatMonthName(item.month, locale, "short")}</span>
              {isItemExtra ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "font-mono text-[10px] leading-none",
                    isActive ? "text-month-future-foreground/85" : "text-primary"
                  )}
                >
                  2×
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Single unified product window: dark month hero + hairline ledger + quiet assistant bar */}
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-featured">
        <div
          className={cn(
            "space-y-5 border-b border-hero-border px-5 py-5 text-hero-foreground transition-colors duration-200",
            isPast ? "surface-hero-past" : isCurrent ? "surface-hero" : "surface-hero-future"
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-2xl font-light tracking-[-0.035em] capitalize sm:text-3xl">
                {formatMonthName(selectedMonth.month, locale)} {yearPreview.yearData.config.year}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-hero-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 rounded-full",
                      isCurrent ? "bg-hero-positive" : isPast ? "bg-hero-muted-foreground" : "bg-hero-accent"
                    )}
                  />
                  {t(isCurrent ? "currentMonth" : isPast ? "pastMonth" : "futureMonth")}
                </span>
                <span className="finance-number text-hero-foreground/80">
                  {t("yearEndInline", {
                    year: yearPreview.yearData.config.year,
                    amount: formatCurrency(yearPreview.decemberMonth.endingBalance, locale),
                  })}
                </span>
              </div>
            </div>

            {hasExtraPay ? (
              <span className="inline-flex items-center rounded-full border border-hero-positive/30 bg-hero-positive/10 px-2.5 py-0.5 text-xs font-medium text-hero-positive">
                {t("extraPayTag")}
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-hero-muted-foreground">{t("netSavings")}</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-medium tracking-[-0.035em] finance-number sm:text-3xl",
                  savingsPositive ? "text-hero-positive" : "text-hero-negative"
                )}
              >
                {savingsPositive ? "+" : ""}
                {formatCurrency(selectedMonth.savings, locale)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-hero-muted-foreground">{t("endingBalance")}</p>
              <p className="mt-1 text-2xl font-light tracking-[-0.035em] finance-number text-hero-foreground sm:text-3xl">
                {formatCurrency(selectedMonth.endingBalance, locale)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-hero-border pt-4">
            <div>
              <p className="text-xs font-medium text-hero-muted-foreground">{t("startingBalance")}</p>
              <p className="mt-0.5 text-sm finance-number text-hero-foreground/90">
                {formatCurrency(selectedMonth.startingBalance, locale)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-hero-muted-foreground">{t("totalIncome")}</p>
              <p className="mt-0.5 text-sm finance-number text-hero-positive">
                {formatCurrency(selectedMonth.totalIncome, locale)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium text-hero-muted-foreground">{t("totalExpenses")}</p>
              <p className="mt-0.5 text-sm finance-number text-hero-negative">
                {formatCurrency(selectedMonth.totalExpenses, locale)}
              </p>
            </div>
          </div>
        </div>

        {/* Hairline ledger snapshot */}
        <div className="divide-y divide-border/60 px-5">
          <div className="flex items-center justify-between py-2.5">
            <span className="text-xs font-medium text-muted-foreground">{t("ledgerHeading")}</span>
            <span className="text-xs font-medium text-muted-foreground">EUR</span>
          </div>
          {highlightRows.map((row) => {
            const tagStyle = row.tag ? TAG_COLORS[row.tag.color] : null;
            return (
              <div key={row.label} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate text-foreground">{row.label}</span>
                  {row.tag && tagStyle ? (
                    <span
                      className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: tagStyle.bg,
                        borderColor: tagStyle.border,
                        color: tagStyle.text,
                      }}
                    >
                      {row.tag.name}
                    </span>
                  ) : null}
                  {row.locked ? (
                    <Lock className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
                  ) : null}
                </div>
                <span
                  className={cn(
                    "shrink-0 finance-number",
                    row.tone === "positive" ? "finance-number-positive" : "text-foreground"
                  )}
                >
                  {row.amount > 0 ? `+${formatCurrency(row.amount, locale)}` : formatCurrency(row.amount, locale)}
                </span>
              </div>
            );
          })}
        </div>

        {/* Assistant shortcut bar using Gridly's real BotMessageSquare icon */}
        <a
          href="#ai-channels"
          className="flex items-center justify-between gap-3 border-t border-border/70 bg-muted/45 px-5 py-3 text-xs text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground"
        >
          <span className="flex min-w-0 items-center gap-2">
            <BotMessageSquare className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <kbd className="hidden rounded border border-border bg-card px-1.5 py-0.5 font-mono text-xs text-foreground sm:inline-block">
              ⌘J
            </kbd>
            <span className="truncate">{t("assistantHint")}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-primary">
            {t("assistantAction")}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </span>
        </a>
      </div>
    </div>
  );
}
