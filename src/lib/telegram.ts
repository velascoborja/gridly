// Pure helpers for the Telegram channel of the assistant: update parsing, bot
// commands, Markdown → Telegram HTML, message chunking and the short
// conversation history. Server-only code lives in src/lib/server/telegram/.
// See docs/features/telegram-assistant.md.

import type { ModelMessage } from "ai";
import { resolveSafeGridlyHref } from "./ai-chat.ts";
import type { ScopeGuardMessageLike } from "./ai-scope.ts";

export interface TelegramIncoming {
  updateId: number;
  messageId: number;
  chatId: number;
  fromId: number;
  languageCode: string | null;
  /** Null for non-text messages (photos, voice notes, stickers…). */
  text: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Returns the update when it is a message in a private chat from a person; null otherwise. */
export function parseTelegramUpdate(raw: unknown): TelegramIncoming | null {
  if (!isRecord(raw) || typeof raw.update_id !== "number") return null;
  const message = raw.message;
  if (!isRecord(message) || typeof message.message_id !== "number") return null;
  const chat = message.chat;
  const from = message.from;
  if (!isRecord(chat) || chat.type !== "private" || typeof chat.id !== "number") return null;
  if (!isRecord(from) || from.is_bot === true || typeof from.id !== "number") return null;

  return {
    updateId: raw.update_id,
    messageId: message.message_id,
    chatId: chat.id,
    fromId: from.id,
    languageCode: typeof from.language_code === "string" ? from.language_code : null,
    text: typeof message.text === "string" ? message.text : null,
  };
}

export type TelegramCommand = { command: "start" | "new" | "help" | "unlink"; arg: string | null };

const COMMAND_ALIASES: Record<string, TelegramCommand["command"]> = {
  start: "start",
  new: "new",
  nuevo: "new",
  help: "help",
  ayuda: "help",
  unlink: "unlink",
  desvincular: "unlink",
};

/** Null when the text is not a command; unknown commands map to "help". */
export function parseBotCommand(text: string): TelegramCommand | null {
  const match = /^\/([A-Za-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!match) return null;
  const command = COMMAND_ALIASES[match[1].toLowerCase()] ?? "help";
  const arg = match[2]?.trim() || null;
  return { command, arg };
}

export const TELEGRAM_LINK_TOKEN_TTL_MS = 10 * 60 * 1000;

export function isWellFormedTelegramLinkToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function buildTelegramDeepLink(botUsername: string, token: string): string {
  return `https://t.me/${botUsername}?start=${token}`;
}

export function telegramLocaleFromLanguageCode(code: string | null): "es" | "en" {
  return code?.toLowerCase().startsWith("en") ? "en" : "es";
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function formatInline(text: string, appUrl: string): string {
  const codeSpans: string[] = [];
  let result = text.replace(/`([^`\n]+)`/g, (_, code: string) => {
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000${codeSpans.length - 1}\u0000`;
  });

  result = result.replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>");
  result = result.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
    const resolved = resolveSafeGridlyHref(href);
    return resolved ? `<a href="${appUrl}${resolved.href}">${label}</a>` : label;
  });

  return result.replace(/\u0000(\d+)\u0000/g, (_, index: string) => codeSpans[Number(index)]);
}

/**
 * Converts the assistant's Markdown to the HTML subset Telegram accepts:
 * headings and **bold** → <b>, `code` → <code>, list markers → "•", and
 * internal Gridly links → absolute links on `appUrl`. Other links keep only
 * their text. Unmatched markers are left as plain text.
 */
export function markdownToTelegramHtml(markdown: string, appUrl: string): string {
  const baseUrl = appUrl.replace(/\/+$/, "");
  return escapeHtml(markdown)
    .split("\n")
    .map((line) => {
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      if (heading) {
        return `<b>${formatInline(heading[1].replace(/\*\*/g, ""), baseUrl)}</b>`;
      }
      const bulleted = line.replace(/^(\s*)[-*]\s+/, "$1• ");
      return formatInline(bulleted, baseUrl);
    })
    .join("\n");
}

/** Plain-text fallback for a message Telegram refused to parse as HTML. */
export function stripTelegramHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function splitOversizedParagraph(paragraph: string, maxChars: number): string[] {
  const pieces: string[] = [];
  let current = "";
  for (const line of paragraph.split("\n")) {
    if (line.length > maxChars) {
      if (current) pieces.push(current);
      current = "";
      for (let i = 0; i < line.length; ) {
        let end = Math.min(i + maxChars, line.length);
        // Don't cut between the two halves of an emoji (a UTF-16 surrogate pair).
        if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1])) end -= 1;
        pieces.push(line.slice(i, end));
        i = end;
      }
    } else if (!current) {
      current = line;
    } else if (current.length + 1 + line.length <= maxChars) {
      current += `\n${line}`;
    } else {
      pieces.push(current);
      current = line;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

/**
 * Splits Markdown into chunks of at most `maxChars`, packing whole paragraphs
 * where possible. The default leaves headroom under Telegram's 4096-character
 * limit for the HTML tags added afterwards.
 */
export function chunkMarkdown(markdown: string, maxChars = 3500): string[] {
  if (!markdown.trim()) return [];
  const chunks: string[] = [];
  let current = "";

  for (const paragraph of markdown.split("\n\n")) {
    if (paragraph.length > maxChars) {
      if (current) chunks.push(current);
      current = "";
      chunks.push(...splitOversizedParagraph(paragraph, maxChars));
    } else if (!current) {
      current = paragraph;
    } else if (current.length + 2 + paragraph.length <= maxChars) {
      current += `\n\n${paragraph}`;
    } else {
      chunks.push(current);
      current = paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface TelegramTurn {
  role: "user" | "assistant";
  text: string;
}

export const TELEGRAM_HISTORY_MAX_TURNS = 12;
export const TELEGRAM_CONVERSATION_TTL_MS = 6 * 60 * 60 * 1000;

export function appendTelegramTurns(
  history: TelegramTurn[],
  userText: string,
  assistantText: string
): TelegramTurn[] {
  return [
    ...history,
    { role: "user" as const, text: userText },
    { role: "assistant" as const, text: assistantText },
  ].slice(-TELEGRAM_HISTORY_MAX_TURNS);
}

export function isTelegramConversationExpired(updatedAt: Date, now: Date): boolean {
  return now.getTime() - updatedAt.getTime() > TELEGRAM_CONVERSATION_TTL_MS;
}

export function toScopeGuardMessages(history: TelegramTurn[], userText: string): ScopeGuardMessageLike[] {
  return [...history, { role: "user" as const, text: userText }].map((turn) => ({
    role: turn.role,
    parts: [{ type: "text", text: turn.text }],
  }));
}

export function toModelMessages(history: TelegramTurn[], userText: string): ModelMessage[] {
  return [...history, { role: "user" as const, text: userText }].map((turn) => ({
    role: turn.role,
    content: turn.text,
  }));
}
