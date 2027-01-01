import {
  chunkMarkdown,
  markdownToTelegramHtml,
  normalizeTelegramMarkdown,
  stripTelegramHtml,
} from "@/lib/telegram";
import { getAppUrl, getTelegramBotToken } from "./config";

const TELEGRAM_API_URL = "https://api.telegram.org";
const TELEGRAM_API_TIMEOUT_MS = 10_000;
// Longest rate-limit wait honored before giving up on a message.
const MAX_RETRY_AFTER_SECONDS = 5;

/** A Bot API error. Its message never contains the bot token (it is part of the request URL). */
export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly status: number,
    readonly description: string,
    readonly retryAfterSeconds?: number
  ) {
    super(`Telegram ${method} failed (${status}): ${description}`);
    this.name = "TelegramApiError";
  }
}

export async function callTelegramApi(method: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`${TELEGRAM_API_URL}/bot${getTelegramBotToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TELEGRAM_API_TIMEOUT_MS),
  });
  const data = (await response.json().catch(() => null)) as
    | { ok?: boolean; result?: unknown; description?: string; parameters?: { retry_after?: number } }
    | null;
  if (!response.ok || !data?.ok) {
    throw new TelegramApiError(
      method,
      response.status,
      data?.description ?? "unknown error",
      data?.parameters?.retry_after
    );
  }
  return data.result;
}

/** Calls the API, waiting once for Telegram's retry_after when rate limited (HTTP 429). */
async function callTelegramApiWithRetry(method: string, body: Record<string, unknown>): Promise<unknown> {
  try {
    return await callTelegramApi(method, body);
  } catch (error) {
    if (
      !(error instanceof TelegramApiError) ||
      error.status !== 429 ||
      error.retryAfterSeconds === undefined ||
      error.retryAfterSeconds > MAX_RETRY_AFTER_SECONDS
    ) {
      throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, error.retryAfterSeconds! * 1000));
    return callTelegramApi(method, body);
  }
}

export interface TelegramInlineKeyboardButton {
  text: string;
  callback_data: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

/**
 * Sends the assistant's Markdown as one or more HTML messages. A chunk that
 * Telegram refuses to parse (HTTP 400) is resent as plain text. When
 * `replyMarkup` is given, it is attached to the final chunk.
 */
export async function sendTelegramMessage(
  chatId: number,
  markdown: string,
  options?: { replyMarkup?: TelegramInlineKeyboardMarkup }
): Promise<number | null> {
  const chunks = chunkMarkdown(normalizeTelegramMarkdown(markdown));
  let lastMessageId: number | null = null;
  for (let i = 0; i < chunks.length; i++) {
    const html = markdownToTelegramHtml(chunks[i], getAppUrl());
    const replyMarkup = i === chunks.length - 1 ? options?.replyMarkup : undefined;
    let result: unknown;
    try {
      result = await callTelegramApiWithRetry("sendMessage", {
        chat_id: chatId,
        text: html,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
    } catch (error) {
      if (!(error instanceof TelegramApiError) || error.status !== 400) throw error;
      result = await callTelegramApiWithRetry("sendMessage", {
        chat_id: chatId,
        text: stripTelegramHtml(html),
        link_preview_options: { is_disabled: true },
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      });
    }
    if (
      result &&
      typeof result === "object" &&
      typeof (result as Record<string, unknown>).message_id === "number"
    ) {
      lastMessageId = (result as Record<string, unknown>).message_id as number;
    }
  }
  return lastMessageId;
}

/**
 * Edits a previously sent Telegram message in place (used to replace a pending
 * confirmation message with its applied/cancelled/failed state and remove buttons).
 */
export async function editTelegramMessage(
  chatId: number,
  messageId: number,
  markdown: string,
  options?: { replyMarkup?: TelegramInlineKeyboardMarkup }
): Promise<void> {
  const html = markdownToTelegramHtml(normalizeTelegramMarkdown(markdown), getAppUrl());
  const replyMarkup = options?.replyMarkup ?? { inline_keyboard: [] };
  try {
    await callTelegramApiWithRetry("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: html,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_markup: replyMarkup,
    });
  } catch (error) {
    if (!(error instanceof TelegramApiError) || error.status !== 400) throw error;
    if (error.description.toLowerCase().includes("message is not modified")) return;
    await callTelegramApiWithRetry("editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: stripTelegramHtml(html),
      link_preview_options: { is_disabled: true },
      reply_markup: replyMarkup,
    });
  }
}

/** Removes inline buttons from a message without changing its text (best-effort). */
export async function clearTelegramMessageButtons(chatId: number, messageId: number): Promise<void> {
  try {
    await callTelegramApi("editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [] },
    });
  } catch (error) {
    if (error instanceof TelegramApiError && error.status === 400) return;
    throw error;
  }
}

/** Acknowledges a callback query so Telegram clears the button's loading state. */
export async function answerTelegramCallbackQuery(
  callbackQueryId: string,
  text?: string
): Promise<void> {
  await callTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export async function sendTelegramTyping(chatId: number): Promise<void> {
  await callTelegramApi("sendChatAction", { chat_id: chatId, action: "typing" });
}

export async function setTelegramMessageReaction(
  chatId: number,
  messageId: number,
  emoji: string | null
): Promise<void> {
  await callTelegramApi("setMessageReaction", {
    chat_id: chatId,
    message_id: messageId,
    reaction: emoji ? [{ type: "emoji", emoji }] : [],
  });
}

const TELEGRAM_FILE_DOWNLOAD_TIMEOUT_MS = 15_000;

export class TelegramFileTooLargeError extends Error {
  constructor(readonly maxBytes: number) {
    super(`Telegram file exceeds ${maxBytes} bytes`);
    this.name = "TelegramFileTooLargeError";
  }
}

/**
 * Resolves a Telegram `file_id` via `getFile` and downloads its binary contents
 * up to `maxBytes`. Errors never include the bot token or file download URL.
 */
export async function downloadTelegramFile(
  fileId: string,
  options: { maxBytes: number; abortSignal?: AbortSignal }
): Promise<Uint8Array> {
  const fileInfo = await callTelegramApi("getFile", { file_id: fileId });
  if (!fileInfo || typeof fileInfo !== "object") {
    throw new TelegramApiError("getFile", 502, "missing file metadata");
  }
  const record = fileInfo as Record<string, unknown>;
  const filePath = typeof record.file_path === "string" ? record.file_path.replace(/^\/+/, "") : "";
  const fileSize = typeof record.file_size === "number" ? record.file_size : null;

  if (!filePath) {
    throw new TelegramApiError("getFile", 502, "missing file_path");
  }
  if (fileSize !== null && fileSize > options.maxBytes) {
    throw new TelegramFileTooLargeError(options.maxBytes);
  }

  const signals = [AbortSignal.timeout(TELEGRAM_FILE_DOWNLOAD_TIMEOUT_MS)];
  if (options.abortSignal) signals.push(options.abortSignal);

  const response = await fetch(`${TELEGRAM_API_URL}/file/bot${getTelegramBotToken()}/${filePath}`, {
    method: "GET",
    signal: AbortSignal.any(signals),
  });
  if (!response.ok) {
    throw new TelegramApiError("downloadFile", response.status, response.statusText || "download failed");
  }

  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
    throw new TelegramFileTooLargeError(options.maxBytes);
  }

  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (buffer.byteLength > options.maxBytes) {
      throw new TelegramFileTooLargeError(options.maxBytes);
    }
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > options.maxBytes) {
      await reader.cancel().catch(() => {});
      throw new TelegramFileTooLargeError(options.maxBytes);
    }
    chunks.push(value);
  }

  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
