"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "@/i18n/routing";
import {
  YEAR_STEP_CONFIRM_WINDOW_MS,
  advanceYearBoundaryStep,
  getAdjacentYearTarget,
  type AdjacentYearTarget,
  type MonthStepDirection,
  type PendingYearStep,
  type YearStepTrigger,
} from "@/lib/month-navigation";
import { buildYearMonthHref, type YearRouteView } from "@/lib/year-routes";

interface UseCrossYearNavigationParams {
  currentYear: number;
  selectedMonth: number;
  selectedView: YearRouteView;
  years: readonly number[];
}

export function useCrossYearNavigation({
  currentYear,
  selectedMonth,
  selectedView,
  years,
}: UseCrossYearNavigationParams) {
  const router = useRouter();
  const contextKey = `${currentYear}:${selectedMonth}:${selectedView}`;
  const [pendingState, setPendingState] = useState<{
    contextKey: string;
    step: PendingYearStep;
  } | null>(null);
  const pendingYearStep =
    pendingState && pendingState.contextKey === contextKey ? pendingState.step : null;
  const [navigatingTarget, setNavigatingTarget] = useState<AdjacentYearTarget | null>(null);
  const [navigationAttempt, setNavigationAttempt] = useState(0);
  const [isNavigating, startYearTransition] = useTransition();
  const pendingYearStepRef = useRef<PendingYearStep | null>(null);
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isNavigatingRef = useRef(false);

  const previousYearTarget = useMemo(
    () => getAdjacentYearTarget(currentYear, years, "previous"),
    [currentYear, years],
  );
  const nextYearTarget = useMemo(
    () => getAdjacentYearTarget(currentYear, years, "next"),
    [currentYear, years],
  );

  const clearConfirmTimer = useCallback(() => {
    if (confirmTimerRef.current !== null) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
  }, []);

  const clearPendingYearStep = useCallback(() => {
    clearConfirmTimer();
    pendingYearStepRef.current = null;
    setPendingState(null);
  }, [clearConfirmTimer]);

  useEffect(() => {
    isNavigatingRef.current = isNavigating;
  }, [isNavigating, navigationAttempt]);

  useEffect(() => {
    pendingYearStepRef.current = pendingYearStep;
    if (!pendingYearStep) {
      clearConfirmTimer();
    }
  }, [clearConfirmTimer, pendingYearStep]);

  useEffect(() => {
    return () => {
      clearConfirmTimer();
    };
  }, [clearConfirmTimer]);

  useEffect(() => {
    if (!pendingYearStep) return;

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        clearPendingYearStep();
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [clearPendingYearStep, pendingYearStep]);

  const navigateToYearTarget = useCallback(
    (target: AdjacentYearTarget) => {
      if (isNavigatingRef.current) return;
      isNavigatingRef.current = true;
      clearPendingYearStep();
      setNavigatingTarget(target);
      setNavigationAttempt((count) => count + 1);
      startYearTransition(() => {
        router.push(buildYearMonthHref(undefined, target.year, target.month));
      });
    },
    [clearPendingYearStep, router],
  );

  const navigateToYearMonth = useCallback(
    (year: number, month: number) => {
      if (isNavigatingRef.current) return;
      isNavigatingRef.current = true;
      clearPendingYearStep();
      setNavigatingTarget(null);
      setNavigationAttempt((count) => count + 1);
      startYearTransition(() => {
        router.push(buildYearMonthHref(undefined, year, month));
      });
    },
    [clearPendingYearStep, router],
  );

  const triggerYearBoundaryStep = useCallback(
    (direction: MonthStepDirection, trigger: YearStepTrigger) => {
      if (isNavigatingRef.current) return;
      const target = direction === "previous" ? previousYearTarget : nextYearTarget;
      if (!target) return;

      const result = advanceYearBoundaryStep(
        pendingYearStepRef.current,
        target,
        trigger,
        Date.now(),
      );

      if (result.action === "confirm") {
        navigateToYearTarget(result.target);
        return;
      }

      clearConfirmTimer();
      pendingYearStepRef.current = result.pending;
      setPendingState({ contextKey, step: result.pending });
      confirmTimerRef.current = setTimeout(() => {
        confirmTimerRef.current = null;
        pendingYearStepRef.current = null;
        setPendingState(null);
      }, YEAR_STEP_CONFIRM_WINDOW_MS);
    },
    [clearConfirmTimer, contextKey, navigateToYearTarget, nextYearTarget, previousYearTarget],
  );

  const confirmPendingYearStep = useCallback(() => {
    const pending = pendingYearStepRef.current;
    if (!pending || isNavigatingRef.current) return;
    navigateToYearTarget(pending);
  }, [navigateToYearTarget]);

  const navigatingYearTarget = isNavigating ? navigatingTarget : null;

  return {
    previousYearTarget,
    nextYearTarget,
    pendingYearStep,
    navigatingYearTarget,
    triggerYearBoundaryStep,
    confirmPendingYearStep,
    clearPendingYearStep,
    navigateToYearMonth,
  };
}
