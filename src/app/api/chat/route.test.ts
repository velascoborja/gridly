import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const chatRoute = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const previewRoute = readFileSync(new URL("./preview/route.ts", import.meta.url), "utf8");
const usageRoute = readFileSync(new URL("./usage/route.ts", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../../../lib/server/ai-mcp-bridge.ts", import.meta.url), "utf8");
const previewEngine = readFileSync(new URL("../../../lib/server/ai-write-preview.ts", import.meta.url), "utf8");

test("chat route authenticates session, checks gateway enablement and monthly EUR cap before streaming", () => {
  const authIdx = chatRoute.indexOf("getSessionUser()");
  const enabledIdx = chatRoute.indexOf("isAiAssistantEnabled()");
  const usageIdx = chatRoute.indexOf("getUserMonthlyAiUsage(user.id)");
  const bridgeIdx = chatRoute.indexOf("createGridlyChatMcpBridge(user.id)");

  assert.ok(authIdx >= 0);
  assert.ok(enabledIdx > authIdx);
  assert.ok(usageIdx > enabledIdx);
  assert.ok(bridgeIdx > usageIdx);
  assert.match(chatRoute, /status: 401/);
  assert.match(chatRoute, /status: 503/);
  assert.match(chatRoute, /status: 429/);
  assert.match(chatRoute, /monthlyLimitReached/);
  assert.match(chatRoute, /Cache-Control": "no-store"/);
});

test("chat route uses Vercel AI Gateway, configurable reasoning effort, usage recording, and always closes MCP bridge", () => {
  assert.match(chatRoute, /gateway\(getAiChatModel\(\)\)/);
  assert.match(chatRoute, /getAiChatReasoningEffort\(\)/);
  assert.match(chatRoute, /getAiChatMaxOutputTokens\(\)/);
  assert.match(chatRoute, /onStepEnd:/);
  assert.match(chatRoute, /recordAiUsageStep\(user\.id/);
  assert.match(chatRoute, /onEnd:/);
  assert.match(chatRoute, /onAbort:/);
  assert.match(chatRoute, /onError:/);
  assert.match(chatRoute, /activeBridge\.close\(\)/);
  assert.match(chatRoute, /sendReasoning: false/);
});

test("MCP bridge connects in memory and fail-safe requires approval for every non-read-only tool", () => {
  assert.match(bridge, /InMemoryTransport\.createLinkedPair\(\)/);
  assert.match(bridge, /createGridlyMcpServer\(userId, "write"\)/);
  assert.match(bridge, /createMCPClient\(/);
  assert.match(bridge, /protocolVersionDiscovery: false/);
  assert.match(bridge, /annotations\?\.readOnlyHint === true/);
  assert.match(bridge, /needsApproval: true/);
});

test("preview and usage routes require authentication, disable caching, and preview never writes", () => {
  for (const source of [previewRoute, usageRoute]) {
    assert.match(source, /getSessionUser\(\)/);
    assert.match(source, /status: 401/);
    assert.match(source, /Cache-Control": "no-store"/);
  }
  assert.match(previewRoute, /isWriteMcpTool/);
  assert.doesNotMatch(previewEngine, /\.(insert|update|delete)\(/, "write preview must be strictly read-only");
  assert.doesNotMatch(previewEngine, /withFinancialTransaction/, "write preview must not open write transactions");
});
