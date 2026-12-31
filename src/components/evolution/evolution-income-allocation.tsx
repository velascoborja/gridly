"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IncomeAllocationContent } from "@/components/annual/income-allocation-content";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import type { EvolutionYearMetric } from "@/lib/evolution";
import {
  summarizeEvolutionIncomeAllocation,
  type EvolutionIncomeAllocationPoint,
} from "@/lib/income-allocation";
import { formatCurrency } from "@/lib/utils";

interface EvolutionIncomeAllocationProps {
  metrics: EvolutionYearMetric[];
}

const AMOUNT_FIELD_BY_RATE_KEY: Record<
  string,
  keyof Pick<
    EvolutionIncomeAllocationPoint,
    "home" | "discretionary" | "recurring" | "savingsAndInvestment"
  >
> = {
  homeRate: "home",
  discretionaryRate: "discretionary",
  recurringRate: "recurring",
  savingsAndInvestmentRate: "savingsAndInvestment",
};

export function EvolutionIncomeAllocation({ metrics }: EvolutionIncomeAllocationProps) {
  const t = useTranslations("Evolution.incomeAllocation");
  const tAlloc = useTranslations("IncomeAllocation");
  const locale = useLocale();

  const summary = useMemo(() => summarizeEvolutionIncomeAllocation(metrics), [metrics]);

  if (summary.yearCount === 0 || summary.average === null) {
    return (
      <Card className="border-border/70 bg-card shadow-sm">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle>{t("averageTitle")}</CardTitle>
          <p className="text-sm leading-5 text-muted-foreground">{t("empty")}</p>
        </CardHeader>
      </Card>
    );
  }

  const hasNegativeSavings = summary.yearlyPoints.some(
    (point) => point.savingsAndInvestmentRate < 0,
  );

  return (
    <div className="grid gap-4 sm:gap-6 xl:grid-cols-2">
      <Card className="border-border/70 bg-card shadow-sm">
        <CardHeader className="space-y-1 pb-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <CardTitle>{t("averageTitle")}</CardTitle>
            <span className="text-xs font-medium text-muted-foreground finance-number">
              {t("averageIncomeLabel", {
                amount: formatCurrency(summary.average.totalIncome, locale),
              })}
            </span>
          </div>
          <p className="text-sm leading-5 text-muted-foreground">
            {summary.hasExcludedHistorical
              ? t("averageDescriptionExcludingHistorical", { count: summary.yearCount })
              : t("averageDescription", { count: summary.yearCount })}
          </p>
        </CardHeader>
        <CardContent className="pt-2">
          <IncomeAllocationContent
            allocation={summary.average}
            layout="stacked"
            amountSuffix={t("perYearSuffix")}
          />
        </CardContent>
      </Card>

      <Card className="border-border/70 bg-card shadow-sm">
        <CardHeader className="space-y-1 pb-2">
          <CardTitle>{t("chartTitle")}</CardTitle>
          <p className="text-sm leading-5 text-muted-foreground">
            {summary.hasExcludedHistorical
              ? t("chartDescriptionExcludingHistorical")
              : t("chartDescription")}
          </p>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="h-[240px] min-w-0 overflow-hidden sm:h-[280px]">
            <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
              <BarChart
                data={summary.yearlyPoints}
                margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-border/80" />
                <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                <YAxis
                  tickFormatter={(value: number) => `${Math.round(value * 100)}%`}
                  tick={{ fontSize: 11 }}
                  width={40}
                />
                {hasNegativeSavings ? (
                  <ReferenceLine y={0} stroke="var(--color-border)" />
                ) : null}
                <Tooltip
                  formatter={(value, name, item) => {
                    const rate = formatSavingsRate(Number(value), locale);
                    const amountField = AMOUNT_FIELD_BY_RATE_KEY[String(item.dataKey)];
                    const payload = item.payload as EvolutionIncomeAllocationPoint | undefined;
                    const amount = amountField && payload ? payload[amountField] : null;
                    return [
                      amount !== null
                        ? `${rate} (${formatCurrency(amount, locale)})`
                        : rate,
                      name,
                    ];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar
                  name={tAlloc("buckets.home")}
                  dataKey="homeRate"
                  fill="var(--color-chart-1)"
                  maxBarSize={22}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  name={tAlloc("buckets.discretionary")}
                  dataKey="discretionaryRate"
                  fill="var(--color-chart-4)"
                  maxBarSize={22}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  name={tAlloc("buckets.recurring")}
                  dataKey="recurringRate"
                  fill="var(--color-chart-5)"
                  maxBarSize={22}
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  name={tAlloc("buckets.savingsAndInvestment")}
                  dataKey="savingsAndInvestmentRate"
                  fill="var(--color-financial-positive)"
                  maxBarSize={22}
                  radius={[3, 3, 0, 0]}
                >
                  {summary.yearlyPoints.map((point) => (
                    <Cell
                      key={point.year}
                      fill={
                        point.savingsAndInvestmentRate >= 0
                          ? "var(--color-financial-positive)"
                          : "var(--color-financial-negative)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
