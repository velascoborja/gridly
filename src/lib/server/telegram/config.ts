import { isAiAssistantEnabled } from "@/lib/server/ai-usage";
import { getPublicSiteOrigin } from "@/lib/public-seo";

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

/**
 * Public app origin for absolute links in bot messages: NEXT_PUBLIC_APP_URL,
 * else the Vercel production domain, like the rest of the app.
 */
export function getAppUrl(): string {
  return getPublicSiteOrigin(process.env);
}
