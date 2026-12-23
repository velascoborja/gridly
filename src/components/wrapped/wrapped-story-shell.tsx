"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { getSwipeAxis, getSwipeReleaseDirection, type SwipeAxis } from "@/lib/mobile-swipe";
import { cn } from "@/lib/utils";
import type { WrappedSlideId, YearWrappedData } from "@/lib/wrapped";
import { buildYearMonthHref, buildYearSummaryHref } from "@/lib/year-routes";
import { WrappedCashflowSlide } from "./slides/wrapped-cashflow-slide";
import { WrappedIntroSlide } from "./slides/wrapped-intro-slide";
import { WrappedOverviewSlide } from "./slides/wrapped-overview-slide";
import { WrappedRhythmSlide } from "./slides/wrapped-rhythm-slide";
import { WrappedSpendingSlide } from "./slides/wrapped-spending-slide";
import { WrappedSummarySlide } from "./slides/wrapped-summary-slide";
import { WrappedWealthSlide } from "./slides/wrapped-wealth-slide";

interface Props {
  data: YearWrappedData;
  calendarYear: number;
  targetYear: number;
  targetMonth: number;
  hasTargetYear: boolean;
  isAutoEntry: boolean;
}

const SLIDE_AUTO_ADVANCE_MS = 8000;
const INTERACTIVE_SELECTOR = "a, button, input, textarea, select, [role='button'], [aria-pressed]";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

type SwipeState = {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  axis: SwipeAxis | null;
};

const ORB_MOODS: Record<WrappedSlideId, { top: string; bottom: string }> = {
  intro: { top: "wrapped-orb-primary", bottom: "wrapped-orb-positive" },
  overview: { top: "wrapped-orb-positive", bottom: "wrapped-orb-primary" },
  rhythm: { top: "wrapped-orb-primary", bottom: "wrapped-orb-positive" },
  cashflow: { top: "wrapped-orb-magenta", bottom: "wrapped-orb-primary" },
  wealth: { top: "wrapped-orb-positive", bottom: "wrapped-orb-primary" },
  spending: { top: "wrapped-orb-ruby", bottom: "wrapped-orb-magenta" },
  summary: { top: "wrapped-orb-primary", bottom: "wrapped-orb-positive" },
};

const SPARK_POSITIONS: Array<{ left: string; top: string; delayMs: number }> = [
  { left: "12%", top: "22%", delayMs: 0 },
  { left: "84%", top: "18%", delayMs: 800 },
  { left: "78%", top: "74%", delayMs: 1600 },
  { left: "16%", top: "78%", delayMs: 2200 },
];

