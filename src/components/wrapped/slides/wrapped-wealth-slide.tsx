"use client";

import type { CSSProperties } from "react";
import { Percent, PiggyBank, TrendingUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { formatCurrency } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";
import { useCountUp } from "../use-count-up";

interface Props {
  data: YearWrappedData;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

export function WrappedWealthSlide({ data }: Props) {
  const t = useTranslations("Wrapped.wealth");
  const locale = useLocale();
  const animatedInvestment = useCountUp(data.totalInvestment, 780);
  const animatedInterests = useCountUp(data.totalInterests, 780);
  const animatedWealth = useCountUp(data.totalWealthAdded, 840);

  return (
    <div className="flex flex-col gap-5 py-1">
      <div style={delay(40)} className="animate-wrapped-stagger space-y-1.5">
        <p className="text-sm font-medium text-hero-accent">{t("kicker")}</p>
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
      </div>

      {data.totalInvestment > 0 && (
        <div
          style={delay(140)}
          className="animate-wrapped-stagger surface-wrapped-card rounded-lg p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-hero-muted-foreground">
              <PiggyBank className="size-4 text-hero-accent" aria-hidden="true" />
              <span>{t("totalInvested")}</span>
            </div>
            {data.investmentRate !== null && (
              <span className="rounded-full border border-hero-border bg-hero-control/10 px-2.5 py-0.5 text-xs font-medium text-hero-accent finance-number">
                {t("investmentRateBadge", {
                  rate: formatSavingsRate(data.investmentRate, locale),
                })}
              </span>
            )}
          </div>

          <p className="mt-3 text-4xl font-light leading-none tracking-[-0.04em] text-hero-foreground finance-number sm:text-5xl">
            {formatCurrency(animatedInvestment, locale)}
          </p>

          <p className="mt-3 text-xs text-hero-muted-foreground">
            {t("investmentMonths", { count: data.investmentMonths })}
          </p>
        </div>
      )}

      {data.totalInterests > 0 && (
        <div
          style={delay(240)}
          className="animate-wrapped-stagger surface-wrapped-card rounded-lg p-5"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-hero-muted-foreground">
            <Percent className="size-4 text-hero-positive" aria-hidden="true" />
            <span>{t("interestsEarned")}</span>
          </div>
          <p className="mt-2.5 text-3xl font-light leading-none tracking-[-0.04em] text-hero-positive finance-number sm:text-4xl">
            {formatCurrency(animatedInterests, locale)}
          </p>
          <p className="mt-2.5 text-xs text-hero-muted-foreground">
            {t("interestMonths", { count: data.interestMonths })}
          </p>
        </div>
      )}

      {data.totalInvestment > 0 && data.totalSavings > 0 && (
        <div
          style={delay(340)}
          className="animate-wrapped-stagger surface-wrapped-card flex items-center justify-between gap-4 rounded-lg px-5 py-4"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-hero-foreground">
              <TrendingUp className="size-4 shrink-0 text-hero-positive" aria-hidden="true" />
              <span>{t("combinedWealthTitle")}</span>
            </div>
            <p className="mt-1 text-xs text-hero-muted-foreground">
              {t("combinedWealthDescription")}
            </p>
          </div>
          <p className="shrink-0 text-2xl font-light tracking-[-0.03em] text-hero-positive finance-number sm:text-3xl">
            +{formatCurrency(animatedWealth, locale)}
          </p>
        </div>
      )}
    </div>
  );
}
