"use client";

import { useState, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";

interface Props {
  data: YearWrappedData;
  onInteract: () => void;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

export function WrappedRhythmSlide({ data, onInteract }: Props) {
  const t = useTranslations("Wrapped.rhythm");
  const locale = useLocale();
  const initialMonth = data.bestSavingsMonth?.month ?? data.monthlySeries[0]?.month ?? 1;
  const [selectedMonth, setSelectedMonth] = useState<number>(initialMonth);

  const selectedPoint =
    data.monthlySeries.find((point) => point.month === selectedMonth) ?? data.monthlySeries[0];
  const maxAbs = Math.max(1, ...data.monthlySeries.map((point) => Math.abs(point.savings)));
  const hasNegatives = data.monthlySeries.some((point) => point.savings < 0);

  const handleSelectMonth = (month: number) => {
    setSelectedMonth(month);
    onInteract();
  };

  return (
    <div className="flex flex-col gap-6 py-1">
      <div style={delay(0)} className="animate-wrapped-stagger space-y-1.5">
        <h2 className="text-3xl font-light tracking-[-0.035em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
        <p className="text-xs text-hero-muted-foreground">{t("interactiveHint")}</p>
      </div>

      {/* Unboxed 2-column highlight strip */}
      <div
        style={delay(70)}
        className="animate-wrapped-stagger grid grid-cols-2 divide-x divide-hero-border border-y border-hero-border py-4"
      >
        <div className="pr-4">
          <p className="text-xs font-medium text-hero-muted-foreground">{t("bestMonth")}</p>
          {data.bestSavingsMonth ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-medium capitalize text-hero-foreground">
                {formatMonthName(data.bestSavingsMonth.month, locale)}
              </span>
              <span className="text-sm text-hero-positive finance-number">
                {formatSignedCurrency(data.bestSavingsMonth.savings, locale)}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-lg font-light text-hero-muted-foreground">—</p>
          )}
        </div>

        <div className="pl-4">
          <p className="text-xs font-medium text-hero-muted-foreground">
            {data.longestPositiveStreak ? t("streakLabel") : t("positiveMonthsLabel")}
          </p>
          {data.longestPositiveStreak ? (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-medium text-hero-foreground finance-number">
                {t("streakValue", { count: data.longestPositiveStreak.length })}
              </span>
              <span className="text-xs capitalize text-hero-muted-foreground">
                {formatMonthName(data.longestPositiveStreak.startMonth, locale, "short")} –{" "}
                {formatMonthName(data.longestPositiveStreak.endMonth, locale, "short")}
              </span>
            </div>
          ) : (
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-lg font-medium text-hero-foreground finance-number">
                {data.positiveMonthsCount} / {Math.max(data.activeMonthsCount, 12)}
              </span>
              <span className="text-xs text-hero-muted-foreground">{t("positiveMonthsHint")}</span>
            </div>
          )}
        </div>
      </div>

      {/* Pattern break: full-width unboxed 12-month pulse chart */}
      <div style={delay(140)} className="animate-wrapped-stagger space-y-4">
        <div
          role="group"
          aria-label={t("chartLabel")}
          className="grid grid-cols-12 items-end gap-1 sm:gap-2"
        >
          {data.monthlySeries.map((point, index) => {
            const isSelected = point.month === selectedMonth;
            const isBest = data.bestSavingsMonth?.month === point.month && point.savings > 0;
            const ratio = Math.abs(point.savings) / maxAbs;
            const barHeightPct = point.savings === 0 ? 4 : Math.max(10, Math.round(ratio * 100));
            const shortLabel = formatMonthName(point.month, locale, "short").replace(".", "").slice(0, 3);

            return (
              <button
                key={point.month}
                type="button"
                onClick={() => handleSelectMonth(point.month)}
                onMouseEnter={() => handleSelectMonth(point.month)}
                onFocus={() => handleSelectMonth(point.month)}
                aria-pressed={isSelected}
                aria-label={`${formatMonthName(point.month, locale)}: ${formatSignedCurrency(point.savings, locale)}`}
                className={cn(
                  "group flex flex-col items-center gap-2 rounded-md py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent",
                  isSelected ? "bg-hero-control/10" : "hover:bg-hero-control/6"
                )}
              >
                <div className="flex h-40 w-full flex-col justify-end px-0.5 sm:h-44 sm:px-1">
                  {hasNegatives ? (
                    <div className="flex h-full w-full flex-col">
                      <div className="flex flex-[2] items-end justify-center border-b border-hero-border pb-0.5">
                        {point.savings > 0 && (
                          <div
                            style={{
                              height: `${barHeightPct}%`,
                              ...delay(120 + index * 20),
                            }}
                            className={cn(
                              "animate-wrapped-bar-y w-full origin-bottom rounded-t-xs transition-opacity",
                              isBest ? "bg-primary" : "bg-hero-positive/85",
                              !isSelected && "opacity-70 group-hover:opacity-100"
                            )}
                          />
                        )}
                      </div>
                      <div className="flex flex-1 items-start justify-center pt-0.5">
                        {point.savings < 0 && (
                          <div
                            style={{
                              height: `${barHeightPct}%`,
                              ...delay(120 + index * 20),
                            }}
                            className={cn(
                              "animate-wrapped-bar-y w-full origin-top rounded-b-xs bg-hero-negative/85 transition-opacity",
                              !isSelected && "opacity-70 group-hover:opacity-100"
                            )}
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full w-full items-end justify-center border-b border-hero-border pb-0.5">
                      <div
                        style={{
                          height: `${barHeightPct}%`,
                          ...delay(120 + index * 20),
                        }}
                        className={cn(
                          "animate-wrapped-bar-y w-full origin-bottom rounded-t-xs transition-opacity",
                          point.savings === 0
                            ? "bg-wrapped-track"
                            : isBest
                              ? "bg-primary"
                              : "bg-hero-positive/85",
                          !isSelected && "opacity-70 group-hover:opacity-100"
                        )}
                      />
                    </div>
                  )}
                </div>
                <span
                  className={cn(
                    "text-xs capitalize leading-none",
                    isSelected
                      ? "font-semibold text-hero-foreground"
                      : "text-hero-muted-foreground"
                  )}
                >
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </div>

        {/* Single matte readout bar for the active month */}
        {selectedPoint && (
          <div className="surface-wrapped-card flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3.5">
            <div>
              <p className="text-sm font-medium capitalize text-hero-foreground">
                {formatMonthName(selectedPoint.month, locale)}
              </p>
              <p className="mt-0.5 text-xs text-hero-muted-foreground finance-number">
                {t("monthDetailIncomeExpense", {
                  income: formatCurrency(selectedPoint.totalIncome, locale),
                  expenses: formatCurrency(selectedPoint.totalExpenses, locale),
                })}
              </p>
            </div>
            <div className="text-right">
              <p
                className={cn(
                  "text-2xl font-light tracking-[-0.03em] finance-number",
                  selectedPoint.savings > 0
                    ? "text-hero-positive"
                    : selectedPoint.savings < 0
                      ? "text-hero-negative"
                      : "text-hero-foreground"
                )}
              >
                {formatSignedCurrency(selectedPoint.savings, locale)}
              </p>
              <p className="text-xs text-hero-muted-foreground finance-number">
                {selectedPoint.savingsRate !== null
                  ? t("monthSavingsRate", {
                      rate: formatSavingsRate(selectedPoint.savingsRate, locale),
                    })
                  : "—"}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
