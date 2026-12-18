import test from "node:test";
import assert from "node:assert/strict";
import {
  OAUTH_ACCESS_TOKEN_PREFIX,
  buildAuthorizationServerMetadata,
  buildClientRedirect,
  buildProtectedResourceMetadata,
  describeRedirectTarget,
  formatGrantedScope,
  isAllowedRedirectUri,
  isWellFormedAccessToken,
  isWellFormedCodeVerifier,
  parseAuthorizationRequest,
  parseClientRegistration,
  parseRequestedScope,
  protectedResourceMetadataUrl,
} from "./oauth.ts";
import {
  generateAccessToken,
  generateAuthorizationCode,
  generateClientId,
  generateRefreshToken,
  hashOAuthSecret,
  verifyPkceS256,
} from "./server/oauth/crypto.ts";
import { extractMcpToken } from "./mcp-tokens.ts";

const GEMINI_REDIRECT = "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-123-appgridly.com";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

test("PKCE S256 matches the RFC 7636 example and rejects other verifiers", () => {
  assert.equal(verifyPkceS256(VERIFIER, CHALLENGE), true);
  assert.equal(verifyPkceS256(VERIFIER.replace("d", "e"), CHALLENGE), false);
  assert.equal(verifyPkceS256(VERIFIER, CHALLENGE.slice(1)), false);
  assert.equal(isWellFormedCodeVerifier(VERIFIER), true);
  assert.equal(isWellFormedCodeVerifier("short"), false);
});

test("generated OAuth secrets are prefixed, unique and stored by hash", () => {
  const access = generateAccessToken();
  assert.ok(access.startsWith(OAUTH_ACCESS_TOKEN_PREFIX));
  assert.equal(isWellFormedAccessToken(access), true);
  assert.notEqual(access, generateAccessToken());
  assert.equal(isWellFormedAccessToken(generateRefreshToken()), false);
  assert.equal(isWellFormedAccessToken(generateAuthorizationCode()), false);
  assert.match(generateClientId(), /^gridly_client_[A-Za-z0-9_-]{22}$/);
  assert.match(hashOAuthSecret(access), /^[0-9a-f]{64}$/);
});

test("MCP requests accept OAuth access tokens as bearer tokens but not refresh tokens", () => {
  const access = generateAccessToken();
  assert.equal(extractMcpToken(new Headers({ authorization: `Bearer ${access}` })), access);
  assert.equal(extractMcpToken(new Headers({ authorization: `Bearer ${generateRefreshToken()}` })), null);
});

test("redirect URIs allow https, loopback http and private-use schemes only", () => {
  assert.equal(isAllowedRedirectUri(GEMINI_REDIRECT), true);
  assert.equal(isAllowedRedirectUri("https://claude.ai/api/mcp/auth_callback"), true);
  assert.equal(isAllowedRedirectUri("http://localhost:6274/oauth/callback"), true);
  assert.equal(isAllowedRedirectUri("http://127.0.0.1:33418/callback"), true);
  assert.equal(isAllowedRedirectUri("cursor://anysphere.cursor-retrieval/oauth/callback"), true);
  assert.equal(isAllowedRedirectUri("http://evil.example/callback"), false);
  assert.equal(isAllowedRedirectUri("https://example.com/cb#fragment"), false);
  assert.equal(isAllowedRedirectUri("https://user:pass@example.com/cb"), false);
  assert.equal(isAllowedRedirectUri("javascript:alert(1)"), false);
  assert.equal(isAllowedRedirectUri("data:text/html,x"), false);
  assert.equal(isAllowedRedirectUri("/relative"), false);
  assert.equal(isAllowedRedirectUri(42), false);
});

test("client registration accepts a typical Gemini request and names unnamed clients", () => {
  const parsed = parseClientRegistration({
    client_name: "Gemini",
    redirect_uris: [GEMINI_REDIRECT, GEMINI_REDIRECT],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "client_secret_basic",
  });
  assert.deepEqual(parsed, { ok: true, value: { clientName: "Gemini", redirectUris: [GEMINI_REDIRECT] } });

  const unnamed = parseClientRegistration({ redirect_uris: [GEMINI_REDIRECT] });
  assert.equal(unnamed.ok && unnamed.value.clientName, "MCP client");
});

