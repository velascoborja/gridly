"use client";

import { useState, type CSSProperties } from "react";
import { Gift, PiggyBank } from "lucide-react";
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
  const animatedIncome = useCountUp(data.totalIncome, 760);
  const animatedExpenses = useCountUp(data.totalExpenses, 760);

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
      barClass: "bg-decorative-magenta/85",
      dotClass: "bg-decorative-magenta",
    },
    ...(data.fixedVsVariable.investmentTotal > 0
      ? [
          {
            key: "investment" as const,
            label: t("investment"),
            amount: data.fixedVsVariable.investmentTotal,
            share: data.fixedVsVariable.investmentShare,
            barClass: "bg-hero-positive/85",
            dotClass: "bg-hero-positive",
          },
        ]
      : []),
  ];

  const [activeSegment, setActiveSegment] = useState<SegmentKey>(segments[0]?.key ?? "fixed");
  const selected = segments.find((item) => item.key === activeSegment) ?? segments[0];

  const maxFlow = Math.max(1, data.totalIncome, data.totalExpenses);
  const incomePct = Math.round((data.totalIncome / maxFlow) * 100);
  const expensePct = Math.round((data.totalExpenses / maxFlow) * 100);

  return (
    <div className="flex flex-col gap-5 py-1">
      <div style={delay(40)} className="animate-wrapped-stagger space-y-1.5">
        <p className="text-sm font-medium text-hero-accent">{t("kicker")}</p>
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
      </div>

      <div
        style={delay(130)}
        className="animate-wrapped-stagger surface-wrapped-card space-y-4 rounded-lg p-5"
      >
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-hero-muted-foreground">{t("income")}</span>
            <span className="text-2xl font-light tracking-[-0.03em] text-hero-positive finance-number">
              {formatCurrency(animatedIncome, locale)}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-wrapped-track">
            <div
              style={{ width: `${incomePct}%`, ...delay(220) }}
              className="animate-wrapped-bar-x h-full rounded-full bg-hero-positive"
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-medium text-hero-muted-foreground">{t("expenses")}</span>
            <span className="text-2xl font-light tracking-[-0.03em] text-hero-foreground finance-number">
              {formatCurrency(animatedExpenses, locale)}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-wrapped-track">
            <div
              style={{ width: `${expensePct}%`, ...delay(300) }}
              className="animate-wrapped-bar-x h-full rounded-full bg-hero-accent"
            />
          </div>
        </div>
      </div>

      <div
        style={delay(240)}
        className="animate-wrapped-stagger surface-wrapped-card space-y-4 rounded-lg p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-hero-foreground">{t("expenseMixTitle")}</p>
          <p className="text-xs text-hero-muted-foreground">{t("tapSegmentHint")}</p>
        </div>

        <div className="flex h-4 w-full overflow-hidden rounded-full bg-wrapped-track">
          {segments.map((segment, index) => (
            <button
              key={segment.key}
              type="button"
              onClick={() => {
                setActiveSegment(segment.key);
                onInteract();
              }}
              aria-pressed={activeSegment === segment.key}
              aria-label={`${segment.label}: ${formatCurrency(segment.amount, locale)}`}
              style={{
                width: `${Math.max(segment.share * 100, segment.amount > 0 ? 4 : 0)}%`,
                ...delay(280 + index * 70),
              }}
              className={cn(
                "animate-wrapped-bar-x h-full transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-foreground",
                segment.barClass,
                activeSegment === segment.key ? "opacity-100" : "opacity-55 hover:opacity-85"
              )}
            />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {segments.map((segment) => {
            const isSelected = segment.key === activeSegment;
            return (
              <button
                key={segment.key}
                type="button"
                onClick={() => {
                  setActiveSegment(segment.key);
                  onInteract();
                }}
                aria-pressed={isSelected}
                className={cn(
                  "rounded-md border px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent",
                  isSelected
                    ? "border-hero-accent/50 bg-hero-control/12"
                    : "border-hero-border bg-hero-control/5 hover:bg-hero-control/10"
                )}
              >
                <div className="flex items-center gap-1.5">
                  <span className={cn("size-2 shrink-0 rounded-full", segment.dotClass)} />
                  <span className="truncate text-xs font-medium text-hero-muted-foreground">
                    {segment.label}
                  </span>
                </div>
                <p className="mt-1 text-sm font-medium text-hero-foreground finance-number">
                  {formatSavingsRate(segment.share, locale)}
                </p>
              </button>
            );
          })}
        </div>

        {selected && (
          <div className="flex items-baseline justify-between border-t border-hero-border pt-3 text-sm">
            <span className="text-hero-muted-foreground">{selected.label}</span>
            <span className="font-medium text-hero-foreground finance-number">
              {formatCurrency(selected.amount, locale)}
            </span>
          </div>
        )}
      </div>

      {(data.extraPaysTotal > 0 || data.personalBudgetSaved > 0) && (
        <div
          style={delay(360)}
          className="animate-wrapped-stagger grid gap-2.5 sm:grid-cols-2"
        >
          {data.extraPaysTotal > 0 && (
            <div className="surface-wrapped-card flex items-center gap-3 rounded-lg px-4 py-3">
              <Gift className="size-4 shrink-0 text-hero-accent" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-hero-muted-foreground">
                  {t("extraPaysLabel", { count: data.extraPaysCount })}
                </p>
                <p className="text-sm font-medium text-hero-foreground finance-number">
                  {formatCurrency(data.extraPaysTotal, locale)}
                </p>
              </div>
            </div>
          )}
          {data.personalBudgetSaved > 0 && (
            <div className="surface-wrapped-card flex items-center gap-3 rounded-lg px-4 py-3">
              <PiggyBank className="size-4 shrink-0 text-hero-positive" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs text-hero-muted-foreground">{t("personalSavedLabel")}</p>
                <p className="text-sm font-medium text-hero-positive finance-number">
                  {formatCurrency(data.personalBudgetSaved, locale)}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
