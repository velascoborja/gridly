import { and, desc, eq, gt, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { oauthAuthorizationCodes, oauthClients, oauthGrants } from "@/db/schema";
import { toMcpTokenScope, type McpTokenScope } from "@/lib/mcp-tokens";
import {
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_CODE_TTL_SECONDS,
  formatGrantedScope,
  isWellFormedAccessToken,
  isWellFormedAuthorizationCode,
  isWellFormedCodeVerifier,
  isWellFormedRefreshToken,
  type ClientRegistrationInput,
} from "@/lib/oauth";
import {
  generateAccessToken,
  generateAuthorizationCode,
  generateClientId,
  generateRefreshToken,
  hashOAuthSecret,
  verifyPkceS256,
} from "./crypto";

// The Neon HTTP driver has no interactive transactions, so every step that must be
// atomic is a single statement: codes are redeemed with DELETE … RETURNING (one use
// only) and refreshes swap the access token with one UPDATE … RETURNING.

function secondsFromNow(seconds: number): Date {
  return new Date(Date.now() + seconds * 1000);
}

export async function registerOAuthClient(input: ClientRegistrationInput) {
  const [row] = await db
    .insert(oauthClients)
    .values({ clientId: generateClientId(), clientName: input.clientName, redirectUris: input.redirectUris })
    .returning();
  return row;
}

export async function getOAuthClient(clientId: string | null | undefined) {
  if (!clientId || clientId.length > 100) return null;
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.clientId, clientId)).limit(1);
  return row ?? null;
}

export async function createAuthorizationCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: McpTokenScope;
}): Promise<string> {
  // Codes are short-lived; drop expired ones opportunistically so the table stays small.
  await db.delete(oauthAuthorizationCodes).where(lt(oauthAuthorizationCodes.expiresAt, new Date()));

  const code = generateAuthorizationCode();
  await db.insert(oauthAuthorizationCodes).values({
    codeHash: hashOAuthSecret(code),
    clientId: input.clientId,
    userId: input.userId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    scope: input.scope,
    expiresAt: secondsFromNow(OAUTH_CODE_TTL_SECONDS),
  });
  return code;
}

export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

export type OAuthTokenResult =
  | { ok: true; value: OAuthTokenResponse }
  | { ok: false; error: "invalid_grant" | "invalid_request" | "invalid_client"; description: string };

function tokenResponse(accessToken: string, refreshToken: string, scope: McpTokenScope): OAuthTokenResponse {
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: formatGrantedScope(scope),
  };
}

export async function exchangeAuthorizationCode(input: {
  code: string | null;
  clientId: string | null;
  redirectUri: string | null;
  codeVerifier: string | null;
}): Promise<OAuthTokenResult> {
  const { code, clientId, redirectUri, codeVerifier } = input;
  if (!code || !clientId || !codeVerifier) {
    return { ok: false, error: "invalid_request", description: "code, client_id and code_verifier are required" };
  }
  if (!isWellFormedAuthorizationCode(code)) {
    return { ok: false, error: "invalid_grant", description: "Unknown or expired authorization code" };
  }
  if (!isWellFormedCodeVerifier(codeVerifier)) {
    return { ok: false, error: "invalid_request", description: "Malformed code_verifier" };
  }

  // Deleting first makes every code single-use, even when a check below fails.
  const [stored] = await db
    .delete(oauthAuthorizationCodes)
    .where(eq(oauthAuthorizationCodes.codeHash, hashOAuthSecret(code)))
    .returning();

  if (
    !stored ||
    stored.expiresAt.getTime() <= Date.now() ||
    stored.clientId !== clientId ||
    (redirectUri !== null && stored.redirectUri !== redirectUri) ||
    !verifyPkceS256(codeVerifier, stored.codeChallenge)
  ) {
    return { ok: false, error: "invalid_grant", description: "Unknown or expired authorization code" };
  }

  const scope = toMcpTokenScope(stored.scope);
  const accessToken = generateAccessToken();
  const refreshToken = generateRefreshToken();
  await db.insert(oauthGrants).values({
    userId: stored.userId,
    clientId: stored.clientId,
    scope,
    accessTokenHash: hashOAuthSecret(accessToken),
    refreshTokenHash: hashOAuthSecret(refreshToken),
    accessExpiresAt: secondsFromNow(OAUTH_ACCESS_TOKEN_TTL_SECONDS),
  });

  return { ok: true, value: tokenResponse(accessToken, refreshToken, scope) };
}

