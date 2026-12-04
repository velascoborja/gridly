"use client";

import { useEffect, useRef, type FormEvent, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { formatExactCurrency } from "@/lib/ai-chat";
import type { AiUsageSnapshot } from "@/lib/ai-usage";
import { cn } from "@/lib/utils";

interface Props {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isStreaming: boolean;
  hasMessages: boolean;
  usage: AiUsageSnapshot | null;
  autoFocus?: boolean;
  variant: "desktop" | "mobile";
}

export function AssistantComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  isStreaming,
  hasMessages,
  usage,
  autoFocus = false,
  variant,
}: Props) {
  const t = useTranslations("Assistant");
  const locale = useLocale();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const isLimitReached = usage?.isLimitReached === true;
  const canSend = value.trim().length > 0 && !isStreaming && !isLimitReached;

  useEffect(() => {
    if (autoFocus && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [value]);

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    onSubmit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) onSubmit();
    }
  }

  const resetDateFormatted = usage?.resetsAt
    ? new Intl.DateTimeFormat(locale === "en" ? "en-US" : "es-ES", {
        day: "numeric",
        month: "long",
      }).format(new Date(usage.resetsAt))
    : "";

  const percentUsed = usage?.percentUsed ?? 0;
  const usageToneClass = isLimitReached
    ? "text-destructive"
    : percentUsed >= 80
      ? "text-warning"
      : "text-muted-foreground";

  return (
    <form
      onSubmit={handleFormSubmit}
      className={cn(
        "flex w-full shrink-0 flex-col gap-2",
        variant === "desktop"
          ? "mx-auto max-w-2xl px-6 pb-5 pt-1"
          : "border-t border-border/60 bg-background px-3 pt-2.5 pb-[calc(max(1rem,env(safe-area-inset-bottom))+var(--sheet-keyboard-inset,0px))]"
      )}
    >
      {isLimitReached && usage?.limitEur !== null && (
        <div
          role="status"
          className="rounded-lg border border-destructive/25 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive"
        >
          {t("limitReachedBanner", {
            limit: formatExactCurrency(usage.limitEur, locale),
            date: resetDateFormatted,
          })}
        </div>
      )}

      <label htmlFor="gridly-assistant-input" className="sr-only">
        {t("inputLabel")}
      </label>

      <div
        className={cn(
          "flex items-end gap-2 rounded-xl border border-input bg-card shadow-sm transition-colors focus-within:border-primary focus-within:ring-3 focus-within:ring-ring/25",
          variant === "desktop" ? "py-1.5 pr-1.5 pl-4" : "py-1 pr-1 pl-3.5",
          isLimitReached && "opacity-70"
        )}
      >
        <textarea
          ref={textareaRef}
          id="gridly-assistant-input"
          rows={1}
          value={value}
          disabled={isLimitReached}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t("inputPlaceholder")}
          className={cn(
            "min-h-9 max-h-30 flex-1 resize-none border-0 bg-transparent py-2 text-foreground placeholder:text-muted-foreground focus:outline-none",
            variant === "mobile" ? "text-base" : "text-sm"
          )}
        />

        {isStreaming ? (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={onStop}
            aria-label={t("stop")}
            className={cn("shrink-0 rounded-lg", variant === "mobile" ? "size-11" : "size-10")}
          >
            <Square className="size-4 fill-current" aria-hidden="true" />
          </Button>
        ) : (
          <Button
            type="submit"
            variant="default"
            size="icon"
            disabled={!canSend}
            aria-label={t("send")}
            className={cn("shrink-0 rounded-lg", variant === "mobile" ? "size-11" : "size-10")}
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs text-muted-foreground">
        <span>{hasMessages ? t("footerChatHint") : t("footerEmptyHint")}</span>
        {usage && usage.limitEur !== null && (
          <span
            title={t("usageCounterTooltip", { date: resetDateFormatted })}
            className={cn("finance-number shrink-0", usageToneClass)}
          >
            {t("usageCounter", {
              used: formatExactCurrency(usage.usedEur, locale),
              limit: formatExactCurrency(usage.limitEur, locale),
            })}
          </span>
        )}
      </div>
    </form>
  );
}
