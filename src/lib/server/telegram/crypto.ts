import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// Link tokens are 256-bit random values sent once through a t.me deep link;
// only their SHA-256 digest is stored, like MCP tokens.
export function generateTelegramLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashTelegramLinkToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Constant-time check of Telegram's X-Telegram-Bot-Api-Secret-Token header. */
export function isValidTelegramWebhookSecret(header: string | null, expected: string): boolean {
  if (!header || !expected) return false;
  return timingSafeEqual(sha256(header), sha256(expected));
}
