import { isAiAssistantEnabled } from "@/lib/server/ai-usage";

// The Telegram channel is on only when the bot is configured and the in-app
// assistant itself is enabled.

export function isTelegramEnabled(): boolean {
  return (
    Boolean(
      process.env.TELEGRAM_BOT_TOKEN &&
        process.env.TELEGRAM_BOT_USERNAME &&
        process.env.TELEGRAM_WEBHOOK_SECRET
    ) && isAiAssistantEnabled()
  );
}

export function getTelegramBotToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN ?? "";
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");
}

export function getTelegramWebhookSecret(): string {
  return process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
}

/** Public app URL used for absolute links in bot messages, without a trailing slash. */
export function getAppUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
}
