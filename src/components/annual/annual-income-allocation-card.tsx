"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { computeAnnualIncomeAllocation } from "@/lib/income-allocation";
import { cn, formatCurrency } from "@/lib/utils";
import type { MonthData } from "@/lib/types";
import { IncomeAllocationContent } from "./income-allocation-content";

interface AnnualIncomeAllocationCardProps {
  months: MonthData[];
  className?: string;
}

export function AnnualIncomeAllocationCard({
  months,
  className,
}: AnnualIncomeAllocationCardProps) {
  const t = useTranslations("Annual.incomeAllocation");
  const locale = useLocale();
  const allocation = useMemo(() => computeAnnualIncomeAllocation(months), [months]);

  return (
    <Card className={cn("border-border/70 bg-card shadow-sm", className)}>
      <CardHeader className="space-y-1 pb-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle>{t("title")}</CardTitle>
          {allocation.totalIncome > 0 ? (
            <span className="text-xs font-medium text-muted-foreground finance-number">
              {t("totalIncomeLabel", {
                amount: formatCurrency(allocation.totalIncome, locale),
              })}
            </span>
          ) : null}
        </div>
        <p className="text-sm leading-5 text-muted-foreground">{t("description")}</p>
      </CardHeader>
      <CardContent className="pt-2">
        <IncomeAllocationContent
          allocation={allocation}
          layout="grid"
          emptyMessage={t("empty")}
        />
      </CardContent>
    </Card>
  );
}
