"use client";

import { useState, type CSSProperties } from "react";
import { Flame, Trophy } from "lucide-react";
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
    <div className="flex flex-col gap-5 py-1">
      <div style={delay(40)} className="animate-wrapped-stagger space-y-1.5">
        <p className="text-sm font-medium text-hero-accent">{t("kicker")}</p>
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
        <p className="text-xs text-hero-muted-foreground">{t("interactiveHint")}</p>
      </div>

      <div
        style={delay(120)}
        className="animate-wrapped-stagger grid grid-cols-2 gap-3"
      >
        <div className="surface-wrapped-card rounded-lg p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-hero-muted-foreground">
            <Trophy className="size-3.5 text-hero-positive" aria-hidden="true" />
            <span>{t("bestMonth")}</span>
          </div>
          {data.bestSavingsMonth ? (
            <>
              <p className="mt-1.5 text-lg font-medium capitalize text-hero-foreground">
                {formatMonthName(data.bestSavingsMonth.month, locale)}
              </p>
              <p className="text-xs text-hero-positive finance-number">
                {formatSignedCurrency(data.bestSavingsMonth.savings, locale)}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-lg font-light text-hero-muted-foreground">—</p>
          )}
        </div>

        <div className="surface-wrapped-card rounded-lg p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-hero-muted-foreground">
            <Flame className="size-3.5 text-hero-accent" aria-hidden="true" />
            <span>{data.longestPositiveStreak ? t("streakLabel") : t("positiveMonthsLabel")}</span>
          </div>
          {data.longestPositiveStreak ? (
            <>
              <p className="mt-1.5 text-lg font-medium text-hero-foreground finance-number">
                {t("streakValue", { count: data.longestPositiveStreak.length })}
              </p>
              <p className="text-xs capitalize text-hero-muted-foreground">
                {formatMonthName(data.longestPositiveStreak.startMonth, locale, "short")} –{" "}
                {formatMonthName(data.longestPositiveStreak.endMonth, locale, "short")}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1.5 text-lg font-medium text-hero-foreground finance-number">
                {data.positiveMonthsCount} / {Math.max(data.activeMonthsCount, 12)}
              </p>
              <p className="text-xs text-hero-muted-foreground">{t("positiveMonthsHint")}</p>
            </>
          )}
        </div>
      </div>

      <div
        style={delay(220)}
        className="animate-wrapped-stagger surface-wrapped-card rounded-lg p-4 sm:p-5"
      >
        <div
          role="group"
          aria-label={t("chartLabel")}
          className="grid grid-cols-12 items-end gap-1 sm:gap-2"
        >
          {data.monthlySeries.map((point, index) => {
            const isSelected = point.month === selectedMonth;
            const isBest = data.bestSavingsMonth?.month === point.month && point.savings > 0;
            const ratio = Math.abs(point.savings) / maxAbs;
            const barHeightPct = point.savings === 0 ? 4 : Math.max(12, Math.round(ratio * 100));
            const shortLabel = formatMonthName(point.month, locale, "short").replace(".", "").slice(0, 3);

            return (
              <button
                key={point.month}
                type="button"
                onClick={() => handleSelectMonth(point.month)}
                onMouseEnter={() => setSelectedMonth(point.month)}
                aria-pressed={isSelected}
                aria-label={`${formatMonthName(point.month, locale)}: ${formatSignedCurrency(point.savings, locale)}`}
                className={cn(
                  "group flex flex-col items-center gap-1.5 rounded-md py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent",
                  isSelected ? "bg-hero-control/12" : "hover:bg-hero-control/8"
                )}
              >
                <div className="flex h-36 w-full flex-col justify-end px-0.5 sm:h-40 sm:px-1">
                  {hasNegatives ? (
                    <div className="flex h-full w-full flex-col">
                      <div className="flex flex-[2] items-end justify-center border-b border-hero-border pb-0.5">
                        {point.savings > 0 && (
                          <div
                            style={{
                              height: `${barHeightPct}%`,
                              ...delay(180 + index * 32),
                            }}
                            className={cn(
                              "animate-wrapped-bar-y w-full origin-bottom rounded-t-sm transition-opacity",
                              isBest ? "bg-primary" : "bg-hero-positive/85",
                              !isSelected && "opacity-75 group-hover:opacity-100"
                            )}
                          />
                        )}
                      </div>
                      <div className="flex flex-1 items-start justify-center pt-0.5">
                        {point.savings < 0 && (
                          <div
                            style={{
                              height: `${barHeightPct}%`,
                              ...delay(180 + index * 32),
                            }}
                            className={cn(
                              "animate-wrapped-bar-y w-full origin-top rounded-b-sm bg-hero-negative/85 transition-opacity",
                              !isSelected && "opacity-75 group-hover:opacity-100"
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
                          ...delay(180 + index * 32),
                        }}
                        className={cn(
                          "animate-wrapped-bar-y w-full origin-bottom rounded-t-sm transition-opacity",
                          point.savings === 0
                            ? "bg-wrapped-track"
                            : isBest
                              ? "bg-primary"
                              : "bg-hero-positive/85",
                          !isSelected && "opacity-75 group-hover:opacity-100"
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

        {selectedPoint && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hero-border pt-3.5">
            <div>
              <p className="text-sm font-medium capitalize text-hero-foreground">
                {formatMonthName(selectedPoint.month, locale)}
              </p>
              <p className="text-xs text-hero-muted-foreground finance-number">
                {t("monthDetailIncomeExpense", {
                  income: formatCurrency(selectedPoint.totalIncome, locale),
                  expenses: formatCurrency(selectedPoint.totalExpenses, locale),
                })}
              </p>
            </div>
            <div className="text-right">
              <p
                className={cn(
                  "text-xl font-light tracking-[-0.03em] finance-number",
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
