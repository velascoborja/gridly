// Client-safe OAuth 2.1 helpers for the MCP authorization server: constants,
// request validation and metadata. Hashing, token generation and database access
// live in src/lib/server/oauth/.

import type { McpTokenScope } from "./mcp-tokens.ts";

export const OAUTH_ACCESS_TOKEN_PREFIX = "gridly_oat_";
export const OAUTH_REFRESH_TOKEN_PREFIX = "gridly_ort_";
export const OAUTH_CODE_PREFIX = "gridly_oac_";
export const OAUTH_CLIENT_ID_PREFIX = "gridly_client_";

export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const OAUTH_CODE_TTL_SECONDS = 10 * 60;

export const OAUTH_SCOPES = ["read", "write"] as const;
export const OAUTH_CLIENT_NAME_MAX_LENGTH = 100;
export const OAUTH_DEFAULT_CLIENT_NAME = "MCP client";
export const OAUTH_MAX_REDIRECT_URIS = 10;
const REDIRECT_URI_MAX_LENGTH = 2000;

export const MCP_ENDPOINT_PATH = "/api/mcp";
export const OAUTH_PATHS = {
  authorize: "/api/oauth/authorize",
  token: "/api/oauth/token",
  register: "/api/oauth/register",
  revoke: "/api/oauth/revoke",
  consent: "/oauth/consent",
  protectedResource: "/.well-known/oauth-protected-resource",
} as const;

const TOKEN_BODY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PKCE_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PKCE_VERIFIER_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

function hasTokenShape(value: string, prefix: string): boolean {
  return value.startsWith(prefix) && TOKEN_BODY_PATTERN.test(value.slice(prefix.length));
}

export function isWellFormedAccessToken(value: string): boolean {
  return hasTokenShape(value, OAUTH_ACCESS_TOKEN_PREFIX);
}

export function isWellFormedRefreshToken(value: string): boolean {
  return hasTokenShape(value, OAUTH_REFRESH_TOKEN_PREFIX);
}

export function isWellFormedAuthorizationCode(value: string): boolean {
  return hasTokenShape(value, OAUTH_CODE_PREFIX);
}

export function isWellFormedCodeVerifier(value: string): boolean {
  return PKCE_VERIFIER_PATTERN.test(value);
}

/**
 * Maps the space-separated `scope` a client asks for to a Gridly scope. Unknown
 * scopes (openid, mcp…) are ignored instead of rejected, so clients with a fixed
 * scope list still connect; only an explicit "write" asks for write access.
 */
export function parseRequestedScope(scope: string | null | undefined): McpTokenScope {
  const parts = (scope ?? "").split(/\s+/).filter(Boolean);
  return parts.includes("write") ? "write" : "read";
}

/** The `scope` value returned to clients for a granted Gridly scope. */
export function formatGrantedScope(scope: McpTokenScope): string {
  return scope === "write" ? "read write" : "read";
}

const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Redirect URIs must be absolute and fragment-free: https anywhere, http only on
 * loopback (native and CLI clients), or a private-use scheme for native apps.
 */
export function isAllowedRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > REDIRECT_URI_MAX_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.hash || value.includes("#")) return false;
  if (url.username || url.password) return false;
  if (BLOCKED_SCHEMES.has(url.protocol)) return false;
  if (url.protocol === "https:") return url.hostname.length > 0;
  if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname);
  // Private-use URI scheme (RFC 8252 §7.1), e.g. cursor://…
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol);
}

/** What the consent screen shows to identify where the user will be sent. */
export function describeRedirectTarget(redirectUri: string): string {
  const url = new URL(redirectUri);
  return url.protocol === "https:" || url.protocol === "http:" ? url.host : url.protocol.slice(0, -1);
}

export interface ClientRegistrationInput {
  clientName: string;
  redirectUris: string[];
}

export type ClientRegistrationResult =
  | { ok: true; value: ClientRegistrationInput }
  | { ok: false; error: "invalid_redirect_uri" | "invalid_client_metadata"; description: string };

