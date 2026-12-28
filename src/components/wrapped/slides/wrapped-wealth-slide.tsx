"use client";

import type { CSSProperties } from "react";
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
  const animatedInvestment = useCountUp(data.totalInvestment, 620);
  const animatedInterests = useCountUp(data.totalInterests, 620);
  const animatedWealth = useCountUp(data.totalWealthAdded, 680);

  return (
    <div className="flex flex-col gap-7 py-1">
      <h2
        style={delay(0)}
        className="animate-wrapped-stagger text-3xl font-light tracking-[-0.035em] text-hero-foreground sm:text-4xl"
      >
        {t("title")}
      </h2>

      {/* Editorial hairline ledger for investment & interest */}
      <div className="divide-y divide-hero-border border-y border-hero-border">
        {data.totalInvestment > 0 && (
          <div style={delay(70)} className="animate-wrapped-stagger space-y-2 py-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium text-hero-muted-foreground">{t("totalInvested")}</p>
              {data.investmentRate !== null && (
                <p className="text-xs font-medium text-hero-accent finance-number">
                  {t("investmentRateBadge", {
                    rate: formatSavingsRate(data.investmentRate, locale),
                  })}
                </p>
              )}
            </div>

            <p className="text-[clamp(2.5rem,10vw,4.25rem)] font-light leading-none tracking-[-0.04em] text-hero-foreground finance-number">
              {formatCurrency(animatedInvestment, locale)}
            </p>

            <p className="text-xs text-hero-muted-foreground finance-number">
              {t("investmentMonths", { count: data.investmentMonths })}
            </p>
          </div>
        )}

        {data.totalInterests > 0 && (
          <div style={delay(140)} className="animate-wrapped-stagger space-y-2 py-6">
            <p className="text-sm font-medium text-hero-muted-foreground">{t("interestsEarned")}</p>
            <p className="text-3xl font-light leading-none tracking-[-0.035em] text-hero-positive finance-number sm:text-5xl">
              {formatCurrency(animatedInterests, locale)}
            </p>
            <p className="text-xs text-hero-muted-foreground finance-number">
              {t("interestMonths", { count: data.interestMonths })}
            </p>
          </div>
        )}
      </div>

      {/* Single matte highlight surface for combined savings + investment */}
      {data.totalInvestment > 0 && data.totalSavings > 0 && (
        <div
          style={delay(210)}
          className="animate-wrapped-stagger surface-wrapped-card flex flex-wrap items-baseline justify-between gap-4 rounded-lg px-5 py-4"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-medium text-hero-foreground">
              {t("combinedWealthTitle")}
            </p>
            <p className="text-xs text-hero-muted-foreground">
              {t("combinedWealthDescription")}
            </p>
          </div>
          <p className="shrink-0 text-2xl font-light tracking-[-0.035em] text-hero-positive finance-number sm:text-3xl">
            +{formatCurrency(animatedWealth, locale)}
          </p>
        </div>
      )}
    </div>
  );
}
