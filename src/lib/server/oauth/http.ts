// Shared response helpers for the OAuth endpoints and discovery documents.

export const OAUTH_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
} as const;

const NO_STORE = { "Cache-Control": "no-store", Pragma: "no-cache" } as const;

/** The public origin of this deployment, used as issuer and to build endpoint URLs. */
export function getPublicOrigin(request: Request): string {
  return new URL(request.url).origin;
}

export function corsPreflight(): Response {
  return new Response(null, { status: 204, headers: OAUTH_CORS_HEADERS });
}

export function oauthJson(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...OAUTH_CORS_HEADERS, ...NO_STORE, ...headers } });
}

export function oauthError(error: string, description: string, status = 400): Response {
  return oauthJson({ error, error_description: description }, status);
}

/** Discovery documents are public and may be cached briefly. */
export function metadataJson(body: unknown): Response {
  return Response.json(body, {
    headers: { ...OAUTH_CORS_HEADERS, "Cache-Control": "public, max-age=300" },
  });
}

/** Token and revocation requests are form-encoded (RFC 6749); JSON is accepted too for lenient clients. */
export async function readOAuthForm(request: Request): Promise<URLSearchParams> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    const params = new URLSearchParams();
    if (body && typeof body === "object") {
      for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
        if (typeof value === "string") params.set(key, value);
      }
    }
    return params;
  }
  const text = await request.text().catch(() => "");
  return new URLSearchParams(text);
}
