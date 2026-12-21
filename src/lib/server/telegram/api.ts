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

/**
 * Sends the assistant's Markdown as one or more HTML messages. A chunk that
 * Telegram refuses to parse (HTTP 400) is resent as plain text.
 */
export async function sendTelegramMessage(chatId: number, markdown: string): Promise<void> {
  for (const chunk of chunkMarkdown(normalizeTelegramMarkdown(markdown))) {
    const html = markdownToTelegramHtml(chunk, getAppUrl());
    try {
      await callTelegramApiWithRetry("sendMessage", {
        chat_id: chatId,
        text: html,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      if (!(error instanceof TelegramApiError) || error.status !== 400) throw error;
      await callTelegramApiWithRetry("sendMessage", {
        chat_id: chatId,
        text: stripTelegramHtml(html),
        link_preview_options: { is_disabled: true },
      });
    }
  }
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
