import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const engine = readFileSync(new URL("./assistant-engine.ts", import.meta.url), "utf8");

test("gate checks the monthly EUR cap before the scope guard", () => {
  const usageIdx = engine.indexOf("getUserMonthlyAiUsage(userId)");
  const guardIdx = engine.indexOf("classifyAssistantScope(scopeMessages, abortSignal)");
  assert.ok(usageIdx >= 0);
  assert.ok(guardIdx > usageIdx, "scope guard runs after the monthly cap check");
  assert.match(engine, /isLimitReached/);
  assert.match(engine, /status: "limit_reached"/);
  assert.match(engine, /isAiScopeGuardEnabled\(\)/);
  assert.match(engine, /shouldBlockScopeVerdict\(scope\.verdict\)/);
  assert.match(engine, /status: "out_of_scope"/);
  assert.match(engine, /recordAiUsageStep\(userId, \{\s*costUsd: scope\.costUsd/);
  assert.match(engine, /incrementRequests: blocked/);
});

test("model settings use the gateway, configurable reasoning and the step cap", () => {
  assert.match(engine, /gateway\(getAiChatModel\(\)\)/);
  assert.match(engine, /getAiChatReasoningEffort\(\)/);
  assert.match(engine, /getAiChatMaxOutputTokens\(\)/);
  assert.match(engine, /isStepCount\(MAX_TOOL_STEPS\)/);
  assert.match(engine, /MAX_TOOL_STEPS = 8/);
  assert.match(engine, /buildAssistantSystemPrompt\(/);
});

test("usage recorder prices each step and counts the request only once", () => {
  assert.match(engine, /extractStepCostUsd\(/);
  assert.match(engine, /recordAiUsageStep\(userId, \{\s*costUsd: stepCostUsd/);
  assert.match(engine, /const incrementRequests = countRequest && !requestCounted;\s*requestCounted = true;/);
  assert.match(engine, /console\.error\("Failed to record AI monthly usage:"/);
});
