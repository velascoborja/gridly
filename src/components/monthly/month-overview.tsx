"use client";

import { isPersonalRemainingValid, PERSONAL_REMAINING_OUT_OF_RANGE } from "@/lib/personal-remaining";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, Calculator, ChartColumnBig, ChevronLeft, ChevronRight, Download, Eye, EyeOff, LoaderCircle, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AdditionalEntriesCard } from "./additional-entries-card";
import { FixedExpensesCard } from "./fixed-expenses-card";
import { IncomeCard } from "./income-card";
import { FixedPlanPanel } from "./fixed-plan-panel";
import { MonthStatsModal } from "./month-stats-modal";
import { MonthReconciliationModal } from "./month-reconciliation-modal";
import { StatementImportModal } from "./statement-import-modal";
import { useAssistant } from "@/components/assistant/assistant-provider";
import { sortAdditionalEntriesDesc } from "@/lib/additional-entries";
import { applyRecurringSeriesTag, sortRecurringExpensesAsc } from "@/lib/recurring-expenses";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import { computeMonthChain } from "@/lib/calculations";
import { createReconciliationDraft, type ReconciliationApplyPayload, type ReconciliationDraft } from "@/lib/month-reconciliation";
import { getSwipeAxis, getSwipeDragOffset, getSwipeReleaseDirection, type HorizontalSwipeDirection, type SwipeAxis } from "@/lib/mobile-swipe";
import {
  formatMonthStepShortcut,
  type AdjacentYearTarget,
  type MonthStepDirection,
  type PendingYearStep,
  type YearStepTrigger,
} from "@/lib/month-navigation";
import type { MonthData, YearData, AdditionalEntry, AdditionalEntryGroup, RecurringExpense, Tag, YearRecurringExpense } from "@/lib/types";

interface Props {
  yearData: YearData;
  monthNumber: number;
  readOnly?: boolean;
  monthPathPrefix?: string;
  currentMonthPathPrefix?: string;
  onMonthSelect?: (month: number) => void;
  onYearDataChange?: (yearData: YearData) => void;
  previousYearTarget?: AdjacentYearTarget | null;
  nextYearTarget?: AdjacentYearTarget | null;
  pendingYearStep?: PendingYearStep | null;
  navigatingYearTarget?: AdjacentYearTarget | null;
  onYearBoundaryStep?: (direction: MonthStepDirection, trigger: YearStepTrigger) => void;
  onConfirmYearStep?: () => void;
  onCancelYearStep?: () => void;
  highlightId?: string | null;
  toggleFixedEditorsRef?: { current: (() => void) | null };
  openAddExpenseFormRef?: { current: (() => void) | null };
  openAddIncomeFormRef?: { current: (() => void) | null };
  openAddGroupFormRef?: { current: (() => void) | null };
  toggleAllGroupsRef?: { current: (() => void) | null };
}

type FixedUpdateOptions = Partial<Pick<
  MonthData,
  | "homeExpenseManualOverride"
  | "personalExpenseManualOverride"
  | "investmentManualOverride"
  | "payslipManualOverride"
  | "additionalPayslipManualOverride"
  | "interestsManualOverride"
>>;

const manualOverrideFields = {
  homeExpense: "homeExpenseManualOverride",
  personalExpense: "personalExpenseManualOverride",
  investment: "investmentManualOverride",
  payslip: "payslipManualOverride",
  additionalPayslip: "additionalPayslipManualOverride",
} as const;

type DraggedAdditionalEntry = {
  entry: AdditionalEntry;
  type: "income" | "expense";
  sourceMonthId: number;
  sourceMonthNumber: number;
};

type DraggedAdditionalGroup = {
  group: AdditionalEntryGroup;
  sourceMonthId: number;
  sourceMonthNumber: number;
};

type MovingAdditionalEntry = {
  entryId: number;
  sourceMonthId: number;
};

type MovingAdditionalGroup = {
  groupId: number;
  sourceMonthId: number;
};

type SwipeGesture = {
  pointerId: number;
  x: number;
  y: number;
  axis: SwipeAxis | null;
  offset: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  reducedMotion: boolean;
};

type PendingSwipeEnter = {
  month: number;
  direction: HorizontalSwipeDirection;
};

// Month swipe motion (DESIGN.md §8): the outgoing month leaves with ease-in, the
// incoming one enters from the opposite side with the app's ease-out curve.
const SWIPE_EXIT_DURATION_MS = 140;
const SWIPE_ENTER_DURATION_MS = 240;
const SWIPE_SETTLE_DURATION_MS = 200;
const SWIPE_REDUCED_FADE_DURATION_MS = 150;
const SWIPE_EXIT_OFFSET_RATIO = 0.5;
const SWIPE_ENTER_OFFSET_RATIO = 0.3;
// Safety net so the content never stays hidden if the month change does not render.
const SWIPE_ENTER_FALLBACK_MS = 600;
const SWIPE_EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const SWIPE_EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

const swipeTranslate = (offset: number) => `translate3d(${offset}px, 0, 0)`;

const interactiveSwipeIgnoreSelector = "a, button, input, textarea, select, [role='button'], [role='dialog'], [draggable='true']";

const MOBILE_FIXED_SHEET_QUERY = "(max-width: 767px)";

