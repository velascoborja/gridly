import { after } from "next/server";
import { parseTelegramUpdate } from "@/lib/telegram";
import { getTelegramWebhookSecret, isTelegramEnabled } from "@/lib/server/telegram/config";
import { isValidTelegramWebhookSecret } from "@/lib/server/telegram/crypto";
import { handleTelegramUpdate } from "@/lib/server/telegram/handle-update";

export const dynamic = "force-dynamic";
// Telegram waits only a few seconds for the webhook response, so the turn runs
// in Next's `after` callback, which lives up to this route's max duration.
export const maxDuration = 120;

const NO_STORE = { "Cache-Control": "no-store" };

function ok(): Response {
  return new Response(null, { status: 200, headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!isTelegramEnabled()) {
    return new Response(null, { status: 404, headers: NO_STORE });
  }

  const secret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!isValidTelegramWebhookSecret(secret, getTelegramWebhookSecret())) {
    return new Response(null, { status: 401, headers: NO_STORE });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return ok();
  }

  // Updates we don't handle (groups, edits, bots) are acknowledged so Telegram doesn't retry them.
  const incoming = parseTelegramUpdate(raw);
  if (!incoming) return ok();

  after(() => handleTelegramUpdate(incoming));
  return ok();
}
