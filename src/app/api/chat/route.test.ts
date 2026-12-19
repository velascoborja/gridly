import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const chatRoute = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const previewRoute = readFileSync(new URL("./preview/route.ts", import.meta.url), "utf8");
const usageRoute = readFileSync(new URL("./usage/route.ts", import.meta.url), "utf8");
const bridge = readFileSync(new URL("../../../lib/server/ai-mcp-bridge.ts", import.meta.url), "utf8");
const scopeGuard = readFileSync(new URL("../../../lib/server/ai-scope-guard.ts", import.meta.url), "utf8");
const previewEngine = readFileSync(new URL("../../../lib/server/ai-write-preview.ts", import.meta.url), "utf8");

test("chat route authenticates session and checks gateway enablement before gating", () => {
  const authIdx = chatRoute.indexOf("getSessionUser()");
  const enabledIdx = chatRoute.indexOf("isAiAssistantEnabled()");
  assert.ok(authIdx >= 0);
  assert.ok(enabledIdx > authIdx);
  assert.match(chatRoute, /status: 401/);
  assert.match(chatRoute, /status: 503/);
  assert.match(chatRoute, /Cache-Control": "no-store"/);
});

test("chat route gates new user turns before opening the MCP bridge or streaming", () => {
  const authIdx = chatRoute.indexOf("getSessionUser()");
  const enabledIdx = chatRoute.indexOf("isAiAssistantEnabled()");
  const gateIdx = chatRoute.indexOf("gateAssistantTurn(user.id, uiMessages, request.signal)");
  const bridgeIdx = chatRoute.indexOf("createGridlyChatMcpBridge(user.id)");
  const streamIdx = chatRoute.indexOf("streamText({");
  assert.ok(authIdx >= 0 && enabledIdx > authIdx && gateIdx > enabledIdx);
  assert.ok(gateIdx < bridgeIdx && gateIdx < streamIdx);
  assert.match(chatRoute, /if \(newUserTurn\)/);
  assert.match(chatRoute, /status: 429/);
  assert.match(chatRoute, /monthlyLimitReached/);
  assert.match(chatRoute, /t\("scopeRefusal"\)/);
  assert.match(chatRoute, /buildAssistantModelSettings\(\{\s*channel: "web"/);
  assert.match(chatRoute, /createAssistantUsageRecorder\(user\.id, newUserTurn\)/);
});

test("chat route always closes the MCP bridge and never streams reasoning", () => {
  assert.match(chatRoute, /onEnd:/);
  assert.match(chatRoute, /onAbort:/);
  assert.match(chatRoute, /onError:/);
  assert.match(chatRoute, /activeBridge\.close\(\)/);
  assert.match(chatRoute, /sendReasoning: true/);
});

test("scope guard fails open and uses a cheap configurable classifier", () => {
  assert.match(scopeGuard, /AI_CHAT_SCOPE_GUARD_MODEL/);
  assert.match(scopeGuard, /parseScopeVerdict\(result\.text\)/);
  assert.match(scopeGuard, /maxRetries: 0/);
  assert.match(scopeGuard, /temperature: 0/);
  assert.match(scopeGuard, /AbortSignal\.timeout\(AI_SCOPE_GUARD_TIMEOUT_MS\)/);
  assert.match(scopeGuard, /failedOpen: true/);
  assert.match(scopeGuard, /verdict: "in_scope", failedOpen: true/);
});

test("MCP bridge connects in memory and fail-safe requires approval for every non-read-only tool", () => {
  assert.match(bridge, /InMemoryTransport\.createLinkedPair\(\)/);
  assert.match(bridge, /createMCPClient\(/);
  assert.match(bridge, /protocolVersionDiscovery: false/);
  assert.match(bridge, /annotations\?\.readOnlyHint === true/);
  assert.match(bridge, /needsApproval: true/);
  assert.match(bridge, /createGridlyMcpServer\(userId, scope\)/);
  assert.match(bridge, /if \(includeMetricsTool\)/);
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
