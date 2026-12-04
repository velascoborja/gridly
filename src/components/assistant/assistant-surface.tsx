"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { UIMessage } from "ai";
import { BotMessageSquare, SquarePen, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { ChatScreenContext, ResolvedGridlyLink } from "@/lib/ai-chat";
import type { AiUsageSnapshot } from "@/lib/ai-usage";
import { cn } from "@/lib/utils";
import { AssistantComposer } from "./assistant-composer";
import { AssistantEmptyState } from "./assistant-empty-state";
import { AssistantMessages } from "./assistant-messages";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: UIMessage[];
  status: string;
  error: Error | undefined;
  context: ChatScreenContext;
  usage: AiUsageSnapshot | null;
  onSend: (text: string) => void;
  onStop: () => void;
  onReset: () => void;
  onApproveTool: (approvalId: string, approved: boolean, reason?: string) => void;
  onNavigate: (link: ResolvedGridlyLink) => void;
}

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function subscribeIsDesktop(callback: () => void) {
  const media = window.matchMedia(DESKTOP_MEDIA_QUERY);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

function getIsDesktopSnapshot() {
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeIsDesktop, getIsDesktopSnapshot, () => true);
}

export function AssistantSurface({
  open,
  onOpenChange,
  messages,
  status,
  error,
  context,
  usage,
  onSend,
  onStop,
  onReset,
  onApproveTool,
  onNavigate,
}: Props) {
  const t = useTranslations("Assistant");
  const isDesktop = useIsDesktop();
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);

  const hasMessages = messages.length > 0;
  const isStreaming = status === "submitted" || status === "streaming";
  const isLimitReached = usage?.isLimitReached === true;

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;
  }

  useEffect(() => {
    if (!open || !hasMessages) return;
    const el = scrollRef.current;
    if (!el || !stickToBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [open, hasMessages, messages, status]);

  function handleSendCurrentInput() {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || isLimitReached) return;
    stickToBottomRef.current = true;
    setInput("");
    onSend(trimmed);
  }

  function handleSelectSuggestion(prompt: string) {
    if (isStreaming || isLimitReached) return;
    stickToBottomRef.current = true;
    onSend(prompt);
  }

  function handleNewConversation() {
    setInput("");
    stickToBottomRef.current = true;
    onReset();
  }

  if (!open) return null;

  if (!isDesktop) {
    return (
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent
          closeLabel={t("close")}
          className={cn(
            "transition-[height] duration-300 ease-out motion-reduce:transition-none",
            hasMessages ? "h-[92dvh] max-h-[92dvh]" : "h-[62dvh] min-h-[460px] max-h-[88dvh]"
          )}
        >
          <header className="flex shrink-0 items-center justify-between gap-2 px-4 pt-1 pb-2 pr-12">
            <SheetTitle className="flex items-center gap-2 text-base font-medium text-foreground">
              <BotMessageSquare className="size-4 text-primary" aria-hidden="true" />
              {t("title")}
            </SheetTitle>
            {hasMessages && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("newConversation")}
                onClick={handleNewConversation}
                className="text-muted-foreground hover:text-foreground"
              >
                <SquarePen className="size-4" aria-hidden="true" />
              </Button>
            )}
          </header>

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            data-slot="sheet-body"
            className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
          >
            {hasMessages ? (
              <AssistantMessages
                messages={messages}
                status={status}
                error={error}
                onApproveTool={onApproveTool}
                onNavigate={onNavigate}
                variant="mobile"
              />
            ) : (
              <AssistantEmptyState
                context={context}
                variant="mobile"
                onSelectPrompt={handleSelectSuggestion}
                disabled={isLimitReached}
              />
            )}
          </div>

          <AssistantComposer
            value={input}
            onChange={setInput}
            onSubmit={handleSendCurrentInput}
            onStop={onStop}
            isStreaming={isStreaming}
            hasMessages={hasMessages}
            usage={usage}
            variant="mobile"
          />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-overlay/40" />
        <DialogPrimitive.Popup
          data-slot="assistant-dialog"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-3xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border/70 bg-popover text-popover-foreground shadow-featured outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <header className="flex shrink-0 items-center justify-between gap-2 py-3.5 pr-4 pl-6">
            <DialogPrimitive.Title className="flex items-center gap-2 text-sm font-medium text-foreground">
              <BotMessageSquare className="size-4 text-primary" aria-hidden="true" />
              {t("title")}
            </DialogPrimitive.Title>
            <div className="flex items-center gap-1">
              {hasMessages && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("newConversation")}
                  title={t("newConversation")}
                  onClick={handleNewConversation}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <SquarePen className="size-4" aria-hidden="true" />
                </Button>
              )}
              <DialogPrimitive.Close
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("close")}
                    className="text-muted-foreground hover:text-foreground"
                  />
                }
              >
                <X className="size-4" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
          </header>

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            {hasMessages ? (
              <AssistantMessages
                messages={messages}
                status={status}
                error={error}
                onApproveTool={onApproveTool}
                onNavigate={onNavigate}
                variant="desktop"
              />
            ) : (
              <AssistantEmptyState
                context={context}
                variant="desktop"
                onSelectPrompt={handleSelectSuggestion}
                disabled={isLimitReached}
              />
            )}
          </div>

          <AssistantComposer
            value={input}
            onChange={setInput}
            onSubmit={handleSendCurrentInput}
            onStop={onStop}
            isStreaming={isStreaming}
            hasMessages={hasMessages}
            usage={usage}
            autoFocus
            variant="desktop"
          />
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
