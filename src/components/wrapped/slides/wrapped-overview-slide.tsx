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
  const animatedBalance = useCountUp(data.endingBalance, 760);
  const animatedSavings = useCountUp(data.totalSavings, 820);
  const animatedRate = useCountUp(
    data.savingsRate !== null ? Math.max(0, Math.min(1, data.savingsRate)) : 0,
    850
  );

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

  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - animatedRate);

  return (
    <div className="flex flex-col gap-5 py-1">
      <div style={delay(40)} className="animate-wrapped-stagger space-y-1.5">
        <p className="text-sm font-medium text-hero-accent">{t("kicker", { year: data.year })}</p>
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
      </div>

      <div
        style={delay(140)}
        className="animate-wrapped-stagger surface-wrapped-card rounded-lg p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-hero-muted-foreground">{t("endingBalance")}</p>
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-hero-border bg-hero-control/10 px-2.5 py-0.5 text-xs font-medium finance-number",
              deltaTone
            )}
          >
            <DeltaIcon className="size-3.5" aria-hidden="true" />
            {formatSignedCurrency(data.balanceDelta, locale)}
          </span>
        </div>

        <p className="mt-3 text-4xl font-light leading-none tracking-[-0.04em] text-hero-foreground finance-number sm:text-6xl">
          {formatCurrency(animatedBalance, locale)}
        </p>

        <p className="mt-3 text-xs text-hero-muted-foreground finance-number">
          {t("startedAt", { amount: formatCurrency(data.startingBalance, locale) })}
          {data.balanceGrowthPercent !== null && (
            <>
              {" · "}
              <span className={deltaTone}>
                {formatSignedPercent(data.balanceGrowthPercent, locale)}
              </span>
            </>
          )}
        </p>
      </div>

      <div
        style={delay(250)}
        className="animate-wrapped-stagger grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
      >
        <div className="surface-wrapped-card flex flex-col justify-between rounded-lg p-5">
          <div>
            <p className="text-sm font-medium text-hero-muted-foreground">{t("totalSavings")}</p>
            <p
              className={cn(
                "mt-2 text-3xl font-light leading-none tracking-[-0.04em] finance-number sm:text-4xl",
                savingsTone
              )}
            >
              {formatSignedCurrency(animatedSavings, locale)}
            </p>
          </div>

          <p className="mt-3 text-xs text-hero-muted-foreground finance-number">
            {t("monthlyAverage", { amount: formatSignedCurrency(data.avgMonthlySavings, locale) })}
          </p>
        </div>

        <div className="surface-wrapped-card flex items-center gap-4 rounded-lg p-5 sm:flex-col sm:justify-center sm:px-6">
          <div className="relative flex size-24 shrink-0 items-center justify-center">
            <svg viewBox="0 0 92 92" className="-rotate-90 size-24" aria-hidden="true">
              <circle
                cx="46"
                cy="46"
                r={ringRadius}
                fill="none"
                stroke="var(--wrapped-track)"
                strokeWidth="6"
              />
              <circle
                cx="46"
                cy="46"
                r={ringRadius}
                fill="none"
                stroke={data.totalSavings < 0 ? "var(--hero-negative)" : "var(--hero-positive)"}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <span className="absolute text-base font-medium text-hero-foreground finance-number">
              {data.savingsRate !== null ? formatSavingsRate(data.savingsRate, locale) : "—"}
            </span>
          </div>
          <div className="sm:text-center">
            <p className="text-sm font-medium text-hero-foreground">{t("savingsRate")}</p>
            <p className="mt-0.5 text-xs text-hero-muted-foreground">{t("savingsRateHint")}</p>
          </div>
        </div>
      </div>

      {(data.comparison.previousYear || data.comparison.savingsVsAverageDiff !== null) && (
        <div
          style={delay(360)}
          className="animate-wrapped-stagger flex flex-wrap gap-2"
        >
          {data.comparison.previousYear && (
            <div className="surface-wrapped-card rounded-md px-3.5 py-2 text-xs text-hero-muted-foreground finance-number">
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
            </div>
          )}
          {data.comparison.savingsVsAverageDiff !== null && (
            <div className="surface-wrapped-card rounded-md px-3.5 py-2 text-xs text-hero-muted-foreground finance-number">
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
