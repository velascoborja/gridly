import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON } from "@simplewebauthn/types";
import type { PasskeyVerificationPurpose } from "@/lib/app-lock";
import { getCurrentSessionToken, getSessionAuthState } from "@/lib/server/session";
import { resolveWebAuthnConfig } from "@/lib/server/passkeys/config";
import {
  consumeWebAuthnChallenge,
  getUserPasskeyByCredentialId,
  markSessionStepUpByRawToken,
  recordPasskeyUsage,
  unlockSessionByRawToken,
} from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

function parsePurpose(value: unknown): PasskeyVerificationPurpose | null {
  return value === "unlock" || value === "step_up" ? value : null;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const purpose = parsePurpose(body?.purpose);
  const challengeId = typeof body?.challengeId === "string" ? body.challengeId : "";
  const response = body?.response as AuthenticationResponseJSON | undefined;

  if (!purpose || !challengeId || !response || typeof response.id !== "string") {
    return Response.json({ error: "invalidPayload" }, { status: 400, headers: NO_STORE });
  }

  const state = await getSessionAuthState();
  if (!state.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  if (purpose === "step_up" && state.locked) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const expectedChallenge = await consumeWebAuthnChallenge(
    state.user.id,
    challengeId,
    purpose
  );
  if (!expectedChallenge) {
    return Response.json({ error: "challengeExpired" }, { status: 400, headers: NO_STORE });
  }

  const storedPasskey = await getUserPasskeyByCredentialId(state.user.id, response.id);
  if (!storedPasskey) {
    return Response.json({ error: "unknownPasskey" }, { status: 400, headers: NO_STORE });
  }

  const { rpID, expectedOrigin } = resolveWebAuthnConfig(request.url);

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
      authenticator: {
        credentialID: new Uint8Array(Buffer.from(storedPasskey.credentialId, "base64url")),
        credentialPublicKey: new Uint8Array(Buffer.from(storedPasskey.publicKey, "base64url")),
        counter: storedPasskey.counter,
        transports: storedPasskey.transports,
      },
    });
  } catch (error) {
    console.error("Passkey authentication verification failed:", error);
    return Response.json({ error: "verificationFailed" }, { status: 400, headers: NO_STORE });
  }

  if (!verification.verified || !verification.authenticationInfo.userVerified) {
    return Response.json({ error: "verificationFailed" }, { status: 400, headers: NO_STORE });
  }

  await recordPasskeyUsage(storedPasskey.id, verification.authenticationInfo.newCounter);

  const rawToken = await getCurrentSessionToken();
  if (!rawToken) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  if (purpose === "unlock") {
    await unlockSessionByRawToken(rawToken);
  } else {
    await markSessionStepUpByRawToken(rawToken);
  }

  return Response.json({ verified: true, purpose }, { headers: NO_STORE });
}
