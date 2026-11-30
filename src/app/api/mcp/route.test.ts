import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const server = readFileSync(new URL("../../../lib/server/mcp-server.ts", import.meta.url), "utf8");
const writeTools = readFileSync(new URL("../../../lib/server/mcp-write-tools.ts", import.meta.url), "utf8");
const tokens = readFileSync(new URL("../../../lib/server/mcp-tokens.ts", import.meta.url), "utf8");

test("MCP route authenticates every request with a bearer token before building the server", () => {
  const authIndex = route.indexOf("authenticateMcpRequest(request.headers)");
  const serverIndex = route.indexOf("createGridlyMcpServer(auth.userId, auth.scope)");
  assert.ok(authIndex >= 0);
  assert.ok(serverIndex > authIndex);
  assert.match(route, /401/);
  assert.match(route, /WWW-Authenticate/);
  assert.doesNotMatch(route, /getSessionUser/, "MCP clients authenticate with tokens, not cookies");
});

test("MCP route runs the Streamable HTTP transport statelessly and never caches responses", () => {
  assert.match(route, /WebStandardStreamableHTTPServerTransport/);
  assert.match(route, /sessionIdGenerator: undefined/);
  assert.match(route, /enableJsonResponse: true/);
  assert.match(route, /Cache-Control", "no-store"/);
  assert.match(route, /server\.close\(\)/);
  assert.match(route, /export const GET = methodNotAllowed/);
  assert.match(route, /export const DELETE = methodNotAllowed/);
});

test("MCP server keeps its own tools read-only and adds write tools only for write tokens", () => {
  const registrations = server.match(/server\.registerTool\(/g) ?? [];
  const readOnly = server.match(/annotations: READ_ONLY/g) ?? [];
  assert.ok(registrations.length >= 6);
  assert.equal(readOnly.length, registrations.length);
  assert.match(server, /readOnlyHint: true/);
  assert.doesNotMatch(server, /\.(insert|update|delete)\(/, "read tools must not write data");
  assert.match(server, /if \(scope === "write"\) \{\s*registerGridlyWriteTools\(server, userId\);/);
});

test("MCP write tools reuse the shared mutations instead of writing directly", () => {
  assert.doesNotMatch(writeTools, /\.(insert|update|delete)\(/, "writes go through src/lib/server/mutations");
  assert.doesNotMatch(writeTools, /propagateYearCarryOver/);
  assert.match(writeTools, /withFinancialTransaction\(userId,/);
  assert.match(writeTools, /readOnlyHint: false/);
});

test("MCP server scopes every query to the token owner", () => {
  assert.match(server, /createGridlyMcpServer\(userId: string, scope: McpTokenScope = "read"\)/);
  assert.match(writeTools, /registerGridlyWriteTools\(server: McpServer, userId: string\)/);
  assert.match(writeTools, /eq\(tags\.userId, userId\)/);
  assert.match(server, /eq\(tags\.userId, userId\)/);
  assert.doesNotMatch(server, /getAllYearDataForUser\(\)/);
});

test("MCP tokens are stored only as hashes and resolved by hash", () => {
  assert.match(tokens, /tokenHash: hashMcpToken\(token\)/);
  assert.match(tokens, /eq\(mcpTokens\.tokenHash, hashMcpToken\(token\)\)/);
  assert.doesNotMatch(tokens, /token: token|\btoken,\s*\n\s*tokenHash/);
  assert.match(tokens, /MCP_TOKENS_PER_USER_LIMIT/);
  assert.match(tokens, /and\(eq\(mcpTokens\.id, tokenId\), eq\(mcpTokens\.userId, userId\)\)/);
});

test("MCP authentication returns the token scope and never widens unknown values", () => {
  assert.match(tokens, /returning\(\{ userId: mcpTokens\.userId, scope: mcpTokens\.scope \}\)/);
  assert.match(tokens, /scope: toMcpTokenScope\(row\.scope\)/);
});
