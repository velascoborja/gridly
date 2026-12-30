import test from "node:test";
import assert from "node:assert/strict";
import {
  extractAffectedYearsFromWrite,
  formatExactCurrency,
  getSuggestedPreviousMonth,
  getToolNameFromPart,
  isHistoricalYearWriteTool,
  isReadMcpTool,
  isWriteMcpTool,
  parseMcpToolOutput,
  resolveSafeGridlyHref,
} from "./ai-chat.ts";

test("resolveSafeGridlyHref accepts internal Gridly routes and rejects unsafe/external links", () => {
  const monthLink = resolveSafeGridlyHref("/2026/10");
  assert.deepEqual(monthLink, {
    href: "/2026/10",
    parsed: { year: 2026, view: "overview", month: 10 },
  });

  const localizedSummary = resolveSafeGridlyHref("/es/2026/summary");
  assert.deepEqual(localizedSummary, {
    href: "/2026/summary",
    parsed: { year: 2026, view: "summary", month: null },
  });

  const evolution = resolveSafeGridlyHref("/en/evolution");
  assert.deepEqual(evolution, {
    href: "/evolution",
    parsed: { year: null, view: "evolution", month: null },
  });

  assert.equal(resolveSafeGridlyHref("https://evil.example/2026/10"), null);
  assert.equal(resolveSafeGridlyHref("javascript:alert(1)"), null);
  assert.equal(resolveSafeGridlyHref("//evil.example/2026/10"), null);
  assert.equal(resolveSafeGridlyHref("/2026/13"), null);
  assert.equal(resolveSafeGridlyHref("/unknown"), null);
});

test("tool classification separates read and write MCP tools", () => {
  assert.equal(isReadMcpTool("list_entries"), true);
  assert.equal(isReadMcpTool("add_entry"), false);
  assert.equal(isWriteMcpTool("add_entry"), true);
  assert.equal(isWriteMcpTool("update_expense_group"), true);
  assert.equal(isWriteMcpTool("update_year_config"), true);
  assert.equal(isWriteMcpTool("create_historical_year"), true);
  assert.equal(isWriteMcpTool("update_historical_year"), true);
  assert.equal(isWriteMcpTool("delete_historical_year"), true);
  assert.equal(isHistoricalYearWriteTool("update_historical_year"), true);
  assert.equal(isHistoricalYearWriteTool("update_year_config"), false);
  assert.equal(isWriteMcpTool("show_metrics"), false);

  assert.equal(getToolNameFromPart({ type: "tool-get_month" }), "get_month");
  assert.equal(getToolNameFromPart({ type: "dynamic-tool", toolName: "add_entry" }), "add_entry");
  assert.equal(getToolNameFromPart({ type: "text" }), null);
});

test("parseMcpToolOutput unwraps JSON payloads and MCP errors", () => {
  const ok = parseMcpToolOutput({
    content: [{ type: "text", text: JSON.stringify({ year: 2026, yearFinalBalance: 4500 }) }],
  });
  assert.equal(ok.isError, false);
  assert.deepEqual(ok.data, { year: 2026, yearFinalBalance: 4500 });

  const err = parseMcpToolOutput({
    isError: true,
    content: [{ type: "text", text: "Entry is locked" }],
  });
  assert.equal(err.isError, true);
  assert.equal(err.errorText, "Entry is locked");
});

test("extractAffectedYearsFromWrite extracts years from input or MCP result", () => {
  assert.deepEqual(
    extractAffectedYearsFromWrite(
      "add_entry",
      { year: 2026, month: 11 },
      { content: [{ type: "text", text: JSON.stringify({ months: [{ year: 2026, month: 11 }] }) }] }
    ),
    { years: [2026], tagCreated: false }
  );

  assert.deepEqual(
    extractAffectedYearsFromWrite(
      "delete_entry",
      { entryId: 9 },
      { content: [{ type: "text", text: JSON.stringify({ deleted: { year: 2025, month: 4 } }) }] }
    ),
    { years: [2025], tagCreated: false }
  );

  assert.deepEqual(
    extractAffectedYearsFromWrite(
      "update_expense_group",
      { groupId: 30 },
      { content: [{ type: "text", text: JSON.stringify({ group: { id: 30, year: 2026, month: 2 } }) }] }
    ),
    { years: [2026], tagCreated: false }
  );

  assert.deepEqual(extractAffectedYearsFromWrite("create_tag", { name: "Viajes" }, {}), {
    years: [],
    tagCreated: true,
  });

  assert.deepEqual(
    extractAffectedYearsFromWrite(
      "update_historical_year",
      { year: 2023, finalBalance: 12000 },
      { content: [{ type: "text", text: JSON.stringify({ historicalYear: { year: 2023 } }) }] }
    ),
    { years: [], tagCreated: false }
  );
});

test("formatExactCurrency formats exact EUR cents by locale", () => {
  const es = formatExactCurrency(1284.5, "es");
  assert.match(es, /1\.?284,50/);
  assert.match(es, /€/);

  const en = formatExactCurrency(1284.5, "en");
  assert.match(en, /1,284\.50/);
  assert.match(en, /€/);
});

test("getSuggestedPreviousMonth returns previous month in same year", () => {
  assert.deepEqual(getSuggestedPreviousMonth(2026, 11), { year: 2026, month: 10 });
  assert.deepEqual(getSuggestedPreviousMonth(2026, 1), { year: 2026, month: 1 });
});
