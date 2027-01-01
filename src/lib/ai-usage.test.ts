import test from "node:test";
import assert from "node:assert/strict";
import {
  buildUsageSnapshot,
  DEFAULT_AI_MAX_OUTPUT_TOKENS,
  DEFAULT_AI_MONTHLY_LIMIT_EUR,
  DEFAULT_AI_REASONING_EFFORT,
  DEFAULT_AI_TRANSCRIPTION_MODEL,
  DEFAULT_AI_USD_TO_EUR,
  extractStepCostUsd,
  extractTranscriptionCostUsd,
  getNextUtcMonthStartIso,
  getUtcMonthKey,
  parseMaxOutputTokens,
  parseMonthlyLimitEur,
  parseReasoningEffort,
  parseTranscriptionModel,
  parseUsdToEurRate,
} from "./ai-usage.ts";

test("getUtcMonthKey and getNextUtcMonthStartIso handle normal months and year rollover", () => {
  const nov = new Date("2026-11-18T14:30:00.000Z");
  assert.equal(getUtcMonthKey(nov), "2026-11");
  assert.equal(getNextUtcMonthStartIso(nov), "2026-12-01T00:00:00.000Z");

  const dec = new Date("2026-12-31T23:59:59.000Z");
  assert.equal(getUtcMonthKey(dec), "2026-12");
  assert.equal(getNextUtcMonthStartIso(dec), "2027-01-01T00:00:00.000Z");
});

test("env parsers handle defaults, valid overrides, disable flags, and invalid inputs", () => {
  assert.equal(parseMonthlyLimitEur(undefined), DEFAULT_AI_MONTHLY_LIMIT_EUR);
  assert.equal(parseMonthlyLimitEur("3.5"), 3.5);
  assert.equal(parseMonthlyLimitEur("0"), null);
  assert.equal(parseMonthlyLimitEur("unlimited"), null);
  assert.equal(parseMonthlyLimitEur("-5"), DEFAULT_AI_MONTHLY_LIMIT_EUR);
  assert.equal(parseMonthlyLimitEur("abc"), DEFAULT_AI_MONTHLY_LIMIT_EUR);

  assert.equal(parseUsdToEurRate(undefined), DEFAULT_AI_USD_TO_EUR);
  assert.equal(parseUsdToEurRate("0.95"), 0.95);
  assert.equal(parseUsdToEurRate("0"), DEFAULT_AI_USD_TO_EUR);

  assert.equal(parseReasoningEffort(undefined), DEFAULT_AI_REASONING_EFFORT);
  assert.equal(parseReasoningEffort("xhigh"), "xhigh");
  assert.equal(parseReasoningEffort("MEDIUM"), "medium");
  assert.equal(parseReasoningEffort("invalid"), DEFAULT_AI_REASONING_EFFORT);

  assert.equal(parseMaxOutputTokens(undefined), DEFAULT_AI_MAX_OUTPUT_TOKENS);
  assert.equal(parseMaxOutputTokens("8192"), 8192);
  assert.equal(parseMaxOutputTokens("10"), DEFAULT_AI_MAX_OUTPUT_TOKENS);

  assert.equal(parseTranscriptionModel(undefined), DEFAULT_AI_TRANSCRIPTION_MODEL);
  assert.equal(parseTranscriptionModel("  "), DEFAULT_AI_TRANSCRIPTION_MODEL);
  assert.equal(parseTranscriptionModel("openai/gpt-transcribe"), "openai/gpt-transcribe");
  for (const off of ["off", "OFF", "false", "0", "no", "disabled", "none"]) {
    assert.equal(parseTranscriptionModel(off), null, off);
  }
});

test("extractStepCostUsd prefers gateway cost, falls back to marketCost for BYOK, then tokens", () => {
  assert.equal(
    extractStepCostUsd({ gateway: { cost: "0.0125", marketCost: "0.02" } }, { inputTokens: 100, outputTokens: 100 }),
    0.0125
  );
  // BYOK reports cost: "0" and real marketCost
  assert.equal(
    extractStepCostUsd({ gateway: { cost: "0", marketCost: "0.018" } }, { inputTokens: 100, outputTokens: 100 }),
    0.018
  );
  // Missing gateway metadata falls back to conservative token pricing
  const fallback = extractStepCostUsd(undefined, { inputTokens: 1_000_000, outputTokens: 200_000 });
  assert.equal(fallback, 2);
});

test("extractTranscriptionCostUsd prefers gateway cost and falls back to duration pricing", () => {
  assert.equal(extractTranscriptionCostUsd({ gateway: { cost: "0.0012" } }, 15), 0.0012);
  assert.equal(extractTranscriptionCostUsd({ gateway: { cost: "0", marketCost: "0.0015" } }, 15), 0.0015);
  // 29.2s rounds up to 30s = 0.5 min at $0.006/min = $0.003
  assert.equal(extractTranscriptionCostUsd(undefined, 29.2), 0.003);
  assert.equal(extractTranscriptionCostUsd(undefined, 0), 0);
  assert.equal(extractTranscriptionCostUsd(undefined, undefined), 0);
});

test("buildUsageSnapshot computes EUR spend, remaining budget, and limit status", () => {
  const now = new Date("2026-11-15T10:00:00.000Z");
  const under = buildUsageSnapshot({
    enabled: true,
    model: "openai/gpt-6-luna",
    costUsd: 1.0,
    inputTokens: 10_000,
    outputTokens: 5_000,
    requestCount: 4,
    limitEur: 2.0,
    usdToEur: 0.92,
    now,
  });

  assert.equal(under.usedEur, 0.92);
  assert.equal(under.remainingEur, 1.08);
  assert.equal(under.percentUsed, 46);
  assert.equal(under.isLimitReached, false);
  assert.equal(under.monthKey, "2026-11");
  assert.equal(under.resetsAt, "2026-12-01T00:00:00.000Z");

  const over = buildUsageSnapshot({
    enabled: true,
    model: "openai/gpt-6-luna",
    costUsd: 2.5,
    inputTokens: 30_000,
    outputTokens: 15_000,
    requestCount: 12,
    limitEur: 2.0,
    usdToEur: 0.92,
    now,
  });

  assert.equal(over.usedEur, 2.3);
  assert.equal(over.remainingEur, 0);
  assert.equal(over.percentUsed, 100);
  assert.equal(over.isLimitReached, true);

  const unlimited = buildUsageSnapshot({
    enabled: true,
    model: "openai/gpt-6-luna",
    costUsd: 50,
    inputTokens: 100,
    outputTokens: 100,
    requestCount: 1,
    limitEur: null,
    usdToEur: 0.92,
    now,
  });
  assert.equal(unlimited.limitEur, null);
  assert.equal(unlimited.remainingEur, null);
  assert.equal(unlimited.percentUsed, null);
  assert.equal(unlimited.isLimitReached, false);
});
