import { gateway } from "@ai-sdk/gateway";
import { isStepCount, type ToolSet } from "ai";
import type { AssistantChannel, ChatScreenContext } from "@/lib/ai-chat";
import { shouldBlockScopeVerdict, type ScopeGuardMessageLike } from "@/lib/ai-scope";
import { extractStepCostUsd, type AiUsageSnapshot, type StepUsageLike } from "@/lib/ai-usage";
import { classifyAssistantScope, isAiScopeGuardEnabled } from "@/lib/server/ai-scope-guard";
import { buildAssistantSystemPrompt } from "@/lib/server/ai-system-prompt";
import {
  getAiChatMaxOutputTokens,
  getAiChatModel,
  getAiChatReasoningEffort,
  getUserMonthlyAiUsage,
  recordAiUsageStep,
} from "@/lib/server/ai-usage";

// Shared by every assistant channel (in-app chat, Telegram): the monthly cap and
// scope guard that run before a new user turn, the model settings, and per-step
// usage recording. See docs/features/ai-assistant.md.

const MAX_TOOL_STEPS = 8;

export type AssistantGateResult =
  | { status: "allowed" }
  | { status: "limit_reached"; usage: AiUsageSnapshot }
  | { status: "out_of_scope" };

/**
 * Runs before a new user turn: the monthly EUR cap first, then the scope guard
 * (when enabled). The guard's cost is recorded, counting the turn as a request
 * only when it blocks. Throws if `abortSignal` aborts or the usage read fails.
 */
export async function gateAssistantTurn(
  userId: string,
  scopeMessages: ScopeGuardMessageLike[],
  abortSignal?: AbortSignal
): Promise<AssistantGateResult> {
  const usage = await getUserMonthlyAiUsage(userId);
  if (usage.isLimitReached) {
    return { status: "limit_reached", usage };
  }

  if (!isAiScopeGuardEnabled()) {
    return { status: "allowed" };
  }

  // Off-topic turns get a fixed localized refusal; classifier failures fail open
  // and the system prompt's scope rules still apply.
  const scope = await classifyAssistantScope(scopeMessages, abortSignal);
  const blocked = shouldBlockScopeVerdict(scope.verdict);
  await recordAiUsageStep(userId, {
    costUsd: scope.costUsd,
    inputTokens: scope.inputTokens,
    outputTokens: scope.outputTokens,
    incrementRequests: blocked,
  }).catch((usageError) => {
    console.error("Failed to record AI scope guard usage:", usageError);
  });

  return blocked ? { status: "out_of_scope" } : { status: "allowed" };
}

export function buildAssistantModelSettings(input: {
  channel: AssistantChannel;
  context: ChatScreenContext;
  tools: ToolSet;
}) {
  const reasoningEffort = getAiChatReasoningEffort();
  return {
    model: gateway(getAiChatModel()),
    ...(reasoningEffort ? { reasoning: reasoningEffort } : {}),
    system: buildAssistantSystemPrompt(input.context, new Date(), input.channel),
    tools: input.tools,
    stopWhen: isStepCount(MAX_TOOL_STEPS),
    maxOutputTokens: getAiChatMaxOutputTokens(),
  };
}

export type AssistantModelSettings = ReturnType<typeof buildAssistantModelSettings>;

interface AssistantStepUsage {
  providerMetadata?: unknown;
  usage?: StepUsageLike;
}

/**
 * Returns a step-end callback that records each step's cost and tokens. When
 * `countRequest` is true, the first step also counts the turn as one request.
 * Recording failures are logged, never thrown.
 */
export function createAssistantUsageRecorder(userId: string, countRequest: boolean) {
  let requestCounted = false;
  return async (step: AssistantStepUsage): Promise<void> => {
    const stepCostUsd = extractStepCostUsd(
      step.providerMetadata as Record<string, unknown> | undefined,
      step.usage
    );
    const incrementRequests = countRequest && !requestCounted;
    requestCounted = true;
    try {
      await recordAiUsageStep(userId, {
        costUsd: stepCostUsd,
        inputTokens: step.usage?.inputTokens ?? 0,
        outputTokens: step.usage?.outputTokens ?? 0,
        incrementRequests,
      });
    } catch (usageError) {
      console.error("Failed to record AI monthly usage:", usageError);
    }
  };
}
