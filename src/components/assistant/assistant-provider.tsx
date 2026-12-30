"use client";

import dynamic from "next/dynamic";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocale } from "next-intl";
import { useRouter } from "@/i18n/routing";
import {
  extractAffectedYearsFromWrite,
  getToolNameFromPart,
  isHistoricalYearWriteTool,
  isWriteMcpTool,
  parseMcpToolOutput,
  type ChatScreenContext,
  type ResolvedGridlyLink,
} from "@/lib/ai-chat";
import type { AiUsageSnapshot } from "@/lib/ai-usage";
import {
  buildEvolutionHref,
  buildSettingsHref,
  buildYearMonthHref,
  buildYearMovementsHref,
  buildYearSummaryHref,
} from "@/lib/year-routes";

const AssistantSurface = dynamic(
  () => import("./assistant-surface").then((module) => module.AssistantSurface),
  { ssr: false }
);

export interface AssistantPageRegistration {
  userId: string;
  currentYear: number | null;
  currentMonth: number | null;
  view: ChatScreenContext["view"];
  availableYears: number[];
  onDataMutated?: (info: { years: number[]; tagCreated: boolean }) => void;
  onNavigateInYear?: (link: ResolvedGridlyLink) => boolean;
  onAssistantOpening?: () => void;
}

interface AssistantContextValue {
  enabled: boolean;
  open: boolean;
  openAssistant: () => void;
  closeAssistant: () => void;
  toggleAssistant: () => void;
  registerPage: (registration: AssistantPageRegistration) => () => void;
}

const AssistantContext = createContext<AssistantContextValue | null>(null);

export function useAssistant(): AssistantContextValue | null {
  return useContext(AssistantContext);
}

interface Props {
  enabled: boolean;
  children: ReactNode;
}

function createMutableBox<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

