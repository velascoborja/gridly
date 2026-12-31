"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, LayoutList, Plus, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { calcEstimatedPortfolioValues, summarizeEvolutionMetrics, type EvolutionYearMetric } from "@/lib/evolution";
import type { HistoricalYear } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { TagStatRow } from "@/components/annual/tag-stat-row";
import { FixedStatRow } from "@/components/annual/fixed-stat-row";
import { EvolutionCharts } from "./evolution-charts";
import { EvolutionDetailTable } from "./evolution-detail-table";
import { EvolutionIncomeAllocation } from "./evolution-income-allocation";
import { HistoricalYearDialog } from "./historical-year-dialog";
import { EvolutionKpiCards } from "./evolution-kpi-cards";
import { useEvolutionDrilldown } from "./use-evolution-drilldown";

const STORAGE_KEY = "evolution_return_rate";
const STORAGE_EVENT = "gridly:evolution-return-rate";

function readStoredReturnRate() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === null) return null;

  const parsed = parseFloat(stored);
  return Number.isNaN(parsed) ? null : parsed;
}

function subscribeToStoredReturnRate(onStoreChange: () => void) {
  const handleChange = () => onStoreChange();

  window.addEventListener("storage", handleChange);
  window.addEventListener(STORAGE_EVENT, handleChange);

  return () => {
    window.removeEventListener("storage", handleChange);
    window.removeEventListener(STORAGE_EVENT, handleChange);
  };
}

function notifyStoredReturnRateChanged() {
  window.dispatchEvent(new Event(STORAGE_EVENT));
}

function formatShare(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}

interface Props {
  metrics: EvolutionYearMetric[];
  historicalYears: HistoricalYear[];
  calendarYear: number;
  tagYears: number[];
  fixedYears: number[];
}

