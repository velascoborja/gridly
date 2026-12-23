import { useLocale, useTranslations } from "next-intl";
import { ArrowDownRight, ArrowUpRight, ArrowLeftRight, Download, LayoutList, Minus, Percent, PiggyBank, Play, Settings, Sparkles, Tags, type LucideIcon } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { Link, usePathname } from "@/i18n/routing";
import { buildYearMovementsHref, buildYearWrappedHref, getYearRoutePrefix } from "@/lib/year-routes";
import { isYearEligibleForWrapped } from "@/lib/wrapped";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatCurrency, cn } from "@/lib/utils";
import { calculateSavingsRate, formatSavingsRate } from "@/lib/annual-savings-rate";
import { calculateInvestmentRate } from "@/lib/annual-investment-rate";
import { additionalMonthlyInvestment, totalMonthlyInvestment } from "@/lib/calculations";
import { CategoriesView } from "./categories-view";
import { FixedExpensesView } from "./fixed-expenses-view";
import { YearConfigForm } from "./year-config-form";
import type { MonthData, YearConfig, YearData, YearRecurringExpense } from "@/lib/types";
import type { AnnualKpiComparisonData } from "@/lib/annual-comparisons";
import { ExpectedEntriesDialog, type ExpectedEntry } from "./expected-entries-dialog";

interface Props {
  months: MonthData[];
  startingBalance: number;
  config: YearConfig;
  description: string;
  savingConfig: boolean;
  startingBalanceEditable: boolean;
  yearData: YearData;
  annualComparison?: AnnualKpiComparisonData;
  readOnly?: boolean;
  onMovementsSelect?: () => void;
  onConfigChange: Dispatch<SetStateAction<YearConfig>>;
  onConfigApplied: (config: YearConfig, applyFromMonth: number) => void;
  recurringExpenses: YearRecurringExpense[];
  onRecurringExpensesApplied: (yearData: YearData) => void;
  onExport: () => void;
  onPendingSave: (savePromise: Promise<void>) => void;
  expectedEntries: ExpectedEntry[];
  expectedIncome: number;
  expectedExpenses: number;
  onAddExpectedEntry: (entry: Omit<ExpectedEntry, "id">) => void;
  onDeleteExpectedEntry: (id: string) => void;
}

interface MetricTone {
  valueClassName: string;
  badgeClassName: string;
  label: string;
  Icon: LucideIcon;
}

interface ToneLabels {
  positive: string;
  negative: string;
  neutral: string;
}

interface KpiMetric {
  label: string;
  value: number;
  note: string;
  comparison?: string;
  comparisonLines?: Array<{ text: string; emphasizedText: string; colorClassName: string }>;
  detailLines?: string[];
  tone: MetricTone;
  isEstimate?: boolean;
  savingsRate?: number | null;
  investmentRate?: number | null;
  combinedRate?: number | null;
  expectedAnnotations?: Array<{ text: string; colorClass: string }>;
}

function getMetricTone(value: number, labels: ToneLabels): MetricTone {
  if (value > 0) {
    return {
      valueClassName: "text-financial-positive",
      badgeClassName: "border-financial-positive/25 bg-financial-positive/10 text-financial-positive",
      label: labels.positive,
      Icon: ArrowUpRight,
    };
  }

  if (value < 0) {
    return {
      valueClassName: "text-financial-negative",
      badgeClassName: "border-financial-negative/25 bg-financial-negative/10 text-financial-negative",
      label: labels.negative,
      Icon: ArrowDownRight,
    };
  }

  return {
    valueClassName: "text-foreground",
    badgeClassName: "border-border/70 bg-muted/60 text-muted-foreground",
    label: labels.neutral,
    Icon: Minus,
  };
}

function getComparisonColorClassName(value: number) {
  if (value > 0) return "text-financial-positive";
  if (value < 0) return "text-financial-negative";
  return "text-muted-foreground/80";
}

function formatSignedCurrency(amount: number, locale: string) {
  const formatted = formatCurrency(amount, locale);
  return amount > 0 ? `+${formatted}` : formatted;
}

function formatSignedPercent(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  }).format(value);
}