export function AssistantProvider({ enabled, children }: Props) {
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [activeUserId, setActiveUserId] = useState<string | null>(null);
  const [usage, setUsage] = useState<AiUsageSnapshot | null>(null);
  const [screenContext, setScreenContext] = useState<ChatScreenContext>({
    locale: locale === "en" ? "en" : "es",
    currentYear: null,
    currentMonth: null,
    view: "overview",
    availableYears: [],
  });

  const [contextBox] = useState(() =>
    createMutableBox<ChatScreenContext>({
      locale: locale === "en" ? "en" : "es",
      currentYear: null,
      currentMonth: null,
      view: "overview",
      availableYears: [],
    })
  );
  useEffect(() => {
    contextBox.set(screenContext);
  }, [contextBox, screenContext]);

  const pageCallbacksRef = useRef<{
    onDataMutated?: AssistantPageRegistration["onDataMutated"];
    onNavigateInYear?: AssistantPageRegistration["onNavigateInYear"];
    onAssistantOpening?: AssistantPageRegistration["onAssistantOpening"];
  }>({});

  const processedWriteToolIdsRef = useRef<Set<string>>(new Set());
  const previousUserIdRef = useRef<string | null>(null);

  const refreshUsage = useCallback(async () => {
    if (!enabled) return;
    try {
      const response = await fetch("/api/chat/usage", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as AiUsageSnapshot;
      setUsage(data);
    } catch {
      // Usage fetch is best-effort; server still enforces the cap.
    }
  }, [enabled]);

  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({ context: contextBox.get() }),
      })
  );

  const {
    messages,
    setMessages,
    sendMessage,
    addToolApprovalResponse,
    stop,
    status,
    error,
    clearError,
  } = useChat({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: () => {
      void refreshUsage();
    },
    onError: () => {
      void refreshUsage();
    },
  });

  // Fetch usage snapshot once an authenticated page registers.
  useEffect(() => {
    if (!enabled || !activeUserId) return;
    let active = true;
    async function loadUsage() {
      try {
        const response = await fetch("/api/chat/usage", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as AiUsageSnapshot;
        if (active) setUsage(data);
      } catch {
        // Usage fetch is best-effort; server still enforces the cap.
      }
    }
    void loadUsage();
    return () => {
      active = false;
    };
  }, [enabled, activeUserId]);

  // Detect newly completed MCP write tools and notify the active page to refresh data.
  useEffect(() => {
    const newlyMutatedYears = new Set<number>();
    let tagCreated = false;
    let hasNewMutation = false;
    let hasHistoricalMutation = false;

    for (const message of messages) {
      if (message.role !== "assistant" || !Array.isArray(message.parts)) continue;
      for (const part of message.parts) {
        if (!part || typeof part !== "object") continue;
        const candidate = part as {
          type: string;
          toolName?: string;
          toolCallId?: string;
          state?: string;
          input?: unknown;
          output?: unknown;
        };
        if (candidate.state !== "output-available" || !candidate.toolCallId) continue;
        const toolName = getToolNameFromPart(candidate);
        if (!toolName || !isWriteMcpTool(toolName)) continue;
        if (processedWriteToolIdsRef.current.has(candidate.toolCallId)) continue;

        processedWriteToolIdsRef.current.add(candidate.toolCallId);
        const parsed = parseMcpToolOutput(candidate.output);
        if (parsed.isError) continue;

        if (isHistoricalYearWriteTool(toolName)) {
          hasHistoricalMutation = true;
          hasNewMutation = true;
          continue;
        }

        const affected = extractAffectedYearsFromWrite(toolName, candidate.input, candidate.output);
        for (const year of affected.years) newlyMutatedYears.add(year);
        if (affected.tagCreated) tagCreated = true;
        hasNewMutation = true;
      }
    }

    if (!hasNewMutation) return;

    if (hasHistoricalMutation) {
      router.refresh();
    }
    if (newlyMutatedYears.size > 0 || tagCreated) {
      const info = { years: [...newlyMutatedYears].sort((a, b) => a - b), tagCreated };
      if (pageCallbacksRef.current.onDataMutated) {
        pageCallbacksRef.current.onDataMutated(info);
      } else if (!hasHistoricalMutation) {
        router.refresh();
      }
    } else if (!hasHistoricalMutation) {
      const info = { years: [], tagCreated: false };
      if (pageCallbacksRef.current.onDataMutated) {
        pageCallbacksRef.current.onDataMutated(info);
      } else {
        router.refresh();
      }
    }
  }, [messages, router]);

  const openAssistant = useCallback(() => {
    if (!enabled || !activeUserId) return;
    pageCallbacksRef.current.onAssistantOpening?.();
    setOpen(true);
    void refreshUsage();
  }, [enabled, activeUserId, refreshUsage]);

  const closeAssistant = useCallback(() => {
    setOpen(false);
  }, []);

  const toggleAssistant = useCallback(() => {
    if (!enabled || !activeUserId) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        pageCallbacksRef.current.onAssistantOpening?.();
        void refreshUsage();
      }
      return next;
    });
  }, [enabled, activeUserId, refreshUsage]);

  // Global Cmd+J / Ctrl+J shortcut across all authenticated views.
  useEffect(() => {
    if (!enabled || !activeUserId) return;

    function handleKeyDown(event: KeyboardEvent) {
      const active = document.activeElement;
      const isTyping =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      if (isTyping) return;

      const meta = event.metaKey || event.ctrlKey;
      if (!meta || event.shiftKey || event.altKey) return;
      if (event.key.toLowerCase() !== "j") return;

      event.preventDefault();
      toggleAssistant();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, activeUserId, toggleAssistant]);

  const registerPage = useCallback(
    (registration: AssistantPageRegistration) => {
      if (previousUserIdRef.current && previousUserIdRef.current !== registration.userId) {
        setMessages([]);
        processedWriteToolIdsRef.current.clear();
        setOpen(false);
      }
      previousUserIdRef.current = registration.userId;
      setActiveUserId(registration.userId);
      setScreenContext({
        locale: locale === "en" ? "en" : "es",
        currentYear: registration.currentYear,
        currentMonth: registration.currentMonth,
        view: registration.view,
        availableYears: registration.availableYears,
      });
      pageCallbacksRef.current = {
        onDataMutated: registration.onDataMutated,
        onNavigateInYear: registration.onNavigateInYear,
        onAssistantOpening: registration.onAssistantOpening,
      };

      return () => {
        pageCallbacksRef.current = {};
      };
    },
    [locale, setMessages]
  );

  const handleSend = useCallback(
    (text: string) => {
      clearError();
      void sendMessage({ text });
    },
    [clearError, sendMessage]
  );

  const handleReset = useCallback(() => {
    stop();
    clearError();
    setMessages([]);
    processedWriteToolIdsRef.current.clear();
  }, [clearError, setMessages, stop]);

  const handleApproveTool = useCallback(
    (approvalId: string, approved: boolean, reason?: string) => {
      void addToolApprovalResponse({
        id: approvalId,
        approved,
        ...(reason ? { reason } : {}),
      });
    },
    [addToolApprovalResponse]
  );

  const handleNavigate = useCallback(
    (link: ResolvedGridlyLink) => {
      setOpen(false);
      if (pageCallbacksRef.current.onNavigateInYear?.(link)) {
        return;
      }

      const { parsed } = link;
      if (parsed.view === "evolution") {
        router.push(buildEvolutionHref(undefined));
      } else if (parsed.view === "settings") {
        router.push(buildSettingsHref(""));
      } else if (parsed.view === "summary" && parsed.year !== null) {
        router.push(buildYearSummaryHref(undefined, parsed.year));
      } else if (parsed.view === "movements" && parsed.year !== null) {
        router.push(buildYearMovementsHref(undefined, parsed.year));
      } else if (parsed.view === "overview" && parsed.year !== null && parsed.month !== null) {
        router.push(buildYearMonthHref(undefined, parsed.year, parsed.month));
      }
    },
    [router]
  );

  const value = useMemo<AssistantContextValue>(
    () => ({
      enabled,
      open,
      openAssistant,
      closeAssistant,
      toggleAssistant,
      registerPage,
    }),
    [enabled, open, openAssistant, closeAssistant, toggleAssistant, registerPage]
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}
      {enabled && activeUserId && open && (
        <AssistantSurface
          open={open}
          onOpenChange={setOpen}
          messages={messages}
          status={status}
          error={error}
          context={screenContext}
          usage={usage}
          onSend={handleSend}
          onStop={stop}
          onReset={handleReset}
          onApproveTool={handleApproveTool}
          onNavigate={handleNavigate}
        />
      )}
    </AssistantContext.Provider>
  );
}