/** Validates an RFC 7591 registration request. Only public clients with PKCE are supported. */
export function parseClientRegistration(body: unknown): ClientRegistrationResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "invalid_client_metadata", description: "Body must be a JSON object" };
  }
  const input = body as Record<string, unknown>;

  const redirectUris = input.redirect_uris;
  if (!Array.isArray(redirectUris) || redirectUris.length === 0 || redirectUris.length > OAUTH_MAX_REDIRECT_URIS) {
    return { ok: false, error: "invalid_redirect_uri", description: "redirect_uris must list 1 to 10 URIs" };
  }
  if (!redirectUris.every(isAllowedRedirectUri)) {
    return { ok: false, error: "invalid_redirect_uri", description: "Every redirect URI must be https, loopback http or a private-use scheme, without a fragment" };
  }

  const grantTypes = input.grant_types;
  if (grantTypes !== undefined) {
    if (!Array.isArray(grantTypes) || !grantTypes.every((grant) => grant === "authorization_code" || grant === "refresh_token")) {
      return { ok: false, error: "invalid_client_metadata", description: "Only authorization_code and refresh_token grants are supported" };
    }
  }

  const responseTypes = input.response_types;
  if (responseTypes !== undefined) {
    if (!Array.isArray(responseTypes) || !responseTypes.every((type) => type === "code")) {
      return { ok: false, error: "invalid_client_metadata", description: "Only the code response type is supported" };
    }
  }

  const rawName = typeof input.client_name === "string" ? input.client_name.trim() : "";
  const clientName = rawName ? rawName.slice(0, OAUTH_CLIENT_NAME_MAX_LENGTH) : OAUTH_DEFAULT_CLIENT_NAME;

  return { ok: true, value: { clientName, redirectUris: [...new Set(redirectUris)] } };
}

export interface AuthorizationRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
  scope: McpTokenScope;
}

export type AuthorizationRequestResult =
  | { ok: true; value: AuthorizationRequest }
  /** The client or redirect URI can't be trusted: show an error, never redirect. */
  | { ok: false; redirect: false; error: "invalid_client" | "invalid_redirect_uri" }
  /** The redirect URI is valid: send the error back to the client. */
  | { ok: false; redirect: true; redirectUri: string; state: string | null; error: "invalid_request" | "unsupported_response_type"; description: string };

/**
 * Validates authorization request parameters against the registered client.
 * `registeredRedirectUris` is null when the client doesn't exist.
 */
export function parseAuthorizationRequest(
  params: URLSearchParams,
  registeredRedirectUris: readonly string[] | null
): AuthorizationRequestResult {
  const clientId = params.get("client_id");
  if (!clientId || !registeredRedirectUris) return { ok: false, redirect: false, error: "invalid_client" };

  // A client with a single registered URI may omit redirect_uri; otherwise it must match exactly.
  const requestedRedirect = params.get("redirect_uri");
  const redirectUri = requestedRedirect ?? (registeredRedirectUris.length === 1 ? registeredRedirectUris[0] : null);
  if (!redirectUri || !registeredRedirectUris.includes(redirectUri)) {
    return { ok: false, redirect: false, error: "invalid_redirect_uri" };
  }

  const state = params.get("state");
  const fail = (error: "invalid_request" | "unsupported_response_type", description: string): AuthorizationRequestResult => ({
    ok: false,
    redirect: true,
    redirectUri,
    state,
    error,
    description,
  });

  if (params.get("response_type") !== "code") return fail("unsupported_response_type", "response_type must be code");

  const codeChallenge = params.get("code_challenge");
  if (!codeChallenge || !PKCE_CHALLENGE_PATTERN.test(codeChallenge)) {
    return fail("invalid_request", "A S256 code_challenge is required");
  }
  if (params.get("code_challenge_method") !== "S256") {
    return fail("invalid_request", "code_challenge_method must be S256");
  }

  return {
    ok: true,
    value: { clientId, redirectUri, codeChallenge, state, scope: parseRequestedScope(params.get("scope")) },
  };
}

/** Builds the client redirect carrying either a code or an error, plus the state. */
export function buildClientRedirect(
  redirectUri: string,
  params: Record<string, string | null | undefined>
): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
}

export function protectedResourceMetadataUrl(origin: string): string {
  return `${origin}${OAUTH_PATHS.protectedResource}${MCP_ENDPOINT_PATH}`;
}

export function buildProtectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_ENDPOINT_PATH}`,
    authorization_servers: [origin],
    scopes_supported: [...OAUTH_SCOPES],
    bearer_methods_supported: ["header"],
    resource_name: "Gridly",
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${OAUTH_PATHS.authorize}`,
    token_endpoint: `${origin}${OAUTH_PATHS.token}`,
    registration_endpoint: `${origin}${OAUTH_PATHS.register}`,
    revocation_endpoint: `${origin}${OAUTH_PATHS.revoke}`,
    scopes_supported: [...OAUTH_SCOPES],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
  };
}
