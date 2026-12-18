import { NextResponse } from "next/server";
import { OAUTH_PATHS, buildClientRedirect, parseAuthorizationRequest } from "@/lib/oauth";
import { getPublicOrigin } from "@/lib/server/oauth/http";
import { getOAuthClient } from "@/lib/server/oauth/store";

export const dynamic = "force-dynamic";

// Validates the authorization request and hands it to the localized consent page,
// which signs the user in if needed and asks for approval.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const client = await getOAuthClient(url.searchParams.get("client_id"));
  const parsed = parseAuthorizationRequest(url.searchParams, client?.redirectUris ?? null);
  const origin = getPublicOrigin(request);

  if (!parsed.ok) {
    if (!parsed.redirect) {
      // Never redirect to an unverified URI (RFC 6749 §4.1.2.1).
      return Response.json(
        { error: parsed.error, error_description: "Unknown client or unregistered redirect_uri" },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.redirect(
      buildClientRedirect(parsed.redirectUri, {
        error: parsed.error,
        error_description: parsed.description,
        state: parsed.state,
      })
    );
  }

  const consent = new URL(OAUTH_PATHS.consent, origin);
  consent.search = url.search;
  return NextResponse.redirect(consent);
}
