"use client";

import { useState, useSyncExternalStore, type CSSProperties } from "react";
import { useLinkStatus } from "next/link";
import {
  ArrowRight,
  CalendarPlus,
  Check,
  Download,
  LoaderCircle,
  RotateCcw,
  Share2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatSavingsRate } from "@/lib/annual-savings-rate";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";
import type { YearWrappedData } from "@/lib/wrapped";
import { renderWrappedCardPng, type WrappedCardLabels } from "@/lib/wrapped-card-canvas";
import {
  buildSetupHref,
  buildYearMonthHref,
  buildYearSummaryHref,
} from "@/lib/year-routes";

interface Props {
  data: YearWrappedData;
  currentYear: number;
  currentMonth: number;
  hasCurrentYear: boolean;
  isAutoEntry: boolean;
  onReplay: () => void;
  onExitAction: () => void;
}

const delay = (ms: number) => ({ "--wrapped-delay": `${ms}ms` }) as CSSProperties;

function subscribeNoop() {
  return () => {};
}

function getCanShareFilesSnapshot() {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File([new Uint8Array([0])], "probe.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

function formatSignedCurrency(amount: number, locale: string): string {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

function CreateYearLinkLabel({ year }: { year: number }) {
  const { pending } = useLinkStatus();
  const t = useTranslations("Wrapped.summary");
  return (
    <span aria-live="polite" aria-busy={pending} className="inline-flex items-center gap-2">
      {pending ? (
        <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      ) : (
        <CalendarPlus className="size-4" aria-hidden="true" />
      )}
      <span>{pending ? t("openingSetup") : t("createNewYear", { year })}</span>
    </span>
  );
}

export function WrappedSummarySlide({
  data,
  currentYear,
  currentMonth,
  hasCurrentYear,
  isAutoEntry,
  onReplay,
  onExitAction,
}: Props) {
  const t = useTranslations("Wrapped.summary");
  const tArchetype = useTranslations("Wrapped.archetypes");
  const tCard = useTranslations("Wrapped.card");
  const locale = useLocale();
  const [exportState, setExportState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const canShareFiles = useSyncExternalStore(
    subscribeNoop,
    getCanShareFilesSnapshot,
    () => false
  );

  const buildCardLabels = (): WrappedCardLabels => ({
    brandTag: tCard("brandTag", { year: data.year }),
    archetypeTitle: tArchetype(data.archetype),
    endingBalanceLabel: tCard("endingBalance"),
    totalSavingsLabel: tCard("totalSavings"),
    savingsRateLabel: tCard("savingsRate"),
    monthlyRhythmLabel: tCard("monthlyRhythm"),
    bestMonthLabel: tCard("bestMonth"),
    streakLabel: tCard("streak"),
    streakValue: data.longestPositiveStreak
      ? tCard("streakValue", { count: data.longestPositiveStreak.length })
      : "—",
    positiveMonthsLabel: tCard("positiveMonths"),
    positiveMonthsValue: `${data.positiveMonthsCount} / ${Math.max(data.activeMonthsCount, 12)}`,
    investedLabel: tCard("invested"),
    avgSavingsLabel: tCard("avgSavings"),
    topTagLabel: tCard("topTag"),
    interestsLabel: tCard("interests"),
    incomeLabel: tCard("income"),
    footerBrand: tCard("footerBrand"),
  });

  const handleExportPng = async (mode: "download" | "share") => {
    setExportState("busy");
    try {
      const blob = await renderWrappedCardPng(data, buildCardLabels(), locale);
      const filename = `gridly-wrapped-${data.year}.png`;

      if (mode === "share" && canShareFiles) {
        const file = new File([blob], filename, { type: "image/png" });
        await navigator.share({
          files: [file],
          title: tCard("brandTag", { year: data.year }),
        });
        setExportState("done");
        return;
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportState("done");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setExportState("idle");
        return;
      }
      setExportState("error");
    }
  };

  const maxAbs = Math.max(1, ...data.monthlySeries.map((point) => Math.abs(point.savings)));
  const setupNewYearHref = buildSetupHref(
    currentYear,
    buildYearMonthHref(undefined, currentYear, currentMonth)
  );
  const currentYearMonthHref = buildYearMonthHref(undefined, currentYear, currentMonth);
  const summaryHref = buildYearSummaryHref(undefined, data.year);

  const topTagColor = data.topTags[0] ? TAG_COLORS[data.topTags[0].tag.color] : undefined;

  return (
    <div className="flex flex-col gap-5 py-1">
      {/* Swiss-editorial poster miniature matching the 1080×1350 PNG export (zero nested cards) */}
      <div
        style={delay(0)}
        className="animate-wrapped-stagger surface-wrapped-card overflow-hidden rounded-lg"
      >
        <div aria-hidden="true" className="h-1 w-full bg-primary" />

        <div className="divide-y divide-hero-border px-5 py-5 sm:px-6">
          <div className="flex items-baseline justify-between gap-3 pb-4">
            <div>
              <h2 className="text-2xl font-light tracking-[-0.035em] text-hero-foreground sm:text-3xl">
                {tArchetype(data.archetype)}
              </h2>
              <p className="mt-1 text-xs text-hero-muted-foreground">
                {tCard("brandTag", { year: data.year })}
              </p>
            </div>
            <span className="text-3xl font-light tracking-[-0.04em] text-hero-foreground finance-number sm:text-4xl">
              {data.year}
            </span>
          </div>

          <div className="grid grid-cols-2 divide-x divide-hero-border py-4">
            <div className="pr-4">
              <p className="text-xs text-hero-muted-foreground">{tCard("endingBalance")}</p>
              <p className="mt-1 text-2xl font-light tracking-[-0.035em] text-hero-foreground finance-number sm:text-3xl">
                {formatCurrency(data.endingBalance, locale)}
              </p>
            </div>
            <div className="pl-4">
              <p className="text-xs text-hero-muted-foreground">{tCard("totalSavings")}</p>
              <p
                className={cn(
                  "mt-1 text-2xl font-light tracking-[-0.035em] finance-number sm:text-3xl",
                  data.totalSavings > 0
                    ? "text-hero-positive"
                    : data.totalSavings < 0
                      ? "text-hero-negative"
                      : "text-hero-foreground"
                )}
              >
                {formatSignedCurrency(data.totalSavings, locale)}
              </p>
            </div>
          </div>

          {/* Unboxed 12-month sparkline bars on a crisp hairline baseline */}
          <div className="py-4">
            <div
              aria-hidden="true"
              className="grid h-12 grid-cols-12 items-end gap-1 border-b border-hero-border pb-1"
            >
              {data.monthlySeries.map((point) => {
                const pct =
                  point.savings === 0
                    ? 10
                    : Math.max(18, Math.round((Math.abs(point.savings) / maxAbs) * 100));
                const isBest = data.bestSavingsMonth?.month === point.month && point.savings > 0;
                return (
                  <div
                    key={point.month}
                    style={{ height: `${pct}%` }}
                    className={cn(
                      "w-full rounded-t-xs",
                      isBest
                        ? "bg-primary"
                        : point.savings > 0
                          ? "bg-hero-positive/85"
                          : point.savings < 0
                            ? "bg-hero-negative/85"
                            : "bg-wrapped-track"
                    )}
                  />
                );
              })}
            </div>
          </div>

          {/* Hairline 2×2 data matrix (zero inner cards) */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 pt-4 text-xs">
            <div>
              <p className="text-hero-muted-foreground">{tCard("savingsRate")}</p>
              <p className="mt-0.5 text-sm font-medium text-hero-foreground finance-number">
                {data.savingsRate !== null ? formatSavingsRate(data.savingsRate, locale) : "—"}
              </p>
            </div>

            <div>
              <p className="text-hero-muted-foreground">{tCard("bestMonth")}</p>
              <p className="mt-0.5 truncate text-sm font-medium capitalize text-hero-positive finance-number">
                {data.bestSavingsMonth
                  ? `${formatMonthName(data.bestSavingsMonth.month, locale, "short")} ${formatSignedCurrency(data.bestSavingsMonth.savings, locale)}`
                  : "—"}
              </p>
            </div>

            <div>
              <p className="text-hero-muted-foreground">
                {data.totalInvestment > 0 ? tCard("invested") : tCard("positiveMonths")}
              </p>
              <p className="mt-0.5 text-sm font-medium text-hero-foreground finance-number">
                {data.totalInvestment > 0
                  ? formatCurrency(data.totalInvestment, locale)
                  : `${data.positiveMonthsCount} / ${Math.max(data.activeMonthsCount, 12)}`}
              </p>
            </div>

            <div>
              <p className="text-hero-muted-foreground">
                {data.topTags[0] ? tCard("topTag") : tCard("interests")}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm font-medium text-hero-foreground finance-number">
                {data.topTags[0] ? (
                  <>
                    <span
                      className="size-2 shrink-0 rounded-full"
                      style={topTagColor ? { backgroundColor: topTagColor.text } : undefined}
                    />
                    <span className="truncate">{data.topTags[0].tag.name}</span>
                  </>
                ) : (
                  formatCurrency(data.totalInterests, locale)
                )}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Share / PNG Download Row */}
      <div style={delay(100)} className="animate-wrapped-stagger flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={exportState === "busy"}
          onClick={() => void handleExportPng("download")}
          className="h-10 flex-1 gap-2 rounded-md border-hero-border bg-wrapped-surface text-hero-foreground hover:bg-wrapped-surface-hover hover:text-hero-foreground"
        >
          {exportState === "busy" ? (
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : exportState === "done" ? (
            <Check className="size-4 text-hero-positive" aria-hidden="true" />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
          <span>
            {exportState === "busy"
              ? t("downloading")
              : exportState === "done"
                ? t("downloaded")
                : t("downloadPng")}
          </span>
        </Button>

        {canShareFiles && (
          <Button
            type="button"
            variant="outline"
            disabled={exportState === "busy"}
            onClick={() => void handleExportPng("share")}
            className="h-10 gap-2 rounded-md border-hero-border bg-wrapped-surface px-4 text-hero-foreground hover:bg-wrapped-surface-hover hover:text-hero-foreground"
          >
            <Share2 className="size-4" aria-hidden="true" />
            <span>{t("sharePng")}</span>
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onReplay}
          aria-label={t("replay")}
          title={t("replay")}
          className="h-10 w-10 rounded-md border border-hero-border bg-transparent text-hero-muted-foreground hover:bg-wrapped-surface hover:text-hero-foreground"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {exportState === "error" && (
        <p role="alert" className="text-xs text-hero-negative">
          {t("downloadError")}
        </p>
      )}

      {/* Next Year / Primary Action Panel */}
      <div
        style={delay(170)}
        className="animate-wrapped-stagger flex flex-col gap-2.5 border-t border-hero-border pt-4"
      >
        {!hasCurrentYear ? (
          <>
            <p className="text-xs leading-5 text-hero-muted-foreground">
              {t("missingNewYearPrompt", { currentYear, previousYear: data.year })}
            </p>
            <Link
              href={setupNewYearHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 w-full justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
              )}
            >
              <CreateYearLinkLabel year={currentYear} />
            </Link>
            <Link
              href={summaryHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "h-9 w-full justify-center text-hero-muted-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
              )}
            >
              {t("goToYearSummary", { year: data.year })}
            </Link>
          </>
        ) : isAutoEntry ? (
          <>
            <Link
              href={currentYearMonthHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 w-full justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
              )}
            >
              <span>{t("enterNewYear", { year: currentYear })}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href={summaryHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "h-9 w-full justify-center text-hero-muted-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
              )}
            >
              {t("goToYearSummary", { year: data.year })}
            </Link>
          </>
        ) : (
          <>
            <Link
              href={summaryHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 w-full justify-center gap-2 rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90"
              )}
            >
              <span>{t("backToSummary", { year: data.year })}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href={currentYearMonthHref}
              onClick={onExitAction}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "h-9 w-full justify-center text-hero-muted-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
              )}
            >
              {t("enterNewYear", { year: currentYear })}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
