import { buildTelegramDeepLink } from "@/lib/telegram";
import { getSessionUser, requireStepUp } from "@/lib/server/session";
import { getTelegramBotUsername, isTelegramEnabled } from "@/lib/server/telegram/config";
import {
  createTelegramLinkToken,
  deleteTelegramLink,
  getTelegramLinkStatus,
} from "@/lib/server/telegram/store";

// Settings endpoints for the Telegram channel: link status, a fresh t.me deep
// link, and unlinking. See docs/features/telegram-assistant.md.

const NO_STORE = { "Cache-Control": "no-store" };

function unauthorized(): Response {
  return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
}

export async function GET() {
  const user = await getSessionUser();
  if (!user?.id) return unauthorized();

  if (!isTelegramEnabled()) {
    // An existing link stays visible so it can still be removed. Deployments
    // without the Telegram tables simply report no link.
    const existing = await getTelegramLinkStatus(user.id).catch(() => null);
    return Response.json(
      {
        enabled: false,
        linked: existing?.linked ?? false,
        linkedAt: existing?.linkedAt?.toISOString() ?? null,
        lastUsedAt: existing?.lastUsedAt?.toISOString() ?? null,
      },
      { headers: NO_STORE }
    );
  }

  const status = await getTelegramLinkStatus(user.id);
  return Response.json(
    {
      enabled: true,
      linked: status.linked,
      linkedAt: status.linkedAt?.toISOString() ?? null,
      lastUsedAt: status.lastUsedAt?.toISOString() ?? null,
    },
    { headers: NO_STORE }
  );
}

export async function POST() {
  const stepUp = await requireStepUp();
  if (!stepUp.ok) return stepUp.response;
  const user = stepUp.user;

  if (!isTelegramEnabled()) {
    return Response.json({ error: "Telegram unavailable" }, { status: 503, headers: NO_STORE });
  }

  const { token, expiresAt } = await createTelegramLinkToken(user.id);
  return Response.json(
    { url: buildTelegramDeepLink(getTelegramBotUsername(), token), expiresAt: expiresAt.toISOString() },
    { headers: NO_STORE }
  );
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user?.id) return unauthorized();

  await deleteTelegramLink(user.id);
  return new Response(null, { status: 204, headers: NO_STORE });
}