function renderComparisonLine(line: NonNullable<KpiMetric["comparisonLines"]>[number]) {
  const emphasizedIndex = line.text.indexOf(line.emphasizedText);

  if (emphasizedIndex === -1) return line.text;

  const before = line.text.slice(0, emphasizedIndex);
  const after = line.text.slice(emphasizedIndex + line.emphasizedText.length);

  return (
    <>
      {before}
      <span className={line.colorClassName}>{line.emphasizedText}</span>
      {after}
    </>
  );
}

export function KpiCards({
  months,
  startingBalance,
  config,
  description,
  savingConfig,
  startingBalanceEditable,
  yearData,
  annualComparison,
  readOnly = false,
  onMovementsSelect,
  onConfigChange,
  onConfigApplied,
  recurringExpenses,
  onRecurringExpensesApplied,
  onExport,
  onPendingSave,
  expectedEntries,
  expectedIncome,
  expectedExpenses,
  onAddExpectedEntry,
  onDeleteExpectedEntry,
}: Props) {
  const pathname = usePathname();
  const routePrefix = getYearRoutePrefix(pathname, config.year);
  const movementsHref = buildYearMovementsHref(routePrefix, config.year);
  const wrappedHref = buildYearWrappedHref(routePrefix, config.year);
  const now = new Date();
  const showWrappedLink =
    !readOnly && isYearEligibleForWrapped(config.year, now.getFullYear(), now.getMonth() + 1);
  const tAnnual = useTranslations("Annual");
  const t = useTranslations("Annual.kpis");
  const locale = useLocale();
  const populated = months.filter((m) => m.totalIncome !== 0 || m.totalExpenses !== 0 || m.savings !== 0);
  const totalSavings = populated.reduce((s, m) => s + m.savings, 0);
  const totalInvestment = months.reduce((sum, month) => sum + totalMonthlyInvestment(month), 0);
  const programmedInvestment = months.reduce((sum, month) => sum + month.investment, 0);
  const additionalInvestment = months.reduce((sum, month) => sum + additionalMonthlyInvestment(month), 0);
  const investmentMonths = months.filter((month) => totalMonthlyInvestment(month) > 0).length;
  const totalInterests = months.reduce((sum, m) => sum + m.interests, 0);
  const interestMonths = months.filter((m) => m.interests > 0).length;
  const avgSavings = populated.length > 0 ? totalSavings / populated.length : 0;
  const maxSavings = populated.length > 0 ? Math.max(...populated.map((m) => m.savings)) : 0;
  const endingBalance = months.length > 0 ? months[months.length - 1].endingBalance : startingBalance;
  const balanceDelta = endingBalance - startingBalance;
  const toneLabels = {
    positive: t("positiveTrend"),
    negative: t("negativeTrend"),
    neutral: t("neutralTrend"),
  };
  const investmentTone = {
    valueClassName: "text-primary",
    badgeClassName: "border-primary/20 bg-primary/10 text-primary",
    label: t("investmentBadge", { count: investmentMonths }),
    Icon: PiggyBank,
  };
  const interestTone = {
    valueClassName: "text-primary",
    badgeClassName: "border-primary/20 bg-primary/10 text-primary",
    label: t("neutralTrend"),
    Icon: Percent,
  };

  const hasExpected = expectedEntries.length > 0;
  const expectedNet = expectedIncome - expectedExpenses;
  const adjustedEndingBalance = endingBalance + expectedNet;
  const adjustedTotalSavings = totalSavings + expectedNet;
  const displayedEndingBalance = hasExpected ? adjustedEndingBalance : endingBalance;
  const displayedTotalSavings = hasExpected ? adjustedTotalSavings : totalSavings;
  const displayedCombinedSavingsAndInvestment = displayedTotalSavings + totalInvestment;
  const totalIncome = months.reduce((sum, month) => sum + month.totalIncome, 0);
  const adjustedTotalIncome = totalIncome + (hasExpected ? expectedIncome : 0);
  const savingsRate = calculateSavingsRate(displayedTotalSavings, adjustedTotalIncome);
  const investmentRate = calculateInvestmentRate(totalInvestment, adjustedTotalIncome);
  const combinedRate = calculateSavingsRate(displayedCombinedSavingsAndInvestment, adjustedTotalIncome);
  const investmentDetailLines =
    additionalInvestment !== 0
      ? [
          t("programmedInvestmentDetail", { amount: formatCurrency(programmedInvestment, locale) }),
          t("additionalInvestmentDetail", { amount: formatCurrency(additionalInvestment, locale) }),
        ]
      : [];
  const savingsVsPreviousYearDifference = annualComparison?.previousYear
    ? displayedTotalSavings - annualComparison.previousYear.savedAmount
    : null;
  const savingsVsAverageDifference =
    annualComparison?.averageSavings !== null && annualComparison?.averageSavings !== undefined
      ? displayedTotalSavings - annualComparison.averageSavings
      : null;
  const balanceVsPreviousYearDifference = annualComparison?.previousYear
    ? displayedEndingBalance - annualComparison.previousYear.finalBalance
    : null;

  const expectedAnnotationLines: Array<{ text: string; colorClass: string }> = [
    ...(expectedIncome > 0
      ? [{ text: t("expectedIncomeAnnotation", { amount: formatCurrency(expectedIncome, locale) }), colorClass: "text-financial-positive" }]
      : []),
    ...(expectedExpenses > 0
      ? [{ text: t("expectedExpensesAnnotation", { amount: formatCurrency(expectedExpenses, locale) }), colorClass: "text-financial-negative" }]
      : []),
  ];
  const savingsComparisonLines: KpiMetric["comparisonLines"] = [
    ...(annualComparison?.previousYear
      ? [
          {
            text: t("savingsVsPreviousYear", {
              year: annualComparison.previousYear.year,
              amount: formatSignedCurrency(savingsVsPreviousYearDifference ?? 0, locale),
            }),
            emphasizedText: formatSignedCurrency(savingsVsPreviousYearDifference ?? 0, locale),
            colorClassName: getComparisonColorClassName(savingsVsPreviousYearDifference ?? 0),
          },
        ]
      : []),
    ...(annualComparison?.averageSavings !== null && annualComparison?.averageSavings !== undefined
      ? [
          {
            text: t("savingsVsAverage", {
              amount: formatSignedCurrency(savingsVsAverageDifference ?? 0, locale),
            }),
            emphasizedText: formatSignedCurrency(savingsVsAverageDifference ?? 0, locale),
            colorClassName: getComparisonColorClassName(savingsVsAverageDifference ?? 0),
          },
        ]
      : []),
  ];
  const balanceComparisonLines: KpiMetric["comparisonLines"] =
    annualComparison?.previousYear && annualComparison.previousYear.finalBalance !== 0
      ? [
          {
            text: t("balanceVsPreviousYear", {
              year: annualComparison.previousYear.year,
              percent: formatSignedPercent(
                (balanceVsPreviousYearDifference ?? 0) / Math.abs(annualComparison.previousYear.finalBalance),
                locale
              ),
            }),
            emphasizedText: formatSignedPercent(
              (balanceVsPreviousYearDifference ?? 0) / Math.abs(annualComparison.previousYear.finalBalance),
              locale
            ),
            colorClassName: getComparisonColorClassName(balanceVsPreviousYearDifference ?? 0),
          },
        ]
      : [];

  const primaryMetrics: KpiMetric[] = [
    {
      label: t("estimatedBalance"),
      value: displayedEndingBalance,
      note: hasExpected ? t("estimatedBalanceNoteWithExpected") : t("estimatedBalanceNote"),
      comparison: hasExpected
        ? t("baseValueComparison", { amount: formatCurrency(endingBalance, locale) })
        : t("startingBalanceKpi", { amount: formatCurrency(startingBalance, locale) }),
      comparisonLines: balanceComparisonLines,
      tone: getMetricTone(hasExpected ? displayedEndingBalance - startingBalance : balanceDelta, toneLabels),
      isEstimate: hasExpected,
      expectedAnnotations: hasExpected ? expectedAnnotationLines : [],
    },
    {
      label: t("totalSavings"),
      value: displayedTotalSavings,
      note: hasExpected ? t("totalSavingsNoteWithExpected") : t("totalSavingsNote"),
      comparison: hasExpected
        ? t("baseValueComparison", { amount: formatCurrency(totalSavings, locale) })
        : undefined,
      comparisonLines: savingsComparisonLines,
      savingsRate,
      tone: getMetricTone(displayedTotalSavings, toneLabels),
      isEstimate: hasExpected,
      expectedAnnotations: hasExpected ? expectedAnnotationLines : [],
    },
    {
      label: t("totalInvestment"),
      value: totalInvestment,
      note: t("totalInvestmentNote"),
      comparison: t("investmentMonths", { count: investmentMonths }),
      detailLines: investmentDetailLines,
      investmentRate,
      tone: investmentTone,
      isEstimate: hasExpected,
    },
  ];

  const supportingMetrics: KpiMetric[] = [
    {
      label: t("combinedSavingsAndInvestment"),
      value: displayedCombinedSavingsAndInvestment,
      note: hasExpected
        ? t("combinedSavingsAndInvestmentNoteWithExpected")
        : t("combinedSavingsAndInvestmentNote"),
      combinedRate,
      tone: getMetricTone(displayedCombinedSavingsAndInvestment, toneLabels),
      isEstimate: hasExpected,
    },
    {
      label: t("avgSavings"),
      value: avgSavings,
      note: t("avgSavingsNote"),
      comparison: t("bestMonthKpi", { amount: formatCurrency(maxSavings, locale) }),
      tone: getMetricTone(avgSavings, toneLabels),
    },
    {
      label: t("interestEarned"),
      value: totalInterests,
      note: t("interestEarnedNote"),
      comparison: t("interestMonths", { count: interestMonths }),
      tone: interestTone,
    },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.8fr)_minmax(18rem,0.85fr)]">
      <Card className="surface-depth-floating border-primary/20 bg-linear-to-b from-primary/[0.08] via-card/98 to-card/95">
        <CardContent className="px-5 py-5 md:px-6">
          <div className="mb-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <div className="min-w-0">
              <h1 className="text-3xl font-light tracking-[-0.04em] text-foreground md:text-4xl">
                {tAnnual("yearLabel", { year: config.year })}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:flex-col lg:items-end">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:justify-end">
                {showWrappedLink ? (
                  <Link
                    href={wrappedHref}
                    className={cn(
                      buttonVariants({ variant: "link", className: "h-9 border-0 bg-transparent px-0 text-primary shadow-none" }),
                      "inline-flex"
                    )}
                  >
                    <Play className="size-4" aria-hidden="true" />
                    {tAnnual("wrappedButton", { year: config.year })}
                  </Link>
                ) : null}
                <Link
                  href={movementsHref}
                  onNavigate={(event) => {
                    if (!onMovementsSelect) return;
                    event.preventDefault();
                    onMovementsSelect();
                  }}
                  className={cn(buttonVariants({ variant: "link", className: "h-9 border-0 bg-transparent px-0 text-primary shadow-none" }), "hidden sm:inline-flex")}
                >
                  <LayoutList className="size-4" aria-hidden="true" />
                  {tAnnual("movementsButton")}
                </Link>
              </div>
              <div className={cn("flex w-full min-w-0 flex-nowrap items-center gap-1 min-[480px]:gap-2 sm:w-auto", readOnly && "sm:hidden")}>
                <Link
                  href={movementsHref}
                  onNavigate={(event) => {
                    if (!onMovementsSelect) return;
                    event.preventDefault();
                    onMovementsSelect();
                  }}
                  aria-label={tAnnual("movementsButton")}
                  title={tAnnual("movementsButton")}
                  className={cn(buttonVariants({ variant: "outline", size: "icon" }), "h-9 w-9 rounded-md border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary sm:hidden")}
                >
                  <ArrowLeftRight className="size-4" aria-hidden="true" />
                </Link>
                {!readOnly ? (
                  <>
                    <Dialog>
                      <DialogTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                          >
                            <Sparkles className="h-4 w-4" />
                            <span className="sr-only">{tAnnual("expectedEntriesButton")}</span>
                          </Button>
                        }
                      />
                      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                          <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                            <DialogTitle>{tAnnual("expectedEntriesTitle")}</DialogTitle>
                          </DialogHeader>
                          <ExpectedEntriesDialog
                            entries={expectedEntries}
                            onAdd={onAddExpectedEntry}
                            onDelete={onDeleteExpectedEntry}
                          />
                        </div>
                      </DialogContent>
                    </Dialog>

                    <Dialog>
                      <DialogTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                          >
                            <LayoutList className="h-4 w-4" />
                            <span className="sr-only">{tAnnual("fixedExpensesButton")}</span>
                          </Button>
                        }
                      />
                      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                          <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                            <DialogTitle>{tAnnual("fixedExpensesTitle")}</DialogTitle>
                          </DialogHeader>
                          <FixedExpensesView yearData={yearData} />
                        </div>
                      </DialogContent>
                    </Dialog>

                    <Dialog>
                      <DialogTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                          >
                            <Tags className="h-4 w-4" />
                            <span className="sr-only">{tAnnual("categoriesButton")}</span>
                          </Button>
                        }
                      />
                      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-2xl">
                        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                          <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                            <DialogTitle>{tAnnual("categoriesTitle")}</DialogTitle>
                          </DialogHeader>
                          <CategoriesView yearData={yearData} />
                        </div>
                      </DialogContent>
                    </Dialog>

                    <Dialog>
                      <DialogTrigger
                        render={
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 border-border/70 bg-background/80 text-muted-foreground shadow-sm hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                          >
                            <Settings className="h-4 w-4" />
                            <span className="sr-only">{tAnnual("configButton")}</span>
                          </Button>
                        }
                      />
                      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-3xl lg:max-w-4xl">
                        <div className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                          <DialogHeader className="sticky top-0 z-10 border-b border-border/50 bg-card/70 px-5 pt-5 pr-14 pb-4 shadow-sm backdrop-blur-xl supports-[backdrop-filter]:bg-card/55 md:px-6 md:pt-6 md:pr-16 md:pb-5">
                            <DialogTitle>{tAnnual("configTitle")}</DialogTitle>
                            <DialogDescription>
                              {tAnnual("configDescription")}
                            </DialogDescription>
                          </DialogHeader>
                          <YearConfigForm
                            config={config}
                            startingBalanceEditable={startingBalanceEditable}
                            onConfigChange={onConfigChange}
                            onConfigApplied={onConfigApplied}
                            recurringExpenses={recurringExpenses}
                            onRecurringExpensesApplied={onRecurringExpensesApplied}
                            onPendingSave={onPendingSave}
                          />
                        </div>
                      </DialogContent>
                    </Dialog>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onExport}
                      disabled={savingConfig}
                      aria-label={savingConfig ? tAnnual("saving") : tAnnual("exportExcel")}
                      title={savingConfig ? tAnnual("saving") : tAnnual("exportExcel")}
                      className="h-9 min-w-9 gap-2 border-primary/20 bg-primary/[0.06] text-primary shadow-sm hover:border-primary/35 hover:bg-primary/[0.1] hover:text-primary max-sm:flex-1 max-sm:shrink sm:h-7"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span className="hidden min-[480px]:inline">
                        {savingConfig ? tAnnual("saving") : tAnnual("exportExcel")}
                      </span>
                    </Button>
                  </>
                ) : null}
              </div>
              {!readOnly && savingConfig ? (
                <p className="max-w-sm text-xs leading-5 text-muted-foreground sm:max-w-md lg:text-right">
                  {tAnnual("savingDescription")}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {primaryMetrics.map((metric) => {
              const { Icon } = metric.tone;
              const showValueEstimateMarker = metric.isEstimate && metric.investmentRate === undefined;

              return (
                <section key={metric.label} className="min-w-0 border-t border-border/70 pt-4">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium text-muted-foreground">{metric.label}</p>
                    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs ${metric.tone.badgeClassName}`}>
                      <Icon className="h-3.5 w-3.5" />
                      {metric.tone.label}
                    </span>
                  </div>
                  <p className={`mt-3 text-3xl font-light leading-none tracking-[-0.04em] finance-number sm:text-4xl md:text-3xl ${metric.tone.valueClassName}`}>
                    {formatCurrency(metric.value, locale)}
                    {showValueEstimateMarker ? <sup className="ml-0.5 align-top text-base font-medium">*</sup> : null}
                  </p>
                  <div className="mt-4 space-y-1 text-sm leading-5 text-muted-foreground">
                    <p className={showValueEstimateMarker ? "text-warning" : undefined}>{metric.note}</p>
                    {metric.savingsRate !== undefined ? (
                      <p className="text-xs text-muted-foreground/80">
                        {t(metric.isEstimate ? "estimatedSavingsRate" : "savingsRate")}{" "}
                        <span className={`finance-number ${getComparisonColorClassName(metric.savingsRate ?? 0)}`}>
                          {metric.savingsRate === null
                            ? t("savingsRateUnavailable")
                            : formatSavingsRate(metric.savingsRate, locale)}
                        </span>
                      </p>
                    ) : null}
                    {metric.investmentRate !== undefined ? (
                      <p className="text-xs text-muted-foreground/80">
                        {t(metric.isEstimate ? "estimatedInvestmentRate" : "investmentRate")}{" "}
                        <span className={`finance-number ${getComparisonColorClassName(metric.investmentRate ?? 0)}`}>
                          {metric.investmentRate === null
                            ? t("investmentRateUnavailable")
                            : formatSavingsRate(metric.investmentRate, locale)}
                        </span>
                      </p>
                    ) : null}
                    {metric.comparison ? (
                      <p className="finance-number text-xs text-muted-foreground/80">{metric.comparison}</p>
                    ) : null}
                    {metric.detailLines && metric.detailLines.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-border/40 pt-2">
                        {metric.detailLines.map((line) => (
                          <p key={line} className="finance-number text-xs text-muted-foreground/80">
                            {line}
                          </p>
                        ))}
                      </div>
                    ) : null}
                    {metric.comparisonLines && metric.comparisonLines.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-border/40 pt-2">
                        {metric.comparisonLines.map((line) => (
                          <p key={line.text} className="finance-number text-xs text-muted-foreground/80">
                            {renderComparisonLine(line)}
                          </p>
                        ))}
                      </div>
                    ) : null}
                    {metric.expectedAnnotations && metric.expectedAnnotations.length > 0 ? (
                      <div className="mt-2 space-y-0.5 border-t border-border/40 pt-2">
                        {metric.expectedAnnotations.map((annotation) => (
                          <p key={annotation.text} className={`finance-number text-xs ${annotation.colorClass}`}>
                            {annotation.text}
                          </p>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/70 bg-card/92 shadow-sm">
        <CardContent className="flex flex-col justify-center px-5 py-6 h-full">
          <div className="space-y-6">
            {supportingMetrics.map((metric, index) => {
              const { Icon } = metric.tone;

              return (
                <div 
                  key={metric.label} 
                  className={`flex items-start justify-between gap-4 ${
                    index !== 0 ? "border-t border-border/40 pt-6" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5">
                      <div className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${metric.tone.badgeClassName}`}>
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <p className="text-base font-medium text-muted-foreground">
                        {metric.label}
                      </p>
                    </div>
                    <p className={`mt-2 text-sm leading-5 ${metric.isEstimate ? "text-warning" : "text-muted-foreground/70"}`}>
                      {metric.note}
                    </p>
                  </div>
                  
                  <div className="shrink-0 pl-4 text-right">
                    <p className={`text-2xl font-light tracking-[-0.04em] finance-number sm:text-3xl xl:text-2xl ${metric.tone.valueClassName}`}>
                      {formatCurrency(metric.value, locale)}
                      {metric.isEstimate ? <sup className="ml-0.5 align-top text-sm font-medium">*</sup> : null}
                    </p>
                    {metric.combinedRate !== undefined ? (
                      <p className="mt-1.5 text-xs text-muted-foreground/80">
                        {t(metric.isEstimate ? "estimatedCombinedRate" : "combinedRate")}{" "}
                        <span className={`finance-number ${getComparisonColorClassName(metric.combinedRate ?? 0)}`}>
                          {metric.combinedRate === null
                            ? t("savingsRateUnavailable")
                            : formatSavingsRate(metric.combinedRate, locale)}
                        </span>
                      </p>
                    ) : null}
                    {metric.comparison ? (
                      <p className="finance-number mt-1.5 text-xs text-muted-foreground/60">
                        {metric.comparison}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
