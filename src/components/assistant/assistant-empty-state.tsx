"use client";

import { useLocale, useTranslations } from "next-intl";
import { getSuggestedPreviousMonth, type ChatScreenContext, type StarterSuggestion } from "@/lib/ai-chat";
import { formatMonthName } from "@/lib/utils";

interface Props {
  context: ChatScreenContext;
  variant: "desktop" | "mobile";
  onSelectPrompt: (prompt: string) => void;
  disabled?: boolean;
}

export function AssistantEmptyState({ context, variant, onSelectPrompt, disabled = false }: Props) {
  const t = useTranslations("Assistant");
  const locale = useLocale();
  const now = new Date();
  const activeYear = context.currentYear ?? now.getFullYear();
  const activeMonth = context.currentMonth ?? now.getMonth() + 1;
  const previousMonth = getSuggestedPreviousMonth(activeYear, activeMonth);
  const previousMonthName = formatMonthName(previousMonth.month, locale);
  const activeMonthName = formatMonthName(activeMonth, locale);
  const previousYear = context.availableYears.includes(activeYear - 1) ? activeYear - 1 : null;

  const suggestions: StarterSuggestion[] = [
    {
      id: "year-summary",
      title: t("suggestions.yearSummaryTitle"),
      subtitle: t("suggestions.yearSummarySubtitle", { year: activeYear }),
      prompt: t("suggestions.yearSummaryPrompt", { year: activeYear }),
      mobileLabel: t("suggestions.yearSummaryMobile"),
    },
    {
      id: "month-top",
      title: t("suggestions.monthTopTitle", { month: previousMonthName }),
      subtitle: t("suggestions.monthTopSubtitle"),
      prompt: t("suggestions.monthTopPrompt", {
        month: previousMonthName,
        year: previousMonth.year,
      }),
      mobileLabel: t("suggestions.monthTopMobile", { month: previousMonthName }),
    },
    previousYear !== null
      ? {
          id: "compare-years",
          title: t("suggestions.compareYearsTitle", { prevYear: previousYear }),
          subtitle: t("suggestions.compareYearsSubtitle"),
          prompt: t("suggestions.compareYearsPrompt", {
            year: activeYear,
            prevYear: previousYear,
          }),
          mobileLabel: t("suggestions.compareYearsTitle", { prevYear: previousYear }),
        }
      : {
          id: "recurring",
          title: t("suggestions.recurringTitle"),
          subtitle: t("suggestions.recurringSubtitle"),
          prompt: t("suggestions.recurringPrompt", { year: activeYear }),
          mobileLabel: t("suggestions.recurringTitle"),
        },
    {
      id: "add-expense",
      title: t("suggestions.addExpenseTitle"),
      subtitle: t("suggestions.addExpenseSubtitle"),
      prompt: t("suggestions.addExpensePrompt", {
        month: activeMonthName,
        year: activeYear,
      }),
      mobileLabel: t("suggestions.addExpenseMobile"),
    },
  ];

  if (variant === "mobile") {
    const mobileChips = [suggestions[0], suggestions[1], suggestions[3]];
    return (
      <div className="mt-auto flex flex-col gap-4 px-4 pt-3 pb-4">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-2xl font-light tracking-[-0.03em] text-foreground">
            {t("emptyTitle")}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t("emptyDescription")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mobileChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPrompt(chip.prompt)}
              className="min-h-10 rounded-full border border-border/80 bg-card px-3.5 py-2 text-left text-sm text-foreground transition-colors hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {chip.mobileLabel}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 pt-10 pb-8">
      <div className="flex flex-col gap-2">
        <h2 className="text-3xl font-light tracking-[-0.04em] text-foreground">
          {t("emptyTitle")}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t("emptyDescription")}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {suggestions.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelectPrompt(item.prompt)}
            className="flex min-h-16 flex-col gap-0.5 rounded-lg border border-border/80 bg-card px-3.5 py-3 text-left text-sm transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <span className="font-medium text-foreground">{item.title}</span>
            <span className="text-xs text-muted-foreground">{item.subtitle}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