function subscribeToMobileQuery(onChange: () => void) {
  const query = window.matchMedia(MOBILE_FIXED_SHEET_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function subscribeToPlatform() {
  return () => {};
}

function getIsMacPlatform() {
  return navigator.userAgent.includes("Mac");
}

/** Fixed values open in a bottom sheet on phones so they never blend into the additional-entry cards below. */
function useUsesFixedValuesSheet() {
  return useSyncExternalStore(
    subscribeToMobileQuery,
    () => window.matchMedia(MOBILE_FIXED_SHEET_QUERY).matches,
    () => false
  );
}

export function MonthOverview({
  yearData: initialYearData,
  monthNumber,
  readOnly = false,
  monthPathPrefix,
  currentMonthPathPrefix,
  onMonthSelect,
  onYearDataChange,
  previousYearTarget = null,
  nextYearTarget = null,
  pendingYearStep = null,
  navigatingYearTarget = null,
  onYearBoundaryStep,
  onConfirmYearStep,
  onCancelYearStep,
  highlightId = null,
  toggleFixedEditorsRef,
  openAddExpenseFormRef,
  openAddIncomeFormRef,
  openAddGroupFormRef,
  toggleAllGroupsRef,
}: Props) {
  const t = useTranslations("Monthly");
  const tCommon = useTranslations("Common");
  const [fixedError, setFixedError] = useState<{ monthId: number; message: string } | null>(null);
  const tOverview = useTranslations("Monthly.overview");
  const tReconciliation = useTranslations("Monthly.reconciliation");
  const locale = useLocale();
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    if (readOnly) return;
    let active = true;
    fetch("/api/tags")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: Tag[]) => {
        if (!active) return;
        // A tag may have been created while the initial request was in flight.
        setTags((current) => [...data, ...current.filter((tag) => !data.some((item) => item.id === tag.id))]);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [readOnly]);

  const handleCreateTag = async (name: string, color: string): Promise<Tag> => {
    const res = await fetch("/api/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    });
    if (!res.ok) throw new Error("Failed to create tag");
    const tag: Tag = await res.json();
    setTags((current) => [...current.filter((item) => item.id !== tag.id), tag]);
    return tag;
  };

  const [months, setMonths] = useState<MonthData[]>(initialYearData.months);
  const [showFixedEditors, setShowFixedEditors] = useState(readOnly);
  const [renderFixedEditors, setRenderFixedEditors] = useState(false);
  const [fixedEditorsVisible, setFixedEditorsVisible] = useState(false);
  const [fixedEditorsHeight, setFixedEditorsHeight] = useState<number | "auto">(0);
  const [fixedSheetOpen, setFixedSheetOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [reconciliationOpen, setReconciliationOpen] = useState(false);
  const [statementImportOpen, setStatementImportOpen] = useState(false);
  const assistant = useAssistant();
  const canImportStatement = !readOnly && Boolean(assistant?.enabled);
  // Reconciliation drafts are one-off: kept per month while the page is mounted, never persisted.
  const [reconciliationDrafts, setReconciliationDrafts] = useState<Record<number, ReconciliationDraft>>({});
  const usesFixedValuesSheet = useUsesFixedValuesSheet();
  const isMac = useSyncExternalStore(subscribeToPlatform, getIsMacPlatform, () => true);
  const fixedValuesExpanded = usesFixedValuesSheet ? fixedSheetOpen : showFixedEditors;
  const [draggedEntry, setDraggedEntry] = useState<DraggedAdditionalEntry | null>(null);
  const [draggedGroup, setDraggedGroup] = useState<DraggedAdditionalGroup | null>(null);
  const [dragOverMonthId, setDragOverMonthId] = useState<number | null>(null);
  const [movingEntry, setMovingEntry] = useState<MovingAdditionalEntry | null>(null);
  const [movingGroup, setMovingGroup] = useState<MovingAdditionalGroup | null>(null);
  const monthsRef = useRef<MonthData[]>(initialYearData.months);
  const config = initialYearData.config;
  const yearRecurringExpenses = initialYearData.recurringExpenses;
  const today = new Date();
  const activeMonthTabRef = useRef<HTMLDivElement>(null);
  const fixedEditorsInnerRef = useRef<HTMLDivElement>(null);
  const fixedEditorsFrameRef = useRef<number | null>(null);
  const swipeGestureRef = useRef<SwipeGesture | null>(null);
  const swipeContentRef = useRef<HTMLDivElement>(null);
  const swipeAnimationRef = useRef<Animation | null>(null);
  const pendingSwipeEnterRef = useRef<PendingSwipeEnter | null>(null);
  const swipeEnterFallbackRef = useRef<number | null>(null);
  const sortedMonths = [...months].sort((a, b) => a.month - b.month);

  useEffect(() => {
    monthsRef.current = initialYearData.months;
    setMonths(initialYearData.months);
  }, [initialYearData]);

  useEffect(() => {
    setShowFixedEditors(readOnly);
  }, [readOnly]);

  useEffect(() => {
    if (showFixedEditors) {
      setRenderFixedEditors(true);
      return undefined;
    }

    setFixedEditorsVisible(false);
    return undefined;
  }, [showFixedEditors]);

  useEffect(() => {
    return () => {
      if (fixedEditorsFrameRef.current !== null) {
        window.cancelAnimationFrame(fixedEditorsFrameRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    const panel = fixedEditorsInnerRef.current;
    if (!renderFixedEditors || !panel) return;

    if (fixedEditorsFrameRef.current !== null) {
      window.cancelAnimationFrame(fixedEditorsFrameRef.current);
      fixedEditorsFrameRef.current = null;
    }

    if (showFixedEditors) {
      setFixedEditorsHeight(0);
      setFixedEditorsVisible(false);
      fixedEditorsFrameRef.current = window.requestAnimationFrame(() => {
        setFixedEditorsVisible(true);
        setFixedEditorsHeight(panel.scrollHeight);
        fixedEditorsFrameRef.current = null;
      });
      return;
    }

    const currentHeight = panel.scrollHeight;
    setFixedEditorsHeight(currentHeight);
    fixedEditorsFrameRef.current = window.requestAnimationFrame(() => {
      setFixedEditorsHeight(0);
      fixedEditorsFrameRef.current = null;
    });
  }, [renderFixedEditors, showFixedEditors, usesFixedValuesSheet]);

  useEffect(() => {
    activeMonthTabRef.current?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: "smooth",
    });
  }, [monthNumber]);

  // A reconciliation belongs to one month: switching months closes it (its draft is kept).
  useEffect(() => {
    setReconciliationOpen(false);
    setStatementImportOpen(false);
  }, [monthNumber]);

  useEffect(() => {
    if (!usesFixedValuesSheet) setFixedSheetOpen(false);
  }, [usesFixedValuesSheet]);

  const toggleFixedValues = useCallback(() => {
    if (window.matchMedia(MOBILE_FIXED_SHEET_QUERY).matches) {
      setFixedSheetOpen((prev) => !prev);
      return;
    }
    setShowFixedEditors((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!toggleFixedEditorsRef) return;
    toggleFixedEditorsRef.current = toggleFixedValues;
    return () => { toggleFixedEditorsRef.current = null; };
  }, [toggleFixedEditorsRef, toggleFixedValues]);

  useEffect(() => {
    if (!highlightId?.startsWith("recurring-")) return;
    if (window.matchMedia(MOBILE_FIXED_SHEET_QUERY).matches) {
      setFixedSheetOpen(true);
      return;
    }
    setShowFixedEditors(true);
  }, [highlightId]);

  useEffect(() => {
    if (!highlightId) return;
    const timer = setTimeout(() => {
      const el = document.querySelector(`[data-highlight-id="${highlightId}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 50);
    return () => clearTimeout(timer);
  }, [highlightId]);

  const month = sortedMonths.find((m) => m.month === monthNumber);
  const activeIndex = month ? sortedMonths.findIndex((item) => item.id === month.id) : -1;
  const previousMonth = activeIndex > 0 ? sortedMonths[activeIndex - 1] : null;
  const nextMonth = activeIndex >= 0 && activeIndex < sortedMonths.length - 1 ? sortedMonths[activeIndex + 1] : null;
  const canStepPreviousYear = !previousMonth && Boolean(previousYearTarget && onYearBoundaryStep);
  const canStepNextYear = !nextMonth && Boolean(nextYearTarget && onYearBoundaryStep);
  const isPreviousYearArmed = canStepPreviousYear && pendingYearStep?.direction === "previous";
  const isNextYearArmed = canStepNextYear && pendingYearStep?.direction === "next";
  const isPreviousYearNavigating = canStepPreviousYear && navigatingYearTarget?.direction === "previous";
  const isNextYearNavigating = canStepNextYear && navigatingYearTarget?.direction === "next";
  const isYearNavigating = Boolean(navigatingYearTarget);
  const bannerCandidate = navigatingYearTarget ?? pendingYearStep;
  const activeYearStepBanner =
    bannerCandidate &&
    ((bannerCandidate.direction === "previous" && canStepPreviousYear) ||
      (bannerCandidate.direction === "next" && canStepNextYear))
      ? bannerCandidate
      : null;
  const yearEndMonth = sortedMonths.find((item) => item.month === 12);
  const shouldShowYearEndBalance = Boolean(yearEndMonth && month?.month !== 12);
  const monthBasePath = monthPathPrefix ?? `/${config.year}`;
  const currentMonthRoute = `${currentMonthPathPrefix ?? `/${today.getFullYear()}`}/${today.getMonth() + 1}`;
  const canHandleCurrentMonthLocally = Boolean(onMonthSelect) && config.year === today.getFullYear();

  const interceptMonthNavigation = useCallback(
    (targetMonth: number) => (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (!onMonthSelect) return;
      event.preventDefault();
      onMonthSelect(targetMonth);
    },
    [onMonthSelect]
  );

  const resetSwipeContent = useCallback(() => {
    const content = swipeContentRef.current;
    if (!content) return;
    content.style.transform = "";
    content.style.opacity = "";
    content.style.willChange = "";
  }, []);

  const stopSwipeAnimation = useCallback(() => {
    swipeAnimationRef.current?.cancel();
    swipeAnimationRef.current = null;
  }, []);

  /**
   * Runs one swipe animation on the month content. Settle and enter animations
   * clear themselves when done; the exit animation keeps its final frame so the
   * old month stays hidden until the new one starts entering.
   */
  const runSwipeAnimation = useCallback((
    keyframes: Keyframe[],
    options: { duration: number; easing: string },
    { keepFinalFrame = false, onFinish }: { keepFinalFrame?: boolean; onFinish?: () => void } = {}
  ) => {
    const content = swipeContentRef.current;
    stopSwipeAnimation();
    resetSwipeContent();

    if (!content || typeof content.animate !== "function") {
      onFinish?.();
      return;
    }

    content.style.willChange = "transform, opacity";
    const animation = content.animate(keyframes, { ...options, fill: "forwards" });
    swipeAnimationRef.current = animation;
    animation.onfinish = () => {
      if (swipeAnimationRef.current !== animation) return;
      if (!keepFinalFrame) {
        swipeAnimationRef.current = null;
        animation.cancel();
        resetSwipeContent();
      }
      onFinish?.();
    };
  }, [resetSwipeContent, stopSwipeAnimation]);

  const settleSwipeContent = useCallback((fromOffset: number) => {
    if (fromOffset === 0) {
      resetSwipeContent();
      return;
    }

    runSwipeAnimation(
      [{ transform: swipeTranslate(fromOffset) }, { transform: swipeTranslate(0) }],
      { duration: SWIPE_SETTLE_DURATION_MS, easing: SWIPE_EASE_OUT }
    );
  }, [resetSwipeContent, runSwipeAnimation]);

  const playSwipeEnter = useCallback((direction: HorizontalSwipeDirection, reducedMotion: boolean) => {
    if (reducedMotion) {
      runSwipeAnimation(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: SWIPE_REDUCED_FADE_DURATION_MS, easing: SWIPE_EASE_OUT }
      );
      return;
    }

    const width = swipeContentRef.current?.getBoundingClientRect().width || window.innerWidth;
    // The next month comes in from the right, the previous one from the left.
    const enterOffset = (direction === "next" ? 1 : -1) * width * SWIPE_ENTER_OFFSET_RATIO;
    runSwipeAnimation(
      [
        { transform: swipeTranslate(enterOffset), opacity: 0 },
        { transform: swipeTranslate(0), opacity: 1 },
      ],
      { duration: SWIPE_ENTER_DURATION_MS, easing: SWIPE_EASE_OUT }
    );
  }, [runSwipeAnimation]);

  const commitSwipe = useCallback((
    targetMonth: number,
    direction: HorizontalSwipeDirection,
    fromOffset: number,
    reducedMotion: boolean
  ) => {
    if (!onMonthSelect) return;

    const selectTargetMonth = () => {
      pendingSwipeEnterRef.current = { month: targetMonth, direction };
      onMonthSelect(targetMonth);

      if (swipeEnterFallbackRef.current !== null) window.clearTimeout(swipeEnterFallbackRef.current);
      swipeEnterFallbackRef.current = window.setTimeout(() => {
        swipeEnterFallbackRef.current = null;
        if (pendingSwipeEnterRef.current?.month !== targetMonth) return;
        pendingSwipeEnterRef.current = null;
        playSwipeEnter(direction, reducedMotion);
      }, SWIPE_ENTER_FALLBACK_MS);
    };

    if (reducedMotion) {
      selectTargetMonth();
      return;
    }

    const width = swipeContentRef.current?.getBoundingClientRect().width || window.innerWidth;
    const exitSign = direction === "next" ? -1 : 1;
    const exitOffset = exitSign * Math.max(Math.abs(fromOffset), width * SWIPE_EXIT_OFFSET_RATIO);

    runSwipeAnimation(
      [
        { transform: swipeTranslate(fromOffset), opacity: 1 },
        { transform: swipeTranslate(exitOffset), opacity: 0 },
      ],
      { duration: SWIPE_EXIT_DURATION_MS, easing: SWIPE_EASE_IN },
      { keepFinalFrame: true, onFinish: selectTargetMonth }
    );
  }, [onMonthSelect, playSwipeEnter, runSwipeAnimation]);

  // The new month renders hidden behind the finished exit frame; start its entrance
  // before paint so the old content never flashes back.
  useLayoutEffect(() => {
    const pending = pendingSwipeEnterRef.current;
    if (!pending || pending.month !== monthNumber) return;

    pendingSwipeEnterRef.current = null;
    if (swipeEnterFallbackRef.current !== null) {
      window.clearTimeout(swipeEnterFallbackRef.current);
      swipeEnterFallbackRef.current = null;
    }
    playSwipeEnter(pending.direction, window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [monthNumber, playSwipeEnter]);

  useEffect(() => {
    return () => {
      swipeAnimationRef.current?.cancel();
      if (swipeEnterFallbackRef.current !== null) window.clearTimeout(swipeEnterFallbackRef.current);
    };
  }, []);

  const handleSwipePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!onMonthSelect || event.pointerType === "mouse") return;
    if (isYearNavigating) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    if (event.target instanceof Element && event.target.closest(interactiveSwipeIgnoreSelector)) return;
    // Ignore new touches while the current month is still leaving.
    if (pendingSwipeEnterRef.current) return;

    stopSwipeAnimation();
    resetSwipeContent();
    swipeGestureRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      axis: null,
      offset: 0,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocityX: 0,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
  }, [isYearNavigating, onMonthSelect, resetSwipeContent, stopSwipeAnimation]);

  const handleSwipePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - gesture.x;

    if (gesture.axis === null) {
      gesture.axis = getSwipeAxis(deltaX, event.clientY - gesture.y);
      if (gesture.axis === "vertical") {
        // Vertical scrolling stays with the browser.
        swipeGestureRef.current = null;
        return;
      }
      if (gesture.axis === null) return;
    }

    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) {
      const sampleVelocity = (event.clientX - gesture.lastX) / elapsed;
      gesture.velocityX = gesture.velocityX * 0.2 + sampleVelocity * 0.8;
    }
    gesture.lastX = event.clientX;
    gesture.lastTime = event.timeStamp;

    if (gesture.reducedMotion) return;

    const content = swipeContentRef.current;
    if (!content) return;
    gesture.offset = getSwipeDragOffset(deltaX, {
      canGoPrevious: Boolean(previousMonth) || isPreviousYearArmed,
      canGoNext: Boolean(nextMonth) || isNextYearArmed,
    });
    content.style.willChange = "transform";
    content.style.transform = swipeTranslate(gesture.offset);
  }, [isNextYearArmed, isPreviousYearArmed, nextMonth, previousMonth]);

  const handleSwipePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    swipeGestureRef.current = null;
    if (gesture.axis !== "horizontal") return;

    const direction = getSwipeReleaseDirection({
      deltaX: event.clientX - gesture.x,
      velocityX: gesture.velocityX,
    });

    if (direction === "next" && nextMonth) {
      commitSwipe(nextMonth.month, direction, gesture.offset, gesture.reducedMotion);
      return;
    }

    if (direction === "previous" && previousMonth) {
      commitSwipe(previousMonth.month, direction, gesture.offset, gesture.reducedMotion);
      return;
    }

    if (direction === "next" && canStepNextYear && onYearBoundaryStep) {
      onYearBoundaryStep("next", "swipe");
      settleSwipeContent(gesture.offset);
      return;
    }

    if (direction === "previous" && canStepPreviousYear && onYearBoundaryStep) {
      onYearBoundaryStep("previous", "swipe");
      settleSwipeContent(gesture.offset);
      return;
    }

    settleSwipeContent(gesture.offset);
  }, [canStepNextYear, canStepPreviousYear, commitSwipe, nextMonth, onYearBoundaryStep, previousMonth, settleSwipeContent]);

  const handleSwipePointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = swipeGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    swipeGestureRef.current = null;
    settleSwipeContent(gesture.offset);
  }, [settleSwipeContent]);

  const recompute = useCallback((updated: MonthData[]) => {
    return computeMonthChain(updated, config.startingBalance, config.interestRate);
  }, [config.interestRate, config.startingBalance]);

  const commitMonthsChange = useCallback((
    update: (previousMonths: MonthData[]) => MonthData[],
    nextYearRecurringExpenses: YearRecurringExpense[] = yearRecurringExpenses
  ) => {
    const recomputedMonths = recompute(update(monthsRef.current));
    monthsRef.current = recomputedMonths;
    setMonths(recomputedMonths);
    if (onYearDataChange) {
      onYearDataChange({
        config,
        recurringExpenses: nextYearRecurringExpenses,
        months: recomputedMonths,
      });
    }
  }, [config, onYearDataChange, recompute, yearRecurringExpenses]);

  const handleFixedUpdate = useCallback(async (field: string, value: number, options?: FixedUpdateOptions) => {
    if (!month) return;
    setFixedError(null);
    const res = await fetch(`/api/months/${month.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value, ...options }),
    });
    if (!res.ok) {
      const error = await res.json();
      if (error.code === PERSONAL_REMAINING_OUT_OF_RANGE) {
        setFixedError({ monthId: month.id, message: tCommon("personalRemainingOutOfRange", {
          months: error.months.map((number: number) => formatMonthName(number, locale)).join(", "),
        }) });
      }
      throw new Error("Failed to update");
    }

    commitMonthsChange((prev) =>
      prev.map((m) =>
        m.id === month.id
          ? {
              ...m,
              [field]: value,
              ...(field in manualOverrideFields
                ? { [manualOverrideFields[field as keyof typeof manualOverrideFields]]: true }
                : {}),
              ...options,
              ...(options?.interestsManualOverride !== undefined
                ? { interestsManualOverride: options.interestsManualOverride }
                : field === "interests"
                  ? { interestsManualOverride: true }
                  : {}),
            }
          : m
      )
    );
  }, [commitMonthsChange, month, locale, tCommon]);

  const openReconciliation = useCallback(() => {
    if (!month) return;
    setReconciliationDrafts((drafts) => (
      drafts[month.id] ? drafts : { ...drafts, [month.id]: createReconciliationDraft(month, locale) }
    ));
    setReconciliationOpen(true);
  }, [locale, month]);

  const handleReconciliationDraftChange = useCallback((draft: ReconciliationDraft) => {
    if (!month) return;
    setReconciliationDrafts((drafts) => ({ ...drafts, [month.id]: draft }));
  }, [month]);

  const handleReconciliationReset = useCallback(() => {
    if (!month) return;
    setReconciliationDrafts((drafts) => ({ ...drafts, [month.id]: createReconciliationDraft(month, locale) }));
  }, [locale, month]);

  const handleReconciliationApply = useCallback(async (payload: ReconciliationApplyPayload) => {
    if (!month) return;
    const res = await fetch(`/api/months/${month.id}/reconciliation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Failed to apply reconciliation");
    const result = await res.json();
    const rawAdjustment = result.adjustment;
    const adjustment: AdditionalEntry | null = rawAdjustment
      ? {
          ...rawAdjustment,
          amount: parseFloat(rawAdjustment.amount),
          isCompleted: rawAdjustment.isCompleted ?? true,
          tagId: rawAdjustment.tagId ?? null,
          tag: null,
        }
      : null;

    commitMonthsChange((prev) =>
      prev.map((m) => {
        if (m.id !== month.id) return m;
        return {
          ...m,
          ...(payload.payslip !== undefined ? { payslip: payload.payslip, payslipManualOverride: true } : {}),
          ...(payload.additionalPayslip !== undefined
            ? { additionalPayslip: payload.additionalPayslip, additionalPayslipManualOverride: true }
            : {}),
          ...(payload.interests !== undefined ? { interests: payload.interests, interestsManualOverride: true } : {}),
          ...(payload.homeExpense !== undefined
            ? { homeExpense: payload.homeExpense, homeExpenseManualOverride: true }
            : {}),
          ...(adjustment?.type === "income"
            ? { additionalIncomes: sortAdditionalEntriesDesc([...m.additionalIncomes, adjustment]) }
            : {}),
          ...(adjustment?.type === "expense"
            ? { additionalExpenses: sortAdditionalEntriesDesc([...m.additionalExpenses, adjustment]) }
            : {}),
        };
      })
    );
    setReconciliationDrafts((drafts) => {
      const next = { ...drafts };
      delete next[month.id];
      return next;
    });
    setReconciliationOpen(false);
  }, [commitMonthsChange, month]);

  const handleEntriesChange = useCallback((type: "income" | "expense", entries: AdditionalEntry[]) => {
    commitMonthsChange((prev) =>
      prev.map((m) => {
        if (m.month !== monthNumber) return m;
        if (type === "expense") return { ...m, additionalExpenses: sortAdditionalEntriesDesc(entries) };
        return { ...m, additionalIncomes: sortAdditionalEntriesDesc(entries) };
      })
    );
  }, [commitMonthsChange, monthNumber]);

  const handleStatementImported = useCallback((group: AdditionalEntryGroup) => {
    commitMonthsChange((prev) =>
      prev.map((m) => {
        if (m.id !== group.monthId) return m;
        return {
          ...m,
          additionalExpenseGroups: [
            ...m.additionalExpenseGroups,
            {
              ...group,
              entries: sortAdditionalEntriesDesc(group.entries),
            },
          ],
        };
      })
    );
  }, [commitMonthsChange]);

  const handleAdditionalEntryMove = useCallback(async (
    entry: AdditionalEntry,
    type: "income" | "expense",
    sourceMonthId: number,
    targetMonthId: number
  ) => {
    if (sourceMonthId === targetMonthId || movingEntry?.entryId === entry.id) return;

    const currentMonths = monthsRef.current;
    const sourceMonth = currentMonths.find((item) => item.id === sourceMonthId);
    const targetMonth = currentMonths.find((item) => item.id === targetMonthId);
    if (!sourceMonth || !targetMonth || sourceMonth.yearId !== targetMonth.yearId) return;

    const entryId = entry.id;
    setMovingEntry({ entryId: entry.id, sourceMonthId });
    try {
      const res = await fetch(`/api/months/${sourceMonthId}/entries/${entryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthId: targetMonthId }),
      });
      if (!res.ok) return;

      const updated = await res.json();
      const movedEntry: AdditionalEntry = {
        ...updated,
        amount: parseFloat(updated.amount),
        tag: updated.tagId === entry.tagId ? entry.tag : null,
      };

      commitMonthsChange((prev) =>
        prev.map((item) => {
          const collectionKey = type === "expense" ? "additionalExpenses" : "additionalIncomes";
          if (item.id === sourceMonthId) {
            return {
              ...item,
              [collectionKey]: sortAdditionalEntriesDesc(item[collectionKey].filter((candidate) => candidate.id !== entryId)),
            };
          }
          if (item.id === targetMonthId) {
            return {
              ...item,
              [collectionKey]: sortAdditionalEntriesDesc([
                ...item[collectionKey].filter((candidate) => candidate.id !== entryId),
                movedEntry,
              ]),
            };
          }
          return item;
        })
      );
    } finally {
      setMovingEntry(null);
      setDraggedEntry(null);
      setDraggedGroup(null);
      setDragOverMonthId(null);
    }
  }, [commitMonthsChange, movingEntry?.entryId]);

  const handleAdditionalGroupMove = useCallback(async (
    group: AdditionalEntryGroup,
    sourceMonthId: number,
    targetMonthId: number
  ) => {
    if (sourceMonthId === targetMonthId || movingGroup?.groupId === group.id) return;

    const currentMonths = monthsRef.current;
    const sourceMonth = currentMonths.find((item) => item.id === sourceMonthId);
    const targetMonth = currentMonths.find((item) => item.id === targetMonthId);
    if (!sourceMonth || !targetMonth || sourceMonth.yearId !== targetMonth.yearId) return;

    setMovingGroup({ groupId: group.id, sourceMonthId });
    try {
      const res = await fetch(`/api/months/${sourceMonthId}/entry-groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthId: targetMonthId }),
      });
      if (!res.ok) return;

      const updated = await res.json();
      const movedGroup: AdditionalEntryGroup = {
        ...group,
        ...updated,
        monthId: targetMonthId,
        tagId: updated.tagId ?? group.tagId ?? null,
        tag: group.tag,
        entries: group.entries.map((entry) => ({
          ...entry,
          monthId: targetMonthId,
        })),
      };

      commitMonthsChange((prev) =>
        prev.map((item) => {
          if (item.id === sourceMonthId) {
            return {
              ...item,
              additionalExpenseGroups: item.additionalExpenseGroups.filter((candidate) => candidate.id !== group.id),
            };
          }
          if (item.id === targetMonthId) {
            return {
              ...item,
              additionalExpenseGroups: [
                ...item.additionalExpenseGroups.filter((candidate) => candidate.id !== group.id),
                movedGroup,
              ],
            };
          }
          return item;
        })
      );
    } finally {
      setMovingGroup(null);
      setDraggedEntry(null);
      setDraggedGroup(null);
      setDragOverMonthId(null);
    }
  }, [commitMonthsChange, movingGroup?.groupId]);

  const handleMonthDragOver = useCallback((targetMonthId: number) => (event: React.DragEvent<HTMLAnchorElement>) => {
    const draggedItem = draggedEntry ?? draggedGroup;
    if (!draggedItem || draggedItem.sourceMonthId === targetMonthId || movingEntry || movingGroup) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverMonthId(targetMonthId);
  }, [draggedEntry, draggedGroup, movingEntry, movingGroup]);

  const handleMonthDragLeave = useCallback((targetMonthId: number) => (event: React.DragEvent<HTMLAnchorElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragOverMonthId((current) => current === targetMonthId ? null : current);
  }, []);

  const handleMonthDrop = useCallback((targetMonthId: number) => (event: React.DragEvent<HTMLAnchorElement>) => {
    const draggedItem = draggedEntry ?? draggedGroup;
    if (!draggedItem || draggedItem.sourceMonthId === targetMonthId) return;
    event.preventDefault();
    if (draggedEntry) {
      void handleAdditionalEntryMove(draggedEntry.entry, draggedEntry.type, draggedEntry.sourceMonthId, targetMonthId);
      return;
    }
    if (draggedGroup) {
      void handleAdditionalGroupMove(draggedGroup.group, draggedGroup.sourceMonthId, targetMonthId);
    }
  }, [draggedEntry, draggedGroup, handleAdditionalEntryMove, handleAdditionalGroupMove]);

  const handleGroupsChange = useCallback((groups: AdditionalEntryGroup[]) => {
    commitMonthsChange((prev) =>
      prev.map((m) => {
        if (m.month !== monthNumber) return m;
        return { ...m, additionalExpenseGroups: groups };
      })
    );
  }, [commitMonthsChange, monthNumber]);

  const handleEntryGroupChanged = useCallback((entry: AdditionalEntry, toGroupId: number | null) => {
    commitMonthsChange((prev) =>
      prev.map((m) => {
        if (m.month !== monthNumber) return m;
        const newUngrouped = m.additionalExpenses.filter((e) => e.id !== entry.id);
        const newGroups = m.additionalExpenseGroups.map((g) => ({
          ...g,
          entries: g.entries.filter((e) => e.id !== entry.id),
        }));
        if (toGroupId === null) {
          return {
            ...m,
            additionalExpenses: sortAdditionalEntriesDesc([...newUngrouped, entry]),
            additionalExpenseGroups: newGroups,
          };
        }
        return {
          ...m,
          additionalExpenses: newUngrouped,
          additionalExpenseGroups: newGroups.map((g) =>
            g.id === toGroupId
              ? { ...g, entries: sortAdditionalEntriesDesc([...g.entries, entry]) }
              : g
          ),
        };
      })
    );
  }, [commitMonthsChange, monthNumber]);

  const handleRecurringExpensesChange = useCallback((entries: RecurringExpense[]) => {
    commitMonthsChange((prev) =>
      prev.map((m) =>
        m.month === monthNumber ? { ...m, recurringExpenses: sortRecurringExpensesAsc(entries) } : m
      )
    );
  }, [commitMonthsChange, monthNumber]);

  const handleRecurringSeriesTagChange = useCallback((
    yearRecurringExpenseId: number,
    tagId: number | null,
    tag: Tag | null
  ) => {
    const next = applyRecurringSeriesTag(
      { recurringExpenses: yearRecurringExpenses, months: monthsRef.current },
      yearRecurringExpenseId,
      tagId,
      tag
    );
    commitMonthsChange(() => next.months, next.recurringExpenses);
  }, [commitMonthsChange, yearRecurringExpenses]);

  const handleExportMonth = useCallback(() => {
    if (readOnly || !month) return;
    window.open(`/api/years/${config.year}/months/${month.month}/export`, "_blank");
  }, [config.year, month, readOnly]);

  if (!month) {
    return (
      <div className="flex items-center justify-center h-48 text-muted-foreground">
        {t("noData")}
      </div>
    );
  }

  const savingsPositive = month.savings >= 0;
  const isSelectedMonthCurrent =
    config.year === today.getFullYear() && month.month === today.getMonth() + 1;
  const isPastMonth =
    config.year < today.getFullYear() || (config.year === today.getFullYear() && month.month < today.getMonth() + 1);
  const isFutureMonth =
    config.year > today.getFullYear() || (config.year === today.getFullYear() && month.month > today.getMonth() + 1);
  const temporalContext = isPastMonth ? "past" : isFutureMonth ? "future" : "current";
  // Reconciling compares real accounts with the month being closed: only the current calendar month.
  const canReconcile = !readOnly && isSelectedMonthCurrent;
  const CurrentMonthArrowIcon = isPastMonth ? ArrowRight : ArrowLeft;
  const fixedAlerts = (
    <>
      {!isPersonalRemainingValid(month.personalExpense, month.personalRemaining) && (
        <p role="alert" className="mb-4 rounded-md border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
          {tCommon("personalRemainingWarning", { months: formatMonthName(month.month, locale) })}
        </p>
      )}
      {fixedError?.monthId === month.id && (
        <p role="alert" className="mb-4 text-sm text-destructive">{fixedError.message}</p>
      )}
    </>
  );
  const fixedValueCards = (
    <FixedPlanPanel temporalContext={temporalContext}>
      <FixedExpensesCard
        tags={tags}
        onCreateTag={handleCreateTag}
        key={`fixed-expenses-${month.id}`}
        month={month}
        onUpdate={handleFixedUpdate}
        onRecurringEntriesChange={handleRecurringExpensesChange}
        onRecurringSeriesTagChange={handleRecurringSeriesTagChange}
        annualDefaults={config}
        recurringTemplates={yearRecurringExpenses}
        temporalContext={temporalContext}
        readOnly={readOnly}
        highlightId={highlightId}
      />
      <IncomeCard
        key={`fixed-income-${month.id}`}
        month={month}
        onUpdate={handleFixedUpdate}
        showAdditionalPayslip={config.hasExtraPayments && (month.month === 6 || month.month === 12)}
        annualDefaults={config}
        readOnly={readOnly}
      />
    </FixedPlanPanel>
  );
  const yearStepBannerMessage = activeYearStepBanner
    ? (() => {
        const targetMonthName = formatMonthName(activeYearStepBanner.month, locale);
        if (navigatingYearTarget) {
          return tOverview("yearStepOpening", {
            month: targetMonthName,
            year: activeYearStepBanner.year,
          });
        }
        if (pendingYearStep?.trigger === "keyboard") {
          return tOverview("yearStepConfirmKeyboard", {
            shortcut: formatMonthStepShortcut(pendingYearStep.direction, isMac),
            month: targetMonthName,
            year: pendingYearStep.year,
          });
        }
        if (pendingYearStep?.trigger === "swipe") {
          return tOverview("yearStepConfirmSwipe", {
            month: targetMonthName,
            year: pendingYearStep.year,
          });
        }
        return tOverview("yearStepConfirmButton", {
          month: targetMonthName,
          year: activeYearStepBanner.year,
        });
      })()
    : null;
  return (
<div>
      <div className="mb-6 overflow-hidden rounded-lg border border-border/70 bg-background/90 shadow-sm">
        <div
          className={cn(
            "flex items-center gap-2 px-3 py-3 sm:px-4",
            activeYearStepBanner && "border-b border-border/70",
          )}
        >
          {previousMonth ? (
            <Link
              href={`${monthBasePath}/${previousMonth.month}`}
              onClick={interceptMonthNavigation(previousMonth.month)}
              aria-label={tOverview("previousMonth", {
                month: formatMonthName(previousMonth.month, locale),
              })}
              className={cn(
                buttonVariants({ variant: "outline", size: "icon-sm" }),
                "shrink-0 rounded-md border-border/70 bg-background/90 text-foreground shadow-sm hover:border-primary/35 hover:bg-primary/[0.05] hover:text-primary"
              )}
            >
              <ChevronLeft className="size-4" />
            </Link>
          ) : canStepPreviousYear && previousYearTarget && onYearBoundaryStep ? (
            <button
              type="button"
              disabled={isYearNavigating}
              aria-pressed={isPreviousYearArmed}
              onClick={() => onYearBoundaryStep("previous", "button")}
              aria-label={tOverview(isPreviousYearArmed ? "confirmYearMonth" : "previousYearMonth", {
                month: formatMonthName(previousYearTarget.month, locale),
                year: previousYearTarget.year,
              })}
              title={tOverview(isPreviousYearArmed ? "confirmYearMonth" : "previousYearMonth", {
                month: formatMonthName(previousYearTarget.month, locale),
                year: previousYearTarget.year,
              })}
              className={cn(
                buttonVariants({ variant: isPreviousYearArmed ? "default" : "outline", size: "icon-sm" }),
                isPreviousYearArmed
                  ? "shrink-0 rounded-md shadow-sm"
                  : "shrink-0 rounded-md border-border/70 bg-background/90 text-foreground shadow-sm hover:border-primary/35 hover:bg-primary/[0.05] hover:text-primary"
              )}
            >
              {isPreviousYearNavigating ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <ChevronLeft className="size-4" />
              )}
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted/30 text-muted-foreground/60"
            >
              <ChevronLeft className="size-4" />
            </span>
          )}

          <div className="min-w-0 flex-1 overflow-x-auto scroll-px-3 snap-x snap-proximity scrollbar-hide [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)] sm:scroll-px-1 sm:[mask-image:none]">
            <div className="mx-auto flex w-max min-w-max gap-2 px-3 sm:px-1 py-1">
              {sortedMonths.map((item) => {
                const isActive = item.month === month.month;
                const isItemCurrentMonth =
                  config.year === today.getFullYear() && item.month === today.getMonth() + 1;
                const isItemPastMonth =
                  config.year < today.getFullYear() || (config.year === today.getFullYear() && item.month < today.getMonth() + 1);
                const monthLabel = formatMonthName(item.month, locale);
                const isAdditionalEntryDropTarget =
                  Boolean(draggedEntry ?? draggedGroup) && (draggedEntry ?? draggedGroup)?.sourceMonthId !== item.id && !movingEntry && !movingGroup;
                const isAdditionalEntryDropHovered = isAdditionalEntryDropTarget && dragOverMonthId === item.id;
                const monthAriaLabel = isItemCurrentMonth ? `${monthLabel}, ${tOverview("currentMonthLabel")}` : monthLabel;

                return (
                  <div
                    key={item.id}
                    ref={isActive ? activeMonthTabRef : null}
                    className="flex shrink-0 snap-center"
                  >
                    <Link
                      href={`${monthBasePath}/${item.month}`}
                      onClick={interceptMonthNavigation(item.month)}
                      onDragOver={handleMonthDragOver(item.id)}
                      onDragLeave={handleMonthDragLeave(item.id)}
                      onDrop={handleMonthDrop(item.id)}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={
                        isAdditionalEntryDropTarget
                          ? tOverview(draggedGroup ? "dropGroupOnMonth" : "dropEntryOnMonth", { month: monthLabel })
                          : monthAriaLabel
                      }
                      className={cn(
                        "inline-flex min-w-20 items-center justify-center gap-2 rounded-md border px-3 py-2 text-xs font-medium capitalize transition-all",
                        isActive
                          ? isItemPastMonth
                            ? "border-month-past bg-month-past text-month-past-foreground shadow-sm"
                            : isItemCurrentMonth
                              ? "border-primary bg-primary text-primary-foreground shadow-sm"
                              : "border-month-future bg-month-future text-month-future-foreground shadow-sm"
                          : isItemCurrentMonth
                            ? "border-primary/25 bg-primary/[0.06] text-foreground hover:border-primary/40 hover:bg-primary/[0.1]"
                            : isItemPastMonth
                              ? "border-border/40 bg-muted/20 text-muted-foreground/60 hover:border-border/60 hover:bg-muted/40 hover:text-foreground/80"
                              : "border-month-future/10 bg-month-future/[0.04] text-month-future/60 hover:border-month-future/25 hover:bg-month-future/[0.07] hover:text-month-future",
                        isAdditionalEntryDropTarget &&
                          "border-dashed border-primary/45 bg-primary/[0.06] text-primary hover:border-primary/70 hover:bg-primary/[0.1]",
                        isAdditionalEntryDropHovered && "border-primary bg-primary/[0.12] shadow-sm"
                      )}
                    >
                      <span>{formatMonthName(item.month, locale, "short")}</span>
                      {isItemCurrentMonth && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-1.5 rounded-full",
                            isActive ? "bg-primary-foreground/90" : "bg-primary"
                          )}
                        />
                      )}
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>

          {nextMonth ? (
            <Link
              href={`${monthBasePath}/${nextMonth.month}`}
              onClick={interceptMonthNavigation(nextMonth.month)}
              aria-label={tOverview("nextMonth", {
                month: formatMonthName(nextMonth.month, locale),
              })}
              className={cn(
                buttonVariants({ variant: "outline", size: "icon-sm" }),
                "shrink-0 rounded-md border-border/70 bg-background/90 text-foreground shadow-sm hover:border-primary/35 hover:bg-primary/[0.05] hover:text-primary"
              )}
            >
              <ChevronRight className="size-4" />
            </Link>
          ) : canStepNextYear && nextYearTarget && onYearBoundaryStep ? (
            <button
              type="button"
              disabled={isYearNavigating}
              aria-pressed={isNextYearArmed}
              onClick={() => onYearBoundaryStep("next", "button")}
              aria-label={tOverview(isNextYearArmed ? "confirmYearMonth" : "nextYearMonth", {
                month: formatMonthName(nextYearTarget.month, locale),
                year: nextYearTarget.year,
              })}
              title={tOverview(isNextYearArmed ? "confirmYearMonth" : "nextYearMonth", {
                month: formatMonthName(nextYearTarget.month, locale),
                year: nextYearTarget.year,
              })}
              className={cn(
                buttonVariants({ variant: isNextYearArmed ? "default" : "outline", size: "icon-sm" }),
                isNextYearArmed
                  ? "shrink-0 rounded-md shadow-sm"
                  : "shrink-0 rounded-md border-border/70 bg-background/90 text-foreground shadow-sm hover:border-primary/35 hover:bg-primary/[0.05] hover:text-primary"
              )}
            >
              {isNextYearNavigating ? (
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <ChevronRight className="size-4" />
              )}
            </button>
          ) : (
            <span
              aria-hidden="true"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md border border-border/60 bg-muted/30 text-muted-foreground/60"
            >
              <ChevronRight className="size-4" />
            </span>
          )}
        </div>
        {activeYearStepBanner && yearStepBannerMessage ? (
          <div
            role="status"
            aria-live="polite"
            aria-busy={isYearNavigating}
            className="flex items-center justify-between gap-2 bg-primary/[0.06] px-3 py-2 text-xs text-foreground animate-in fade-in-0 slide-in-from-top-1 duration-150 motion-reduce:animate-none sm:px-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              {isYearNavigating ? (
                <LoaderCircle className="size-3.5 shrink-0 animate-spin text-primary motion-reduce:animate-none" aria-hidden="true" />
              ) : activeYearStepBanner.direction === "previous" ? (
                <ArrowLeft className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <ArrowRight className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              )}
              <span className="min-w-0 font-medium leading-snug text-foreground">
                {yearStepBannerMessage}
              </span>
            </div>
            {!isYearNavigating && pendingYearStep ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  onClick={onConfirmYearStep}
                  className="rounded-md"
                >
                  {tOverview("yearStepConfirmAction", { year: pendingYearStep.year })}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onCancelYearStep}
                  aria-label={tOverview("yearStepCancelAria")}
                  className="rounded-md text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Clip the sliding month at the screen edges on phones instead of widening the page. */}
      <div className="max-md:-mx-4 max-md:overflow-x-clip max-md:px-4">
        <div
          ref={swipeContentRef}
          className="md:touch-auto touch-pan-y"
          onPointerDown={handleSwipePointerDown}
          onPointerMove={handleSwipePointerMove}
          onPointerUp={handleSwipePointerUp}
          onPointerCancel={handleSwipePointerCancel}
        >
          <Card
            className={cn(
              "relative mb-6 overflow-hidden border-hero-border text-hero-foreground shadow-hero transition-colors duration-500",
              isPastMonth
                ? "surface-hero-past"
                : isSelectedMonthCurrent
                  ? "surface-hero shadow-hero-current"
                  : "surface-hero-future"
            )}
          >
            <CardContent className="px-6 py-3">
              {!isSelectedMonthCurrent && (
                <Link
                  href={currentMonthRoute}
                  onClick={canHandleCurrentMonthLocally ? interceptMonthNavigation(today.getMonth() + 1) : undefined}
                  aria-label={tOverview("backToCurrentMonth")}
                  className="absolute top-3 right-4 inline-flex items-center gap-1.5 rounded-full border border-hero-positive/30 bg-hero-positive/10 px-2.5 py-1.5 sm:py-1 text-xs font-medium capitalize text-hero-positive/80 transition-colors hover:border-hero-positive/50 hover:bg-hero-positive/20 hover:text-hero-positive"
                >
                  <CurrentMonthArrowIcon className="size-3 shrink-0" />
                  <span className="hidden sm:inline leading-none">{formatMonthName(today.getMonth() + 1, locale)}</span>
                </Link>
              )}
              <div className="flex flex-col items-center gap-8 text-center lg:flex-row lg:items-center lg:justify-between lg:text-left">
                {/* Left: Identification */}
                <div className="flex flex-col items-center gap-4 sm:gap-8 lg:flex-row">
                  <div>
                    <h2 className="text-3xl font-light tracking-[-0.04em] capitalize">
                      {formatMonthName(month.month, locale)} {config.year}
                    </h2>
                    <div className="mt-1 flex flex-col items-center gap-1.5 sm:flex-row sm:justify-center lg:justify-start">
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-hero-muted-foreground">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            isSelectedMonthCurrent
                              ? "bg-hero-positive"
                              : isPastMonth
                                ? "bg-hero-muted-foreground"
                                : "bg-hero-accent"
                          )}
                        />
                        {tOverview(
                          isSelectedMonthCurrent ? "currentMonth" : isPastMonth ? "pastMonth" : isFutureMonth ? "futureMonth" : "activeMonth"
                        )}
                      </div>
                      {shouldShowYearEndBalance && yearEndMonth ? (
                        <div
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-hero-muted-foreground"
                          aria-label={tOverview("yearEndBalanceAria", {
                            amount: formatCurrency(yearEndMonth.endingBalance, locale),
                          })}
                        >
                          <span aria-hidden="true" className="hidden text-hero-foreground/25 sm:inline">/</span>
                          <span className="finance-number text-hero-foreground/70">
                            {tOverview("yearEndBalanceInline", {
                              amount: formatCurrency(yearEndMonth.endingBalance, locale),
                            })}
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-center gap-2 lg:justify-start">
                      <button
                        type="button"
                        aria-expanded={fixedValuesExpanded}
                        aria-controls={usesFixedValuesSheet ? undefined : "month-fixed-editors"}
                        aria-haspopup={usesFixedValuesSheet ? "dialog" : undefined}
                        className="inline-flex items-center gap-1 rounded-md border border-hero-control/20 bg-hero-control/10 px-3 py-1.5 text-xs font-medium text-hero-foreground shadow-sm transition-colors hover:border-hero-control/30 hover:bg-hero-control/15"
                        aria-label={tOverview(readOnly ? "viewMonthAria" : "editMonthAria", {
                          month: formatMonthName(month.month, locale),
                        })}
                        onClick={toggleFixedValues}
                      >
                        {fixedValuesExpanded ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        <span aria-hidden="true" className="grid">
                          <span className={cn("col-start-1 row-start-1", fixedValuesExpanded ? "visible" : "invisible")}>
                            {tOverview("hideMonthEditor")}
                          </span>
                          <span className={cn("col-start-1 row-start-1", fixedValuesExpanded ? "invisible" : "visible")}>
                            {tOverview("editMonth")}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-expanded={statsOpen}
                        aria-haspopup="dialog"
                        className="inline-flex items-center gap-1 rounded-md border border-hero-control/20 bg-hero-control/10 px-3 py-1.5 text-xs font-medium text-hero-foreground shadow-sm transition-colors hover:border-hero-control/30 hover:bg-hero-control/15"
                        aria-label={tOverview("monthStatsAria", {
                          month: formatMonthName(month.month, locale),
                        })}
                        title={tOverview("monthStats")}
                        onClick={() => setStatsOpen(true)}
                      >
                        <ChartColumnBig className="size-3.5" aria-hidden="true" />
                      </button>
                      {canReconcile ? (
                        <button
                          type="button"
                          aria-expanded={reconciliationOpen}
                          aria-haspopup="dialog"
                          className="inline-flex items-center gap-1 rounded-md border border-hero-control/20 bg-hero-control/10 px-3 py-1.5 text-xs font-medium text-hero-foreground shadow-sm transition-colors hover:border-hero-control/30 hover:bg-hero-control/15"
                          aria-label={tReconciliation("openAria", {
                            month: formatMonthName(month.month, locale),
                          })}
                          title={tReconciliation("open")}
                          onClick={openReconciliation}
                        >
                          <Calculator className="size-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                      {!readOnly ? (
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-md border border-hero-control/20 bg-hero-control/10 px-3 py-1.5 text-xs font-medium text-hero-foreground shadow-sm transition-colors hover:border-hero-control/30 hover:bg-hero-control/15"
                          aria-label={tOverview("exportMonthAria", {
                            month: formatMonthName(month.month, locale),
                          })}
                          title={tOverview("exportMonth")}
                          onClick={handleExportMonth}
                        >
                          <Download className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  
                  <div className="hidden h-12 w-px bg-hero-border lg:block" />

                  {/* Center: Primary KPIs */}
                  <div className="flex gap-8">
                    <div>
                      <p className="text-xs font-medium text-hero-muted-foreground">{tOverview("netSavings")}</p>
                      <p className={`text-3xl font-medium tracking-[-0.04em] finance-number ${savingsPositive ? "text-hero-positive" : "text-hero-negative"}`}>
                        {savingsPositive ? "+" : ""}{formatCurrency(month.savings, locale)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-hero-muted-foreground">{tOverview("endingBalance")}</p>
                      <p className="text-3xl font-light tracking-[-0.04em] finance-number text-hero-foreground">
                        {formatCurrency(month.endingBalance, locale)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Right: Secondary Stats */}
                <div className="flex w-full justify-center gap-6 border-t border-hero-border pt-4 lg:w-auto lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
                  <div className="space-y-1 lg:text-right">
                    <p className="text-xs font-medium text-hero-muted-foreground">{tOverview("startingBalance")}</p>
                    <p className="text-base finance-number text-hero-foreground/85">{formatCurrency(month.startingBalance, locale)}</p>
                  </div>
                  <div className="space-y-1 lg:text-right">
                    <p className="text-xs font-medium text-hero-muted-foreground">{tOverview("totalIncome")}</p>
                    <p className="text-base finance-number text-hero-positive">{formatCurrency(month.totalIncome, locale)}</p>
                  </div>
                  <div className="space-y-1 lg:text-right">
                    <p className="text-xs font-medium text-hero-muted-foreground">{tOverview("totalExpenses")}</p>
                    <p className="text-base finance-number text-hero-negative">{formatCurrency(month.totalExpenses, locale)}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {fixedAlerts}

          {renderFixedEditors && !usesFixedValuesSheet ? (
            <div
              id="month-fixed-editors"
              aria-hidden={!showFixedEditors}
              className={cn(
                "max-md:hidden overflow-hidden transition-[height,opacity,transform] duration-220 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none will-change-[height,opacity,transform]",
                fixedEditorsVisible
                  ? "opacity-100 translate-y-0"
                  : "opacity-0 -translate-y-1.5 pointer-events-none"
              )}
              style={{ height: fixedEditorsHeight === "auto" ? "auto" : `${fixedEditorsHeight}px` }}
              onTransitionEnd={(event) => {
                if (event.target !== event.currentTarget || event.propertyName !== "height") return;
                if (showFixedEditors && fixedEditorsVisible) {
                  setFixedEditorsHeight("auto");
                  return;
                }
                setRenderFixedEditors(false);
              }}
            >
              <div ref={fixedEditorsInnerRef} className="overflow-hidden pb-6">
                <div
                  className={cn(
                    "pt-1 pb-0.5 transition-[opacity,transform] duration-220 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                    fixedEditorsVisible
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-1.5"
                  )}
                >
                  {fixedValueCards}
                </div>
              </div>
            </div>
          ) : null}

          {usesFixedValuesSheet ? (
            <Sheet open={fixedSheetOpen} onOpenChange={setFixedSheetOpen}>
              <SheetContent closeLabel={tOverview("fixedSheetClose")}>
                <SheetHeader>
                  <SheetTitle className="first-letter:uppercase">
                    {tOverview("fixedSheetTitle", { month: formatMonthName(month.month, locale) })}
                  </SheetTitle>
                  <SheetDescription>{tOverview("fixedSheetDescription")}</SheetDescription>
                </SheetHeader>
                <SheetBody className="space-y-4">
                  {fixedAlerts}
                  {fixedValueCards}
                </SheetBody>
              </SheetContent>
            </Sheet>
          ) : null}

          <MonthStatsModal
            month={month}
            year={config.year}
            open={statsOpen}
            onOpenChange={setStatsOpen}
            useSheet={usesFixedValuesSheet}
          />

          {canReconcile ? (
            <MonthReconciliationModal
              month={month}
              year={config.year}
              open={reconciliationOpen}
              onOpenChange={setReconciliationOpen}
              useSheet={usesFixedValuesSheet}
              draft={reconciliationDrafts[month.id]}
              onDraftChange={handleReconciliationDraftChange}
              onResetDraft={handleReconciliationReset}
              onApply={handleReconciliationApply}
            />
          ) : null}

          {canImportStatement ? (
            <StatementImportModal
              month={month}
              year={config.year}
              open={statementImportOpen}
              onOpenChange={setStatementImportOpen}
              useSheet={usesFixedValuesSheet}
              tags={tags}
              onCreateTag={handleCreateTag}
              onImported={handleStatementImported}
            />
          ) : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <AdditionalEntriesCard
              tags={tags}
              onCreateTag={handleCreateTag}
              key={`additional-expenses-${month.id}`}
              monthId={month.id}
              type="expense"
              entries={month.additionalExpenses}
              onEntriesChange={(entries) => handleEntriesChange("expense", entries)}
              groups={month.additionalExpenseGroups}
              onGroupsChange={handleGroupsChange}
              onEntryGroupChanged={handleEntryGroupChanged}
              readOnly={readOnly}
              temporalContext={temporalContext}
              title={tOverview("additionalExpensesTitle")}
              movingEntryId={movingEntry?.entryId ?? null}
              movingGroupId={movingGroup?.groupId ?? null}
              moveTargets={sortedMonths
                .filter((item) => item.id !== month.id)
                .map((item) => ({ id: item.id, month: item.month }))}
              onEntryMoveToMonth={(entry, targetMonthId) => {
                void handleAdditionalEntryMove(entry, "expense", month.id, targetMonthId);
              }}
              onGroupMoveToMonth={(group, targetMonthId) => {
                void handleAdditionalGroupMove(group, month.id, targetMonthId);
              }}
              onEntryDragStart={(entry) => {
                setDraggedGroup(null);
                setDraggedEntry({
                  entry,
                  type: "expense",
                  sourceMonthId: month.id,
                  sourceMonthNumber: month.month,
                });
              }}
              onGroupDragStart={(group) => {
                setDraggedEntry(null);
                setDraggedGroup({
                  group,
                  sourceMonthId: month.id,
                  sourceMonthNumber: month.month,
                });
              }}
              onEntryDragEnd={() => {
                setDraggedEntry(null);
                setDragOverMonthId(null);
              }}
              onGroupDragEnd={() => {
                setDraggedGroup(null);
                setDragOverMonthId(null);
              }}
              highlightId={highlightId}
              openAddFormRef={openAddExpenseFormRef}
              openAddGroupFormRef={openAddGroupFormRef}
              toggleAllGroupsRef={toggleAllGroupsRef}
              onOpenStatementImport={canImportStatement ? () => setStatementImportOpen(true) : undefined}
            />

            <AdditionalEntriesCard
              tags={tags}
              onCreateTag={handleCreateTag}
              key={`additional-income-${month.id}`}
              monthId={month.id}
              type="income"
              entries={month.additionalIncomes}
              onEntriesChange={(entries) => handleEntriesChange("income", entries)}
              readOnly={readOnly}
              temporalContext={temporalContext}
              title={tOverview("additionalIncomeTitle")}
              movingEntryId={movingEntry?.entryId ?? null}
              moveTargets={sortedMonths
                .filter((item) => item.id !== month.id)
                .map((item) => ({ id: item.id, month: item.month }))}
              onEntryMoveToMonth={(entry, targetMonthId) => {
                void handleAdditionalEntryMove(entry, "income", month.id, targetMonthId);
              }}
              onEntryDragStart={(entry) => {
                setDraggedGroup(null);
                setDraggedEntry({
                  entry,
                  type: "income",
                  sourceMonthId: month.id,
                  sourceMonthNumber: month.month,
                });
              }}
              onEntryDragEnd={() => {
                setDraggedEntry(null);
                setDragOverMonthId(null);
              }}
              highlightId={highlightId}
              openAddFormRef={openAddIncomeFormRef}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
