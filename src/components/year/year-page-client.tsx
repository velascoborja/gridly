"use client";

import { YearRolloverDialog, type YearRolloverContext } from "./year-rollover-dialog";
import { useCrossYearNavigation } from "./use-cross-year-navigation";
import dynamic from "next/dynamic";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { useAssistant } from "@/components/assistant/assistant-provider";
import { MonthNavigationPalette } from "@/components/search/month-navigation-palette";
import { SearchPalette } from "@/components/search/search-palette";
import { YearViewLoading } from "@/components/year/year-view-loading";
import { getPathname, usePathname } from "@/i18n/routing";
import type { ResolvedGridlyLink } from "@/lib/ai-chat";
import type { YearData } from "@/lib/types";
import type { AnnualKpiComparisonData } from "@/lib/annual-comparisons";
import type { SearchEntry } from "@/lib/search-index";
import {
  type YearRouteView,
  parseYearRoutePathname,
  getYearRoutePrefix,
  buildYearMonthHref,
  buildYearSummaryHref,
  buildYearMovementsHref,
  buildSettingsHref,
} from "@/lib/year-routes";
import { getUserExpectedEntriesNamespace } from "@/lib/expected-entries-storage";
import { resolveCurrentMonthJump, resolveMonthStep } from "@/lib/month-navigation";

const AnnualView = dynamic(
  () => import("@/components/annual/annual-view").then((module) => module.AnnualView),
  { loading: () => <YearViewLoading view="summary" /> }
);

const YearMovementsView = dynamic(
  () => import("@/components/annual/year-movements-view").then((module) => module.YearMovementsView),
  { loading: () => <YearViewLoading view="movements" /> }
);

const MonthOverview = dynamic(
  () => import("@/components/monthly/month-overview").then((module) => module.MonthOverview),
  { loading: () => <YearViewLoading view="overview" /> }
);

const SettingsForm = dynamic(
  () => import("@/components/settings/settings-form").then((module) => module.SettingsForm),
  { loading: () => <YearViewLoading view="settings" /> }
);

// Browser back/forward restores reuse the cached server payload object, so local
// edits made on top of that payload are kept here instead of refreshing the route.
// A fresh server render produces a new object and therefore wins automatically.
const latestLocalYearData = new WeakMap<YearData, YearData>();

function getLatestLocalYearData(serverYearData: YearData): YearData {
  return latestLocalYearData.get(serverYearData) ?? serverYearData;
}

interface Props {
  yearData: YearData;
  annualComparison?: AnnualKpiComparisonData;
  initialMonth: number;
  initialView: "overview" | "summary" | "movements";
  years: number[];
  startingBalanceEditable?: boolean;
  yearRollover?: YearRolloverContext;
  user: {
    id: string;
    email?: string | null;
    name?: string | null;
    image?: string | null;
    appLockEnabled?: boolean;
    appLockTimeoutMinutes?: number;
  };
}

function getInitialStateFromPathname(
  pathname: string,
  currentYear: number,
  fallbackMonth: number,
  fallbackView: "overview" | "summary" | "movements"
): { month: number; view: YearRouteView } {
  const pathnameState = parseYearRoutePathname(pathname);
  if (pathnameState?.view === "evolution") {
    return {
      month: fallbackMonth,
      view: fallbackView,
    };
  }

  if (pathnameState && pathnameState.year === currentYear) {
    return {
      month: pathnameState.month ?? fallbackMonth,
      view: pathnameState.view,
    };
  }

  return {
    month: fallbackMonth,
    view: fallbackView,
  };
}

