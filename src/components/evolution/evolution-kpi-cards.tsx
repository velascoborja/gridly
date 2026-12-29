"use client";

import { Award, CalendarDays, Percent, PiggyBank, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import type { EvolutionSummary } from "@/lib/evolution";
import { formatCurrency } from "@/lib/utils";

interface Props {
  summary: EvolutionSummary;
}

function formatPercent(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

export function EvolutionKpiCards({ summary }: Props) {
  const t = useTranslations("Evolution.kpis");
  const locale = useLocale();
  const savingsRateTag =
    summary.averageSavingsRate !== null
      ? t("totalSavedSavingsRate", { rate: formatPercent(summary.averageSavingsRate, locale) })
      : t("totalSavedSavingsRateEmpty");
  const investmentRateTag =
    summary.averageInvestmentRate !== null
      ? t("averageInvestmentRate", { rate: formatPercent(summary.averageInvestmentRate, locale) })
      : t("averageInvestmentRateEmpty");

  const bestSavingsRunnerUps = summary.topYears.slice(1).map((y) =>
    t("bestYearRunnerUp", { year: String(y.year), amount: formatCurrency(y.savedAmount, locale) })
  );
  const bestInvestmentRunnerUps = summary.topInvestmentYears.slice(1).map((y) =>
    t("bestYearRunnerUp", { year: String(y.year), amount: formatCurrency(y.investedAmount, locale) })
  );

  const cards = [
    {
      label: t("averageSavingsPerYear"),
      value: formatCurrency(summary.averageSavingsPerYear, locale),
      note: t("averageSavingsPerYearNote"),
      tag: savingsRateTag,
      subItems: undefined as string[] | undefined,
      Icon: CalendarDays,
      className: summary.averageSavingsPerYear >= 0 ? "text-financial-positive" : "text-financial-negative",
    },
    {
      label: t("averageInvestmentPerYear"),
      value: formatCurrency(summary.averageInvestmentPerYear, locale),
      note: t("averageInvestmentPerYearNote"),
      tag: investmentRateTag,
      subItems: undefined as string[] | undefined,
      Icon: PiggyBank,
      className: "text-primary",
    },
    {
      label: t("bestSavingsYear"),
      value: summary.topYears[0] ? String(summary.topYears[0].year) : t("notAvailable"),
      note: summary.topYears[0]
        ? t("bestSavingsYearNote", { amount: formatCurrency(summary.topYears[0].savedAmount, locale) })
        : t("bestSavingsYearEmpty"),
      tag: undefined as string | undefined,
      subItems: bestSavingsRunnerUps.length > 0 ? bestSavingsRunnerUps : undefined,
      Icon: Award,
      className: "text-foreground",
    },
    {
      label: t("bestInvestmentYear"),
      value: summary.topInvestmentYears[0]
        ? String(summary.topInvestmentYears[0].year)
        : t("notAvailable"),
      note: summary.topInvestmentYears[0]
        ? t("bestInvestmentYearNote", {
            amount: formatCurrency(summary.topInvestmentYears[0].investedAmount, locale),
          })
        : t("bestInvestmentYearEmpty"),
      tag: undefined as string | undefined,
      subItems: bestInvestmentRunnerUps.length > 0 ? bestInvestmentRunnerUps : undefined,
      Icon: TrendingUp,
      className: "text-foreground",
    },
    {
      label: t("totalInterestEarned"),
      value: formatCurrency(summary.totalInterestsEarned, locale),
      note: t("totalInterestEarnedNote"),
      tag: undefined as string | undefined,
      subItems: undefined as string[] | undefined,
      Icon: Percent,
      className: "text-primary",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {cards.map(({ label, value, note, tag, subItems, Icon, className }) => (
        <Card key={label} className="min-w-0 border-border/70 bg-card shadow-sm">
          <CardContent className="p-3 sm:p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium leading-4 text-muted-foreground sm:text-sm">{label}</p>
              <Icon className="h-3.5 w-3.5 shrink-0 text-primary sm:h-4 sm:w-4" />
            </div>
            <p className={`mt-2 finance-number text-xl font-light tracking-[-0.04em] sm:text-2xl lg:text-3xl ${className}`}>
              {value}
            </p>
            <p className="mt-1.5 text-xs leading-4 text-muted-foreground sm:mt-2 sm:leading-5">{note}</p>
            {tag && (
              <p className="finance-number mt-1.5 text-xs font-medium text-primary/80">{tag}</p>
            )}
            {subItems && subItems.length > 0 && (
              <div className="mt-2 space-y-0.5 border-t border-border/50 pt-2">
                {subItems.map((item) => (
                  <p key={item} className="finance-number text-xs text-muted-foreground/70">{item}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
