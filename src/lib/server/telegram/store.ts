import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  telegramConversations,
  telegramLinks,
  telegramLinkTokens,
  telegramProcessedUpdates,
  users,
} from "@/db/schema";
import {
  isTelegramConversationExpired,
  TELEGRAM_LINK_TOKEN_TTL_MS,
  type TelegramTurn,
} from "@/lib/telegram";
import { decryptField, encryptSecret } from "@/lib/server/encryption";
import { generateTelegramLinkToken, hashTelegramLinkToken } from "./crypto";

// Data access for the Telegram channel. See docs/features/telegram-assistant.md.

/** Creates a single-use link token, replacing any previous one for the user. */
export async function createTelegramLinkToken(
  userId: string,
  now: Date = new Date()
): Promise<{ token: string; expiresAt: Date }> {
  await db.delete(telegramLinkTokens).where(eq(telegramLinkTokens.userId, userId));
  await db.delete(telegramLinkTokens).where(lt(telegramLinkTokens.expiresAt, now));

  const token = generateTelegramLinkToken();
  const expiresAt = new Date(now.getTime() + TELEGRAM_LINK_TOKEN_TTL_MS);
  await db.insert(telegramLinkTokens).values({
    tokenHash: hashTelegramLinkToken(token),
    userId,
    expiresAt,
  });
  return { token, expiresAt };
}

export type ConsumeTelegramLinkResult =
  | { status: "linked"; userId: string }
  | { status: "invalid" }
  | { status: "in_use" };

/**
 * Consumes a link token (single use, only before it expires) and links the
 * Telegram account to its user. A Telegram account already linked to another
 * user is refused; the consumed token is not restored.
 */
export async function consumeTelegramLinkToken(
  token: string,
  telegramUserId: number,
  chatId: number
): Promise<ConsumeTelegramLinkResult> {
  const [consumed] = await db
    .delete(telegramLinkTokens)
    .where(
      and(
        eq(telegramLinkTokens.tokenHash, hashTelegramLinkToken(token)),
        gt(telegramLinkTokens.expiresAt, new Date())
      )
    )
    .returning({ userId: telegramLinkTokens.userId });
  if (!consumed) return { status: "invalid" };

  const [otherUser] = await db
    .select({ id: telegramLinks.id })
    .from(telegramLinks)
    .where(and(eq(telegramLinks.telegramUserId, telegramUserId), ne(telegramLinks.userId, consumed.userId)))
    .limit(1);
  if (otherUser) return { status: "in_use" };

  const now = new Date();
  await db
    .insert(telegramLinks)
    .values({ userId: consumed.userId, telegramUserId, chatId, createdAt: now })
    .onConflictDoUpdate({
      target: telegramLinks.userId,
      set: { telegramUserId, chatId, createdAt: now, lastUsedAt: null },
    });
  await db.delete(telegramConversations).where(eq(telegramConversations.userId, consumed.userId));

  return { status: "linked", userId: consumed.userId };
}

export async function findTelegramLinkUserId(telegramUserId: number): Promise<string | null> {
  const [row] = await db
    .select({ userId: telegramLinks.userId })
    .from(telegramLinks)
    .where(eq(telegramLinks.telegramUserId, telegramUserId))
    .limit(1);
  return row?.userId ?? null;
}

const PROCESSED_UPDATES_TTL_MS = 48 * 60 * 60 * 1000;
const PROCESSED_UPDATES_PRUNE_EVERY = 100;

/**
 * Records an update id as handled. Returns false when it was already handled
 * (a Telegram webhook retry), so each update is answered once. Dedupe is by
 * exact id: Telegram ids are not reliably increasing (they can restart at a
 * random value after a week without updates, and callbacks may run out of order).
 */
