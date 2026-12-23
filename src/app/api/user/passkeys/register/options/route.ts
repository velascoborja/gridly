import { generateRegistrationOptions } from "@simplewebauthn/server";
import { MAX_PASSKEYS_PER_USER } from "@/lib/app-lock";
import { requireStepUp } from "@/lib/server/session";
import { resolveWebAuthnConfig } from "@/lib/server/passkeys/config";
import {
  createWebAuthnChallenge,
  listUserPasskeysWithCredentials,
} from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const stepUp = await requireStepUp({ allowFreshSessionRecovery: true });
  if (!stepUp.ok) return stepUp.response;

  const existing = await listUserPasskeysWithCredentials(stepUp.user.id);
  if (existing.length >= MAX_PASSKEYS_PER_USER) {
    return Response.json({ error: "passkeyLimitReached" }, { status: 409, headers: NO_STORE });
  }

  const { rpName, rpID } = resolveWebAuthnConfig(request.url);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userID: stepUp.user.id,
    userName: stepUp.user.email ?? stepUp.user.id,
    userDisplayName: stepUp.user.name ?? stepUp.user.email ?? "Gridly",
    attestationType: "none",
    excludeCredentials: existing.map((passkey) => ({
      id: new Uint8Array(Buffer.from(passkey.credentialId, "base64url")),
      type: "public-key" as const,
      ...(passkey.transports.length > 0 ? { transports: passkey.transports } : {}),
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "required",
    },
  });

  const { challengeId } = await createWebAuthnChallenge(
    stepUp.user.id,
    "register",
    options.challenge
  );

  return Response.json({ challengeId, options }, { headers: NO_STORE });
}
