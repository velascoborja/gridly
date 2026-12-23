"use client";

import { useState } from "react";
import { Check, RotateCcw, Send, Terminal, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { LandingAiWritePreview } from "@/lib/landing-preview-data";
import { TAG_COLORS } from "@/lib/tags";
import { cn, formatCurrency, formatMonthName } from "@/lib/utils";

type ChannelTab = "web" | "telegram" | "mcp";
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

  const tabs: { id: ChannelTab; label: string }[] = [
    { id: "web", label: t("tabs.web") },
    { id: "telegram", label: t("tabs.telegram") },
    { id: "mcp", label: t("tabs.mcp") },
  ];

  const pillars = [
    { key: "read", title: t("pillars.read.title"), description: t("pillars.read.description") },
    { key: "confirm", title: t("pillars.confirm.title"), description: t("pillars.confirm.description") },
    { key: "control", title: t("pillars.control.title"), description: t("pillars.control.description") },
  ];

  const monthLabel = formatMonthName(aiPreview.monthNumber, locale);
  const leisureTagStyle = TAG_COLORS.violet;

  return (
    <section id="ai-channels" className="scroll-mt-24 space-y-8">
      <div className="max-w-2xl space-y-3">
        <h2 className="text-3xl font-light tracking-[-0.04em] text-foreground sm:text-4xl">
          {t("title")}
        </h2>
        <p className="text-base font-light leading-7 text-muted-foreground">
          {t("description")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] lg:items-start">
        {/* Left column: three concrete trust pillars separated by hairlines */}
        <div className="min-w-0 divide-y divide-border/70 border-y border-border/70">
          {pillars.map((pillar, index) => (
            <div key={pillar.key} className="grid grid-cols-[auto_1fr] gap-4 py-5">
              <span className="finance-number pt-0.5 text-sm font-medium text-primary">
                0{index + 1}
              </span>
              <div className="space-y-1">
                <h3 className="text-base font-medium text-foreground">{pillar.title}</h3>
                <p className="text-sm font-light leading-6 text-muted-foreground">
                  {pillar.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Right column: interactive 3-channel workbench */}
        <div className="min-w-0 space-y-3">
          <div
            role="tablist"
            aria-label={t("tablistAria")}
            className="grid grid-cols-3 gap-1 rounded-lg border border-border/60 bg-muted/40 p-1"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`landing-ai-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-md px-2.5 py-2 text-xs font-medium transition-colors sm:text-sm",
                  activeTab === tab.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "web" ? (
            <Card
              id="landing-ai-panel-web"
              role="tabpanel"
              className="gap-0 border-border/80 bg-card py-0 shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                <span className="text-sm font-medium text-foreground">{t("web.windowTitle")}</span>
                <kbd className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
                  ⌘J
                </kbd>
              </div>
              <CardContent className="space-y-4 px-5 py-5">
                {/* User bubble */}
                <div className="flex justify-end">
                  <div className="max-w-md rounded-lg bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                    {t("web.userPrompt")}
                  </div>
                </div>

                {/* Assistant response + authentic WriteConfirmationCard miniature */}
                <div className="space-y-3">
                  <p className="max-w-xl text-sm leading-6 text-foreground/90">
                    {t("web.assistantReply")}
                  </p>

                  {webState === "pending" ? (
                    <div className="overflow-hidden rounded-lg border border-primary/35 bg-card">
                      <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
                        <div className="min-w-0 flex-1 space-y-1">
                          <span className="text-xs font-medium text-primary">
                            {t("web.actionHeader")}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm text-foreground">
                            <span className="font-medium">{t("web.entryLabel")}</span>
                            <span className="text-muted-foreground">·</span>
                            <span className="capitalize">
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
                        <span className="shrink-0 text-xl font-light finance-number text-foreground">
                          {formatCurrency(aiPreview.webExpenseAmount, locale)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-primary/[0.03] px-4 py-3">
                        <div className="text-xs text-muted-foreground">
                          {t("web.impactLabel")}{" "}
                          <span className="finance-number">
                            {formatCurrency(aiPreview.webSavingsBefore, locale)}
                          </span>{" "}
                          →{" "}
                          <span className="finance-number font-medium text-foreground">
                            {formatCurrency(aiPreview.webSavingsAfter, locale)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setWebState("cancelled")}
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
                    <div className="rounded-lg border border-border/80 bg-card px-4 py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-medium text-foreground">
                          <Check className="size-4 shrink-0 text-financial-positive" aria-hidden="true" />
                          <span>{t("web.savedStatus")}</span>
                          <span className="rounded-full bg-financial-positive/10 px-2 py-0.5 text-xs font-medium text-financial-positive">
                            {t("web.savedBadge")}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setWebState("pending")}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          {t("web.resetDemo")}
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        {t("web.updatedSavings")}{" "}
                        <span className="finance-number font-medium text-foreground">
                          {formatCurrency(aiPreview.webSavingsAfter, locale)}
                        </span>
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-2">
                        <X className="size-3.5 shrink-0" aria-hidden="true" />
                        {t("web.cancelledStatus")}
                      </span>
                      <button
                        type="button"
                        onClick={() => setWebState("pending")}
                        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                      >
                        <RotateCcw className="size-3" aria-hidden="true" />
                        {t("web.resetDemo")}
                      </button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : activeTab === "telegram" ? (
            <Card
              id="landing-ai-panel-telegram"
              role="tabpanel"
              className="gap-0 border-border/80 bg-card py-0 shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Send className="size-4 text-primary" aria-hidden="true" />
                  <span className="text-sm font-medium text-foreground">{t("telegram.botName")}</span>
                </div>
                <span className="text-xs text-muted-foreground">{t("telegram.botStatus")}</span>
              </div>

              <CardContent className="space-y-4 px-5 py-5">
                <div className="flex justify-end">
                  <div className="max-w-sm rounded-lg bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                    {t("telegram.userMessage")}
                  </div>
                </div>

                <div className="max-w-md space-y-2.5">
                  <div className="rounded-lg border border-border/80 bg-muted/35 p-3.5 text-sm">
                    <p className="font-medium text-foreground">{t("telegram.previewTitle")}</p>
                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                      <div className="flex items-center justify-between gap-3">
                        <span>{t("telegram.entryLine")}</span>
                        <span className="finance-number font-medium text-foreground">
                          {formatCurrency(aiPreview.telegramExpenseAmount, locale)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span>{t("telegram.impactLine")}</span>
                        <span className="finance-number font-medium text-foreground">
                          {formatCurrency(aiPreview.telegramSavingsBefore, locale)} →{" "}
                          {formatCurrency(aiPreview.telegramSavingsAfter, locale)}
                        </span>
                      </div>
                    </div>

                    {telegramState === "confirmed" ? (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-financial-positive">
                          <Check className="size-3.5 shrink-0" aria-hidden="true" />
                          {t("telegram.savedNotice")}{" "}
                          <span className="finance-number">
                            {formatCurrency(aiPreview.telegramSavingsAfter, locale)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setTelegramState("pending")}
                          className="shrink-0 font-medium text-primary hover:underline"
                        >
                          {t("telegram.resetDemo")}
                        </button>
                      </div>
                    ) : telegramState === "cancelled" ? (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                        <span>{t("telegram.cancelledNotice")}</span>
                        <button
                          type="button"
                          onClick={() => setTelegramState("pending")}
                          className="shrink-0 font-medium text-primary hover:underline"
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
                        className="w-full"
                        onClick={() => setTelegramState("cancelled")}
                      >
                        {t("telegram.cancel")}
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="border-t border-border/60 pt-3.5 text-xs text-muted-foreground">
                  <span>{t("telegram.commandsLabel")} </span>
                  <span className="font-mono text-foreground/85">{t("telegram.commandsList")}</span>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card
              id="landing-ai-panel-mcp"
              role="tabpanel"
              className="gap-0 border-border/80 bg-card py-0 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <Terminal className="size-4 text-primary" aria-hidden="true" />
                  <span className="text-sm font-medium text-foreground">{t("mcp.endpointLabel")}</span>
                </div>
                <code className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-xs text-foreground">
                  https://appgridly.com/api/mcp
                </code>
              </div>

              <CardContent className="divide-y divide-border/60 px-5 py-1">
                <div className="grid gap-4 py-4 sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-medium text-foreground">{t("mcp.oauthTitle")}</h4>
                      <Badge variant="secondary">OAuth 2.1</Badge>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {t("mcp.oauthDescription")}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h4 className="text-sm font-medium text-foreground">{t("mcp.tokensTitle")}</h4>
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {t("mcp.tokensDescription")}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Badge variant="outline">{t("mcp.scopeRead")}</Badge>
                      <Badge variant="secondary">{t("mcp.scopeWrite")}</Badge>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 py-4">
                  <p className="text-xs font-medium text-muted-foreground">{t("mcp.toolsHeading")}</p>
                  <div className="space-y-2 text-xs">
                    <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:items-baseline">
                      <span className="font-medium text-foreground">{t("mcp.readToolsLabel")}</span>
                      <code className="font-mono leading-5 text-muted-foreground">{t("mcp.readTools")}</code>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-[8.5rem_1fr] sm:items-baseline">
                      <span className="font-medium text-foreground">{t("mcp.writeToolsLabel")}</span>
                      <code className="font-mono leading-5 text-muted-foreground">{t("mcp.writeTools")}</code>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </section>
  );
}
