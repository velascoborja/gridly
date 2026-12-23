import { generateAuthenticationOptions } from "@simplewebauthn/server";
import type { PasskeyVerificationPurpose } from "@/lib/app-lock";
import { getSessionAuthState } from "@/lib/server/session";
import { resolveWebAuthnConfig } from "@/lib/server/passkeys/config";
import {
  createWebAuthnChallenge,
  listUserPasskeysWithCredentials,
} from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

function parsePurpose(value: unknown): PasskeyVerificationPurpose | null {
  return value === "unlock" || value === "step_up" ? value : null;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const purpose = parsePurpose(body?.purpose);
  if (!purpose) {
    return Response.json({ error: "invalidPurpose" }, { status: 400, headers: NO_STORE });
  }

  const state = await getSessionAuthState();
  if (!state.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (purpose === "step_up" && state.locked) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const passkeys = await listUserPasskeysWithCredentials(state.user.id);
  if (passkeys.length === 0) {
    return Response.json({ error: "noPasskeys" }, { status: 400, headers: NO_STORE });
  }

  const { rpID } = resolveWebAuthnConfig(request.url);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: passkeys.map((passkey) => ({
      id: new Uint8Array(Buffer.from(passkey.credentialId, "base64url")),
      type: "public-key" as const,
      ...(passkey.transports.length > 0 ? { transports: passkey.transports } : {}),
    })),
  });

  const { challengeId } = await createWebAuthnChallenge(
    state.user.id,
    purpose,
    options.challenge
  );

  return Response.json({ challengeId, options }, { headers: NO_STORE });
}
