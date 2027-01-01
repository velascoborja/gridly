// Pure helpers for the Telegram channel of the assistant: update parsing, bot
// commands, Markdown → Telegram HTML, message chunking and the short
// conversation history. Server-only code lives in src/lib/server/telegram/.
// See docs/features/telegram-assistant.md.

import type { ModelMessage } from "ai";
import { resolveSafeGridlyHref } from "./ai-chat.ts";
import type { ScopeGuardMessageLike } from "./ai-scope.ts";

export interface TelegramVoiceNote {
  fileId: string;
  duration: number;
  mimeType: string | null;
  fileSize: number | null;
}

export const TELEGRAM_VOICE_MAX_DURATION_SECONDS = 180;
export const TELEGRAM_VOICE_MAX_FILE_BYTES = 10 * 1024 * 1024;
const TELEGRAM_VOICE_QUOTE_MAX_CHARS = 400;

export interface TelegramMessageIncoming {
  kind: "message";
  updateId: number;
  messageId: number;
  chatId: number;
  fromId: number;
  languageCode: string | null;
  /** Null for non-text messages (photos, voice notes, stickers…). */
  text: string | null;
  /** Present when the user sends a Telegram voice note (`message.voice`). */
  voice: TelegramVoiceNote | null;
}

export interface TelegramCallbackIncoming {
  kind: "callback_query";
  updateId: number;
  callbackQueryId: string;
  messageId: number;
  chatId: number;
  fromId: number;
  languageCode: string | null;
  data: string;
}

export type TelegramIncoming = TelegramMessageIncoming | TelegramCallbackIncoming;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseTelegramVoice(raw: unknown): TelegramVoiceNote | null {
  if (!isRecord(raw) || typeof raw.file_id !== "string" || !raw.file_id.trim()) return null;
  if (typeof raw.duration !== "number" || !Number.isFinite(raw.duration) || raw.duration < 0) {
    return null;
  }
  return {
    fileId: raw.file_id.trim(),
    duration: raw.duration,
    mimeType: typeof raw.mime_type === "string" && raw.mime_type.trim() ? raw.mime_type.trim() : null,
    fileSize:
      typeof raw.file_size === "number" && Number.isFinite(raw.file_size) && raw.file_size >= 0
        ? raw.file_size
        : null,
  };
}

export function isTelegramVoiceWithinLimits(voice: TelegramVoiceNote): boolean {
  if (voice.duration > TELEGRAM_VOICE_MAX_DURATION_SECONDS) return false;
  if (voice.fileSize !== null && voice.fileSize > TELEGRAM_VOICE_MAX_FILE_BYTES) return false;
  return true;
}

/**
 * Formats a voice note's transcript as a compact Markdown blockquote to prepend
 * to the bot's reply so the user can immediately verify what was understood.
 */
export function formatTelegramVoiceTranscriptQuote(transcript: string): string {
  const collapsed = transcript.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  const clipped =
    collapsed.length > TELEGRAM_VOICE_QUOTE_MAX_CHARS
      ? `${collapsed.slice(0, TELEGRAM_VOICE_QUOTE_MAX_CHARS - 1).trimEnd()}…`
      : collapsed;
  return `> 🎤 ${clipped}`;
}

/**
 * Returns the update when it is a message or inline button callback in a
 * private chat from a person; null otherwise.
 */
