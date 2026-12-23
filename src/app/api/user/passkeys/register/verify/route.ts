import { verifyRegistrationResponse } from "@simplewebauthn/server";
import type { RegistrationResponseJSON } from "@simplewebauthn/types";
import { MAX_PASSKEYS_PER_USER, normalizePasskeyName } from "@/lib/app-lock";
import { getCurrentSessionToken, requireStepUp } from "@/lib/server/session";
import { resolveWebAuthnConfig } from "@/lib/server/passkeys/config";
import {
  consumeWebAuthnChallenge,
  countUserPasskeys,
  createUserPasskey,
  markSessionStepUpByRawToken,
} from "@/lib/server/passkeys/store";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const stepUp = await requireStepUp({ allowFreshSessionRecovery: true });
  if (!stepUp.ok) return stepUp.response;

  const body = await request.json().catch(() => null);
  const challengeId = typeof body?.challengeId === "string" ? body.challengeId : "";
  const name = normalizePasskeyName(body?.name);
  const response = body?.response as RegistrationResponseJSON | undefined;

  if (!challengeId || !name || !response || typeof response.id !== "string") {
    return Response.json({ error: "invalidPayload" }, { status: 400, headers: NO_STORE });
  }

  const currentCount = await countUserPasskeys(stepUp.user.id);
  if (currentCount >= MAX_PASSKEYS_PER_USER) {
    return Response.json({ error: "passkeyLimitReached" }, { status: 409, headers: NO_STORE });
  }

  const expectedChallenge = await consumeWebAuthnChallenge(
    stepUp.user.id,
    challengeId,
    "register"
  );
  if (!expectedChallenge) {
    return Response.json({ error: "challengeExpired" }, { status: 400, headers: NO_STORE });
  }

  const { rpID, expectedOrigin } = resolveWebAuthnConfig(request.url);

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (error) {
    console.error("Passkey registration verification failed:", error);
    return Response.json({ error: "verificationFailed" }, { status: 400, headers: NO_STORE });
  }

  if (!verification.verified || !verification.registrationInfo || !verification.registrationInfo.userVerified) {
    return Response.json({ error: "verificationFailed" }, { status: 400, headers: NO_STORE });
  }

  const {
    credentialID,
    credentialPublicKey,
    counter,
    credentialDeviceType,
    credentialBackedUp,
  } = verification.registrationInfo;

  try {
    const summary = await createUserPasskey({
      userId: stepUp.user.id,
      credentialId: Buffer.from(credentialID).toString("base64url"),
      publicKey: Buffer.from(credentialPublicKey).toString("base64url"),
      counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: response.response.transports,
      name,
    });

    const rawToken = await getCurrentSessionToken();
    if (rawToken) {
      await markSessionStepUpByRawToken(rawToken);
    }

    return Response.json({ passkey: summary }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("Failed to persist passkey:", error);
    return Response.json({ error: "duplicateOrSaveFailed" }, { status: 409, headers: NO_STORE });
  }
}
