import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const store = readFileSync(new URL("../src/lib/server/telegram/store.ts", import.meta.url), "utf8");
const schema = readFileSync(new URL("../src/db/schema.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../drizzle/0011_telegram.sql", import.meta.url), "utf8");
const pendingActionsMigration = readFileSync(
  new URL("../drizzle/0012_telegram_pending_actions.sql", import.meta.url),
  "utf8"
);

test("link tokens are consumed once and only before they expire", () => {
  assert.match(store, /delete\(telegramLinkTokens\)[\s\S]*gt\(telegramLinkTokens\.expiresAt, /);
  assert.match(store, /\.returning\(\{ userId: telegramLinkTokens\.userId \}\)/);
  assert.match(store, /hashTelegramLinkToken\(token\)/);
  assert.match(store, /status: "invalid"/);
  assert.match(store, /status: "in_use"/);
});

test("linking upserts one Telegram account per user", () => {
  assert.match(store, /onConflictDoUpdate\(\{\s*target: telegramLinks\.userId/);
});

test("updates are deduped by exact id, so retries are answered once and nothing is dropped", () => {
  assert.match(store, /export async function claimTelegramUpdate\(updateId: number\)/);
  assert.match(store, /insert\(telegramProcessedUpdates\)[\s\S]*?onConflictDoNothing\(\)[\s\S]*?\.returning\(/);
  assert.match(store, /delete\(telegramProcessedUpdates\)[\s\S]*?lt\(telegramProcessedUpdates\.createdAt, /);
  assert.doesNotMatch(store, /lastUpdateId/, "ordering-based dedupe drops messages after Telegram resets update ids");
  assert.doesNotMatch(schema, /last_update_id/);
  assert.match(migration, /CREATE TABLE "telegram_processed_updates"/);
  assert.match(migration, /"update_id" bigint PRIMARY KEY NOT NULL/);
});

test("conversation history is encrypted at rest and expires", () => {
  assert.match(store, /encryptSecret\(JSON\.stringify\(/);
  assert.match(store, /decryptField\(/);
  assert.match(store, /isTelegramConversationExpired\(/);
});

test("unlinking also deletes the stored conversation and pending write actions", () => {
  assert.match(store, /export async function deleteTelegramLink\([\s\S]*?delete\(telegramConversations\)/);
  assert.match(store, /export async function deleteTelegramLink\([\s\S]*?delete\(telegramPendingActions\)/);
  assert.match(store, /export async function deleteTelegramLinkByTelegramUser\([\s\S]*?delete\(telegramConversations\)/);
  assert.match(store, /export async function deleteTelegramLinkByTelegramUser\([\s\S]*?delete\(telegramPendingActions\)/);
});

test("pending write actions are encrypted, hashed, scoped to user/chat and consumed atomically", () => {
  assert.match(store, /export async function createTelegramPendingAction\(/);
  assert.match(store, /export async function consumeTelegramPendingAction\(/);
  assert.match(store, /delete\(telegramPendingActions\)[\s\S]*eq\(telegramPendingActions\.tokenHash, hashTelegramLinkToken\(token\)\)[\s\S]*eq\(telegramPendingActions\.userId, userId\)[\s\S]*eq\(telegramPendingActions\.chatId, chatId\)[\s\S]*gt\(telegramPendingActions\.expiresAt, now\)/);
  assert.match(store, /\.returning\(\{ payload: telegramPendingActions\.payload \}\)/);
  assert.match(schema, /pgTable\("telegram_pending_actions"/);
  assert.match(pendingActionsMigration, /CREATE TABLE "telegram_pending_actions"/);
  assert.match(pendingActionsMigration, /ALTER TABLE "telegram_pending_actions" ADD CONSTRAINT [\s\S]*?ON DELETE cascade/);
});

test("telegram tables cascade on user deletion", () => {
  for (const table of ["telegram_links", "telegram_link_tokens", "telegram_conversations"]) {
    assert.match(schema, new RegExp(`pgTable\\("${table}"`));
    assert.match(migration, new RegExp(`CREATE TABLE "${table}"`));
    assert.match(migration, new RegExp(`ALTER TABLE "${table}" ADD CONSTRAINT [\\s\\S]*?ON DELETE cascade`));
  }
  assert.match(migration, /"telegram_user_id" bigint NOT NULL/);
  assert.match(migration, /CONSTRAINT "telegram_links_user_id_unique" UNIQUE\("user_id"\)/);
  assert.match(migration, /CONSTRAINT "telegram_links_telegram_user_id_unique" UNIQUE\("telegram_user_id"\)/);
});