export function parseTelegramUpdate(raw: unknown): TelegramIncoming | null {
  if (!isRecord(raw) || typeof raw.update_id !== "number") return null;

  const message = raw.message;
  if (isRecord(message) && typeof message.message_id === "number") {
    const chat = message.chat;
    const from = message.from;
    if (!isRecord(chat) || chat.type !== "private" || typeof chat.id !== "number") return null;
    if (!isRecord(from) || from.is_bot === true || typeof from.id !== "number") return null;

    return {
      kind: "message",
      updateId: raw.update_id,
      messageId: message.message_id,
      chatId: chat.id,
      fromId: from.id,
      languageCode: typeof from.language_code === "string" ? from.language_code : null,
      text: typeof message.text === "string" ? message.text : null,
      voice: parseTelegramVoice(message.voice),
    };
  }

  const callbackQuery = raw.callback_query;
  if (
    isRecord(callbackQuery) &&
    typeof callbackQuery.id === "string" &&
    typeof callbackQuery.data === "string"
  ) {
    const from = callbackQuery.from;
    const cbMessage = callbackQuery.message;
    if (!isRecord(from) || from.is_bot === true || typeof from.id !== "number") return null;
    if (!isRecord(cbMessage) || typeof cbMessage.message_id !== "number") return null;
    const chat = cbMessage.chat;
    if (!isRecord(chat) || chat.type !== "private" || typeof chat.id !== "number") return null;

    return {
      kind: "callback_query",
      updateId: raw.update_id,
      callbackQueryId: callbackQuery.id,
      messageId: cbMessage.message_id,
      chatId: chat.id,
      fromId: from.id,
      languageCode: typeof from.language_code === "string" ? from.language_code : null,
      data: callbackQuery.data,
    };
  }

  return null;
}

export type TelegramQueryCommand =
  | "month"
  | "summary"
  | "expenses"
  | "balance"
  | "recurring"
  | "evolution";

export type TelegramCommandName = "start" | "new" | "help" | "unlink" | TelegramQueryCommand;
export type TelegramCommand = { command: TelegramCommandName; arg: string | null };

const COMMAND_ALIASES: Record<string, TelegramCommandName> = {
  start: "start",
  new: "new",
  nuevo: "new",
  help: "help",
  ayuda: "help",
  unlink: "unlink",
  desvincular: "unlink",
  month: "month",
  mes: "month",
  summary: "summary",
  resumen: "summary",
  expenses: "expenses",
  gastos: "expenses",
  balance: "balance",
  saldo: "balance",
  recurring: "recurring",
  recurrentes: "recurring",
  evolution: "evolution",
  evolucion: "evolution",
};

const QUERY_COMMAND_SET: ReadonlySet<TelegramCommandName> = new Set<TelegramQueryCommand>([
  "month",
  "summary",
  "expenses",
  "balance",
  "recurring",
  "evolution",
]);

export function isTelegramQueryCommand(command: TelegramCommandName): command is TelegramQueryCommand {
  return QUERY_COMMAND_SET.has(command);
}

export interface TelegramMenuCommandSpec {
  es: string;
  en: string;
  descriptionKey: string;
}

/** Ordered list of user-facing commands registered with Telegram's setMyCommands. */
export const TELEGRAM_BOT_MENU_COMMANDS: readonly TelegramMenuCommandSpec[] = [
  { es: "mes", en: "month", descriptionKey: "commandMonth" },
  { es: "resumen", en: "summary", descriptionKey: "commandSummary" },
  { es: "gastos", en: "expenses", descriptionKey: "commandExpenses" },
  { es: "saldo", en: "balance", descriptionKey: "commandBalance" },
  { es: "recurrentes", en: "recurring", descriptionKey: "commandRecurring" },
  { es: "evolucion", en: "evolution", descriptionKey: "commandEvolution" },
  { es: "nuevo", en: "new", descriptionKey: "commandNew" },
  { es: "ayuda", en: "help", descriptionKey: "commandHelp" },
  { es: "desvincular", en: "unlink", descriptionKey: "commandUnlink" },
];

export function buildTelegramMenuCommands(
  locale: "es" | "en",
  messages: Record<string, string>
): Array<{ command: string; description: string }> {
  return TELEGRAM_BOT_MENU_COMMANDS.map((spec) => {
    const description = messages[spec.descriptionKey];
    if (!description) {
      throw new Error(`Missing Telegram.${spec.descriptionKey} message for locale "${locale}"`);
    }
    return { command: spec[locale], description };
  });
}

