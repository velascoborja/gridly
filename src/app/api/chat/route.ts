import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type UIMessage,
} from "ai";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import type { ChatScreenContext } from "@/lib/ai-chat";
import { createGridlyChatMcpBridge } from "@/lib/server/ai-mcp-bridge";
import { isAiAssistantEnabled } from "@/lib/server/ai-usage";
import {
  buildAssistantModelSettings,
  createAssistantUsageRecorder,
  gateAssistantTurn,
} from "@/lib/server/assistant-engine";
import { getSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_MESSAGES = 60;
const MAX_USER_MESSAGE_CHARS = 4000;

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

  const context: ChatScreenContext = parsed.data.context ?? {
    locale: "es",
    currentYear: null,
    currentMonth: null,
    view: "overview",
    availableYears: [],
  };

  // New user turns pass the monthly EUR cap and the scope guard first; approval
  // continuations for an already-started turn are allowed to finish cleanly.
  if (newUserTurn) {
    let gate: Awaited<ReturnType<typeof gateAssistantTurn>>;
    try {
      gate = await gateAssistantTurn(user.id, uiMessages, request.signal);
    } catch (error) {
      if (request.signal.aborted) {
        return new Response(null, { status: 499, headers: NO_STORE });
      }
      console.error("Failed to check AI monthly usage:", error);
      return Response.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE });
    }
    if (gate.status === "limit_reached") {
      return Response.json(
        { error: "monthlyLimitReached", usage: gate.usage },
        { status: 429, headers: NO_STORE }
      );
    }
    if (gate.status === "out_of_scope") {
      return buildScopeRefusalResponse(context.locale);
    }
  }

  let bridge: Awaited<ReturnType<typeof createGridlyChatMcpBridge>> | null = null;

  try {
    bridge = await createGridlyChatMcpBridge(user.id);
    const modelMessages = await convertToModelMessages(uiMessages, {
      tools: bridge.tools,
    });

    const activeBridge = bridge;

    const result = streamText({
      ...buildAssistantModelSettings({ channel: "web", context, tools: activeBridge.tools }),
      messages: modelMessages,
      abortSignal: request.signal,
      onStepEnd: createAssistantUsageRecorder(user.id, newUserTurn),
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
