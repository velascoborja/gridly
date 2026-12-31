"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, BotMessageSquare, Check, CheckCircle2, FileUp, RotateCcw, Send, Terminal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { round2 } from "@/lib/calculations";
import type { LandingAiWritePreview } from "@/lib/landing-preview-data";
import { computeSelectedStatementSummary } from "@/lib/statement-import";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";

type ChannelTab = "web" | "statements" | "telegram" | "mcp";
type ApprovalState = "pending" | "confirmed" | "cancelled";

interface LandingAiChannelsProps {
  aiPreview: LandingAiWritePreview;
}

export function LandingAiChannels({ aiPreview }: LandingAiChannelsProps) {
  const t = useTranslations("Landing.ai");
  const locale = useLocale();
  const [activeTab, setActiveTab] = useState<ChannelTab>("web");
  const [webState, setWebState] = useState<ApprovalState>("pending");
  const [telegramState, setTelegramState] = useState<ApprovalState>("pending");
  const [statementState, setStatementState] = useState<"review" | "saved">("review");
  const [selectedStatementIds, setSelectedStatementIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(aiPreview.statementItems.map((item) => [item.id, item.defaultSelected]))
  );

  const statementSummary = useMemo(
    () =>
      computeSelectedStatementSummary(
        aiPreview.statementItems.map((item) => ({
          selected: Boolean(selectedStatementIds[item.id]),
          amount: item.amount,
        })),
        aiPreview.statementReportedTotal
      ),
    [aiPreview.statementItems, aiPreview.statementReportedTotal, selectedStatementIds]
  );

  const statementSavingsAfter = round2(
    aiPreview.statementSavingsBefore - statementSummary.selectedTotal
  );

  const resetStatementDemo = () => {
    setSelectedStatementIds(
      Object.fromEntries(aiPreview.statementItems.map((item) => [item.id, item.defaultSelected]))
    );
    setStatementState("review");
  };

  const channels: Array<{
    id: ChannelTab;
    icon: typeof BotMessageSquare;
    tabLabel: string;
    title: string;
    meta: string;
    description: string;
  }> = [
    {
      id: "web",
      icon: BotMessageSquare,
      tabLabel: t("tabs.web"),
      title: t("channels.web.title"),
      meta: t("channels.web.meta"),
      description: t("channels.web.description"),
    },
    {
      id: "statements",
      icon: FileUp,
      tabLabel: t("tabs.statements"),
      title: t("channels.statements.title"),
      meta: t("channels.statements.meta"),
      description: t("channels.statements.description"),
    },
    {
      id: "telegram",
      icon: Send,
      tabLabel: t("tabs.telegram"),
      title: t("channels.telegram.title"),
      meta: t("channels.telegram.meta"),
      description: t("channels.telegram.description"),
    },
    {
      id: "mcp",
      icon: Terminal,
      tabLabel: t("tabs.mcp"),
      title: t("channels.mcp.title"),
      meta: t("channels.mcp.meta"),
      description: t("channels.mcp.description"),
    },
  ];

  const pillars = [
    { key: "read", title: t("pillars.read.title"), description: t("pillars.read.description") },
    { key: "confirm", title: t("pillars.confirm.title"), description: t("pillars.confirm.description") },
    { key: "control", title: t("pillars.control.title"), description: t("pillars.control.description") },
  ];

  const monthLabel = formatMonthName(aiPreview.monthNumber, locale);
  const leisureTagStyle = TAG_COLORS.violet;

  return (
    <div className="space-y-12">
      {/* Header with crisp architectural scale */}
      <div className="max-w-3xl space-y-4">
        <h2 className="text-3xl font-light tracking-[-0.04em] text-hero-foreground sm:text-4xl lg:text-5xl">
          {t("title")}
        </h2>
        <p className="max-w-[64ch] text-base leading-7 text-hero-muted-foreground sm:text-lg">
          {t("description")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] lg:items-start lg:gap-12">
        {/* Left column (desktop) & top selector (mobile): interactive 3-channel list */}
        <div className="min-w-0">
          {/* Mobile segmented tablist */}
          <div
            role="tablist"
            aria-label={t("tablistAria")}
            className="grid grid-cols-2 gap-1 rounded-lg border border-hero-border bg-wrapped-surface p-1 sm:grid-cols-4 lg:hidden"
          >
            {channels.map((channel) => (
              <button
                key={channel.id}
                type="button"
                role="tab"
                aria-selected={activeTab === channel.id}
                aria-controls={`landing-ai-panel-${channel.id}`}
                onClick={() => setActiveTab(channel.id)}
                className={cn(
                  "rounded-md px-2 py-2 text-xs font-medium transition-colors",
                  activeTab === channel.id
                    ? "bg-primary text-primary-foreground"
                    : "text-hero-muted-foreground hover:text-hero-foreground"
                )}
              >
                {channel.tabLabel}
              </button>
            ))}
          </div>

          {/* Desktop interactive channel selector */}
          <div
            role="tablist"
            aria-label={t("tablistAria")}
            aria-orientation="vertical"
            className="hidden divide-y divide-hero-border border-y border-hero-border lg:block"
          >
            {channels.map((channel) => {
              const Icon = channel.icon;
              const isSelected = activeTab === channel.id;
              return (
                <button
                  key={channel.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`landing-ai-panel-${channel.id}`}
                  onClick={() => setActiveTab(channel.id)}
                  className={cn(
                    "group flex w-full items-start gap-3.5 px-3 py-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hero-accent",
                    isSelected ? "bg-wrapped-surface" : "hover:bg-wrapped-surface/50"
                  )}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 size-4 shrink-0 transition-colors",
                      isSelected ? "text-hero-accent" : "text-hero-muted-foreground group-hover:text-hero-foreground"
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span
                        className={cn(
                          "text-base font-medium transition-colors",
                          isSelected ? "text-hero-foreground" : "text-hero-foreground/80 group-hover:text-hero-foreground"
                        )}
                      >
                        {channel.title}
                      </span>
                      <span className="font-mono text-xs text-hero-accent">
                        {channel.meta}
                      </span>
                    </div>
                    <p className="text-sm leading-6 text-hero-muted-foreground">
                      {channel.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right column: live interactive matte workbench for the selected channel */}
        <div className="min-w-0">
          {activeTab === "web" ? (
            <div
              id="landing-ai-panel-web"
              role="tabpanel"
              className="surface-wrapped-card overflow-hidden rounded-lg"
            >
              <div className="flex items-center justify-between border-b border-hero-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <BotMessageSquare className="size-4 text-hero-accent" aria-hidden="true" />
                  <span className="text-sm font-medium text-hero-foreground">{t("web.windowTitle")}</span>
                </div>
                <kbd className="rounded border border-hero-border bg-wrapped-bg px-1.5 py-0.5 font-mono text-xs text-hero-muted-foreground">
                  ⌘J
                </kbd>
              </div>

              <div className="space-y-4 px-5 py-5">
                <div className="flex justify-end">
                  <div className="max-w-md rounded-md bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                    {t("web.userPrompt")}
                  </div>
                </div>

                <div className="space-y-3.5">
                  <p className="max-w-xl text-sm leading-6 text-hero-foreground/90">
                    {t("web.assistantReply")}
                  </p>

                  {webState === "pending" ? (
                    <div className="overflow-hidden rounded-md border border-hero-border bg-wrapped-bg">
                      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="text-xs font-medium text-hero-accent">
                            {t("web.actionHeader")}
                          </span>
                          <div className="flex flex-wrap items-center gap-2 text-sm text-hero-foreground">
                            <span className="font-medium">{t("web.entryLabel")}</span>
                            <span className="capitalize text-hero-muted-foreground">
                              {monthLabel} {aiPreview.year}
                            </span>
                            <span
                              className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"
                              style={{
                                backgroundColor: leisureTagStyle.bg,
                                borderColor: leisureTagStyle.border,
                                color: leisureTagStyle.text,
                              }}
                            >
                              {t("web.tagLabel")}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-xl font-light finance-number text-hero-foreground">
                          {formatCurrency(aiPreview.webExpenseAmount, locale)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hero-border px-4 py-3">
                        <div className="text-xs text-hero-muted-foreground">
                          {t("web.impactLabel")}{" "}
                          <span className="finance-number">
                            {formatCurrency(aiPreview.webSavingsBefore, locale)}
                          </span>{" "}
                          →{" "}
                          <span className="finance-number font-medium text-hero-positive">
                            {formatCurrency(aiPreview.webSavingsAfter, locale)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setWebState("cancelled")}
                            className="border-hero-border bg-transparent text-hero-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
                          >
                            {t("web.cancel")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setWebState("confirmed")}
                          >
                            {t("web.confirm")}
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : webState === "confirmed" ? (
                    <div className="rounded-md border border-hero-positive/30 bg-hero-positive/10 px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-hero-foreground">
                          <Check className="size-4 shrink-0 text-hero-positive" aria-hidden="true" />
                          <span>{t("web.savedStatus")}</span>
                          <Badge variant="secondary" className="bg-hero-positive/20 text-hero-positive">
                            {t("web.savedBadge")}
                          </Badge>
                        </div>
                        <button
                          type="button"
                          onClick={() => setWebState("pending")}
                          className="inline-flex items-center gap-1 text-xs font-medium text-hero-accent hover:underline"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          {t("web.resetDemo")}
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs text-hero-muted-foreground">
                        {t("web.updatedSavings")}{" "}
                        <span className="finance-number font-medium text-hero-foreground">
                          {formatCurrency(aiPreview.webSavingsAfter, locale)}
                        </span>
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hero-border bg-wrapped-bg px-4 py-3 text-xs text-hero-muted-foreground">
                      <span className="inline-flex items-center gap-2">
                        <X className="size-3.5 shrink-0" aria-hidden="true" />
                        {t("web.cancelledStatus")}
                      </span>
                      <button
                        type="button"
                        onClick={() => setWebState("pending")}
                        className="inline-flex items-center gap-1 font-medium text-hero-accent hover:underline"
                      >
                        <RotateCcw className="size-3" aria-hidden="true" />
                        {t("web.resetDemo")}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : activeTab === "statements" ? (
            <div
              id="landing-ai-panel-statements"
              role="tabpanel"
              className="surface-wrapped-card overflow-hidden rounded-lg"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hero-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <FileUp className="size-4 text-hero-accent" aria-hidden="true" />
                  <span className="text-sm font-medium text-hero-foreground">
                    {t("statements.windowTitle")}
                  </span>
                </div>
                <span className="font-mono text-xs text-hero-muted-foreground">
                  {t("statements.fileBadge")}
                </span>
              </div>

              <div className="space-y-4 px-5 py-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hero-border bg-wrapped-bg px-4 py-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-hero-foreground">
                      {t("statements.sectionName")}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-hero-muted-foreground">
                      {statementSummary.matchesReportedTotal ? (
                        <>
                          <CheckCircle2 className="size-3.5 shrink-0 text-hero-positive" aria-hidden="true" />
                          <span>
                            {t("statements.matchesTotal", {
                              amount: formatCurrency(aiPreview.statementReportedTotal, locale),
                            })}
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden="true" />
                          <span>
                            {t("statements.mismatchTotal", {
                              reported: formatCurrency(aiPreview.statementReportedTotal, locale),
                              diff: formatCurrency(Math.abs(statementSummary.differenceFromReported ?? 0), locale),
                            })}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <span className="shrink-0 text-xl font-light finance-number text-hero-foreground">
                    {formatCurrency(statementSummary.selectedTotal, locale)}
                  </span>
                </div>

                {statementState === "review" ? (
                  <>
                    <div className="divide-y divide-hero-border rounded-md border border-hero-border bg-wrapped-bg">
                      {aiPreview.statementItems.map((item) => {
                        const checked = Boolean(selectedStatementIds[item.id]);
                        return (
                          <label
                            key={item.id}
                            className={cn(
                              "flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-sm transition-opacity",
                              !checked && "opacity-55"
                            )}
                          >
                            <div className="flex min-w-0 items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(event) =>
                                  setSelectedStatementIds((prev) => ({
                                    ...prev,
                                    [item.id]: event.target.checked,
                                  }))
                                }
                                className="mt-1 size-3.5 shrink-0 cursor-pointer accent-primary"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-medium text-hero-foreground">
                                    {t(`statements.items.${item.labelKey}.label`)}
                                  </span>
                                  {item.kind === "refund" ? (
                                    <span className="rounded-full border border-hero-positive/30 bg-hero-positive/10 px-2 py-0.5 text-xs font-medium text-hero-positive">
                                      {t("statements.refundBadge")}
                                    </span>
                                  ) : null}
                                  {item.kind === "payment" ? (
                                    <span className="rounded-full border border-hero-border px-2 py-0.5 text-xs text-hero-muted-foreground">
                                      {t("statements.paymentBadge")}
                                    </span>
                                  ) : null}
                                </div>
                                <p className="truncate font-mono text-xs text-hero-muted-foreground">
                                  {item.date} · {t(`statements.items.${item.labelKey}.raw`)}
                                </p>
                              </div>
                            </div>
                            <span
                              className={cn(
                                "shrink-0 finance-number text-sm font-medium",
                                item.kind === "refund" ? "text-hero-positive" : "text-hero-foreground"
                              )}
                            >
                              {formatCurrency(item.amount, locale)}
                            </span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hero-border pt-3.5">
                      <div className="text-xs text-hero-muted-foreground">
                        {t("statements.impactLabel")}{" "}
                        <span className="finance-number">
                          {formatCurrency(aiPreview.statementSavingsBefore, locale)}
                        </span>{" "}
                        →{" "}
                        <span className="finance-number font-medium text-hero-positive">
                          {formatCurrency(statementSavingsAfter, locale)}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={statementSummary.selectedCount === 0}
                        onClick={() => setStatementState("saved")}
                      >
                        {t("statements.confirm", { count: statementSummary.selectedCount })}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="rounded-md border border-hero-positive/30 bg-hero-positive/10 px-4 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-hero-foreground">
                        <Check className="size-4 shrink-0 text-hero-positive" aria-hidden="true" />
                        <span>
                          {t("statements.savedStatus", { count: statementSummary.selectedCount })}
                        </span>
                        <Badge variant="secondary" className="bg-hero-positive/20 text-hero-positive">
                          {t("statements.savedBadge")}
                        </Badge>
                      </div>
                      <button
                        type="button"
                        onClick={resetStatementDemo}
                        className="inline-flex items-center gap-1 text-xs font-medium text-hero-accent hover:underline"
                      >
                        <RotateCcw className="size-3" aria-hidden="true" />
                        {t("statements.resetDemo")}
                      </button>
                    </div>
                    <p className="mt-1.5 text-xs text-hero-muted-foreground">
                      {t("statements.updatedSavings")}{" "}
                      <span className="finance-number font-medium text-hero-foreground">
                        {formatCurrency(statementSavingsAfter, locale)}
                      </span>
                    </p>
                  </div>
                )}

                <p className="text-xs text-hero-muted-foreground">
                  {t("statements.privacyNote")}
                </p>
              </div>
            </div>
          ) : activeTab === "telegram" ? (
            <div
              id="landing-ai-panel-telegram"
              role="tabpanel"
              className="surface-wrapped-card overflow-hidden rounded-lg"
            >
              <div className="flex items-center justify-between border-b border-hero-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Send className="size-4 text-hero-accent" aria-hidden="true" />
                  <span className="text-sm font-medium text-hero-foreground">{t("telegram.botName")}</span>
                </div>
                <span className="text-xs text-hero-muted-foreground">{t("telegram.botStatus")}</span>
              </div>

              <div className="space-y-4 px-5 py-5">
                <div className="flex justify-end">
                  <div className="max-w-sm rounded-md bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                    {t("telegram.userMessage")}
                  </div>
                </div>

                <div className="max-w-md space-y-2.5">
                  <div className="rounded-md border border-hero-border bg-wrapped-bg p-3.5 text-sm">
                    <p className="font-medium text-hero-foreground">{t("telegram.previewTitle")}</p>
                    <div className="mt-2 space-y-1.5 text-xs text-hero-muted-foreground">
                      <div className="flex items-center justify-between gap-3">
                        <span>{t("telegram.entryLine")}</span>
                        <span className="finance-number font-medium text-hero-foreground">
                          {formatCurrency(aiPreview.telegramExpenseAmount, locale)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span>{t("telegram.impactLine")}</span>
                        <span className="finance-number font-medium text-hero-positive">
                          {formatCurrency(aiPreview.telegramSavingsBefore, locale)} →{" "}
                          {formatCurrency(aiPreview.telegramSavingsAfter, locale)}
                        </span>
                      </div>
                    </div>

                    {telegramState === "confirmed" ? (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-hero-border pt-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-hero-positive">
                          <Check className="size-3.5 shrink-0" aria-hidden="true" />
                          {t("telegram.savedNotice")}{" "}
                          <span className="finance-number">
                            {formatCurrency(aiPreview.telegramSavingsAfter, locale)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setTelegramState("pending")}
                          className="shrink-0 font-medium text-hero-accent hover:underline"
                        >
                          {t("telegram.resetDemo")}
                        </button>
                      </div>
                    ) : telegramState === "cancelled" ? (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-hero-border pt-2.5 text-xs text-hero-muted-foreground">
                        <span>{t("telegram.cancelledNotice")}</span>
                        <button
                          type="button"
                          onClick={() => setTelegramState("pending")}
                          className="shrink-0 font-medium text-hero-accent hover:underline"
                        >
                          {t("telegram.resetDemo")}
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {telegramState === "pending" ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        onClick={() => setTelegramState("confirmed")}
                      >
                        {t("telegram.confirm")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full border-hero-border bg-transparent text-hero-foreground hover:bg-hero-control/10 hover:text-hero-foreground"
                        onClick={() => setTelegramState("cancelled")}
                      >
                        {t("telegram.cancel")}
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="border-t border-hero-border pt-3.5 text-xs text-hero-muted-foreground">
                  <span>{t("telegram.commandsLabel")} </span>
                  <span className="font-mono text-hero-foreground/90">{t("telegram.commandsList")}</span>
                </div>
              </div>
            </div>
          ) : (
            <div
              id="landing-ai-panel-mcp"
              role="tabpanel"
              className="surface-wrapped-card overflow-hidden rounded-lg"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hero-border px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Terminal className="size-4 text-hero-accent" aria-hidden="true" />
                  <span className="text-sm font-medium text-hero-foreground">{t("mcp.endpointLabel")}</span>
                </div>
                <code className="rounded-md border border-hero-border bg-wrapped-bg px-2.5 py-0.5 font-mono text-xs text-hero-accent">
                  https://appgridly.com/api/mcp
                </code>
              </div>

              <div className="divide-y divide-hero-border px-5 py-1">
                <div className="grid gap-5 py-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-medium text-hero-foreground">{t("mcp.oauthTitle")}</h4>
                      <span className="rounded-full border border-hero-accent/35 bg-primary/20 px-2 py-0.5 text-xs font-medium text-hero-accent">
                        OAuth 2.1
                      </span>
                    </div>
                    <p className="text-xs leading-5 text-hero-muted-foreground">
                      {t("mcp.oauthDescription")}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-medium text-hero-foreground">{t("mcp.tokensTitle")}</h4>
                    <p className="text-xs leading-5 text-hero-muted-foreground">
                      {t("mcp.tokensDescription")}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="rounded-full border border-hero-border px-2 py-0.5 text-xs text-hero-muted-foreground">
                        {t("mcp.scopeRead")}
                      </span>
                      <span className="rounded-full border border-hero-positive/30 bg-hero-positive/10 px-2 py-0.5 text-xs font-medium text-hero-positive">
                        {t("mcp.scopeWrite")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 py-4">
                  <p className="text-xs font-medium text-hero-muted-foreground">{t("mcp.toolsHeading")}</p>
                  <div className="space-y-2.5 text-xs">
                    <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:items-baseline">
                      <span className="font-medium text-hero-foreground">{t("mcp.readToolsLabel")}</span>
                      <code className="font-mono leading-5 text-hero-muted-foreground">{t("mcp.readTools")}</code>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:items-baseline">
                      <span className="font-medium text-hero-foreground">{t("mcp.writeToolsLabel")}</span>
                      <code className="font-mono leading-5 text-hero-accent">{t("mcp.writeTools")}</code>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom 3-column safety & precision guarantees across all AI channels */}
      <div className="grid gap-6 border-t border-hero-border pt-8 sm:grid-cols-3 sm:gap-8">
        {pillars.map((pillar) => (
          <div key={pillar.key} className="space-y-1.5">
            <h3 className="text-sm font-medium text-hero-foreground">{pillar.title}</h3>
            <p className="text-sm leading-6 text-hero-muted-foreground">{pillar.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
