import { corsPreflight, oauthError, oauthJson, readOAuthForm } from "@/lib/server/oauth/http";
import { exchangeAuthorizationCode, refreshAccessToken } from "@/lib/server/oauth/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const form = await readOAuthForm(request);
  const grantType = form.get("grant_type");

  const result =
    grantType === "authorization_code"
      ? await exchangeAuthorizationCode({
          code: form.get("code"),
          clientId: form.get("client_id"),
          redirectUri: form.get("redirect_uri"),
          codeVerifier: form.get("code_verifier"),
        })
      : grantType === "refresh_token"
        ? await refreshAccessToken({ refreshToken: form.get("refresh_token"), clientId: form.get("client_id") })
        : null;

  if (!result) {
    return oauthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  }
  if (!result.ok) {
    return oauthError(result.error, result.description, result.error === "invalid_client" ? 401 : 400);
  }
  return oauthJson(result.value);
}

export const OPTIONS = corsPreflight;
