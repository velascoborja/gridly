"use server";

import { buildClientRedirect, parseAuthorizationRequest } from "@/lib/oauth";
import { getSessionUser } from "@/lib/server/session";
import { createAuthorizationCode, getOAuthClient } from "@/lib/server/oauth/store";

export type OAuthConsentResult = { ok: true; redirectTo: string } | { ok: false };

/**
 * Answers the consent screen. The request is validated again from scratch, and the
 * client redirect URL is returned instead of redirecting, because the page's CSP
 * (form-action 'self') would block a form post that ends on the client's origin.
 */
export async function answerOAuthConsent(query: string, decision: { approve: boolean; allowWrites: boolean }): Promise<OAuthConsentResult> {
  const user = await getSessionUser();
  if (!user?.id) return { ok: false };

  const params = new URLSearchParams(query);
  const client = await getOAuthClient(params.get("client_id"));
  const parsed = parseAuthorizationRequest(params, client?.redirectUris ?? null);
  if (!parsed.ok) return { ok: false };

  const { clientId, redirectUri, codeChallenge, state } = parsed.value;

  if (!decision.approve) {
    return { ok: true, redirectTo: buildClientRedirect(redirectUri, { error: "access_denied", state }) };
  }

  const code = await createAuthorizationCode({
    clientId,
    userId: user.id,
    redirectUri,
    codeChallenge,
    scope: decision.allowWrites ? "write" : "read",
  });
  return { ok: true, redirectTo: buildClientRedirect(redirectUri, { code, state }) };
}
