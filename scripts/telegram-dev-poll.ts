// Development only: removes the bot's webhook and forwards updates from
// getUpdates to the local webhook route, so the bot works against `npm run dev`
// without a public URL. Use a separate development bot, never the production one.
// Usage: npm run telegram:dev-poll (PORT defaults to 3000).

const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const port = process.env.PORT ?? "3000";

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
  if (!token || !secret) {
    console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET first.");
    process.exit(1);
  }

  await call("deleteWebhook", { drop_pending_updates: false });
  console.log(`Forwarding Telegram updates to http://localhost:${port}/api/telegram/webhook`);

  let offset = 0;
  for (;;) {
    const updates = (await call("getUpdates", {
      offset,
      timeout: 30,
      allowed_updates: ["message", "callback_query"],
    })) as { update_id: number }[];

    for (const update of updates) {
      offset = update.update_id + 1;
      try {
        const response = await fetch(`http://localhost:${port}/api/telegram/webhook`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret },
          body: JSON.stringify(update),
        });
        console.log(`update ${update.update_id} → ${response.status}`);
      } catch (error) {
        console.error(`update ${update.update_id} failed:`, error instanceof Error ? error.message : error);
      }
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
