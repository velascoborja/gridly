import { parseClientRegistration } from "@/lib/oauth";
import { corsPreflight, oauthError, oauthJson } from "@/lib/server/oauth/http";
import { registerOAuthClient } from "@/lib/server/oauth/store";

export const dynamic = "force-dynamic";

// Dynamic Client Registration (RFC 7591). Every client is public and must use PKCE,
// so no client secret is issued.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = parseClientRegistration(body);
  if (!parsed.ok) return oauthError(parsed.error, parsed.description);

  const client = await registerOAuthClient(parsed.value);
  return oauthJson(
    {
      client_id: client.clientId,
      client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    201
  );
}

export const OPTIONS = corsPreflight;
