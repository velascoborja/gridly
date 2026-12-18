import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  OAUTH_ACCESS_TOKEN_PREFIX,
  OAUTH_CLIENT_ID_PREFIX,
  OAUTH_CODE_PREFIX,
  OAUTH_REFRESH_TOKEN_PREFIX,
} from "../../oauth.ts";

export { hashMcpToken as hashOAuthSecret } from "../mcp-token-crypto.ts";

function randomBody(): string {
  return randomBytes(32).toString("base64url");
}

export function generateAccessToken(): string {
  return OAUTH_ACCESS_TOKEN_PREFIX + randomBody();
}

export function generateRefreshToken(): string {
  return OAUTH_REFRESH_TOKEN_PREFIX + randomBody();
}

export function generateAuthorizationCode(): string {
  return OAUTH_CODE_PREFIX + randomBody();
}

export function generateClientId(): string {
  return OAUTH_CLIENT_ID_PREFIX + randomBytes(16).toString("base64url");
}

/** PKCE S256 (RFC 7636 §4.6): BASE64URL(SHA256(code_verifier)) must equal the stored challenge. */
export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  const computed = Buffer.from(createHash("sha256").update(codeVerifier, "ascii").digest("base64url"));
  const expected = Buffer.from(codeChallenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}