/** Null when the text is not a command; unknown commands map to "help". */
export function parseBotCommand(text: string): TelegramCommand | null {
  const match = /^\/([A-Za-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!match) return null;
  const command = COMMAND_ALIASES[match[1].toLowerCase()] ?? "help";
  const arg = match[2]?.trim() || null;
  return { command, arg };
}

export const TELEGRAM_LINK_TOKEN_TTL_MS = 10 * 60 * 1000;
export const TELEGRAM_PENDING_ACTION_TTL_MS = 15 * 60 * 1000;

export function isWellFormedTelegramLinkToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export type TelegramWriteDecision = "confirm" | "cancel";

/**
 * Encodes an inline-button callback payload within Telegram's 64-byte limit
 * (`wr:c:<43-char token>` = 48 bytes).
 */
export function buildTelegramActionCallbackData(
  decision: TelegramWriteDecision,
  token: string
): string {
  return `wr:${decision === "confirm" ? "c" : "x"}:${token}`;
}

export function parseTelegramActionCallbackData(
  data: string
): { decision: TelegramWriteDecision; token: string } | null {
  const match = /^wr:(c|x):([A-Za-z0-9_-]{43})$/.exec(data);
  if (!match) return null;
  return {
    decision: match[1] === "c" ? "confirm" : "cancel",
    token: match[2],
  };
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

function isWrappedInBold(text: string): boolean {
  if (!text.startsWith("**") || !text.endsWith("**") || text.length <= 4) return false;
  return !text.slice(2, -2).includes("**");
}

function ensureBold(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return isWrappedInBold(trimmed) ? trimmed : `**${trimmed.replace(/\*\*/g, "")}**`;
}

function isPlaceholderCell(cell: string): boolean {
  const trimmed = cell.trim();
  return trimmed === "" || /^[-–—]+$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (trimmed[i] === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += trimmed[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparatorRow(line: string): boolean {
  if (!line.includes("|") || !line.includes("-")) return false;
  const cells = splitTableRow(line);
  return cells.length >= 2 && cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

function formatTableRestItems(values: string[], headers: string[]): string {
  if (values.length === 2) {
    const [label, amount] = values;
    if (!isPlaceholderCell(label) && !isPlaceholderCell(amount)) return `${label}: ${amount}`;
    const single = !isPlaceholderCell(label) ? label : !isPlaceholderCell(amount) ? amount : "";
    return single;
  }

  const parts: string[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (isPlaceholderCell(value)) continue;
    const header = headers[i];
    parts.push(header ? `${header} ${value}` : value);
  }
  return parts.join(" · ");
}

function convertParsedTable(headers: string[], rawRows: string[][]): string[] {
  const colCount = Math.max(headers.length, ...rawRows.map((row) => row.length));
  const cleanHeaders = Array.from({ length: colCount }, (_, i) =>
    (headers[i] ?? "").replace(/\*\*/g, "").trim()
  );
  const rows = rawRows.map((row) =>
    Array.from({ length: colCount }, (_, i) => (row[i] ?? "").trim())
  );

  // Two-column tables become simple key: value bullets.
  if (colCount === 2) {
    const out: string[] = [];
    for (const [first, second] of rows) {
      if (isPlaceholderCell(first) && isPlaceholderCell(second)) continue;
      if (isPlaceholderCell(first)) out.push(`- ${second}`);
      else if (isPlaceholderCell(second)) out.push(`- ${first}`);
      else out.push(`- ${first}: ${second}`);
    }
    return out;
  }

  // Grouped 3+ column tables (category in col 0 with blank continuation rows).
  const isGrouped = rows.some((row) => row[0] === "" && row.slice(1).some((c) => !isPlaceholderCell(c)));
  if (isGrouped) {
    const out: string[] = [];
    let inGroup = false;

    for (const row of rows) {
      const [first, ...rest] = row;
      const nonPlaceholderRest = rest.filter((c) => !isPlaceholderCell(c));

      if (first === "") {
        const formatted = formatTableRestItems(rest, cleanHeaders.slice(1));
        if (formatted) out.push(`- ${formatted}`);
        continue;
      }

      if (nonPlaceholderRest.length === 0) {
        if (out.length > 0 && out[out.length - 1] !== "") out.push("");
        out.push(ensureBold(first));
        inGroup = true;
        continue;
      }

      // Summary/total row inside a grouped table (e.g. "| **Total del mes** | – | 7 177 € |").
      const isSummaryRow = isPlaceholderCell(rest[0]) || (rest.length >= 2 && nonPlaceholderRest.length === 1);
      if (isSummaryRow) {
        if (inGroup && out.length > 0 && out[out.length - 1] !== "") out.push("");
        inGroup = false;
        out.push(`${ensureBold(first)}: ${nonPlaceholderRest.join(" · ")}`);
        continue;
      }

      if (out.length > 0 && out[out.length - 1] !== "") out.push("");
      out.push(ensureBold(first));
      const formatted = formatTableRestItems(rest, cleanHeaders.slice(1));
      if (formatted) out.push(`- ${formatted}`);
      inGroup = true;
    }

    return out;
  }

  // General 3+ column tables: "- **RowLabel**: Col2 Val2 · Col3 Val3".
  const out: string[] = [];
  for (const row of rows) {
    const [first, ...rest] = row;
    const details: string[] = [];
    for (let i = 0; i < rest.length; i++) {
      if (isPlaceholderCell(rest[i])) continue;
      const header = cleanHeaders[i + 1];
      details.push(header ? `${header} ${rest[i]}` : rest[i]);
    }
    if (isPlaceholderCell(first) && details.length === 0) continue;
    if (isPlaceholderCell(first)) out.push(`- ${details.join(" · ")}`);
    else if (details.length === 0) out.push(`- ${ensureBold(first)}`);
    else out.push(`- ${ensureBold(first)}: ${details.join(" · ")}`);
  }
  return out;
}

/**
 * Rewrites Markdown pipe tables into mobile-friendly Telegram sections and
 * bullet lists before chunking or HTML conversion. Idempotent and skips fenced
 * code blocks.
 */
export function normalizeTelegramMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      out.push(line);
      continue;
    }

    if (
      !inCodeFence &&
      line.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      if (headers.length >= 2) {
        const bodyRows: string[][] = [];
        let j = i + 2;
        while (j < lines.length) {
          const rowLine = lines[j];
          if (!rowLine.trim() || !rowLine.includes("|") || /^\s*```/.test(rowLine)) break;
          if (!isTableSeparatorRow(rowLine)) {
            bodyRows.push(splitTableRow(rowLine));
          }
          j += 1;
        }

        if (bodyRows.length > 0) {
          out.push(...convertParsedTable(headers, bodyRows));
          i = j - 1;
          continue;
        }
      }
    }

    out.push(line);
  }

  return out.join("\n");
}

function formatEmphasis(text: string): string {
  let result = text;
  // Bold + italic (***text***).
  result = result.replace(/(?<!\*)\*\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*\*(?!\*)/g, "<b><i>$1</i></b>");
  // Bold (**text** and word-boundary __text__).
  result = result.replace(/(?<!\*)\*\*(?!\s)((?:(?!\*\*)[^\n])+?)(?<!\s)\*\*(?!\*)/g, "<b>$1</b>");
  result = result.replace(
    /(^|[^\p{L}\p{N}_])__(?!\s)([^_<>\n]+?)(?<!\s)__(?=$|[^\p{L}\p{N}_])/gu,
    "$1<b>$2</b>"
  );
  // Strikethrough (~~text~~), never crossing an existing HTML tag.
  result = result.replace(/~~(?!\s)([^~<>\n]+?)(?<!\s)~~/g, "<s>$1</s>");
  // Italic (*text* and word-boundary _text_), never crossing an existing HTML tag.
  result = result.replace(/(?<!\*)\*(?!\s)([^*\n<>]+?)(?<!\s)\*(?!\*)/g, "<i>$1</i>");
  result = result.replace(
    /(^|[^\p{L}\p{N}_])_(?!\s)([^_<>\n]+?)(?<!\s)_(?=$|[^\p{L}\p{N}_])/gu,
    "$1<i>$2</i>"
  );
  return result;
}

function formatInline(escapedText: string, appUrl: string): string {
  const codeSpans: string[] = [];
  let result = escapedText.replace(/`([^`\n]+)`/g, (_, code: string) => {
    codeSpans.push(`<code>${code}</code>`);
    return `\u0000C${codeSpans.length - 1}\u0000`;
  });

  const linkTokens: string[] = [];
  result = result.replace(/!?\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => {
    const formattedLabel = formatEmphasis(label);
    const resolved = resolveSafeGridlyHref(href);
    linkTokens.push(resolved ? `<a href="${appUrl}${resolved.href}">${formattedLabel}</a>` : formattedLabel);
    return `\u0000L${linkTokens.length - 1}\u0000`;
  });

  result = formatEmphasis(result);
  result = result.replace(/\u0000L(\d+)\u0000/g, (_, index: string) => linkTokens[Number(index)]);
  return result.replace(/\u0000C(\d+)\u0000/g, (_, index: string) => codeSpans[Number(index)]);
}

function formatContentLine(rawLine: string, baseUrl: string): string {
  const escaped = escapeHtml(rawLine);
  const heading = /^#{1,6}\s+(.*)$/.exec(escaped);
  if (heading) {
    const inner = formatInline(heading[1], baseUrl).replace(/<\/?b>/g, "");
    return `<b>${inner}</b>`;
  }
  const bulleted = escaped.replace(/^(\s*)[-*+]\s+/, "$1• ");
  return formatInline(bulleted, baseUrl);
}

/**
 * Converts the assistant's Markdown to the HTML subset Telegram accepts:
 * tables → structured bullet lists, headings and **bold** → <b>, *italic* → <i>,
 * ~~strike~~ → <s>, `code` → <code>, fenced code → <pre>, blockquotes → <blockquote>,
 * horizontal rules → spacing, list markers → "•", and internal Gridly links →
 * absolute links on `appUrl`. Other links keep only their text. Unmatched
 * markers are left as plain text.
 */
export function markdownToTelegramHtml(markdown: string, appUrl: string): string {
  const baseUrl = appUrl.replace(/\/+$/, "");
  const lines = normalizeTelegramMarkdown(markdown).split("\n");
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Fenced code block (```lang ... ```).
    if (/^\s*```/.test(line)) {
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !/^\s*```\s*$/.test(lines[j])) {
        codeLines.push(lines[j]);
        j += 1;
      }
      out.push(`<pre>${escapeHtml(codeLines.join("\n"))}</pre>`);
      i = j;
      continue;
    }

    // Horizontal rule (---, ***, ___): replace with clean spacing, never literal dashes.
    if (/^\s*(?:([-*_])\s*){3,}$/.test(line) && new Set(line.replace(/\s+/g, "")).size === 1) {
      while (i + 1 < lines.length && lines[i + 1].trim() === "") i += 1;
      if (i + 1 >= lines.length) {
        if (out[out.length - 1] === "") out.pop();
      } else if (out.length > 0 && out[out.length - 1] !== "") {
        out.push("");
      }
      continue;
    }

    // Blockquote (> ...): merge consecutive quote lines into one <blockquote>.
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      let j = i;
      while (j < lines.length && /^\s*>\s?/.test(lines[j])) {
        quoteLines.push(formatContentLine(lines[j].replace(/^\s*>\s?/, ""), baseUrl));
        j += 1;
      }
      out.push(`<blockquote>${quoteLines.join("\n")}</blockquote>`);
      i = j - 1;
      continue;
    }

    out.push(formatContentLine(line, baseUrl));
  }

  return out.join("\n");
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