function DrilldownLoading({ label }: { label: string }) {
  return (
    <div className="space-y-2" role="status" aria-busy="true" aria-label={label}>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          aria-hidden="true"
          className="rounded-md border border-border bg-card px-4 py-3"
        >
          <div className="mb-2.5 flex items-center gap-3">
            <Skeleton className="size-2.5 shrink-0 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-4 w-1/3 motion-reduce:animate-none" />
            <Skeleton className="ml-auto h-4 w-20 motion-reduce:animate-none" />
          </div>
          <Skeleton className="mb-1.5 h-1.5 w-full rounded-full motion-reduce:animate-none" />
          <div className="flex justify-between">
            <Skeleton className="h-3 w-24 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-16 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EvolutionDashboard({ metrics, historicalYears, calendarYear, tagYears, fixedYears }: Props) {
  const t = useTranslations("Evolution");
  const tCat = useTranslations("Annual.categories");
  const tFixed = useTranslations("Annual.fixedExpenses");
  const locale = useLocale();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingHistoricalYear, setEditingHistoricalYear] = useState<HistoricalYear | null>(null);
  const returnRate = useSyncExternalStore(
    subscribeToStoredReturnRate,
    readStoredReturnRate,
    () => null,
  );
  const [includeFuture, setIncludeFuture] = useState(false);
  const [tagsDialogOpen, setTagsDialogOpen] = useState(false);
  const [tagPageIndex, setTagPageIndex] = useState(0);
  const [fixedDialogOpen, setFixedDialogOpen] = useState(false);
  const [fixedPageIndex, setFixedPageIndex] = useState(0);

  const hasFutureYears = metrics.some((m) => m.year > calendarYear);
  const visibleMetrics = includeFuture ? metrics : metrics.filter((m) => m.year <= calendarYear);
  const visibleHistoricalYears = includeFuture
    ? historicalYears
    : historicalYears.filter((h) => h.year <= calendarYear);

  const summary = summarizeEvolutionMetrics(visibleMetrics);
  const showEmptyState = visibleMetrics.length < 2;

  const visibleTagYears = useMemo(
    () => (includeFuture ? tagYears : tagYears.filter((year) => year <= calendarYear)),
    [tagYears, includeFuture, calendarYear],
  );
  const hasTagData = visibleTagYears.length > 0;
  const tagPages = useMemo<(number | null)[]>(
    () => [null, ...visibleTagYears],
    [visibleTagYears],
  );
  const safeTagPageIndex = Math.min(tagPageIndex, tagPages.length - 1);
  const currentTagYear = tagPages[safeTagPageIndex] ?? null;
  const tagDrilldown = useEvolutionDrilldown("tags", currentTagYear, includeFuture, tagsDialogOpen);
  const currentTagStats = tagDrilldown.data?.stats ?? [];
  const currentMaxTagAmount = currentTagStats[0]?.totalAmount ?? 0;
  const currentTagTaggedCount = currentTagStats.filter((s) => s.tag !== null).length;
  const currentTagTotal = tagDrilldown.data?.totalAdditional ?? 0;

  const visibleFixedYears = useMemo(
    () => (includeFuture ? fixedYears : fixedYears.filter((year) => year <= calendarYear)),
    [fixedYears, includeFuture, calendarYear],
  );
  const hasFixedData = visibleFixedYears.length > 0;
  const fixedPages = useMemo<(number | null)[]>(
    () => [null, ...visibleFixedYears],
    [visibleFixedYears],
  );
  const safeFixedPageIndex = Math.min(fixedPageIndex, fixedPages.length - 1);
  const currentFixedYear = fixedPages[safeFixedPageIndex] ?? null;
  const fixedDrilldown = useEvolutionDrilldown("fixed", currentFixedYear, includeFuture, fixedDialogOpen);
  const currentFixedStats = fixedDrilldown.data?.stats ?? [];
  const currentMaxFixedAmount = currentFixedStats[0]?.totalAmount ?? 0;
  const currentFixedTotal = fixedDrilldown.data?.grandTotal ?? 0;

  function handleRateChange(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.value;
    if (raw === "") {
      localStorage.removeItem(STORAGE_KEY);
      notifyStoredReturnRateChanged();
    } else {
      const parsed = parseFloat(raw);
      if (!isNaN(parsed)) {
        localStorage.setItem(STORAGE_KEY, String(parsed));
        notifyStoredReturnRateChanged();
      }
    }
  }

  const estimatedValues =
    returnRate !== null && visibleMetrics.length > 0
      ? calcEstimatedPortfolioValues(visibleMetrics, returnRate)
      : null;

  const latestEstimatedPortfolio = estimatedValues?.at(-1)?.estimatedPortfolioValue ?? null;
  const hasEstimate = latestEstimatedPortfolio !== null && returnRate !== null;
  const displayedPortfolio = hasEstimate ? latestEstimatedPortfolio : summary.accumulatedInvested;
  const displayedWealth = hasEstimate
    ? summary.latestFinalBalance + latestEstimatedPortfolio
    : summary.totalWealth;
  const wealthNote =
    returnRate !== null
      ? t("totalWealthNoteWithRate", { rate: returnRate })
      : t("totalWealthNote");
  const canShowSplit =
    displayedWealth > 0 && summary.latestFinalBalance >= 0 && displayedPortfolio >= 0;
  const liquidShare = canShowSplit ? summary.latestFinalBalance / displayedWealth : null;
  const investedShare = canShowSplit ? displayedPortfolio / displayedWealth : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-light tracking-[-0.04em] text-foreground sm:text-3xl md:text-4xl">
            {t("title")}
          </h1>
          <p className="mt-1.5 hidden max-w-2xl text-sm leading-6 text-muted-foreground sm:mt-2 sm:block">
            {t("description")}
          </p>
        </div>
        <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:items-end">
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              {hasFixedData && (
                <Dialog
                  open={fixedDialogOpen}
                  onOpenChange={(open) => {
                    setFixedDialogOpen(open);
                    if (open) setFixedPageIndex(0);
                  }}
                >
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                    onClick={() => setFixedDialogOpen(true)}
                  >
                    <LayoutList className="h-4 w-4" />
                    <span className="sr-only">{t("fixedExpensesButton")}</span>
                  </Button>
                  <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                    <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                      <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                        <DialogTitle>{t("fixedExpensesTitle")}</DialogTitle>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            disabled={safeFixedPageIndex === 0}
                            onClick={() => setFixedPageIndex((i) => Math.max(0, Math.min(fixedPages.length - 1, i) - 1))}
                          >
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">{t("fixedPager.prevYear")}</span>
                          </Button>
                          <span
                            aria-live="polite"
                            className="finance-number text-sm font-medium text-foreground"
                          >
                            {currentFixedYear === null ? t("fixedPager.allYears") : currentFixedYear}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            disabled={safeFixedPageIndex >= fixedPages.length - 1}
                            onClick={() => setFixedPageIndex((i) => Math.max(0, Math.min(fixedPages.length - 1, i) + 1))}
                          >
                            <ChevronRight className="h-4 w-4" />
                            <span className="sr-only">{t("fixedPager.nextYear")}</span>
                          </Button>
                        </div>
                      </DialogHeader>
                      <div className="mx-auto max-w-2xl px-4 py-6">
                        {fixedDrilldown.loading ? (
                          <DrilldownLoading label={t("drilldown.loading")} />
                        ) : fixedDrilldown.error ? (
                          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-muted-foreground">
                            <p>{t("drilldown.loadError")}</p>
                            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={fixedDrilldown.retry}>
                              {t("drilldown.retry")}
                            </Button>
                          </div>
                        ) : currentFixedStats.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("drilldown.empty")}</p>
                        ) : (
                          <>
                            <p className="mb-4 text-xs text-muted-foreground">
                              {tFixed("grandTotalLabel")}{" "}
                              <strong className="text-foreground">{formatCurrency(currentFixedTotal, locale)}</strong>
                            </p>
                            <div className="flex flex-col gap-2">
                              {currentFixedStats.map((stat) => (
                                <FixedStatRow
                                  key={`${currentFixedYear ?? "all"}-${stat.key}`}
                                  stat={stat}
                                  maxAmount={currentMaxFixedAmount}
                                />
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
              {hasTagData && (
                <Dialog
                  open={tagsDialogOpen}
                  onOpenChange={(open) => {
                    setTagsDialogOpen(open);
                    if (open) setTagPageIndex(0);
                  }}
                >
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                    onClick={() => setTagsDialogOpen(true)}
                  >
                    <Tags className="h-4 w-4" />
                    <span className="sr-only">{t("categoriesButton")}</span>
                  </Button>
                  <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                    <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                      <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                        <DialogTitle>{t("categoriesTitle")}</DialogTitle>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            disabled={safeTagPageIndex === 0}
                            onClick={() => setTagPageIndex((i) => Math.max(0, Math.min(tagPages.length - 1, i) - 1))}
                          >
                            <ChevronLeft className="h-4 w-4" />
                            <span className="sr-only">{t("tagsPager.prevYear")}</span>
                          </Button>
                          <span
                            aria-live="polite"
                            className="finance-number text-sm font-medium text-foreground"
                          >
                            {currentTagYear === null ? t("tagsPager.allYears") : currentTagYear}
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            disabled={safeTagPageIndex >= tagPages.length - 1}
                            onClick={() => setTagPageIndex((i) => Math.max(0, Math.min(tagPages.length - 1, i) + 1))}
                          >
                            <ChevronRight className="h-4 w-4" />
                            <span className="sr-only">{t("tagsPager.nextYear")}</span>
                          </Button>
                        </div>
                      </DialogHeader>
                      <div className="mx-auto max-w-2xl px-4 py-6">
                        {tagDrilldown.loading ? (
                          <DrilldownLoading label={t("drilldown.loading")} />
                        ) : tagDrilldown.error ? (
                          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-muted-foreground">
                            <p>{t("drilldown.loadError")}</p>
                            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={tagDrilldown.retry}>
                              {t("drilldown.retry")}
                            </Button>
                          </div>
                        ) : currentTagStats.length === 0 ? (
                          <p className="text-sm text-muted-foreground">{t("drilldown.empty")}</p>
                        ) : (
                          <>
                            <p className="mb-4 text-xs text-muted-foreground">
                              {tCat("totalLabel")}{" "}
                              <strong className="text-foreground">{formatCurrency(currentTagTotal, locale)}</strong>
                              {currentTagTaggedCount > 0 && <> · {tCat("tagCount", { count: currentTagTaggedCount })}</>}
                            </p>
                            <div className="flex flex-col gap-2">
                              {currentTagStats.map((stat) => (
                                <TagStatRow
                                  key={`${currentTagYear ?? "all"}-${stat.tag?.id ?? "untagged"}`}
                                  stat={stat}
                                  maxAmount={currentMaxTagAmount}
                                />
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              )}
              <Button
                type="button"
                className="min-w-0 flex-1 gap-2 rounded-md px-3 sm:flex-none"
                onClick={() => setDialogOpen(true)}
              >
                <Plus className="size-4" />
                {t("addHistoricalYear")}
              </Button>
            </div>
            {hasFutureYears && (
              <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={includeFuture}
                  onChange={(e) => setIncludeFuture(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary accent-primary"
                />
                {t("includeFutureYears")}
              </label>
            )}
          </div>
      </header>

      <section className="rounded-lg border border-primary/20 bg-linear-to-b from-primary/[0.07] via-card to-card px-4 py-4 shadow-sm sm:px-5 sm:py-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-8">
          <div className="min-w-0">
            <p className="text-sm font-medium text-primary">
              {t("totalWealth")}
            </p>
            <p className="finance-number mt-1.5 text-3xl font-light tracking-[-0.04em] text-primary sm:mt-2 sm:text-4xl md:text-5xl">
              {formatCurrency(displayedWealth, locale)}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground sm:mt-2">{wealthNote}</p>
          </div>

          <div className="min-w-0 border-t border-primary/15 pt-3.5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-5">
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    <span className="truncate">{t("wealthBreakdown.liquid")}</span>
                  </span>
                  {liquidShare !== null && (
                    <span className="finance-number shrink-0 text-xs font-medium text-muted-foreground">
                      {formatShare(liquidShare, locale)}
                    </span>
                  )}
                </div>
                <p className="finance-number mt-1.5 text-xl font-light tracking-[-0.04em] text-foreground sm:text-2xl">
                  {formatCurrency(summary.latestFinalBalance, locale)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("wealthBreakdown.liquidNote")}
                </p>
              </div>

              <div className="min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    <span className="size-2 shrink-0 rounded-full bg-chart-2" aria-hidden="true" />
                    <span className="truncate">
                      {hasEstimate
                        ? t("wealthBreakdown.estimatedPortfolio")
                        : t("wealthBreakdown.invested")}
                    </span>
                  </span>
                  {investedShare !== null && (
                    <span className="finance-number shrink-0 text-xs font-medium text-muted-foreground">
                      {formatShare(investedShare, locale)}
                    </span>
                  )}
                </div>
                <p className="finance-number mt-1.5 text-xl font-light tracking-[-0.04em] text-foreground sm:text-2xl">
                  {formatCurrency(displayedPortfolio, locale)}
                </p>
                <p className="finance-number mt-1 text-xs text-muted-foreground">
                  {hasEstimate
                    ? t("wealthBreakdown.estimatedPortfolioInvested", {
                        amount: formatCurrency(summary.accumulatedInvested, locale),
                      })
                    : t("wealthBreakdown.investedNote")}
                </p>
              </div>
            </div>

            {liquidShare !== null && investedShare !== null && (
              <div
                aria-hidden="true"
                className="mt-3.5 flex h-1.5 w-full overflow-hidden rounded-full bg-muted/70"
              >
                <div
                  className="h-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${liquidShare * 100}%` }}
                />
                <div
                  className="h-full bg-chart-2 transition-[width] duration-200 motion-reduce:transition-none"
                  style={{ width: `${investedShare * 100}%` }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 border-t border-primary/15 pt-3">
          <label
            htmlFor="evolution-return-rate"
            className="text-xs font-medium text-muted-foreground"
          >
            {t("returnRateLabel")}
          </label>
          <div className="flex items-center gap-1.5">
            <Input
              id="evolution-return-rate"
              type="number"
              min="-100"
              max="1000"
              step="0.1"
              value={returnRate ?? ""}
              onChange={handleRateChange}
              placeholder={t("returnRatePlaceholder")}
              className="finance-number h-7 w-20 px-2 text-right text-xs"
            />
            <span className="text-xs text-muted-foreground">%</span>
          </div>
          <span className="text-xs text-muted-foreground">{t("returnRateNote")}</span>
        </div>
      </section>

      <EvolutionKpiCards summary={summary} />

      {showEmptyState ? (
        <section className="rounded-lg border border-dashed border-primary/30 bg-card px-5 py-6 shadow-sm md:px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-light tracking-[-0.04em] text-foreground">
              {t("emptyState.title")}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {t("emptyState.description")}
            </p>
            <Button
              type="button"
              className="mt-5 w-full gap-2 rounded-md sm:w-auto"
              onClick={() => setDialogOpen(true)}
            >
              <Plus className="size-4" />
              {t("addHistoricalYear")}
            </Button>
          </div>
        </section>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          <EvolutionCharts metrics={visibleMetrics} estimatedValues={estimatedValues} />
          <EvolutionIncomeAllocation metrics={visibleMetrics} />
          <EvolutionDetailTable
            metrics={visibleMetrics}
            historicalYears={visibleHistoricalYears}
            onEditHistoricalYear={(row) => {
              setEditingHistoricalYear(row);
              setDialogOpen(true);
            }}
          />
        </div>
      )}
      <HistoricalYearDialog
        open={dialogOpen}
        mode={editingHistoricalYear ? "edit" : "create"}
        historicalYear={editingHistoricalYear}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditingHistoricalYear(null);
        }}
      />
    </div>
  );
}
