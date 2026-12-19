// Points the Telegram bot at this deployment's webhook and registers the bot
// commands in Spanish (default) and English.
// Usage: npm run telegram:set-webhook (reads TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET
// and NEXT_PUBLIC_APP_URL from .env). See docs/features/telegram-assistant.md.

import { readFileSync } from "node:fs";

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");

type TelegramMessages = { Telegram: Record<string, string> };
const readMessages = (locale: "es" | "en"): Record<string, string> =>
  (JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8")) as TelegramMessages)
    .Telegram;

async function call(method: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!data.ok) throw new Error(`${method} failed: ${data.description ?? response.status}`);
  return data.result;
}

async function main() {
  if (!token || !secret || !appUrl) {
    console.error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and NEXT_PUBLIC_APP_URL first.");
    process.exit(1);
  }

  const url = `${appUrl}/api/telegram/webhook`;
  await call("setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });

  const es = readMessages("es");
  const en = readMessages("en");
  await call("setMyCommands", {
    commands: [
      { command: "nuevo", description: es.commandNew },
      { command: "ayuda", description: es.commandHelp },
      { command: "desvincular", description: es.commandUnlink },
    ],
  });
  await call("setMyCommands", {
    language_code: "en",
    commands: [
      { command: "new", description: en.commandNew },
      { command: "help", description: en.commandHelp },
      { command: "unlink", description: en.commandUnlink },
    ],
  });

  console.log(`Webhook set to ${url} and bot commands registered.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
