"use client";

import { useLocale, useTranslations } from "next-intl";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn, formatCurrency } from "@/lib/utils";
import { avgAdditionalEntriesPerMonth } from "@/lib/additional-entries";
import type { MonthData } from "@/lib/types";

interface Props {
  months: MonthData[];
  className?: string;
}

const neutral = {
  badgeClass: "border-border/70 bg-muted/60 text-muted-foreground",
  valueClass: "text-foreground",
};

export function AdditionalEntriesAverages({ months, className }: Props) {
  const t = useTranslations("Annual.additionalAverages");
  const locale = useLocale();
  const avgExpenses = avgAdditionalEntriesPerMonth(months, "expense");
  const avgIncome = avgAdditionalEntriesPerMonth(months, "income");

  const expensesTone = avgExpenses === 0
    ? { Icon: Minus, ...neutral }
    : { Icon: ArrowDownRight, badgeClass: "border-financial-negative/25 bg-financial-negative/10 text-financial-negative", valueClass: "text-financial-negative" };

  const incomeTone = avgIncome === 0
    ? { Icon: Minus, ...neutral }
    : { Icon: ArrowUpRight, badgeClass: "border-financial-positive/25 bg-financial-positive/10 text-financial-positive", valueClass: "text-financial-positive" };

  const items = [
    {
      label: t("expensesLabel"),
      note: t("expensesNote"),
      value: avgExpenses,
      tone: expensesTone,
    },
    {
      label: t("incomeLabel"),
      note: t("incomeNote"),
      value: avgIncome,
      tone: incomeTone,
    },
  ];

  return (
    <Card className={cn("border-border/70 bg-card/92 shadow-sm", className)}>
      <CardContent className="flex h-full flex-col justify-center px-5 py-6">
        <div className="grid gap-6 md:grid-cols-2 md:gap-0 xl:grid-cols-1 xl:gap-6">
          {items.map(({ label, note, value, tone }, index) => {
            const { Icon } = tone;
            return (
              <div
                key={label}
                className={`flex items-start justify-between gap-4 ${
                  index !== 0
                    ? "border-t border-border/40 pt-6 md:border-l md:border-t-0 md:pl-6 md:pt-0 xl:border-l-0 xl:border-t xl:pl-0 xl:pt-6"
                    : "md:pr-6 xl:pr-0"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <div className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${tone.badgeClass}`}>
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <p className="text-base font-medium text-muted-foreground">
                      {label}
                    </p>
                  </div>
                  <p className="mt-2 text-sm leading-5 text-muted-foreground/70">
                    {note}
                  </p>
                </div>
                <div className="shrink-0 pl-4 text-right">
                  <p className={`finance-number text-2xl font-light tracking-[-0.04em] sm:text-3xl xl:text-2xl ${tone.valueClass}`}>
                    {formatCurrency(value, locale)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
