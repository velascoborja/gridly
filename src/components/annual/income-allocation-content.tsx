"use client";

import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import type {
  IncomeAllocationBucket,
  IncomeAllocationKey,
  IncomeAllocationSummary,
} from "@/lib/income-allocation";
import { cn, formatCurrency } from "@/lib/utils";

interface IncomeAllocationContentProps {
  allocation: IncomeAllocationSummary;
  layout?: "stacked" | "grid";
  amountSuffix?: string;
  emptyMessage?: string;
  showFootnote?: boolean;
}

const BUCKET_BAR_CLASS: Record<IncomeAllocationKey, string> = {
  home: "bg-chart-1",
  discretionary: "bg-chart-4",
  recurring: "bg-chart-5",
  savingsAndInvestment: "bg-financial-positive",
};

function formatTargetPercent(rate: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(rate);
}

export function IncomeAllocationContent({
  allocation,
  layout = "stacked",
  amountSuffix,
  emptyMessage,
  showFootnote = true,
}: IncomeAllocationContentProps) {
  const t = useTranslations("IncomeAllocation");
  const locale = useLocale();
  const unavailable = t("rateUnavailable");

  if (allocation.totalIncome <= 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {emptyMessage ?? t("emptyNoIncome")}
      </p>
    );
  }

  const renderBucketDetail = (bucket: IncomeAllocationBucket): string | null => {
    if (
      bucket.key === "discretionary" &&
      allocation.personalNet !== 0 &&
      allocation.additionalNonInvestment !== 0
    ) {
      return t("discretionaryDetail", {
        personal: formatCurrency(allocation.personalNet, locale),
        additional: formatCurrency(allocation.additionalNonInvestment, locale),
      });
    }

    if (bucket.key === "savingsAndInvestment" && allocation.investment !== 0) {
      return t("savingsAndInvestmentDetail", {
        savings: formatCurrency(allocation.savings, locale),
        investment: formatCurrency(allocation.investment, locale),
      });
    }

    return null;
  };

  const renderStatus = (bucket: IncomeAllocationBucket) => {
    if (bucket.target === null || bucket.share === null) return null;

    const targetPercent = formatTargetPercent(bucket.target.rate, locale);

    if (bucket.status === "on_target") {
      const label =
        bucket.target.kind === "max"
          ? t("statusOnTargetMax", { target: targetPercent })
          : t("statusOnTargetMin", { target: targetPercent });

      return (
        <span className="inline-flex items-center gap-1 font-medium finance-number-positive finance-number">
          <Check aria-hidden="true" className="size-3 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }

    if (bucket.target.kind === "max") {
      return (
        <span className="inline-flex items-center gap-1 font-medium text-warning finance-number">
          <ArrowUp aria-hidden="true" className="size-3 shrink-0" />
          <span>{t("statusAboveTarget", { target: targetPercent })}</span>
        </span>
      );
    }

    const isNegative = bucket.share < 0;
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 font-medium finance-number",
          isNegative ? "finance-number-negative" : "text-warning",
        )}
      >
        <ArrowDown aria-hidden="true" className="size-3 shrink-0" />
        <span>{t("statusBelowTarget", { target: targetPercent })}</span>
      </span>
    );
  };

  return (
    <div>
      {allocation.stackedSegments.length > 0 ? (
        <div
          aria-hidden="true"
          className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-muted"
        >
          {allocation.stackedSegments.map((segment) => (
            <div
              key={segment.key}
              className={cn(
                "h-full transition-[width] duration-200 motion-reduce:transition-none",
                BUCKET_BAR_CLASS[segment.key],
              )}
              style={{ width: `${segment.barPercent}%` }}
            />
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          layout === "grid"
            ? "mt-4 grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2"
            : "mt-4 divide-y divide-border/50",
        )}
      >
        {allocation.buckets.map((bucket) => {
          const isNegativeSavings =
            bucket.key === "savingsAndInvestment" && bucket.amount < 0;
          const dotColorClass = isNegativeSavings
            ? "bg-financial-negative"
            : BUCKET_BAR_CLASS[bucket.key];
          const detail = renderBucketDetail(bucket);
          const statusNode = renderStatus(bucket);
          const formattedAmount = amountSuffix
            ? `${formatCurrency(bucket.amount, locale)}${amountSuffix}`
            : formatCurrency(bucket.amount, locale);
          const targetAria =
            bucket.target === null
              ? undefined
              : bucket.target.kind === "max"
                ? t("targetMaxAria", {
                    target: formatTargetPercent(bucket.target.rate, locale),
                  })
                : t("targetMinAria", {
                    target: formatTargetPercent(bucket.target.rate, locale),
                  });

          return (
            <div
              key={bucket.key}
              className={cn(
                "min-w-0",
                layout === "stacked" && "py-3 first:pt-1 last:pb-0",
              )}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn("size-2 shrink-0 rounded-full", dotColorClass)}
                  />
                  <span className="truncate text-sm font-medium text-foreground">
                    {t(`buckets.${bucket.key}`)}
                  </span>
                </span>

                <span className="flex shrink-0 items-baseline gap-2.5">
                  <span className="text-xs text-muted-foreground finance-number">
                    {formattedAmount}
                  </span>
                  <span
                    className={cn(
                      "min-w-[3.25rem] text-right text-sm font-medium finance-number",
                      isNegativeSavings
                        ? "finance-number-negative"
                        : "text-foreground",
                    )}
                  >
                    {bucket.share === null
                      ? unavailable
                      : formatSavingsRate(bucket.share, locale)}
                  </span>
                </span>
              </div>

              <div className="relative mt-2 h-1.5 w-full rounded-full bg-muted">
                <div className="h-full w-full overflow-hidden rounded-full">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                      dotColorClass,
                    )}
                    style={{ width: `${bucket.barPercent}%` }}
                  />
                </div>
                {bucket.target !== null ? (
                  <span
                    aria-hidden="true"
                    title={targetAria}
                    className="pointer-events-none absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/55"
                    style={{ left: `${bucket.target.rate * 100}%` }}
                  />
                ) : null}
              </div>

              {detail || statusNode ? (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                  {detail ? (
                    <span className="text-muted-foreground finance-number">
                      {detail}
                    </span>
                  ) : null}
                  {statusNode ? (
                    <span className="ml-auto">{statusNode}</span>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {allocation.spendingExceedsIncome ? (
        <p className="mt-3 text-xs finance-number-negative">
          {t("spendingExceedsIncome")}
        </p>
      ) : null}

      {showFootnote ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {t("referenceFootnote")}
        </p>
      ) : null}
    </div>
  );
}