export async function claimTelegramUpdate(updateId: number): Promise<boolean> {
  const rows = await db
    .insert(telegramProcessedUpdates)
    .values({ updateId })
    .onConflictDoNothing()
    .returning({ updateId: telegramProcessedUpdates.updateId });

  if (updateId % PROCESSED_UPDATES_PRUNE_EVERY === 0) {
    await db
      .delete(telegramProcessedUpdates)
      .where(lt(telegramProcessedUpdates.createdAt, new Date(Date.now() - PROCESSED_UPDATES_TTL_MS)));
  }
  return rows.length > 0;
}

export async function markTelegramLinkUsed(telegramUserId: number): Promise<void> {
  await db
    .update(telegramLinks)
    .set({ lastUsedAt: new Date() })
    .where(eq(telegramLinks.telegramUserId, telegramUserId));
}

export async function getTelegramLinkStatus(
  userId: string
): Promise<{ linked: boolean; linkedAt: Date | null; lastUsedAt: Date | null }> {
  const [row] = await db
    .select({ createdAt: telegramLinks.createdAt, lastUsedAt: telegramLinks.lastUsedAt })
    .from(telegramLinks)
    .where(eq(telegramLinks.userId, userId))
    .limit(1);
  return row
    ? { linked: true, linkedAt: row.createdAt, lastUsedAt: row.lastUsedAt }
    : { linked: false, linkedAt: null, lastUsedAt: null };
}

export async function deleteTelegramLink(userId: string): Promise<void> {
  await db.delete(telegramLinks).where(eq(telegramLinks.userId, userId));
  await db.delete(telegramLinkTokens).where(eq(telegramLinkTokens.userId, userId));
  await db.delete(telegramConversations).where(eq(telegramConversations.userId, userId));
}

export async function deleteTelegramLinkByTelegramUser(telegramUserId: number): Promise<void> {
  const [row] = await db
    .delete(telegramLinks)
    .where(eq(telegramLinks.telegramUserId, telegramUserId))
    .returning({ userId: telegramLinks.userId });
  if (row) {
    await db.delete(telegramConversations).where(eq(telegramConversations.userId, row.userId));
  }
}

function parseHistory(value: unknown): TelegramTurn[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (turn): turn is TelegramTurn =>
      typeof turn === "object" &&
      turn !== null &&
      (turn.role === "user" || turn.role === "assistant") &&
      typeof turn.text === "string"
  );
}

/** The stored history, or [] when there is none, it expired or it can't be read. */
export async function loadTelegramConversation(userId: string, now: Date = new Date()): Promise<TelegramTurn[]> {
  const [row] = await db
    .select()
    .from(telegramConversations)
    .where(eq(telegramConversations.userId, userId))
    .limit(1);
  if (!row || isTelegramConversationExpired(row.updatedAt, now)) return [];
  try {
    return parseHistory(JSON.parse(decryptField(row.messages)));
  } catch (error) {
    console.error("Failed to read Telegram conversation, starting fresh:", error);
    return [];
  }
}

/**
 * Stores the history only while the user is still linked, in one statement, so
 * a turn that finishes after the user unlinked doesn't leave a conversation behind.
 */
export async function saveTelegramConversation(userId: string, history: TelegramTurn[]): Promise<void> {
  const messages = encryptSecret(JSON.stringify(history));
  const updatedAt = new Date();
  await db.execute(sql`
    insert into ${telegramConversations} (${sql.identifier("user_id")}, ${sql.identifier("messages")}, ${sql.identifier("updated_at")})
    select ${userId}, ${messages}, ${updatedAt}
    where exists (select 1 from ${telegramLinks} where ${telegramLinks.userId} = ${userId})
    on conflict (${sql.identifier("user_id")}) do update
      set ${sql.identifier("messages")} = excluded.${sql.identifier("messages")},
          ${sql.identifier("updated_at")} = excluded.${sql.identifier("updated_at")}
  `);
}

export async function clearTelegramConversation(userId: string): Promise<void> {
  await db.delete(telegramConversations).where(eq(telegramConversations.userId, userId));
}

export async function getUserLocale(userId: string): Promise<"es" | "en"> {
  const [row] = await db.select({ language: users.language }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.language === "en" ? "en" : "es";
}