test("client registration rejects missing or unsafe redirect URIs and unsupported grants", () => {
  assert.equal(parseClientRegistration(null).ok, false);
  assert.deepEqual(parseClientRegistration({ redirect_uris: [] }).ok, false);
  const unsafe = parseClientRegistration({ redirect_uris: ["http://evil.example/cb"] });
  assert.equal(!unsafe.ok && unsafe.error, "invalid_redirect_uri");
  const implicit = parseClientRegistration({ redirect_uris: [GEMINI_REDIRECT], grant_types: ["implicit"] });
  assert.equal(!implicit.ok && implicit.error, "invalid_client_metadata");
  const tooMany = parseClientRegistration({ redirect_uris: Array.from({ length: 11 }, (_, i) => `https://a.example/${i}`) });
  assert.equal(tooMany.ok, false);
});

function authorizeParams(overrides: Record<string, string | null> = {}) {
  const base: Record<string, string | null> = {
    client_id: "gridly_client_abc",
    redirect_uri: GEMINI_REDIRECT,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "xyz",
    scope: "read write",
    ...overrides,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(base)) if (value !== null) params.set(key, value);
  return params;
}

test("authorization requests need a known client, a registered redirect URI and S256 PKCE", () => {
  const ok = parseAuthorizationRequest(authorizeParams(), [GEMINI_REDIRECT]);
  assert.deepEqual(ok, {
    ok: true,
    value: { clientId: "gridly_client_abc", redirectUri: GEMINI_REDIRECT, codeChallenge: CHALLENGE, state: "xyz", scope: "write" },
  });

  // Untrusted client or redirect: never redirect.
  assert.deepEqual(parseAuthorizationRequest(authorizeParams(), null), { ok: false, redirect: false, error: "invalid_client" });
  const otherRedirect = parseAuthorizationRequest(authorizeParams({ redirect_uri: "https://evil.example/cb" }), [GEMINI_REDIRECT]);
  assert.deepEqual(otherRedirect, { ok: false, redirect: false, error: "invalid_redirect_uri" });

  // A single registered URI may be omitted.
  const omitted = parseAuthorizationRequest(authorizeParams({ redirect_uri: null }), [GEMINI_REDIRECT]);
  assert.equal(omitted.ok && omitted.value.redirectUri, GEMINI_REDIRECT);

  // Errors after the redirect URI is trusted go back to the client.
  const noPkce = parseAuthorizationRequest(authorizeParams({ code_challenge: null }), [GEMINI_REDIRECT]);
  assert.equal(!noPkce.ok && noPkce.redirect && noPkce.error, "invalid_request");
  const plain = parseAuthorizationRequest(authorizeParams({ code_challenge_method: "plain" }), [GEMINI_REDIRECT]);
  assert.equal(!plain.ok && plain.redirect && plain.error, "invalid_request");
  const token = parseAuthorizationRequest(authorizeParams({ response_type: "token" }), [GEMINI_REDIRECT]);
  assert.equal(!token.ok && token.redirect && token.error, "unsupported_response_type");
});

test("scopes default to read and only an explicit write asks for writes", () => {
  assert.equal(parseRequestedScope(null), "read");
  assert.equal(parseRequestedScope("openid mcp"), "read");
  assert.equal(parseRequestedScope("read write"), "write");
  assert.equal(formatGrantedScope("write"), "read write");
  assert.equal(formatGrantedScope("read"), "read");
});

test("client redirects keep existing query parameters and skip empty values", () => {
  const url = new URL(buildClientRedirect("https://client.example/cb?x=1", { code: "abc", state: null }));
  assert.equal(url.searchParams.get("x"), "1");
  assert.equal(url.searchParams.get("code"), "abc");
  assert.equal(url.searchParams.has("state"), false);
  assert.equal(describeRedirectTarget(GEMINI_REDIRECT), "oauth-redirect.googleusercontent.com");
  assert.equal(describeRedirectTarget("cursor://x/cb"), "cursor");
});

test("discovery metadata advertises what the Gemini app requires", () => {
  const origin = "https://appgridly.com";
  const server = buildAuthorizationServerMetadata(origin);
  assert.equal(server.issuer, origin);
  assert.equal(server.authorization_endpoint, `${origin}/api/oauth/authorize`);
  assert.equal(server.token_endpoint, `${origin}/api/oauth/token`);
  assert.equal(server.registration_endpoint, `${origin}/api/oauth/register`);
  assert.deepEqual(server.response_types_supported, ["code"]);
  assert.deepEqual(server.code_challenge_methods_supported, ["S256"]);
  assert.deepEqual(server.grant_types_supported, ["authorization_code", "refresh_token"]);
  assert.deepEqual(server.token_endpoint_auth_methods_supported, ["none"]);

  const resource = buildProtectedResourceMetadata(origin);
  assert.equal(resource.resource, `${origin}/api/mcp`);
  assert.deepEqual(resource.authorization_servers, [origin]);
  assert.equal(protectedResourceMetadataUrl(origin), `${origin}/.well-known/oauth-protected-resource/api/mcp`);
});
