"use client";

import type { CSSProperties } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { cn, formatCurrency } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";
import { useCountUp } from "../use-count-up";

interface Props {
  data: YearWrappedData;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

function formatSignedPercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);
}

export function WrappedOverviewSlide({ data }: Props) {
  const t = useTranslations("Wrapped.overview");
  const locale = useLocale();
  const animatedBalance = useCountUp(data.endingBalance, 620);
  const animatedSavings = useCountUp(data.totalSavings, 680);

  const deltaTone =
    data.balanceDelta > 0
      ? "text-hero-positive"
      : data.balanceDelta < 0
        ? "text-hero-negative"
        : "text-hero-muted-foreground";

  const savingsTone =
    data.totalSavings > 0
      ? "text-hero-positive"
      : data.totalSavings < 0
        ? "text-hero-negative"
        : "text-hero-foreground";

  const DeltaIcon =
    data.balanceDelta > 0 ? ArrowUpRight : data.balanceDelta < 0 ? ArrowDownRight : Minus;

  const clampedRatePct =
    data.savingsRate !== null
      ? Math.max(0, Math.min(100, Math.round(data.savingsRate * 100)))
      : 0;

  return (
    <div className="flex flex-col gap-7 py-1">
      <h2
        style={delay(0)}
        className="animate-wrapped-stagger text-2xl font-light tracking-[-0.035em] text-hero-muted-foreground sm:text-3xl"
      >
        {t("title")}
      </h2>

      {/* Primary monumental figure: Ending balance */}
      <div style={delay(70)} className="animate-wrapped-stagger space-y-3">
        <p className="text-xs font-medium text-hero-muted-foreground">{t("endingBalance")}</p>
        <p className="text-[clamp(2.75rem,11vw,4.75rem)] font-light leading-[0.98] tracking-[-0.04em] text-hero-foreground finance-number">
          {formatCurrency(animatedBalance, locale)}
        </p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm finance-number">
          <span className={cn("inline-flex items-center gap-1 font-medium", deltaTone)}>
            <DeltaIcon className="size-4" aria-hidden="true" />
            {formatSignedCurrency(data.balanceDelta, locale)}
            {data.balanceGrowthPercent !== null ? (
              <span>({formatSignedPercent(data.balanceGrowthPercent, locale)})</span>
            ) : null}
          </span>
          <span className="text-xs text-hero-muted-foreground">
            {t("startedAt", { amount: formatCurrency(data.startingBalance, locale) })}
          </span>
        </div>
      </div>

      {/* Hairline-divided 2-column ledger: Net Savings + Savings Rate */}
      <div
        style={delay(150)}
        className="animate-wrapped-stagger grid gap-6 border-y border-hero-border py-6 sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-hero-border"
      >
        <div className="space-y-2 sm:pr-6">
          <p className="text-xs font-medium text-hero-muted-foreground">{t("totalSavings")}</p>
          <p
            className={cn(
              "text-3xl font-light leading-none tracking-[-0.035em] finance-number sm:text-4xl",
              savingsTone
            )}
          >
            {formatSignedCurrency(animatedSavings, locale)}
          </p>
          <p className="text-xs text-hero-muted-foreground finance-number">
            {t("monthlyAverage", { amount: formatSignedCurrency(data.avgMonthlySavings, locale) })}
          </p>
        </div>

        <div className="space-y-2.5 sm:pl-6">
          <p className="text-xs font-medium text-hero-muted-foreground">{t("savingsRate")}</p>
          <p className="text-3xl font-light leading-none tracking-[-0.035em] text-hero-foreground finance-number sm:text-4xl">
            {data.savingsRate !== null ? formatSavingsRate(data.savingsRate, locale) : "—"}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-wrapped-track">
            <div
              style={{ width: `${clampedRatePct}%`, ...delay(220) }}
              className={cn(
                "animate-wrapped-bar-x h-full rounded-full",
                data.totalSavings < 0 ? "bg-hero-negative" : "bg-hero-positive"
              )}
            />
          </div>
          <p className="text-xs text-hero-muted-foreground">{t("savingsRateHint")}</p>
        </div>
      </div>

      {/* Quiet inline comparison metadata */}
      {(data.comparison.previousYear || data.comparison.savingsVsAverageDiff !== null) && (
        <div
          style={delay(230)}
          className="animate-wrapped-stagger flex flex-wrap gap-x-6 gap-y-2 text-xs text-hero-muted-foreground finance-number"
        >
          {data.comparison.previousYear && (
            <p>
              {t("vsPreviousYear", { year: data.comparison.previousYear.year })}{" "}
              <span
                className={cn(
                  "font-medium",
                  data.comparison.previousYear.savingsDiff > 0
                    ? "text-hero-positive"
                    : data.comparison.previousYear.savingsDiff < 0
                      ? "text-hero-negative"
                      : "text-hero-foreground"
                )}
              >
                {formatSignedCurrency(data.comparison.previousYear.savingsDiff, locale)}
              </span>
            </p>
          )}
          {data.comparison.savingsVsAverageDiff !== null && (
            <p>
              {t("vsAverage")}{" "}
              <span
                className={cn(
                  "font-medium",
                  data.comparison.savingsVsAverageDiff > 0
                    ? "text-hero-positive"
                    : data.comparison.savingsVsAverageDiff < 0
                      ? "text-hero-negative"
                      : "text-hero-foreground"
                )}
              >
                {formatSignedCurrency(data.comparison.savingsVsAverageDiff, locale)}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
