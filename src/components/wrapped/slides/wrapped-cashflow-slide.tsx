"use client";

import { useState, type CSSProperties } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { cn, formatCurrency } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";
import { useCountUp } from "../use-count-up";

interface Props {
  data: YearWrappedData;
  onInteract: () => void;
}

type SegmentKey = "fixed" | "variable" | "investment";

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

export function WrappedCashflowSlide({ data, onInteract }: Props) {
  const t = useTranslations("Wrapped.cashflow");
  const locale = useLocale();
  const animatedIncome = useCountUp(data.totalIncome, 620);
  const animatedExpenses = useCountUp(data.totalExpenses, 620);

  const segments: Array<{
    key: SegmentKey;
    label: string;
    amount: number;
    share: number;
    barClass: string;
    dotClass: string;
  }> = [
    {
      key: "fixed",
      label: t("fixed"),
      amount: data.fixedVsVariable.fixedTotal,
      share: data.fixedVsVariable.fixedShare,
      barClass: "bg-primary",
      dotClass: "bg-primary",
    },
    {
      key: "variable",
      label: t("variable"),
      amount: data.fixedVsVariable.variableTotal,
      share: data.fixedVsVariable.variableShare,
      barClass: "bg-hero-accent",
      dotClass: "bg-hero-accent",
    },
    ...(data.fixedVsVariable.investmentTotal > 0
      ? [
          {
            key: "investment" as const,
            label: t("investment"),
            amount: data.fixedVsVariable.investmentTotal,
            share: data.fixedVsVariable.investmentShare,
            barClass: "bg-hero-positive",
            dotClass: "bg-hero-positive",
          },
        ]
      : []),
  ];

  const [activeSegment, setActiveSegment] = useState<SegmentKey>(segments[0]?.key ?? "fixed");

  const maxFlow = Math.max(1, data.totalIncome, data.totalExpenses);
  const incomePct = Math.round((data.totalIncome / maxFlow) * 100);
  const expensePct = Math.round((data.totalExpenses / maxFlow) * 100);

  const handleSelectSegment = (key: SegmentKey) => {
    setActiveSegment(key);
    onInteract();
  };

  return (
    <div className="flex flex-col gap-7 py-1">
      <h2
        style={delay(0)}
        className="animate-wrapped-stagger text-3xl font-light tracking-[-0.035em] text-hero-foreground sm:text-4xl"
      >
        {t("title")}
      </h2>

      {/* Unboxed proportional income vs expenses comparison */}
      <div style={delay(70)} className="animate-wrapped-stagger space-y-5">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-hero-muted-foreground">{t("income")}</span>
            <span className="text-3xl font-light tracking-[-0.035em] text-hero-positive finance-number sm:text-4xl">
              {formatCurrency(animatedIncome, locale)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-wrapped-track">
            <div
              style={{ width: `${incomePct}%`, ...delay(140) }}
              className="animate-wrapped-bar-x h-full rounded-full bg-hero-positive"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-hero-muted-foreground">{t("expenses")}</span>
            <span className="text-3xl font-light tracking-[-0.035em] text-hero-foreground finance-number sm:text-4xl">
              {formatCurrency(animatedExpenses, locale)}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-wrapped-track">
            <div
              style={{ width: `${expensePct}%`, ...delay(200) }}
              className="animate-wrapped-bar-x h-full rounded-full bg-hero-accent"
            />
          </div>
        </div>
      </div>

      {/* Expense mix segmented bar + unified interactive ledger rows (zero duplicate button cards) */}
      <div
        style={delay(160)}
        className="animate-wrapped-stagger space-y-4 border-t border-hero-border pt-6"
      >
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-hero-foreground">{t("expenseMixTitle")}</p>
          <p className="text-xs text-hero-muted-foreground">{t("tapSegmentHint")}</p>
        </div>

        <div className="flex h-3 w-full overflow-hidden rounded-full bg-wrapped-track">
          {segments.map((segment, index) => (
            <button
              key={segment.key}
              type="button"
              onClick={() => handleSelectSegment(segment.key)}
              aria-pressed={activeSegment === segment.key}
              aria-label={`${segment.label}: ${formatCurrency(segment.amount, locale)}`}
              style={{
                width: `${Math.max(segment.share * 100, segment.amount > 0 ? 4 : 0)}%`,
                ...delay(200 + index * 50),
              }}
              className={cn(
                "animate-wrapped-bar-x h-full transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-foreground",
                segment.barClass,
                activeSegment === segment.key ? "opacity-100" : "opacity-45 hover:opacity-80"
              )}
            />
          ))}
        </div>

        <div className="divide-y divide-hero-border border-y border-hero-border">
          {segments.map((segment) => {
            const isSelected = segment.key === activeSegment;
            return (
              <button
                key={segment.key}
                type="button"
                onClick={() => handleSelectSegment(segment.key)}
                aria-pressed={isSelected}
                className={cn(
                  "flex w-full items-center justify-between gap-4 px-2 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent",
                  isSelected ? "bg-hero-control/8" : "hover:bg-hero-control/5"
                )}
              >
                <span className="flex items-center gap-2.5 text-sm">
                  <span className={cn("size-2.5 shrink-0 rounded-full", segment.dotClass)} />
                  <span className={cn(isSelected ? "font-medium text-hero-foreground" : "text-hero-muted-foreground")}>
                    {segment.label}
                  </span>
                </span>
                <span className="flex items-baseline gap-4 finance-number">
                  <span className="text-xs text-hero-muted-foreground">
                    {formatSavingsRate(segment.share, locale)}
                  </span>
                  <span className={cn("text-sm", isSelected ? "font-medium text-hero-foreground" : "text-hero-foreground/80")}>
                    {formatCurrency(segment.amount, locale)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet contextual footnote for extra payslips & personal budget saved */}
      {(data.extraPaysTotal > 0 || data.personalBudgetSaved > 0) && (
        <div
          style={delay(240)}
          className="animate-wrapped-stagger flex flex-wrap gap-x-8 gap-y-2 text-xs text-hero-muted-foreground"
        >
          {data.extraPaysTotal > 0 && (
            <p>
              {t("extraPaysLabel", { count: data.extraPaysCount })}{" "}
              <span className="font-medium text-hero-foreground finance-number">
                {formatCurrency(data.extraPaysTotal, locale)}
              </span>
            </p>
          )}
          {data.personalBudgetSaved > 0 && (
            <p>
              {t("personalSavedLabel")}{" "}
              <span className="font-medium text-hero-positive finance-number">
                {formatCurrency(data.personalBudgetSaved, locale)}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
