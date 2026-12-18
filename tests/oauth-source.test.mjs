import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const store = read('src/lib/server/oauth/store.ts');
const tokenRoute = read('src/app/api/oauth/token/route.ts');
const authorizeRoute = read('src/app/api/oauth/authorize/route.ts');
const consentAction = read('src/lib/server/actions/oauth-consent.ts');
const mcpRoute = read('src/app/api/mcp/route.ts');
const mcpTokens = read('src/lib/server/mcp-tokens.ts');
const grantRoute = read('src/app/api/user/oauth-grants/[grantId]/route.ts');

test('discovery documents exist at the paths MCP clients and the Gemini app probe', () => {
  for (const path of [
    'src/app/.well-known/oauth-authorization-server/route.ts',
    'src/app/.well-known/openid-configuration/route.ts',
    'src/app/.well-known/oauth-protected-resource/route.ts',
    'src/app/.well-known/oauth-protected-resource/api/mcp/route.ts',
  ]) {
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path);
  }
});

test('the MCP 401 points clients to the protected resource metadata', () => {
  assert.match(mcpRoute, /resource_metadata="\$\{resourceMetadata\}"/);
  assert.match(mcpRoute, /protectedResourceMetadataUrl\(getPublicOrigin\(request\)\)/);
});

test('authorization codes are single-use and only hashes are stored', () => {
  assert.match(store, /\.delete\(oauthAuthorizationCodes\)\s*\.where\(eq\(oauthAuthorizationCodes\.codeHash, hashOAuthSecret\(code\)\)\)\s*\.returning\(\)/);
  assert.match(store, /verifyPkceS256\(codeVerifier, stored\.codeChallenge\)/);
  assert.match(store, /stored\.clientId !== clientId/);
  assert.match(store, /stored\.expiresAt\.getTime\(\) <= Date\.now\(\)/);
  assert.doesNotMatch(store, /accessToken: accessToken|refreshToken: refreshToken,\s*\n\s*accessExpiresAt/);
  assert.match(store, /accessTokenHash: hashOAuthSecret\(accessToken\)/);
  assert.match(store, /refreshTokenHash: hashOAuthSecret\(refreshToken\)/);
});

test('refreshing keeps the same refresh token and swaps only the access token', () => {
  const refresh = store.slice(store.indexOf('export async function refreshAccessToken'), store.indexOf('export async function revokeOAuthToken'));
  assert.match(refresh, /\.set\(\{ accessTokenHash: hashOAuthSecret\(accessToken\), accessExpiresAt:/);
  assert.doesNotMatch(refresh, /refreshTokenHash:/);
  assert.match(refresh, /tokenResponse\(accessToken, refreshToken,/);
});

test('access tokens expire and MCP authentication routes them to the grant table', () => {
  assert.match(store, /gt\(oauthGrants\.accessExpiresAt, now\)/);
  assert.match(mcpTokens, /if \(isWellFormedAccessToken\(token\)\) return authenticateOAuthAccessToken\(token\);/);
});

test('the token endpoint supports only the code and refresh grants', () => {
  assert.match(tokenRoute, /grantType === "authorization_code"/);
  assert.match(tokenRoute, /grantType === "refresh_token"/);
  assert.match(tokenRoute, /unsupported_grant_type/);
});

test('authorize never redirects to an unverified URI and consent re-validates server-side', () => {
  assert.match(authorizeRoute, /if \(!parsed\.redirect\)/);
  assert.match(consentAction, /getSessionUser\(\)/);
  assert.match(consentAction, /parseAuthorizationRequest\(params, client\?\.redirectUris \?\? null\)/);
  assert.match(consentAction, /userId: user\.id/);
});

test('revoking a connected app is scoped to its owner', () => {
  assert.match(store, /and\(eq\(oauthGrants\.id, grantId\), eq\(oauthGrants\.userId, userId\)\)/);
  assert.match(grantRoute, /revokeOAuthGrantForUser\(user\.id, id\)/);
});
