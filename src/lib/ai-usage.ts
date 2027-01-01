export const AI_REASONING_EFFORTS = [
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
] as const;

export type AiReasoningEffort = (typeof AI_REASONING_EFFORTS)[number];

export const DEFAULT_AI_CHAT_MODEL = "openai/gpt-6-luna";
export const DEFAULT_AI_TRANSCRIPTION_MODEL = "deepgram/nova-3";
export const DEFAULT_AI_REASONING_EFFORT: AiReasoningEffort = "xhigh";
export const DEFAULT_AI_STATEMENT_REASONING_EFFORT: AiReasoningEffort = "low";
export const DEFAULT_AI_MAX_OUTPUT_TOKENS = 16384;
export const DEFAULT_AI_MONTHLY_LIMIT_EUR = 2.0;
export const DEFAULT_AI_USD_TO_EUR = 0.92;

// Conservative fallback rates used only if gateway omits cost metadata.
const FALLBACK_INPUT_USD_PER_MILLION = 1.0;
const FALLBACK_OUTPUT_USD_PER_MILLION = 5.0;
const FALLBACK_TRANSCRIPTION_USD_PER_MINUTE = 0.006;

const DISABLED_FLAG_VALUES = new Set(["off", "false", "0", "no", "disabled", "none"]);

export interface AiUsageSnapshot {
  enabled: boolean;
  model: string;
  monthKey: string;
  usedEur: number;
  limitEur: number | null;
  remainingEur: number | null;
  percentUsed: number | null;
  isLimitReached: boolean;
  requestCount: number;
  inputTokens: number;
  outputTokens: number;
  resetsAt: string;
}

export function getUtcMonthKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getNextUtcMonthStartIso(date: Date = new Date()): string {
  const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return next.toISOString();
}

export function parseMonthlyLimitEur(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return DEFAULT_AI_MONTHLY_LIMIT_EUR;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "unlimited" || normalized === "none") return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return DEFAULT_AI_MONTHLY_LIMIT_EUR;
  if (parsed === 0) return null;
  return Math.round(parsed * 100) / 100;
}

export function parseUsdToEurRate(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_AI_USD_TO_EUR;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_AI_USD_TO_EUR;
  return parsed;
}

export function parseReasoningEffort(raw: string | undefined): AiReasoningEffort | undefined {
  if (raw === undefined || raw.trim() === "") return DEFAULT_AI_REASONING_EFFORT;
  const normalized = raw.trim().toLowerCase();
  if ((AI_REASONING_EFFORTS as readonly string[]).includes(normalized)) {
    return normalized as AiReasoningEffort;
  }
  return DEFAULT_AI_REASONING_EFFORT;
}

export function parseMaxOutputTokens(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_AI_MAX_OUTPUT_TOKENS;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < 256) return DEFAULT_AI_MAX_OUTPUT_TOKENS;
  return parsed;
}

/**
 * Resolves `AI_TRANSCRIPTION_MODEL`: returns null when explicitly disabled
 * (`off`/`false`/`0`/`no`/`disabled`/`none`), otherwise the trimmed slug or
 * `DEFAULT_AI_TRANSCRIPTION_MODEL`.
 */
export function parseTranscriptionModel(raw: string | undefined): string | null {
  if (raw === undefined || raw.trim() === "") return DEFAULT_AI_TRANSCRIPTION_MODEL;
  const trimmed = raw.trim();
  if (DISABLED_FLAG_VALUES.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

function parseNonNegativeNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function extractGatewayCostUsd(providerMetadata: Record<string, unknown> | undefined): number | null {
  const gatewayMeta =
    providerMetadata && typeof providerMetadata.gateway === "object" && providerMetadata.gateway !== null
      ? (providerMetadata.gateway as Record<string, unknown>)
      : undefined;

  const directCost = parseNonNegativeNumber(gatewayMeta?.cost);
  const marketCost = parseNonNegativeNumber(gatewayMeta?.marketCost);

  if (directCost !== null && directCost > 0) return directCost;
  if (marketCost !== null && marketCost > 0) return marketCost;
  if (directCost === 0 && marketCost === 0) return 0;
  return null;
}

export interface StepUsageLike {
  inputTokens?: number;
  outputTokens?: number;
}

export function extractStepCostUsd(
  providerMetadata: Record<string, unknown> | undefined,
  usage: StepUsageLike | undefined
): number {
  const gatewayCost = extractGatewayCostUsd(providerMetadata);
  if (gatewayCost !== null) return gatewayCost;

  const inputTokens = Math.max(0, usage?.inputTokens ?? 0);
  const outputTokens = Math.max(0, usage?.outputTokens ?? 0);
  if (inputTokens === 0 && outputTokens === 0) return 0;

  return (
    (inputTokens * FALLBACK_INPUT_USD_PER_MILLION) / 1_000_000 +
    (outputTokens * FALLBACK_OUTPUT_USD_PER_MILLION) / 1_000_000
  );
}

/**
 * Extracts transcription cost in USD: prefers AI Gateway cost metadata, falling
 * back to a conservative per-minute rate based on audio duration (rounded up
 * to whole seconds).
 */
export function extractTranscriptionCostUsd(
  providerMetadata: Record<string, unknown> | undefined,
  durationInSeconds: number | undefined
): number {
  const gatewayCost = extractGatewayCostUsd(providerMetadata);
  if (gatewayCost !== null) return gatewayCost;

  if (typeof durationInSeconds !== "number" || !Number.isFinite(durationInSeconds) || durationInSeconds <= 0) {
    return 0;
  }
  const billedSeconds = Math.ceil(durationInSeconds);
  return (billedSeconds / 60) * FALLBACK_TRANSCRIPTION_USD_PER_MINUTE;
}

export function roundCostEur(amount: number): number {
  return Math.round(amount * 10000) / 10000;
}

export function buildUsageSnapshot(params: {
  enabled: boolean;
  model: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
  limitEur: number | null;
  usdToEur: number;
  now?: Date;
}): AiUsageSnapshot {
  const now = params.now ?? new Date();
  const safeCostUsd = Math.max(0, Number.isFinite(params.costUsd) ? params.costUsd : 0);
  const usedEur = roundCostEur(safeCostUsd * params.usdToEur);
  const limitEur = params.limitEur;
  const remainingEur = limitEur === null ? null : Math.max(0, roundCostEur(limitEur - usedEur));
  const percentUsed =
    limitEur === null || limitEur <= 0
      ? null
      : Math.min(100, Math.round((usedEur / limitEur) * 1000) / 10);

  return {
    enabled: params.enabled,
    model: params.model,
    monthKey: getUtcMonthKey(now),
    usedEur,
    limitEur,
    remainingEur,
    percentUsed,
    isLimitReached: limitEur !== null && usedEur >= limitEur,
    requestCount: Math.max(0, params.requestCount),
    inputTokens: Math.max(0, params.inputTokens),
    outputTokens: Math.max(0, params.outputTokens),
    resetsAt: getNextUtcMonthStartIso(now),
  };
}
