"use client";

import type { UIMessage } from "ai";
import { AlertCircle, Check, ChevronRight, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getToolNameFromPart,
  isReadMcpTool,
  isWriteMcpTool,
  METRICS_TOOL_NAME,
  type MetricCardItem,
  type ReadMcpToolName,
  type ResolvedGridlyLink,
} from "@/lib/ai-chat";
import { cn, formatMonthName } from "@/lib/utils";
import { AssistantMarkdown } from "./assistant-markdown";
import { WriteConfirmationCard } from "./write-confirmation-card";

interface ToolLikePart {
  type: string;
  toolName?: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  output?: unknown;
  errorText?: string;
  approval?: {
    id: string;
    approved?: boolean;
    reason?: string;
  };
}

interface Props {
  messages: UIMessage[];
  status: string;
  error: Error | undefined;
  onApproveTool: (approvalId: string, approved: boolean, reason?: string) => void;
  onNavigate: (link: ResolvedGridlyLink) => void;
  variant: "desktop" | "mobile";
}

function isToolPart(part: unknown): part is ToolLikePart {
  if (!part || typeof part !== "object") return false;
  const candidate = part as Record<string, unknown>;
  return (
    typeof candidate.type === "string" &&
    (candidate.type === "dynamic-tool" || candidate.type.startsWith("tool-")) &&
    typeof candidate.toolCallId === "string" &&
    typeof candidate.state === "string"
  );
}

function formatSourceSummary(
  toolName: ReadMcpToolName,
  input: unknown,
  label: string,
  locale: string
): string {
  if (!input || typeof input !== "object") return label;
  const args = input as Record<string, unknown>;
  const details: string[] = [];

  if (typeof args.year === "number") details.push(String(args.year));
  if (typeof args.month === "number" && args.month >= 1 && args.month <= 12) {
    details.push(formatMonthName(args.month, locale));
  }
  if (typeof args.tag === "string" && args.tag.trim()) details.push(args.tag.trim());
  if (typeof args.search === "string" && args.search.trim()) details.push(`"${args.search.trim()}"`);

  return details.length > 0 ? `${label} · ${details.join(", ")}` : label;
}

function extractMetricsItems(part: ToolLikePart): MetricCardItem[] | null {
  const source =
    part.output && typeof part.output === "object"
      ? (part.output as Record<string, unknown>)
      : part.input && typeof part.input === "object"
        ? (part.input as Record<string, unknown>)
        : null;

  if (!source || !Array.isArray(source.items)) return null;
  const validItems: MetricCardItem[] = [];
  for (const item of source.items) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.label === "string" && typeof candidate.value === "string") {
      validItems.push({
        label: candidate.label,
        value: candidate.value,
        tone:
          candidate.tone === "positive" || candidate.tone === "negative"
            ? candidate.tone
            : "neutral",
      });
    }
  }
  return validItems.length >= 2 ? validItems : null;
}

