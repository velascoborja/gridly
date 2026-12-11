"use client";

import { useEffect, useMemo } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { NavSelectors } from "./nav-selectors";
import { UserMenu } from "@/components/auth/user-menu";
import { BaseAppShell } from "./base-app-shell";
import { MobileYearMenu } from "./mobile-year-menu";
import { CommandShortcutsDialog } from "./command-shortcuts-dialog";
import { Button } from "@/components/ui/button";
import { useAssistant } from "@/components/assistant/assistant-provider";
import { resolveCurrentMonthJump } from "@/lib/month-navigation";
import type { ResolvedGridlyLink } from "@/lib/ai-chat";
import type { ShortcutAvailabilityContext } from "@/lib/keyboard-shortcuts";
import type { YearOption } from "@/lib/types";

interface Props {
  currentYear: number;
  currentMonth: number | null;
  view: "overview" | "summary" | "movements" | "settings" | "evolution";
  years: number[] | YearOption[];
  user: {
    id: string;
    email?: string | null;
    name?: string | null;
    image?: string | null;
  };
  onMonthViewSelect?: () => void;
  onSummaryViewSelect?: () => void;
  onSettingsSelect?: () => void;
  onSearchOpen?: () => void;
  onDataMutated?: (info: { years: number[]; tagCreated: boolean }) => void;
  onNavigateInYear?: (link: ResolvedGridlyLink) => boolean;
  onAssistantOpening?: () => void;
  canStepPrevMonth?: boolean;
  canStepNextMonth?: boolean;
  hasExpenseGroups?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  currentYear,
  currentMonth,
  view,
  years,
  user,
  onMonthViewSelect,
  onSummaryViewSelect,
  onSettingsSelect,
  onSearchOpen,
  onDataMutated,
  onNavigateInYear,
  onAssistantOpening,
  canStepPrevMonth,
  canStepNextMonth,
  hasExpenseGroups,
  children,
}: Props) {
  const t = useTranslations("Search");
  const assistant = useAssistant();
  const availableYearsKey = years
    .map((entry) => (typeof entry === "number" ? entry : entry.year))
    .join(",");

  const isHistoricalYearSelected = years.some(
    (entry) => typeof entry !== "number" && entry.year === currentYear && entry.source === "historical"
  );
  const gridlyYearsKey = years
    .filter((entry) => typeof entry === "number" || entry.source === "gridly")
    .map((entry) => (typeof entry === "number" ? entry : entry.year))
    .join(",");

  const inYearContext = Boolean(onSearchOpen);
  const shortcutContext = useMemo<ShortcutAvailabilityContext>(() => {
    const gridlyYears = gridlyYearsKey
      ? gridlyYearsKey.split(",").map((val) => Number.parseInt(val, 10)).filter(Number.isFinite)
      : [];
    const today = new Date();
    const canJumpToCurrentMonth =
      inYearContext &&
      Boolean(
        resolveCurrentMonthJump({
          currentYear,
          availableYears: gridlyYears,
          calendarYear: today.getFullYear(),
          calendarMonth: today.getMonth() + 1,
        })
      );

    return {
      view,
      inYearContext,
      assistantEnabled: Boolean(assistant?.enabled),
      isHistoricalYearSelected,
      canJumpToCurrentMonth,
      canStepPrevMonth,
      canStepNextMonth,
      hasExpenseGroups,
    };
  }, [
    view,
    inYearContext,
    assistant?.enabled,
    isHistoricalYearSelected,
    gridlyYearsKey,
    currentYear,
    canStepPrevMonth,
    canStepNextMonth,
    hasExpenseGroups,
  ]);

  useEffect(() => {
    if (!assistant) return;
    const availableYears = availableYearsKey
      ? availableYearsKey.split(",").map((val) => Number.parseInt(val, 10)).filter(Number.isFinite)
      : [];
    return assistant.registerPage({
      userId: user.id,
      currentYear,
      currentMonth,
      view,
      availableYears,
      onDataMutated,
      onNavigateInYear,
      onAssistantOpening,
    });
  }, [
    assistant,
    user.id,
    currentYear,
    currentMonth,
    view,
    availableYearsKey,
    onDataMutated,
    onNavigateInYear,
    onAssistantOpening,
  ]);

  return (
    <BaseAppShell
      headerRightContent={
        <>
          <div className="flex items-center justify-end justify-self-end gap-2">
            {onSearchOpen && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("openButton")}
                onClick={onSearchOpen}
                className="text-muted-foreground hover:text-foreground"
              >
                <Search className="h-4 w-4" />
              </Button>
            )}
            <MobileYearMenu
              currentYear={currentYear}
              currentMonth={currentMonth}
              view={view}
              years={years}
            />
            <UserMenu
              userId={user.id}
              email={user.email}
              name={user.name}
              image={user.image}
              active={view === "settings"}
              onSettingsSelect={onSettingsSelect}
            />
          </div>
          <div className="col-span-2 flex min-w-0 justify-center md:col-span-1 md:justify-end">
            <NavSelectors
              currentYear={currentYear}
              currentMonth={currentMonth}
              view={view}
              years={years}
              onMonthViewSelect={onMonthViewSelect}
              onSummaryViewSelect={onSummaryViewSelect}
              onAssistantOpen={assistant?.enabled ? assistant.openAssistant : undefined}
              assistantOpen={assistant?.open ?? false}
            />
          </div>
        </>
      }
    >
      {children}
      <CommandShortcutsDialog
        context={shortcutContext}
        suppressed={assistant?.open ?? false}
      />
    </BaseAppShell>
  );
}
