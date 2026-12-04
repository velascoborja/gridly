"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AlertCircle, BotMessageSquare } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatExactCurrency } from "@/lib/ai-chat";
import type { AiUsageSnapshot } from "@/lib/ai-usage";
import { cn } from "@/lib/utils";

function getAssistantShortcut(): string {
  return navigator.userAgent.includes("Mac") ? "⌘J" : "Ctrl+J";
}

function subscribeToShortcut() {
  return () => {};
}

export function AiAssistantUsageCard() {
  const t = useTranslations("Settings.aiAssistant");
  const locale = useLocale();
  const shortcut = useSyncExternalStore(subscribeToShortcut, getAssistantShortcut, () => "⌘J");

  const [usage, setUsage] = useState<AiUsageSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadUsage() {
      try {
        const response = await fetch("/api/chat/usage");
        if (!response.ok) {
          throw new Error(`Failed to fetch AI usage: ${response.status}`);
        }
        const payload = (await response.json()) as AiUsageSnapshot;
        if (isMounted) setUsage(payload);
      } catch (error) {
        console.error("Failed to load AI assistant usage:", error);
        if (isMounted) setHasError(true);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadUsage();
    return () => {
      isMounted = false;
    };
  }, []);

  if (!isLoading && usage && !usage.enabled) {
    return null;
  }

  const formattedResetDate = usage?.resetsAt
    ? new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-ES", {
        day: "numeric",
        month: "long",
      }).format(new Date(usage.resetsAt))
    : "";

  const percentUsed = usage?.percentUsed ?? 0;
  const barWidth = Math.max(0, Math.min(100, percentUsed));
  const barColorClass =
    usage?.isLimitReached || percentUsed >= 100
      ? "bg-destructive"
      : percentUsed >= 80
        ? "bg-warning"
        : "bg-primary";

  return (
    <Card className="border-border/70 bg-background/85 shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <BotMessageSquare className="size-5 text-primary" aria-hidden="true" />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("description", { shortcut })}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="space-y-3" aria-busy="true">
            <div className="flex items-baseline justify-between gap-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-5 w-32" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3.5 w-32" />
            </div>
          </div>
        ) : hasError || !usage ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.04] p-3 text-sm text-destructive"
            role="alert"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{t("loadError")}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                {t("usedThisMonth")}
              </span>
              <div className="flex items-baseline gap-1.5 text-sm">
                <span className="finance-number font-medium text-foreground">
                  {formatExactCurrency(usage.usedEur, locale)}
                </span>
                {usage.limitEur !== null ? (
                  <span className="finance-number text-muted-foreground">
                    / {formatExactCurrency(usage.limitEur, locale)}
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">· {t("unlimited")}</span>
                )}
              </div>
            </div>

            {usage.limitEur !== null && (
              <div
                role="progressbar"
                aria-label={t("usedThisMonth")}
                aria-valuenow={Math.round(percentUsed)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-200 motion-reduce:transition-none",
                    barColorClass
                  )}
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{t("requestsCount", { count: usage.requestCount })}</span>
              <span>{t("resetsOn", { date: formattedResetDate })}</span>
            </div>

            {usage.isLimitReached && (
              <p className="text-xs font-medium text-destructive" role="status">
                {t("limitReached")}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
