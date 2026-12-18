import { corsPreflight, oauthJson, readOAuthForm } from "@/lib/server/oauth/http";
import { revokeOAuthToken } from "@/lib/server/oauth/store";

export const dynamic = "force-dynamic";

// Token revocation (RFC 7009): always 200, even for unknown tokens.
export async function POST(request: Request) {
  const form = await readOAuthForm(request);
  await revokeOAuthToken(form.get("token"));
  return oauthJson({});
}

export const OPTIONS = corsPreflight;
