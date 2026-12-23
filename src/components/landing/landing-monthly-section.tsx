import { Calculator, CheckCircle2, FolderKanban, Lock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { LandingReconciliationPreview, LandingYearPreview } from "@/lib/landing-preview-data";
import { formatCurrencyCents, formatSignedCurrencyCents } from "@/lib/month-reconciliation";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency } from "@/lib/utils";

interface LandingMonthlySectionProps {
  yearPreview: LandingYearPreview;
  reconciliation: LandingReconciliationPreview;
}

export function LandingMonthlySection({ yearPreview, reconciliation }: LandingMonthlySectionProps) {
  const t = useTranslations("Landing.monthly");
  const locale = useLocale();
  const april = yearPreview.currentMonth;
  const recurringTotal = april.recurringExpenses.reduce((sum, item) => sum + item.amount, 0);
  const netPersonal = april.personalExpense - april.personalRemaining;

  const fixedRows = [
    { label: t("payslip"), amount: april.payslip, positive: true },
    { label: t("interests"), amount: april.interests, positive: true },
    { label: t("home"), amount: -april.homeExpense, positive: false },
    { label: t("personal"), amount: -netPersonal, positive: false },
    { label: t("investment"), amount: -april.investment, positive: false },
    { label: t("recurring"), amount: -recurringTotal, positive: false },
  ];

  const travelTag = TAG_COLORS.blue;
  const carTag = TAG_COLORS.amber;

  const reconciliationRows = [
    {
      label: t("accountsLabel"),
      value: formatCurrencyCents(reconciliation.result.accountsTotal, locale),
      status: null as string | null,
      tone: "neutral" as const,
    },
    {
      label: t("cardsLabel"),
      value: formatCurrencyCents(-reconciliation.result.cardsTotal, locale),
      status: null as string | null,
      tone: "negative" as const,
    },
    {
      label: t("pendingHomeLabel"),
      value: formatCurrencyCents(-reconciliation.pendingHomeExpense, locale),
      status: t("statusPending"),
      tone: "negative" as const,
    },
    {
      label: t("pendingInterestLabel"),
      value: formatSignedCurrencyCents(reconciliation.pendingInterests, locale),
      status: t("statusPending"),
      tone: "positive" as const,
    },
  ];

  return (
    <section id="monthly" className="scroll-mt-24 space-y-8">
      <div className="max-w-2xl space-y-3">
        <h2 className="text-3xl font-light tracking-[-0.04em] text-foreground sm:text-4xl">
          {t("title")}
        </h2>
        <p className="text-base font-light leading-7 text-muted-foreground">
          {t("description")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:items-start">
        {/* Left surface: Complete monthly sheet without card soup */}
        <Card className="min-w-0 gap-0 border-border/80 bg-card py-0 shadow-sm">
          <CardHeader className="border-b border-border/70 py-4">
            <CardTitle>{t("sheetTitle")}</CardTitle>
            <CardDescription>{t("sheetSubtitle")}</CardDescription>
          </CardHeader>

          <CardContent className="divide-y divide-border/70 px-5 py-0">
            <div className="py-4">
              <p className="mb-2.5 text-xs font-medium text-muted-foreground">{t("fixedHeading")}</p>
              <div className="divide-y divide-border/50">
                {fixedRows.map((row) => (
                  <div key={row.label} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="text-foreground/90">{row.label}</span>
                    <span
                      className={cn(
                        "shrink-0 finance-number",
                        row.positive ? "finance-number-positive" : "text-foreground"
                      )}
                    >
                      {row.positive ? `+${formatCurrency(row.amount, locale)}` : formatCurrency(row.amount, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="py-4">
              <p className="mb-2.5 text-xs font-medium text-muted-foreground">{t("variableHeading")}</p>
              <div className="divide-y divide-border/50">
                <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <FolderKanban className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span className="font-medium text-foreground">{t("groupName")}</span>
                      <span
                        className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
                        style={{
                          backgroundColor: travelTag.bg,
                          borderColor: travelTag.border,
                          color: travelTag.text,
                        }}
                      >
                        {t("groupTag")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{t("groupMeta")}</p>
                  </div>
                  <span className="shrink-0 finance-number text-foreground">
                    {formatCurrencyCents(-227.5, locale)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-foreground">{t("expressionLabel")}</span>
                      <span
                        className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
                        style={{
                          backgroundColor: carTag.bg,
                          borderColor: carTag.border,
                          color: carTag.text,
                        }}
                      >
                        {t("expressionTag")}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Lock className="size-3" aria-hidden="true" />
                        {t("completedBadge")}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">{t("expressionHint")}</p>
                  </div>
                  <span className="shrink-0 finance-number text-foreground">
                    {formatCurrency(-125, locale)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="text-foreground">{t("incomeLabel")}</span>
                  <span className="shrink-0 finance-number finance-number-positive">
                    +{formatCurrency(210, locale)}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>

          <div className="border-t border-border/70 bg-muted/35 px-5 py-3.5 text-xs leading-5 text-muted-foreground">
            {t("sheetFooter")}
          </div>
        </Card>

        {/* Right surface: Authentic Month Reconciliation preview */}
        <Card className="gap-0 border-border/80 bg-card py-0 shadow-sm">
          <CardHeader className="border-b border-border/70 py-4">
            <div className="flex items-center gap-2">
              <Calculator className="size-4 text-primary" aria-hidden="true" />
              <CardTitle>{t("reconcileTitle")}</CardTitle>
            </div>
            <CardDescription>{t("reconcileSubtitle")}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 px-5 py-4">
            <div className="divide-y divide-border/50">
              {reconciliationRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-foreground/90">{row.label}</span>
                    {row.status ? (
                      <span className="rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs text-muted-foreground">
                        {row.status}
                      </span>
                    ) : null}
                  </div>
                  <span
                    className={cn(
                      "shrink-0 finance-number",
                      row.tone === "positive"
                        ? "finance-number-positive"
                        : row.tone === "negative"
                          ? "finance-number-negative"
                          : "text-foreground"
                    )}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 rounded-lg border border-financial-positive/25 bg-financial-positive/[0.06] p-4">
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>{t("realBalance")}</span>
                <span className="finance-number text-foreground">
                  {formatCurrencyCents(reconciliation.result.realBalance, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>{t("gridlyBalance")}</span>
                <span className="finance-number text-foreground">
                  {formatCurrencyCents(reconciliation.result.gridlyBalance, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-financial-positive/20 pt-2.5">
                <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <CheckCircle2 className="size-4 text-financial-positive" aria-hidden="true" />
                  <span>{t("differenceLabel")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="finance-number text-lg font-medium text-financial-positive">
                    {formatCurrencyCents(reconciliation.result.difference, locale)}
                  </span>
                  <span className="rounded-full bg-financial-positive/15 px-2 py-0.5 text-xs font-medium text-financial-positive">
                    {t("balancedBadge")}
                  </span>
                </div>
              </div>
            </div>
          </CardContent>

          <div className="border-t border-border/70 bg-muted/35 px-5 py-3.5 text-xs leading-5 text-muted-foreground">
            {t("reconcileFooter")}
          </div>
        </Card>
      </div>
    </section>
  );
}
