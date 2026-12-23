"use client";

import { useState, type CSSProperties } from "react";
import { ChevronDown, Receipt, Tags } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";

interface Props {
  data: YearWrappedData;
  onInteract: () => void;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

export function WrappedSpendingSlide({ data, onInteract }: Props) {
  const t = useTranslations("Wrapped.spending");
  const locale = useLocale();
  const [expandedTagId, setExpandedTagId] = useState<number | null>(null);

  const maxTagAmount = Math.max(1, ...data.topTags.map((item) => item.totalAmount));

  const toggleTag = (tagId: number) => {
    setExpandedTagId((current) => (current === tagId ? null : tagId));
    onInteract();
  };

  return (
    <div className="flex flex-col gap-5 py-1">
      <div style={delay(40)} className="animate-wrapped-stagger space-y-1.5">
        <p className="text-sm font-medium text-hero-accent">{t("kicker")}</p>
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl">
          {t("title")}
        </h2>
        {data.topTags.length > 0 && (
          <p className="text-xs text-hero-muted-foreground">{t("tapTagHint")}</p>
        )}
      </div>

      {data.topTags.length > 0 && (
        <div style={delay(130)} className="animate-wrapped-stagger space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-hero-muted-foreground">
            <Tags className="size-3.5 text-hero-accent" aria-hidden="true" />
            <span>{t("topTagsTitle")}</span>
          </div>

          <div className="space-y-2">
            {data.topTags.map((item, index) => {
              const colorToken = TAG_COLORS[item.tag.color];
              const isExpanded = expandedTagId === item.tag.id;
              const barPct = Math.max(10, Math.round((item.totalAmount / maxTagAmount) * 100));

              return (
                <div
                  key={item.tag.id}
                  style={delay(170 + index * 70)}
                  className="animate-wrapped-stagger surface-wrapped-card overflow-hidden rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => toggleTag(item.tag.id)}
                    aria-expanded={isExpanded}
                    className="w-full px-4 py-3 text-left transition-colors hover:bg-hero-control/8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={colorToken ? { backgroundColor: colorToken.text } : undefined}
                        />
                        <span className="truncate text-sm font-medium text-hero-foreground">
                          {item.tag.name}
                        </span>
                        <span className="shrink-0 text-xs text-hero-muted-foreground">
                          {t("entriesCount", { count: item.entryCount })}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-sm font-medium text-hero-foreground finance-number">
                          {formatCurrency(item.totalAmount, locale)}
                        </span>
                        <ChevronDown
                          className={cn(
                            "size-4 text-hero-muted-foreground transition-transform duration-200 motion-reduce:transition-none",
                            isExpanded && "rotate-180"
                          )}
                          aria-hidden="true"
                        />
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-wrapped-track">
                        <div
                          style={{
                            width: `${barPct}%`,
                            backgroundColor: colorToken?.text ?? "var(--primary)",
                            ...delay(240 + index * 70),
                          }}
                          className="animate-wrapped-bar-x h-full rounded-full"
                        />
                      </div>
                      <span className="text-xs text-hero-muted-foreground finance-number">
                        {formatSavingsRate(item.shareOfTagged, locale)}
                      </span>
                    </div>
                  </button>

                  {isExpanded && item.topEntries.length > 0 && (
                    <div className="border-t border-hero-border bg-hero-control/5 px-4 py-2.5">
                      <ul className="space-y-1.5">
                        {item.topEntries.map((entry, entryIdx) => (
                          <li
                            key={`${entry.month}-${entry.description}-${entryIdx}`}
                            className="flex items-baseline justify-between gap-3 text-xs"
                          >
                            <span className="min-w-0 truncate text-hero-muted-foreground">
                              <span className="capitalize">
                                {formatMonthName(entry.month, locale, "short")}
                              </span>
                              {" · "}
                              <span className="text-hero-foreground">{entry.description}</span>
                              {entry.groupName ? ` (${entry.groupName})` : ""}
                            </span>
                            <span className="shrink-0 text-hero-foreground finance-number">
                              {formatCurrency(entry.amount, locale)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {data.biggestExpenseMoment && (
        <div
          style={delay(360)}
          className="animate-wrapped-stagger surface-wrapped-card rounded-lg p-5"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-hero-muted-foreground">
            <Receipt className="size-3.5 text-decorative-magenta" aria-hidden="true" />
            <span>
              {data.biggestExpenseMoment.kind === "group"
                ? t("biggestGroupLabel")
                : t("biggestExpenseLabel")}
            </span>
          </div>

          <div className="mt-2.5 flex items-baseline justify-between gap-4">
            <div className="min-w-0">
              <p className="truncate text-lg font-medium text-hero-foreground">
                {data.biggestExpenseMoment.label}
              </p>
              <p className="mt-0.5 text-xs capitalize text-hero-muted-foreground">
                {formatMonthName(data.biggestExpenseMoment.month, locale)}
                {data.biggestExpenseMoment.kind === "group" &&
                data.biggestExpenseMoment.entryCount
                  ? ` · ${t("groupEntriesCount", { count: data.biggestExpenseMoment.entryCount })}`
                  : ""}
              </p>
            </div>
            <p className="shrink-0 text-2xl font-light tracking-[-0.03em] text-hero-foreground finance-number">
              {formatCurrency(data.biggestExpenseMoment.amount, locale)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