function AssistantMetricsStrip({ items }: { items: MetricCardItem[] }) {
  return (
    <div
      className={cn(
        "grid gap-2",
        items.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"
      )}
    >
      {items.map((item, idx) => (
        <div
          key={`${item.label}-${idx}`}
          className="flex flex-col gap-0.5 rounded-lg bg-muted/60 px-3.5 py-2.5"
        >
          <span className="truncate text-xs text-muted-foreground">{item.label}</span>
          <span
            className={cn(
              "text-base font-normal finance-number",
              item.tone === "positive" && "finance-number-positive",
              item.tone === "negative" && "finance-number-negative",
              item.tone !== "positive" && item.tone !== "negative" && "text-foreground"
            )}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function AssistantSourcesDisclosure({
  sources,
}: {
  sources: Array<{ toolCallId: string; toolName: ReadMcpToolName; state: string; input: unknown }>;
}) {
  const t = useTranslations("Assistant");
  const locale = useLocale();

  if (sources.length === 0) return null;

  const isRunning = sources.some(
    (source) => source.state === "input-streaming" || source.state === "input-available"
  );

  if (isRunning) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span>{t("consultingData")}</span>
      </div>
    );
  }

  return (
    <details className="group text-xs text-muted-foreground">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md py-0.5 transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Check className="size-3.5 shrink-0 text-financial-positive" aria-hidden="true" />
        <span>{t("sourcesCount", { count: sources.length })}</span>
        <ChevronRight
          className="size-3.5 shrink-0 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
      </summary>
      <ul className="mt-1.5 space-y-1 border-l border-border/70 pl-3 text-xs text-muted-foreground">
        {sources.map((source) => (
          <li key={source.toolCallId}>
            {formatSourceSummary(
              source.toolName,
              source.input,
              t(`sourceLabels.${source.toolName}` as never),
              locale
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function AssistantMessages({
  messages,
  status,
  error,
  onApproveTool,
  onNavigate,
  variant,
}: Props) {
  const t = useTranslations("Assistant");
  const isBusy = status === "submitted" || status === "streaming";

  const lastMessage = messages.at(-1);
  const lastAssistantHasVisibleContent =
    lastMessage?.role === "assistant" &&
    Array.isArray(lastMessage.parts) &&
    lastMessage.parts.some((part) => {
      if (part.type === "text" && part.text.trim().length > 0) return true;
      if (isToolPart(part)) {
        const name = getToolNameFromPart(part);
        return Boolean(name && (isWriteMcpTool(name) || name === METRICS_TOOL_NAME));
      }
      return false;
    });

  const lastAssistantHasRunningReads =
    lastMessage?.role === "assistant" &&
    Array.isArray(lastMessage.parts) &&
    lastMessage.parts.some((part) => {
      if (!isToolPart(part)) return false;
      const name = getToolNameFromPart(part);
      return (
        Boolean(name && isReadMcpTool(name)) &&
        (part.state === "input-streaming" || part.state === "input-available")
      );
    });

  const showThinkingSkeleton = isBusy && !lastAssistantHasVisibleContent;

  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-2xl flex-col gap-5",
        variant === "desktop" ? "px-6 pt-3 pb-6" : "px-4 pt-2 pb-5"
      )}
    >
      {messages.map((message) => {
        if (message.role === "user") {
          const text = message.parts
            .filter((part): part is { type: "text"; text: string } => part.type === "text")
            .map((part) => part.text)
            .join("\n")
            .trim();
          if (!text) return null;
          return (
            <div
              key={message.id}
              className="max-w-[85%] self-end rounded-xl bg-muted px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground"
            >
              {text}
            </div>
          );
        }

        if (message.role !== "assistant") return null;

        const readSources: Array<{
          toolCallId: string;
          toolName: ReadMcpToolName;
          state: string;
          input: unknown;
        }> = [];
        const renderableParts: Array<{ key: string; node: React.ReactNode }> = [];

        message.parts.forEach((part, index) => {
          if (part.type === "text") {
            if (part.text.trim().length === 0) return;
            renderableParts.push({
              key: `${message.id}-text-${index}`,
              node: <AssistantMarkdown content={part.text} onNavigate={onNavigate} />,
            });
            return;
          }

          if (!isToolPart(part)) return;
          const toolName = getToolNameFromPart(part);
          if (!toolName) return;

          if (isReadMcpTool(toolName)) {
            readSources.push({
              toolCallId: part.toolCallId,
              toolName,
              state: part.state,
              input: part.input,
            });
            return;
          }

          if (toolName === METRICS_TOOL_NAME) {
            const items = extractMetricsItems(part);
            if (items) {
              renderableParts.push({
                key: `${message.id}-metrics-${part.toolCallId}`,
                node: <AssistantMetricsStrip items={items} />,
              });
            }
            return;
          }

          if (isWriteMcpTool(toolName)) {
            renderableParts.push({
              key: `${message.id}-write-${part.toolCallId}`,
              node: (
                <WriteConfirmationCard
                  toolName={toolName}
                  part={part}
                  onRespond={onApproveTool}
                  onNavigate={onNavigate}
                />
              ),
            });
          }
        });

        if (readSources.length === 0 && renderableParts.length === 0) return null;

        return (
          <div key={message.id} className="flex flex-col gap-3">
            <AssistantSourcesDisclosure sources={readSources} />
            {renderableParts.map((item) => (
              <div key={item.key}>{item.node}</div>
            ))}
          </div>
        );
      })}

      {showThinkingSkeleton && (
        <div className="flex flex-col gap-2.5" aria-busy="true" aria-live="polite">
          {!lastAssistantHasRunningReads && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>{t("thinking")}</span>
            </div>
          )}
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3.5 w-1/2" />
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/25 bg-destructive/[0.05] px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t("genericError")}</span>
        </div>
      )}
    </div>
  );
}
