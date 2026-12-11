import { gateway } from "@ai-sdk/gateway";
import { generateText, Output } from "ai";
import {
  AI_SCOPE_GUARD_TIMEOUT_MS,
  AI_SCOPE_VERDICTS,
  buildScopeGuardTranscript,
  DEFAULT_AI_SCOPE_GUARD_MODEL,
  parseScopeGuardEnabled,
  SCOPE_GUARD_INSTRUCTIONS,
  type AiScopeVerdict,
  type ScopeGuardMessageLike,
} from "@/lib/ai-scope";
import { extractStepCostUsd } from "@/lib/ai-usage";

export function isAiScopeGuardEnabled(): boolean {
  return parseScopeGuardEnabled(process.env.AI_CHAT_SCOPE_GUARD);
}

export function getAiScopeGuardModel(): string {
  return process.env.AI_CHAT_SCOPE_GUARD_MODEL?.trim() || DEFAULT_AI_SCOPE_GUARD_MODEL;
}

export interface AiScopeClassification {
  verdict: AiScopeVerdict;
  /** True when the classifier failed and the turn was let through (fail-open). */
  failedOpen: boolean;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Classifies the latest user turn with a small, cheap model. Any failure
 * (timeout, gateway error, invalid output) fails open as `in_scope` so the
 * system prompt's scope rules remain the fallback guardrail.
 */
export async function classifyAssistantScope(
  messages: ScopeGuardMessageLike[],
  abortSignal?: AbortSignal
): Promise<AiScopeClassification> {
  const signals = [AbortSignal.timeout(AI_SCOPE_GUARD_TIMEOUT_MS)];
  if (abortSignal) signals.push(abortSignal);

  try {
    const result = await generateText({
      model: gateway(getAiScopeGuardModel()),
      reasoning: "none",
      system: SCOPE_GUARD_INSTRUCTIONS,
      prompt: buildScopeGuardTranscript(messages),
      output: Output.choice({ options: [...AI_SCOPE_VERDICTS] }),
      maxOutputTokens: 64,
      abortSignal: AbortSignal.any(signals),
    });

    return {
      verdict: result.output,
      failedOpen: false,
      costUsd: extractStepCostUsd(
        result.providerMetadata as Record<string, unknown> | undefined,
        result.usage
      ),
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
    };
  } catch (error) {
    if (abortSignal?.aborted) throw error;
    console.error("AI scope guard failed, letting the turn through:", error);
    return { verdict: "in_scope", failedOpen: true, costUsd: 0, inputTokens: 0, outputTokens: 0 };
  }
}
