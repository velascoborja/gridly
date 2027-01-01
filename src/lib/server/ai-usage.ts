import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { aiMonthlyUsage } from "@/db/schema";
import {
  buildUsageSnapshot,
  DEFAULT_AI_CHAT_MODEL,
  DEFAULT_AI_STATEMENT_REASONING_EFFORT,
  getUtcMonthKey,
  parseMaxOutputTokens,
  parseMonthlyLimitEur,
  parseReasoningEffort,
  parseTranscriptionModel,
  parseUsdToEurRate,
  type AiReasoningEffort,
  type AiUsageSnapshot,
} from "@/lib/ai-usage";

export function isAiAssistantEnabled(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim());
}

export function getAiChatModel(): string {
  return process.env.AI_CHAT_MODEL?.trim() || DEFAULT_AI_CHAT_MODEL;
}

export function getAiTranscriptionModel(): string | null {
  return parseTranscriptionModel(process.env.AI_TRANSCRIPTION_MODEL);
}

export function getAiChatReasoningEffort(): AiReasoningEffort | undefined {
  return parseReasoningEffort(process.env.AI_CHAT_REASONING_EFFORT);
}

export function getAiStatementModel(): string {
  return process.env.AI_STATEMENT_MODEL?.trim() || getAiChatModel();
}

export function getAiStatementReasoningEffort(): AiReasoningEffort | undefined {
  const raw = process.env.AI_STATEMENT_REASONING_EFFORT;
  if (raw === undefined || raw.trim() === "") {
    return DEFAULT_AI_STATEMENT_REASONING_EFFORT;
  }
  return parseReasoningEffort(raw);
}

export function getAiChatMaxOutputTokens(): number {
  return parseMaxOutputTokens(process.env.AI_CHAT_MAX_OUTPUT_TOKENS);
}

export function getAiChatMonthlyLimitEur(): number | null {
  return parseMonthlyLimitEur(process.env.AI_CHAT_MONTHLY_LIMIT_EUR);
}

export function getAiChatUsdToEurRate(): number {
  return parseUsdToEurRate(process.env.AI_CHAT_USD_TO_EUR);
}

export async function getUserMonthlyAiUsage(userId: string, now: Date = new Date()): Promise<AiUsageSnapshot> {
  const enabled = isAiAssistantEnabled();
  const model = getAiChatModel();
  const limitEur = getAiChatMonthlyLimitEur();
  const usdToEur = getAiChatUsdToEurRate();
  const monthKey = getUtcMonthKey(now);

  const rows = await db
    .select({
      costUsd: aiMonthlyUsage.costUsd,
      inputTokens: aiMonthlyUsage.inputTokens,
      outputTokens: aiMonthlyUsage.outputTokens,
      requestCount: aiMonthlyUsage.requestCount,
    })
    .from(aiMonthlyUsage)
    .where(and(eq(aiMonthlyUsage.userId, userId), eq(aiMonthlyUsage.monthKey, monthKey)))
    .limit(1);

  const row = rows[0];
  return buildUsageSnapshot({
    enabled,
    model,
    costUsd: row ? Number(row.costUsd) : 0,
    inputTokens: row?.inputTokens ?? 0,
    outputTokens: row?.outputTokens ?? 0,
    requestCount: row?.requestCount ?? 0,
    limitEur,
    usdToEur,
    now,
  });
}

export interface RecordAiUsageDelta {
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  incrementRequests?: boolean;
}

export async function recordAiUsageStep(
  userId: string,
  delta: RecordAiUsageDelta,
  now: Date = new Date()
): Promise<void> {
  const safeCost = Math.max(0, Number.isFinite(delta.costUsd) ? delta.costUsd : 0);
  const safeInput = Math.max(0, Math.round(delta.inputTokens || 0));
  const safeOutput = Math.max(0, Math.round(delta.outputTokens || 0));
  const reqDelta = delta.incrementRequests ? 1 : 0;

  if (safeCost === 0 && safeInput === 0 && safeOutput === 0 && reqDelta === 0) return;

  const monthKey = getUtcMonthKey(now);
  const costFormatted = safeCost.toFixed(6);

  await db
    .insert(aiMonthlyUsage)
    .values({
      userId,
      monthKey,
      costUsd: costFormatted,
      inputTokens: safeInput,
      outputTokens: safeOutput,
      requestCount: reqDelta,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [aiMonthlyUsage.userId, aiMonthlyUsage.monthKey],
      set: {
        costUsd: sql`(${aiMonthlyUsage.costUsd} + ${costFormatted}::numeric)`,
        inputTokens: sql`${aiMonthlyUsage.inputTokens} + ${safeInput}`,
        outputTokens: sql`${aiMonthlyUsage.outputTokens} + ${safeOutput}`,
        requestCount: sql`${aiMonthlyUsage.requestCount} + ${reqDelta}`,
        updatedAt: now,
      },
    });
}
