"use client";

import { useLocale, useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import type { FixedPlanLine, MonthTemporalContext } from "@/lib/fixed-expense-plan";
import { formatCurrency } from "@/lib/utils";

interface Props {
  line: FixedPlanLine | undefined;
  temporalContext: MonthTemporalContext;
}

/**
 * What a fixed expense row adds next to its amount outside the current month:
 * the planned amount in past months, an "Adjusted" mark in forecast months.
 * Renders nothing when the row follows the plan.
 */
export function FixedPlanAddon({ line, temporalContext }: Props) {
  const t = useTranslations("Monthly.fixedExpenses");
  const locale = useLocale();
  if (!line?.adjusted || temporalContext === "current") return null;

  if (temporalContext === "past") {
    return (
      <span className="whitespace-nowrap text-xs text-muted-foreground finance-number">
        {t("planAmount", { amount: formatCurrency(line.plan, locale) })}
      </span>
    );
  }

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-month-future/10 px-1.5 py-0.5 text-xs font-medium leading-none text-month-future"
      title={t("adjustedAria", { amount: formatCurrency(line.plan, locale) })}
    >
      <Pencil aria-hidden="true" className="size-2.5" />
      <span aria-hidden="true">{t("adjusted")}</span>
      <span className="sr-only">{t("adjustedAria", { amount: formatCurrency(line.plan, locale) })}</span>
    </span>
  );
}

/** Amount color for a fixed expense row: forecast values that just follow the plan read as estimates. */
export function fixedPlanValueClassName(line: FixedPlanLine | undefined, temporalContext: MonthTemporalContext) {
  return temporalContext === "future" && !line?.adjusted ? "text-muted-foreground" : undefined;
}
