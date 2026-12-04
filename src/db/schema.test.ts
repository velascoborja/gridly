import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./schema.ts", import.meta.url), "utf8");

test("yearRecurringExpenses has a nullable tagId FK to tags with set null", () => {
  const block = source.slice(source.indexOf("yearRecurringExpenses ="), source.indexOf("monthlyRecurringExpenses ="));
  assert.match(block, /tagId: integer\("tag_id"\)\s*\.references\(\(\) => tags\.id, \{ onDelete: "set null" \}\)/);
});

test("monthlyRecurringExpenses has a nullable tagId FK to tags with set null", () => {
  const block = source.slice(source.indexOf("monthlyRecurringExpenses ="));
  assert.match(block, /tagId: integer\("tag_id"\)\s*\.references\(\(\) => tags\.id, \{ onDelete: "set null" \}\)/);
});

test("additional entries and groups persist completion with a false default", () => {
  const entriesBlock = source.slice(source.indexOf("additionalEntries ="), source.indexOf("export const tags ="));
  const groupsBlock = source.slice(source.indexOf("additionalEntryGroups ="), source.indexOf("additionalEntries ="));

  assert.match(entriesBlock, /isCompleted: boolean\("is_completed"\)\.notNull\(\)\.default\(false\)/);
  assert.match(groupsBlock, /isCompleted: boolean\("is_completed"\)\.notNull\(\)\.default\(false\)/);
});

test("years persist a non-null carry-over version with a zero default", () => {
  const yearsBlock = source.slice(source.indexOf("export const years ="), source.indexOf("export const historicalYears ="));

  assert.match(yearsBlock, /carryOverVersion: integer\("carry_over_version"\)\.notNull\(\)\.default\(0\)/);
});

test("additional investments default to false in the schema and additive migration", () => {
  const migration = readFileSync(new URL("../../drizzle/0006_additional_investments.sql", import.meta.url), "utf8");
  assert.match(source, /isInvestment: boolean\("is_investment"\)\.notNull\(\)\.default\(false\)/);
  assert.match(migration, /ALTER TABLE "additional_entries" ADD COLUMN "is_investment" boolean DEFAULT false NOT NULL/);
});

test("MCP tokens store a unique hash per token and cascade with the user", () => {
  const block = source.slice(source.indexOf("export const mcpTokens ="), source.indexOf("export const aiMonthlyUsage ="));
  const migration = readFileSync(new URL("../../drizzle/0007_mcp_tokens.sql", import.meta.url), "utf8");
  assert.match(block, /tokenHash: text\("token_hash"\)\.notNull\(\)\.unique\(\)/);
  assert.match(block, /references\(\(\) => users\.id, \{ onDelete: "cascade" \}\)/);
  assert.doesNotMatch(block, /text\("token"\)/);
  assert.match(migration, /CONSTRAINT "mcp_tokens_token_hash_unique" UNIQUE\("token_hash"\)/);
  assert.match(migration, /ON DELETE cascade/);
});

test("AI monthly usage stores aggregate per-user monthly counters with cascade delete", () => {
  const block = source.slice(source.indexOf("export const aiMonthlyUsage ="));
  const migration = readFileSync(new URL("../../drizzle/0009_ai_monthly_usage.sql", import.meta.url), "utf8");
  assert.match(block, /monthKey: text\("month_key"\)\.notNull\(\)/);
  assert.match(block, /costUsd: numeric\("cost_usd", \{ precision: 12, scale: 6 \}\)\.notNull\(\)\.default\("0"\)/);
  assert.match(block, /unique\(\)\.on\(t\.userId, t\.monthKey\)/);
  assert.match(block, /references\(\(\) => users\.id, \{ onDelete: "cascade" \}\)/);
  assert.match(migration, /CONSTRAINT "ai_monthly_usage_user_id_month_key_unique" UNIQUE\("user_id", "month_key"\)/);
  assert.match(migration, /ON DELETE cascade/);
});
