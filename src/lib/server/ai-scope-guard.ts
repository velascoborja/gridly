import { gateway } from "@ai-sdk/gateway";
import { generateText } from "ai";
import {
  AI_SCOPE_GUARD_TIMEOUT_MS,
  buildScopeGuardTranscript,
  parseScopeGuardEnabled,
  parseScopeVerdict,
  resolveScopeGuardModel,
  SCOPE_GUARD_INSTRUCTIONS,
  type AiScopeVerdict,
  type ScopeGuardMessageLike,
} from "@/lib/ai-scope";
import { extractStepCostUsd } from "@/lib/ai-usage";

export function isAiScopeGuardEnabled(): boolean {
  return parseScopeGuardEnabled(process.env.AI_CHAT_SCOPE_GUARD);
}

export function getAiScopeGuardModel(): string {
  return resolveScopeGuardModel(process.env.AI_CHAT_SCOPE_GUARD_MODEL);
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
      // Deterministic verdicts: the same message should always get the same answer.
      temperature: 0,
      system: SCOPE_GUARD_INSTRUCTIONS,
      prompt: buildScopeGuardTranscript(messages),
      maxOutputTokens: 16,
      // A retry (e.g. after a rate limit) would delay the user's answer; fail open instead.
      maxRetries: 0,
      abortSignal: AbortSignal.any(signals),
    });

    const verdict = parseScopeVerdict(result.text);
    if (!verdict) {
      console.error("AI scope guard returned an unreadable verdict, letting the turn through:", result.text.slice(0, 80));
    }

    return {
      verdict: verdict ?? "in_scope",
      failedOpen: verdict === null,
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
