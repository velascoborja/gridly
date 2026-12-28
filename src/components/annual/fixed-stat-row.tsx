"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatCurrency } from "@/lib/utils";
import { DrilldownList } from "./drilldown-list";
import type { FixedExpenseStat } from "@/lib/fixed-stats";

interface Props {
  stat: FixedExpenseStat;
  maxAmount: number;
}

const KEY_STYLES = {
  home: {
    dot: {
      backgroundColor: "color-mix(in oklch, var(--color-chart-1) 30%, transparent)",
      borderColor: "color-mix(in oklch, var(--color-chart-1) 50%, transparent)",
    },
    bar: {
      backgroundColor: "color-mix(in oklch, var(--color-chart-1) 20%, transparent)",
      borderColor: "color-mix(in oklch, var(--color-chart-1) 40%, transparent)",
    },
  },
  personal: {
    dot: {
      backgroundColor: "color-mix(in oklch, var(--color-chart-4) 30%, transparent)",
      borderColor: "color-mix(in oklch, var(--color-chart-4) 50%, transparent)",
    },
    bar: {
      backgroundColor: "color-mix(in oklch, var(--color-chart-4) 20%, transparent)",
      borderColor: "color-mix(in oklch, var(--color-chart-4) 40%, transparent)",
    },
  },
  recurring: {
    dot: {
      backgroundColor: "color-mix(in oklch, var(--muted-foreground) 30%, transparent)",
      borderColor: "color-mix(in oklch, var(--muted-foreground) 50%, transparent)",
    },
    bar: {
      backgroundColor: "color-mix(in oklch, var(--muted-foreground) 20%, transparent)",
      borderColor: "color-mix(in oklch, var(--muted-foreground) 40%, transparent)",
    },
  },
} as const;

export function FixedStatRow({ stat, maxAmount }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const t = useTranslations("Annual.fixedExpenses");
  const locale = useLocale();

  const barWidth = maxAmount > 0 ? Math.min(100, Math.max(0, (stat.totalAmount / maxAmount) * 100)) : 0;
  const styles = KEY_STYLES[stat.key];

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card">
      <button
        type="button"
        className="w-full px-4 py-3 text-left transition-colors hover:bg-muted/50"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
      >
        <div className="mb-2.5 flex items-center gap-3">
          <span className="size-2.5 shrink-0 rounded-full border" style={styles.dot} />
          <span className="flex-1 truncate text-sm font-medium text-foreground">
            {t(stat.key)}
          </span>
          <span className="finance-number text-sm font-semibold text-foreground">
            {formatCurrency(stat.totalAmount, locale)}
          </span>
          <ChevronRight
            className={`size-4 shrink-0 text-muted-foreground transition-transform duration-150 ${isOpen ? "rotate-90" : ""}`}
          />
        </div>
        <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full border"
            style={{ ...styles.bar, width: `${barWidth}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{t("shareLabel", { pct: Math.round(stat.shareOfTotal * 100) })}</span>
          <span>{t("entryCount", { count: stat.entries.length })}</span>
        </div>
      </button>
      <div
        className={`grid transition-[grid-template-rows] duration-200 ease-in-out ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <DrilldownList entries={stat.entries} fallbackLabel={t(stat.key)} />
        </div>
      </div>
    </div>
  );
}