export function YearWrappedClient({
  data,
  calendarYear,
  targetYear,
  targetMonth,
  hasTargetYear,
  isAutoEntry,
}: Props) {
  const t = useTranslations("Wrapped");
  const router = useRouter();
  const slides = data.slides;
  const [slideIndex, setSlideIndex] = useState(0);
  const [direction, setDirection] = useState<"next" | "prev">("next");
  const [isPaused, setIsPaused] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );
  const markedSeenRef = useRef(false);
  const swipeRef = useRef<SwipeState | null>(null);

  const activeSlide = slides[slideIndex] ?? "intro";
  const isFirst = slideIndex === 0;
  const isLast = slideIndex === slides.length - 1;
  const canMarkSeen = data.year < calendarYear;
  const exitHref =
    hasTargetYear && isAutoEntry
      ? buildYearMonthHref(undefined, targetYear, targetMonth)
      : buildYearSummaryHref(undefined, data.year);

  const markWrappedSeen = useCallback(() => {
    if (!canMarkSeen || markedSeenRef.current) return;
    markedSeenRef.current = true;
    void fetch(`/api/years/${data.year}/wrapped/seen`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {
      // Best-effort persistence; retrying on next auto entry is harmless.
    });
  }, [canMarkSeen, data.year]);

  useEffect(() => {
    if (!isAutoEntry) return;
    markWrappedSeen();

    // Strip transient ?auto=1 marker without triggering a server reload.
    const url = new URL(window.location.href);
    if (url.searchParams.has("auto")) {
      url.searchParams.delete("auto");
      window.history.replaceState(
        window.history.state,
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
    }
  }, [isAutoEntry, markWrappedSeen]);

  const goNext = useCallback(() => {
    setSlideIndex((current) => {
      if (current >= slides.length - 1) return current;
      setDirection("next");
      return current + 1;
    });
  }, [slides.length]);

  const goPrev = useCallback(() => {
    setSlideIndex((current) => {
      if (current <= 0) return current;
      setDirection("prev");
      return current - 1;
    });
  }, []);

  const jumpTo = useCallback((targetIndex: number) => {
    setSlideIndex((current) => {
      if (targetIndex < 0 || targetIndex >= slides.length || targetIndex === current) return current;
      setDirection(targetIndex > current ? "next" : "prev");
      return targetIndex;
    });
  }, [slides.length]);

  const handleReplay = useCallback(() => {
    setDirection("prev");
    setSlideIndex(0);
    setIsPaused(false);
  }, []);

  const handlePauseOnInteract = useCallback(() => {
    setIsPaused(true);
  }, []);

  // Auto-advance timer (disabled on summary slide, when paused, or under reduced motion)
  const autoAdvanceActive = !isPaused && !isLast && !reducedMotion;
  useEffect(() => {
    if (!autoAdvanceActive) return;
    const timer = window.setTimeout(() => {
      goNext();
    }, SLIDE_AUTO_ADVANCE_MS);
    return () => window.clearTimeout(timer);
  }, [autoAdvanceActive, slideIndex, goNext]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement;
      if (isTyping) return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goPrev();
      } else if (event.key === " " && !(active instanceof HTMLButtonElement || active instanceof HTMLAnchorElement)) {
        event.preventDefault();
        if (!isLast) goNext();
      } else if (event.key === "Escape") {
        event.preventDefault();
        markWrappedSeen();
        router.push(exitHref);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, isLast, exitHref, markWrappedSeen, router]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE_SELECTOR)) return;

    swipeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      axis: null,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    if (!state || state.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - state.startX;
    const deltaY = event.clientY - state.startY;
    if (!state.axis) {
      state.axis = getSwipeAxis(deltaX, deltaY);
    }

    const now = performance.now();
    const dt = now - state.lastTime;
    if (dt > 0) {
      state.velocityX = (event.clientX - state.lastX) / dt;
    }
    state.lastX = event.clientX;
    state.lastTime = now;
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const state = swipeRef.current;
    swipeRef.current = null;
    if (!state || state.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - state.startX;
    const deltaY = event.clientY - state.startY;

    if (state.axis === "horizontal") {
      const swipeDirection = getSwipeReleaseDirection({
        deltaX,
        velocityX: state.velocityX,
      });
      if (swipeDirection === "next") goNext();
      else if (swipeDirection === "previous") goPrev();
      return;
    }

    // Light tap on empty left/right third of the stage advances/rewinds on touch
    if (
      event.pointerType === "touch" &&
      Math.hypot(deltaX, deltaY) < 12 &&
      !isLast
    ) {
      const rect = event.currentTarget.getBoundingClientRect();
      const relativeX = (event.clientX - rect.left) / Math.max(1, rect.width);
      if (relativeX < 0.28) goPrev();
      else if (relativeX > 0.72) goNext();
    }
  };

  const mood = ORB_MOODS[activeSlide];
  const showPositiveSparks = data.isPositiveYear && (activeSlide === "intro" || activeSlide === "summary");

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => {
        swipeRef.current = null;
      }}
      className="surface-wrapped-stage relative flex min-h-dvh flex-col overflow-x-clip text-hero-foreground select-none"
    >
      {/* Subtle architectural grid & ambient shifting orbs */}
      <div aria-hidden="true" className="wrapped-grid-overlay pointer-events-none fixed inset-0" />
      <div
        aria-hidden="true"
        className={cn(
          "animate-wrapped-orb pointer-events-none fixed -top-32 -left-24 size-[26rem] rounded-full blur-3xl transition-all duration-700 sm:size-[34rem]",
          mood.top
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          "animate-wrapped-orb pointer-events-none fixed -right-24 -bottom-32 size-[24rem] rounded-full blur-3xl transition-all duration-700 sm:size-[32rem]",
          mood.bottom
        )}
      />

      {showPositiveSparks && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          {SPARK_POSITIONS.map((spark, index) => (
            <span
              key={index}
              style={
                {
                  left: spark.left,
                  top: spark.top,
                  "--wrapped-delay": `${spark.delayMs}ms`,
                } as CSSProperties
              }
              className="animate-wrapped-spark absolute size-2 rounded-full bg-hero-accent/60 blur-[1px]"
            />
          ))}
        </div>
      )}

      {/* Top Story Chrome */}
      <header className="relative z-20 mx-auto w-full max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div
          role="tablist"
          aria-label={t("nav.progressLabel")}
          className="flex items-center gap-1.5"
        >
          {slides.map((slideId, index) => {
            const isPast = index < slideIndex;
            const isCurrent = index === slideIndex;

            return (
              <button
                key={slideId}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                aria-label={t("nav.stepLabel", { step: index + 1, total: slides.length })}
                onClick={() => jumpTo(index)}
                className="group relative h-6 flex-1 py-2.5 focus-visible:outline-none"
              >
                <span className="block h-1 w-full overflow-hidden rounded-full bg-wrapped-track group-focus-visible:ring-2 group-focus-visible:ring-hero-accent">
                  {isPast ? (
                    <span className="block h-full w-full rounded-full bg-hero-foreground" />
                  ) : isCurrent ? (
                    autoAdvanceActive ? (
                      <span
                        key={`${slideIndex}-fill`}
                        className={cn(
                          "animate-wrapped-progress block h-full w-full rounded-full bg-hero-foreground",
                          isPaused && "wrapped-progress-paused"
                        )}
                      />
                    ) : (
                      <span className="block h-full w-full rounded-full bg-hero-foreground" />
                    )
                  ) : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-medium text-hero-foreground">Gridly</span>
            <span className="text-xs text-hero-muted-foreground finance-number">
              {t("nav.headerMeta", {
                year: data.year,
                step: slideIndex + 1,
                total: slides.length,
              })}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {!isLast && !reducedMotion && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setIsPaused((current) => !current)}
                aria-label={isPaused ? t("nav.resume") : t("nav.pause")}
                className="rounded-md text-hero-muted-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
              >
                {isPaused ? (
                  <Play className="size-4" aria-hidden="true" />
                ) : (
                  <Pause className="size-4" aria-hidden="true" />
                )}
              </Button>
            )}
            <Link
              href={exitHref}
              onClick={markWrappedSeen}
              aria-label={t("nav.close")}
              className="inline-flex size-8 items-center justify-center rounded-md text-hero-muted-foreground transition-colors hover:bg-hero-control/10 hover:text-hero-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent"
            >
              <X className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Active Slide Stage */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-4 sm:px-6 sm:py-6">
        <section
          key={`${activeSlide}-${slideIndex}`}
          aria-live="polite"
          className={cn(
            "w-full",
            direction === "next" ? "animate-wrapped-enter-next" : "animate-wrapped-enter-prev"
          )}
        >
          {activeSlide === "intro" && (
            <WrappedIntroSlide data={data} onStart={goNext} />
          )}
          {activeSlide === "overview" && <WrappedOverviewSlide data={data} />}
          {activeSlide === "rhythm" && (
            <WrappedRhythmSlide data={data} onInteract={handlePauseOnInteract} />
          )}
          {activeSlide === "cashflow" && (
            <WrappedCashflowSlide data={data} onInteract={handlePauseOnInteract} />
          )}
          {activeSlide === "wealth" && <WrappedWealthSlide data={data} />}
          {activeSlide === "spending" && (
            <WrappedSpendingSlide data={data} onInteract={handlePauseOnInteract} />
          )}
          {activeSlide === "summary" && (
            <WrappedSummarySlide
              data={data}
              currentYear={targetYear}
              currentMonth={targetMonth}
              hasCurrentYear={hasTargetYear}
              isAutoEntry={isAutoEntry}
              onReplay={handleReplay}
              onExitAction={markWrappedSeen}
            />
          )}
        </section>
      </main>

      {/* Bottom Story Navigation */}
      <footer className="relative z-20 mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 pb-6 pt-2 sm:px-6 sm:pb-8">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={goPrev}
          disabled={isFirst}
          className={cn(
            "h-10 gap-1.5 rounded-md border border-hero-border bg-hero-control/8 px-3.5 text-hero-foreground hover:bg-hero-control/15 hover:text-hero-foreground disabled:pointer-events-none disabled:opacity-0"
          )}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          <span>{t("nav.previous")}</span>
        </Button>

        {!isLast && !isFirst && (
          <Button
            type="button"
            size="sm"
            onClick={goNext}
            className="h-10 gap-1.5 rounded-md bg-hero-control/15 px-4 text-hero-foreground hover:bg-hero-control/25"
          >
            <span>{t("nav.next")}</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        )}
      </footer>
    </div>
  );
}
