import { chunkMarkdown, markdownToTelegramHtml, stripTelegramHtml } from "@/lib/telegram";
import { getAppUrl, getTelegramBotToken } from "./config";

const TELEGRAM_API_URL = "https://api.telegram.org";
const TELEGRAM_API_TIMEOUT_MS = 10_000;

/** A Bot API error. Its message never contains the bot token (it is part of the request URL). */
export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly status: number,
    readonly description: string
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
    | { ok?: boolean; result?: unknown; description?: string }
    | null;
  if (!response.ok || !data?.ok) {
    throw new TelegramApiError(method, response.status, data?.description ?? "unknown error");
  }
  return data.result;
}

/**
 * Sends the assistant's Markdown as one or more HTML messages. A chunk that
 * Telegram refuses to parse (HTTP 400) is resent as plain text.
 */
export async function sendTelegramMessage(chatId: number, markdown: string): Promise<void> {
  for (const chunk of chunkMarkdown(markdown)) {
    const html = markdownToTelegramHtml(chunk, getAppUrl());
    try {
      await callTelegramApi("sendMessage", {
        chat_id: chatId,
        text: html,
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      if (!(error instanceof TelegramApiError) || error.status !== 400) throw error;
      await callTelegramApi("sendMessage", {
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
