import { gateway } from "@ai-sdk/gateway";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  type UIMessage,
} from "ai";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ChatScreenContext } from "@/lib/ai-chat";
import { extractStepCostUsd } from "@/lib/ai-usage";
import { shouldBlockScopeVerdict } from "@/lib/ai-scope";
import { createGridlyChatMcpBridge } from "@/lib/server/ai-mcp-bridge";
import { classifyAssistantScope, isAiScopeGuardEnabled } from "@/lib/server/ai-scope-guard";
import { buildAssistantSystemPrompt } from "@/lib/server/ai-system-prompt";
import {
  getAiChatMaxOutputTokens,
  getAiChatModel,
  getAiChatReasoningEffort,
  getUserMonthlyAiUsage,
  isAiAssistantEnabled,
  recordAiUsageStep,
} from "@/lib/server/ai-usage";
import { getSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_MESSAGES = 60;
const MAX_USER_MESSAGE_CHARS = 4000;
const MAX_TOOL_STEPS = 8;

const screenContextSchema = z.object({
  locale: z.enum(["es", "en"]).default("es"),
  currentYear: z.number().int().min(1900).max(2200).nullable().default(null),
  currentMonth: z.number().int().min(1).max(12).nullable().default(null),
  view: z
    .enum(["overview", "summary", "movements", "settings", "evolution", "help"])
    .default("overview"),
  availableYears: z.array(z.number().int().min(1900).max(2200)).max(100).default([]),
});

const chatRequestSchema = z.object({
  messages: z.array(z.custom<UIMessage>((val) => Boolean(val) && typeof val === "object")).min(1).max(MAX_MESSAGES),
  context: screenContextSchema.optional(),
});

function hasOversizedUserMessage(messages: UIMessage[]): boolean {
  for (const message of messages) {
    if (message.role !== "user" || !Array.isArray(message.parts)) continue;
    let totalChars = 0;
    for (const part of message.parts) {
      if (part && typeof part === "object" && part.type === "text" && typeof part.text === "string") {
        totalChars += part.text.length;
        if (totalChars > MAX_USER_MESSAGE_CHARS) return true;
      }
    }
  }
  return false;
}

async function buildScopeRefusalResponse(locale: ChatScreenContext["locale"]): Promise<Response> {
  const t = await getTranslations({ locale, namespace: "Assistant" });
  const text = t("scopeRefusal");
  const textId = "scope-refusal";

  return createUIMessageStreamResponse({
    headers: NO_STORE,
    stream: createUIMessageStream({
      execute({ writer }) {
        writer.write({ type: "start" });
        writer.write({ type: "text-start", id: textId });
        writer.write({ type: "text-delta", id: textId, delta: text });
        writer.write({ type: "text-end", id: textId });
        writer.write({ type: "finish" });
      },
    }),
  });
}

function isNewUserTurn(messages: UIMessage[]): boolean {
  return messages.at(-1)?.role === "user";
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (!isAiAssistantEnabled()) {
    return Response.json({ error: "Assistant unavailable" }, { status: 503, headers: NO_STORE });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE });
  }

  const parsed = chatRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json({ error: "Invalid chat request" }, { status: 400, headers: NO_STORE });
  }

  const uiMessages = parsed.data.messages;
  if (hasOversizedUserMessage(uiMessages)) {
    return Response.json({ error: "Message too long" }, { status: 400, headers: NO_STORE });
  }

  const newUserTurn = isNewUserTurn(uiMessages);

  // Enforce monthly EUR cap before starting new user turns (approval continuations
  // for an already-started turn are allowed to finish cleanly).
  if (newUserTurn) {
    try {
      const usage = await getUserMonthlyAiUsage(user.id);
      if (usage.isLimitReached) {
        return Response.json(
          { error: "monthlyLimitReached", usage },
          { status: 429, headers: NO_STORE }
        );
      }
    } catch (error) {
      console.error("Failed to check AI monthly usage:", error);
      return Response.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
    }
  }

  const context: ChatScreenContext = parsed.data.context ?? {
    locale: "es",
    currentYear: null,
    currentMonth: null,
    view: "overview",
    availableYears: [],
  };

  // Scope guard: a cheap classifier screens every new user turn before the main
  // model runs. Off-topic turns get a fixed localized refusal; classifier
  // failures fail open and the system prompt's scope rules still apply.
  if (newUserTurn && isAiScopeGuardEnabled()) {
    let blocked = false;
    try {
      const scope = await classifyAssistantScope(uiMessages, request.signal);
      blocked = shouldBlockScopeVerdict(scope.verdict);
      await recordAiUsageStep(user.id, {
        costUsd: scope.costUsd,
        inputTokens: scope.inputTokens,
        outputTokens: scope.outputTokens,
        incrementRequests: blocked,
      }).catch((usageError) => {
        console.error("Failed to record AI scope guard usage:", usageError);
      });
    } catch {
      return new Response(null, { status: 499, headers: NO_STORE });
    }
    if (blocked) {
      return buildScopeRefusalResponse(context.locale);
    }
  }

  let bridge: Awaited<ReturnType<typeof createGridlyChatMcpBridge>> | null = null;

  try {
    bridge = await createGridlyChatMcpBridge(user.id);
    const modelMessages = await convertToModelMessages(uiMessages, {
      tools: bridge.tools,
    });

    const reasoningEffort = getAiChatReasoningEffort();
    let requestCounted = false;
    const activeBridge = bridge;

    const result = streamText({
      model: gateway(getAiChatModel()),
      ...(reasoningEffort ? { reasoning: reasoningEffort } : {}),
      system: buildAssistantSystemPrompt(context),
      messages: modelMessages,
      tools: activeBridge.tools,
      stopWhen: isStepCount(MAX_TOOL_STEPS),
      maxOutputTokens: getAiChatMaxOutputTokens(),
      abortSignal: request.signal,
      onStepEnd: async (event) => {
        const stepCostUsd = extractStepCostUsd(
          event.providerMetadata as Record<string, unknown> | undefined,
          event.usage
        );
        const shouldCountRequest = newUserTurn && !requestCounted;
        requestCounted = true;
        try {
          await recordAiUsageStep(user.id, {
            costUsd: stepCostUsd,
            inputTokens: event.usage?.inputTokens ?? 0,
            outputTokens: event.usage?.outputTokens ?? 0,
            incrementRequests: shouldCountRequest,
          });
        } catch (usageError) {
          console.error("Failed to record AI monthly usage:", usageError);
        }
      },
      onEnd: async () => {
        await activeBridge.close();
      },
      onAbort: async () => {
        await activeBridge.close();
      },
      onError: async ({ error }) => {
        console.error("AI chat stream error:", error);
        await activeBridge.close();
      },
    });

    // Reasoning parts travel to the client so they come back in the next turn's
    // history: some reasoning models (e.g. reflection/beam-contributor) reject a
    // conversation whose earlier assistant messages lack their reasoning. The UI
    // only renders text and tool parts, so reasoning is never shown.
    return result.toUIMessageStreamResponse({
      sendReasoning: true,
      headers: NO_STORE,
    });
  } catch (error) {
    console.error("AI chat route failed:", error);
    await bridge?.close();
    return Response.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
  }
}
