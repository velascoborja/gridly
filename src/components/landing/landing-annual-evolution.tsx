"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import type { LandingEvolutionPreview, LandingYearPreview } from "@/lib/landing-preview-data";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";

type ViewTab = "annual" | "evolution";

interface LandingAnnualEvolutionProps {
  yearPreview: LandingYearPreview;
  evolutionPreview: LandingEvolutionPreview;
}

export function LandingAnnualEvolution({
  yearPreview,
  evolutionPreview,
}: LandingAnnualEvolutionProps) {
  const t = useTranslations("Landing.annualEvolution");
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<ViewTab>("annual");
  const [applyReturnRate, setApplyReturnRate] = useState(true);
  const [activeMonth, setActiveMonth] = useState<number>(
    yearPreview.monthBars.find((bar) => bar.isExtraPay)?.month ?? 6
  );

  const inspectedBar =
    yearPreview.monthBars.find((bar) => bar.month === activeMonth) ?? yearPreview.monthBars[0];

  const displayedPortfolio = applyReturnRate
    ? evolutionPreview.estimatedPortfolioValue
    : evolutionPreview.summary.accumulatedInvested;
  const displayedWealth = applyReturnRate
    ? evolutionPreview.estimatedTotalWealth
    : evolutionPreview.summary.totalWealth;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <h2 className="text-3xl font-light tracking-[-0.035em] text-foreground sm:text-4xl">
            {t("title")}
          </h2>
          <p className="max-w-[60ch] text-base leading-7 text-muted-foreground">
            {t("description")}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t("tablistAria")}
          className="grid w-full grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "annual"}
            aria-controls="landing-panel-annual"
            onClick={() => setActiveTab("annual")}
            className={cn(
              "rounded-md px-3.5 py-2 text-xs font-medium transition-colors sm:text-sm",
              activeTab === "annual"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t("tabAnnual")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "evolution"}
            aria-controls="landing-panel-evolution"
            onClick={() => setActiveTab("evolution")}
            className={cn(
              "rounded-md px-3.5 py-2 text-xs font-medium transition-colors sm:text-sm",
              activeTab === "evolution"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t("tabEvolution")}
          </button>
        </div>
      </div>

      {activeTab === "annual" ? (
        <Card
          id="landing-panel-annual"
          role="tabpanel"
          className="gap-0 border-border bg-card py-0 shadow-sm"
        >
          <CardContent className="divide-y divide-border/70 px-5 py-0 sm:px-6">
            {/* Annual KPI strip */}
            <div className="grid gap-6 py-6 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("annual.finalBalance")}</p>
                <p className="finance-number text-3xl font-light tracking-[-0.035em] text-financial-positive">
                  {formatCurrency(yearPreview.decemberMonth.endingBalance, locale)}
                </p>
                <p className="finance-number text-xs text-muted-foreground">
                  {t("annual.startingNote", {
                    amount: formatCurrency(yearPreview.yearData.config.startingBalance, locale),
                  })}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("annual.totalSavings")}</p>
                <p className="finance-number text-3xl font-light tracking-[-0.035em] text-foreground">
                  +{formatCurrency(yearPreview.annualSavings, locale)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("annual.savingsRate")}{" "}
                  <span className="finance-number font-medium text-financial-positive">
                    {yearPreview.savingsRate !== null ? formatSavingsRate(yearPreview.savingsRate, locale) : "—"}
                  </span>
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("annual.totalInvestment")}</p>
                <p className="finance-number text-3xl font-light tracking-[-0.035em] text-primary">
                  {formatCurrency(yearPreview.annualInvestment, locale)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("annual.investmentRate")}{" "}
                  <span className="finance-number font-medium text-primary">
                    {yearPreview.investmentRate !== null ? formatSavingsRate(yearPreview.investmentRate, locale) : "—"}
                  </span>
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("annual.totalInterests")}</p>
                <p className="finance-number text-3xl font-light tracking-[-0.035em] text-foreground">
                  {formatCurrency(yearPreview.annualInterests, locale)}
                </p>
                <p className="text-xs text-muted-foreground">{t("annual.interestRateNote")}</p>
              </div>
            </div>

            {/* Interactive 12-month savings bar trajectory with live readout */}
            <div className="py-6">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">{t("annual.chartTitle")}</p>
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="size-2 rounded-xs bg-primary" aria-hidden="true" />
                    <span>{t("annual.extraPayMarker")}</span>
                  </p>
                </div>

                {inspectedBar ? (
                  <div className="flex items-baseline gap-2.5 text-sm">
                    <span className="font-medium capitalize text-foreground">
                      {formatMonthName(inspectedBar.month, locale)}
                    </span>
                    <span className="finance-number font-medium text-financial-positive">
                      {inspectedBar.savings > 0 ? "+" : ""}
                      {formatCurrency(inspectedBar.savings, locale)}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="mt-6 grid h-44 grid-cols-12 items-end gap-1.5 border-b border-border/70 pb-2 sm:gap-2.5">
                {yearPreview.monthBars.map((bar) => {
                  const isSelected = bar.month === activeMonth;
                  return (
                    <button
                      key={bar.month}
                      type="button"
                      onClick={() => setActiveMonth(bar.month)}
                      onMouseEnter={() => setActiveMonth(bar.month)}
                      onFocus={() => setActiveMonth(bar.month)}
                      aria-pressed={isSelected}
                      aria-label={`${formatMonthName(bar.month, locale)}: ${formatCurrency(bar.savings, locale)}`}
                      className="group flex h-full min-w-0 flex-col items-center justify-end gap-2 focus-visible:outline-none"
                    >
                      <div
                        className={cn(
                          "w-full rounded-t-sm transition-colors duration-100",
                          bar.isExtraPay
                            ? isSelected
                              ? "bg-primary"
                              : "bg-primary/80 group-hover:bg-primary"
                            : isSelected
                              ? "bg-primary/55"
                              : "bg-primary/22 group-hover:bg-primary/45"
                        )}
                        style={{ height: `${bar.heightPercent}%` }}
                      />
                      <span
                        className={cn(
                          "text-xs capitalize leading-none transition-colors",
                          isSelected
                            ? "font-medium text-foreground"
                            : bar.isExtraPay
                              ? "font-medium text-primary"
                              : "text-muted-foreground"
                        )}
                      >
                        <span className="sm:hidden">{formatMonthName(bar.month, locale, "short").slice(0, 1)}</span>
                        <span className="hidden sm:inline">{formatMonthName(bar.month, locale, "short").slice(0, 3)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Concrete annual capabilities strip */}
            <div className="grid gap-4 py-5 text-xs leading-5 text-muted-foreground md:grid-cols-3">
              <p>{t("annual.capabilities.expected")}</p>
              <p>{t("annual.capabilities.movements")}</p>
              <p>{t("annual.capabilities.excel")}</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card
          id="landing-panel-evolution"
          role="tabpanel"
          className="gap-0 border-border bg-card py-0 shadow-sm"
        >
          <CardContent className="divide-y divide-border/70 px-5 py-0 sm:px-6">
            {/* Total Wealth header + interactive estimated return toggle */}
            <div className="flex flex-col gap-5 py-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {applyReturnRate ? t("evolution.totalWealth") : t("evolution.totalWealthBase")}
                </p>
                <p className="finance-number text-4xl font-light tracking-[-0.035em] text-foreground">
                  {formatCurrency(displayedWealth, locale)}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>
                    {t("evolution.liquidBalance")}:{" "}
                    <span className="finance-number font-medium text-foreground">
                      {formatCurrency(evolutionPreview.summary.latestFinalBalance, locale)}
                    </span>
                  </span>
                  <span>
                    {applyReturnRate
                      ? t("evolution.portfolioLabel", { rate: evolutionPreview.estimatedReturnRate })
                      : t("evolution.investedLabel")}
                    :{" "}
                    <span className="finance-number font-medium text-primary">
                      {formatCurrency(displayedPortfolio, locale)}
                    </span>
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">{t("evolution.returnToggleLabel")}</p>
                <div className="inline-flex rounded-lg border border-border bg-muted/45 p-1">
                  <button
                    type="button"
                    aria-pressed={!applyReturnRate}
                    onClick={() => setApplyReturnRate(false)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      !applyReturnRate
                        ? "bg-card text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t("evolution.returnOff")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={applyReturnRate}
                    onClick={() => setApplyReturnRate(true)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      applyReturnRate
                        ? "bg-card text-primary shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t("evolution.returnOn", { rate: evolutionPreview.estimatedReturnRate })}
                  </button>
                </div>
              </div>
            </div>

            {/* Chronological multi-year table */}
            <div className="overflow-x-auto py-4">
              <table className="w-full min-w-[30rem] text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-xs font-medium text-muted-foreground">
                    <th className="pb-2.5 text-left font-medium">{t("evolution.colYear")}</th>
                    <th className="pb-2.5 text-right font-medium">{t("evolution.colBalance")}</th>
                    <th className="pb-2.5 text-right font-medium">{t("evolution.colSavings")}</th>
                    <th className="pb-2.5 text-right font-medium">{t("evolution.colPortfolio")}</th>
                    <th className="pb-2.5 text-right font-medium">{t("evolution.colRate")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {evolutionPreview.rows.map((row) => (
                    <tr key={row.year} className="transition-colors hover:bg-muted/40">
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <span className="finance-number font-medium text-foreground">{row.year}</span>
                          {row.source === "historical" ? (
                            <Badge variant="outline" className="text-xs font-normal text-muted-foreground">
                              {t("evolution.historicalBadge")}
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 text-right finance-number text-foreground">
                        {formatCurrency(row.finalBalance, locale)}
                      </td>
                      <td className="py-3 text-right finance-number finance-number-positive">
                        +{formatCurrency(row.savedAmount, locale)}
                      </td>
                      <td className="py-3 text-right finance-number text-primary">
                        {formatCurrency(
                          applyReturnRate ? row.estimatedPortfolioValue : row.accumulatedInvested,
                          locale
                        )}
                      </td>
                      <td className="py-3 text-right finance-number text-muted-foreground">
                        {row.savingsRate !== null ? formatSavingsRate(row.savingsRate, locale) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-4 py-5 text-xs leading-5 text-muted-foreground md:grid-cols-3">
              <p>{t("evolution.capabilities.historical")}</p>
              <p>{t("evolution.capabilities.carryover")}</p>
              <p>{t("evolution.capabilities.categories")}</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