/**
 * Issues a new access token for a refresh token. The refresh token is not rotated:
 * the Gemini app keeps a persistent link only when the same one keeps working.
 */
export async function refreshAccessToken(input: {
  refreshToken: string | null;
  clientId: string | null;
}): Promise<OAuthTokenResult> {
  const { refreshToken, clientId } = input;
  if (!refreshToken) {
    return { ok: false, error: "invalid_request", description: "refresh_token is required" };
  }
  if (!isWellFormedRefreshToken(refreshToken)) {
    return { ok: false, error: "invalid_grant", description: "Unknown or revoked refresh token" };
  }

  const accessToken = generateAccessToken();
  const conditions = [eq(oauthGrants.refreshTokenHash, hashOAuthSecret(refreshToken))];
  if (clientId) conditions.push(eq(oauthGrants.clientId, clientId));

  const [grant] = await db
    .update(oauthGrants)
    .set({ accessTokenHash: hashOAuthSecret(accessToken), accessExpiresAt: secondsFromNow(OAUTH_ACCESS_TOKEN_TTL_SECONDS) })
    .where(and(...conditions))
    .returning({ scope: oauthGrants.scope });

  if (!grant) {
    return { ok: false, error: "invalid_grant", description: "Unknown or revoked refresh token" };
  }

  return { ok: true, value: tokenResponse(accessToken, refreshToken, toMcpTokenScope(grant.scope)) };
}

/** RFC 7009: revoking either token ends the whole grant. Unknown tokens are not an error. */
export async function revokeOAuthToken(token: string | null): Promise<void> {
  if (!token || !(isWellFormedAccessToken(token) || isWellFormedRefreshToken(token))) return;
  const hash = hashOAuthSecret(token);
  await db
    .delete(oauthGrants)
    .where(or(eq(oauthGrants.accessTokenHash, hash), eq(oauthGrants.refreshTokenHash, hash)));
}

export async function authenticateOAuthAccessToken(
  token: string
): Promise<{ userId: string; scope: McpTokenScope } | null> {
  if (!isWellFormedAccessToken(token)) return null;
  const now = new Date();
  const [row] = await db
    .update(oauthGrants)
    .set({ lastUsedAt: now })
    .where(and(eq(oauthGrants.accessTokenHash, hashOAuthSecret(token)), gt(oauthGrants.accessExpiresAt, now)))
    .returning({ userId: oauthGrants.userId, scope: oauthGrants.scope });
  return row ? { userId: row.userId, scope: toMcpTokenScope(row.scope) } : null;
}

export interface OAuthGrantSummary {
  id: number;
  clientName: string;
  scope: McpTokenScope;
  createdAt: string | null;
  lastUsedAt: string | null;
}

export async function listOAuthGrantsForUser(userId: string): Promise<OAuthGrantSummary[]> {
  const rows = await db
    .select({
      id: oauthGrants.id,
      clientName: oauthClients.clientName,
      scope: oauthGrants.scope,
      createdAt: oauthGrants.createdAt,
      lastUsedAt: oauthGrants.lastUsedAt,
    })
    .from(oauthGrants)
    .innerJoin(oauthClients, eq(oauthGrants.clientId, oauthClients.clientId))
    .where(eq(oauthGrants.userId, userId))
    .orderBy(desc(oauthGrants.createdAt), desc(oauthGrants.id));

  return rows.map((row) => ({
    id: row.id,
    clientName: row.clientName,
    scope: toMcpTokenScope(row.scope),
    createdAt: row.createdAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function revokeOAuthGrantForUser(userId: string, grantId: number): Promise<boolean> {
  const [row] = await db
    .delete(oauthGrants)
    .where(and(eq(oauthGrants.id, grantId), eq(oauthGrants.userId, userId)))
    .returning({ id: oauthGrants.id });
  return row !== undefined;
}