export function YearPageClient({
  yearData,
  annualComparison,
  initialMonth,
  initialView,
  years,
  startingBalanceEditable = false,
  yearRollover,
  user,
}: Props) {
  const pathname = usePathname();
  const locale = useLocale();
  const assistant = useAssistant();
  const initialState = getInitialStateFromPathname(pathname, yearData.config.year, initialMonth, initialView);
  const [currentYearData, setCurrentYearData] = useState<YearData>(() => getLatestLocalYearData(yearData));
  const [selectedMonth, setSelectedMonth] = useState(() => initialState.month);
  const [selectedView, setSelectedView] = useState<YearRouteView>(() => initialState.view);
  const localizedPathname = getPathname({ locale, href: pathname });
  const routePrefix = getYearRoutePrefix(localizedPathname, currentYearData.config.year);
  const [searchOpen, setSearchOpen] = useState(false);
  const [monthNavigationOpen, setMonthNavigationOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleFixedRef = useRef<(() => void) | null>(null);
  const openAddExpenseFormRef = useRef<(() => void) | null>(null);
  const openAddIncomeFormRef = useRef<(() => void) | null>(null);
  const openAddGroupFormRef = useRef<(() => void) | null>(null);
  const toggleAllGroupsRef = useRef<(() => void) | null>(null);
  const {
    previousYearTarget,
    nextYearTarget,
    pendingYearStep,
    navigatingYearTarget,
    triggerYearBoundaryStep,
    confirmPendingYearStep,
    clearPendingYearStep,
    navigateToYearMonth,
  } = useCrossYearNavigation({
    currentYear: currentYearData.config.year,
    selectedMonth,
    selectedView,
    years,
  });

  useEffect(() => {
    setCurrentYearData(getLatestLocalYearData(yearData));
  }, [yearData]);

  const handleYearDataChange = useCallback((nextYearData: YearData) => {
    latestLocalYearData.set(yearData, nextYearData);
    setCurrentYearData(nextYearData);
  }, [yearData]);

  useEffect(() => {
    function syncStateFromPathname(nextPathname: string) {
      const nextState = parseYearRoutePathname(nextPathname);
      if (!nextState) return;
      if (nextState.view === "evolution") return;
      if (nextState.year !== null && nextState.year !== currentYearData.config.year) return;

      setSelectedView(nextState.view);
      if (nextState.month) {
        setSelectedMonth(nextState.month);
      }
    }

    syncStateFromPathname(pathname);

    function syncStateFromLocation() {
      syncStateFromPathname(window.location.pathname);
    }

    window.addEventListener("popstate", syncStateFromLocation);
    return () => {
      window.removeEventListener("popstate", syncStateFromLocation);
    };
  }, [currentYearData.config.year, pathname]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const handleMonthSelect = useCallback((nextMonth: number) => {
    if (highlightTimerRef.current !== null) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    setHighlightId(null);

    if (selectedView === "overview" && selectedMonth === nextMonth) return;

    setSelectedMonth(nextMonth);
    setSelectedView("overview");
    window.history.pushState(null, "", buildYearMonthHref(routePrefix, currentYearData.config.year, nextMonth));
  }, [currentYearData.config.year, routePrefix, selectedMonth, selectedView]);

  const handleSummarySelect = useCallback(() => {
    if (selectedView === "summary") return;

    setSelectedView("summary");
    window.history.pushState(null, "", buildYearSummaryHref(routePrefix, currentYearData.config.year));
  }, [currentYearData.config.year, routePrefix, selectedView]);

  const handleMovementsSelect = useCallback(() => {
    if (selectedView === "movements") return;

    setSelectedView("movements");
    window.history.pushState(null, "", buildYearMovementsHref(routePrefix, currentYearData.config.year));
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [currentYearData.config.year, routePrefix, selectedView]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (isTyping) return;

      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;

      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        clearPendingYearStep();
        assistant?.closeAssistant();
        if (e.shiftKey) {
          setSearchOpen(false);
          setMonthNavigationOpen((prev) => !prev);
        } else {
          setMonthNavigationOpen(false);
          setSearchOpen((prev) => !prev);
        }
        return;
      }

      if (!e.shiftKey && e.key.toLowerCase() === "b") {
        const today = new Date();
        const target = resolveCurrentMonthJump({
          currentYear: currentYearData.config.year,
          availableYears: years,
          calendarYear: today.getFullYear(),
          calendarMonth: today.getMonth() + 1,
        });
        if (!target) return;
        e.preventDefault();
        if (target.kind === "month") {
          handleMonthSelect(target.month);
        } else {
          navigateToYearMonth(target.year, target.month);
        }
        return;
      }

      if (selectedView !== "overview") return;

      if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        const direction = e.key === "ArrowLeft" ? "previous" : "next";
        const step = resolveMonthStep({
          currentYear: currentYearData.config.year,
          currentMonth: selectedMonth,
          availableMonths: currentYearData.months.map((m) => m.month),
          availableYears: years,
          direction,
        });
        if (!step) return;
        if (step.kind === "month") {
          handleMonthSelect(step.month);
          return;
        }
        if (e.repeat) return;
        triggerYearBoundaryStep(step.direction, "keyboard");
        return;
      }

      if (e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        openAddExpenseFormRef.current?.();
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        openAddIncomeFormRef.current?.();
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === "g") {
        e.preventDefault();
        openAddGroupFormRef.current?.();
        return;
      }

      if (e.shiftKey && (e.key === ">" || e.key === ".")) {
        e.preventDefault();
        toggleAllGroupsRef.current?.();
        return;
      }

      if (!e.shiftKey && e.key === ".") {
        e.preventDefault();
        toggleFixedRef.current?.();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    selectedMonth,
    selectedView,
    currentYearData,
    years,
    handleMonthSelect,
    assistant,
    triggerYearBoundaryStep,
    clearPendingYearStep,
    navigateToYearMonth,
  ]);

  const handleSettingsSelect = useCallback(() => {
    if (selectedView === "settings") return;

    setSelectedView("settings");
    window.history.pushState(null, "", buildSettingsHref(routePrefix));
  }, [routePrefix, selectedView]);

  const handleAssistantDataMutated = useCallback(
    ({ years: mutatedYears }: { years: number[]; tagCreated: boolean }) => {
      const currentYear = currentYearData.config.year;
      // Reload current year if it or any earlier year (which carries over) changed.
      const affectsCurrentYear =
        mutatedYears.length === 0 || mutatedYears.some((year) => year <= currentYear);
      if (!affectsCurrentYear) return;

      void (async () => {
        try {
          const response = await fetch(`/api/years/${currentYear}`, { cache: "no-store" });
          if (!response.ok) return;
          const freshYearData = (await response.json()) as YearData;
          handleYearDataChange(freshYearData);
        } catch (error) {
          console.error("Failed to refresh year data after assistant change:", error);
        }
      })();
    },
    [currentYearData.config.year, handleYearDataChange]
  );

  const handleAssistantNavigateInYear = useCallback(
    (link: ResolvedGridlyLink): boolean => {
      const { parsed } = link;
      if (parsed.view === "settings") {
        handleSettingsSelect();
        return true;
      }
      if (parsed.year !== currentYearData.config.year) return false;
      if (parsed.view === "overview" && parsed.month !== null) {
        handleMonthSelect(parsed.month);
        return true;
      }
      if (parsed.view === "summary") {
        handleSummarySelect();
        return true;
      }
      if (parsed.view === "movements") {
        handleMovementsSelect();
        return true;
      }
      return false;
    },
    [
      currentYearData.config.year,
      handleMonthSelect,
      handleMovementsSelect,
      handleSettingsSelect,
      handleSummarySelect,
    ]
  );

  const handleAssistantOpening = useCallback(() => {
    clearPendingYearStep();
    setSearchOpen(false);
    setMonthNavigationOpen(false);
  }, [clearPendingYearStep]);

  const handleSearchSelect = useCallback(
    (entry: SearchEntry) => {
      setSelectedMonth(entry.month);
      setSelectedView("overview");
      window.history.pushState(null, "", buildYearMonthHref(routePrefix, currentYearData.config.year, entry.month));

      if (highlightTimerRef.current !== null) {
        clearTimeout(highlightTimerRef.current);
      }
      setHighlightId(entry.id);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightId(null);
        highlightTimerRef.current = null;
      }, 3500);
    },
    [currentYearData.config.year, routePrefix]
  );

  const availableMonths = currentYearData.months.map((m) => m.month);
  const canStepPrevMonth = Boolean(
    resolveMonthStep({
      currentYear: currentYearData.config.year,
      currentMonth: selectedMonth,
      availableMonths,
      availableYears: years,
      direction: "previous",
    })
  );
  const canStepNextMonth = Boolean(
    resolveMonthStep({
      currentYear: currentYearData.config.year,
      currentMonth: selectedMonth,
      availableMonths,
      availableYears: years,
      direction: "next",
    })
  );
  const selectedMonthData = currentYearData.months.find((m) => m.month === selectedMonth);
  const hasExpenseGroups = (selectedMonthData?.additionalExpenseGroups.length ?? 0) > 0;

  return (
    <AppShell
      currentYear={currentYearData.config.year}
      currentMonth={selectedMonth}
      view={selectedView}
      years={years}
      user={user}
      onMonthViewSelect={() => handleMonthSelect(selectedMonth)}
      onSummaryViewSelect={handleSummarySelect}
      onSettingsSelect={handleSettingsSelect}
      onSearchOpen={() => {
        clearPendingYearStep();
        assistant?.closeAssistant();
        setMonthNavigationOpen(false);
        setSearchOpen(true);
      }}
      onDataMutated={handleAssistantDataMutated}
      onNavigateInYear={handleAssistantNavigateInYear}
      onAssistantOpening={handleAssistantOpening}
      canStepPrevMonth={canStepPrevMonth}
      canStepNextMonth={canStepNextMonth}
      hasExpenseGroups={hasExpenseGroups}
    >
      {selectedView === "settings" ? (
        <div className="mx-auto max-w-4xl py-6">
          <SettingsForm userId={user.id} />
        </div>
      ) : selectedView === "movements" ? (
        <YearMovementsView
          key={currentYearData.config.year}
          yearData={currentYearData}
          years={years}
          onSummarySelect={handleSummarySelect}
        />
      ) : selectedView === "summary" ? (
        <AnnualView
          yearData={currentYearData}
          annualComparison={annualComparison}
          startingBalanceEditable={startingBalanceEditable}
          expectedEntriesStorageNamespace={getUserExpectedEntriesNamespace(user.id)}
          onYearDataChange={handleYearDataChange}
          onMovementsSelect={handleMovementsSelect}
        />
      ) : (
        <MonthOverview
          yearData={currentYearData}
          monthNumber={selectedMonth}
          onMonthSelect={handleMonthSelect}
          onYearDataChange={handleYearDataChange}
          previousYearTarget={previousYearTarget}
          nextYearTarget={nextYearTarget}
          pendingYearStep={pendingYearStep}
          navigatingYearTarget={navigatingYearTarget}
          onYearBoundaryStep={triggerYearBoundaryStep}
          onConfirmYearStep={confirmPendingYearStep}
          onCancelYearStep={clearPendingYearStep}
          highlightId={highlightId}
          toggleFixedEditorsRef={toggleFixedRef}
          openAddExpenseFormRef={openAddExpenseFormRef}
          openAddIncomeFormRef={openAddIncomeFormRef}
          openAddGroupFormRef={openAddGroupFormRef}
          toggleAllGroupsRef={toggleAllGroupsRef}
        />
      )}
      <YearRolloverDialog context={yearRollover} />
      <SearchPalette
        yearData={currentYearData}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={handleSearchSelect}
      />
      <MonthNavigationPalette
        open={monthNavigationOpen}
        currentMonth={selectedMonth}
        onClose={() => setMonthNavigationOpen(false)}
        onSelect={handleMonthSelect}
      />
    </AppShell>
  );
}
