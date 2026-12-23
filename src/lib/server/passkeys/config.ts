const DEFAULT_PRODUCTION_URL = "https://appgridly.com";

export interface WebAuthnConfig {
  rpName: string;
  rpID: string;
  expectedOrigin: string;
}

function withProtocol(raw: string): string {
  return /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
}

function parseUrlSafe(raw: string | undefined): URL | null {
  if (!raw?.trim()) return null;
  try {
    return new URL(withProtocol(raw.trim()));
  } catch {
    return null;
  }
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

export function resolveWebAuthnConfig(
  requestUrl?: string,
  env: Record<string, string | undefined> = process.env
): WebAuthnConfig {
  const configuredOrigin = parseUrlSafe(env.WEBAUTHN_ORIGIN);
  const requestParsed = parseUrlSafe(requestUrl);

  // In local development on localhost, derive the exact origin/port from the request
  // so WebAuthn works seamlessly regardless of which local port Next.js runs on.
  if (!configuredOrigin && requestParsed && isLocalHostname(requestParsed.hostname)) {
    return {
      rpName: "Gridly",
      rpID: env.WEBAUTHN_RP_ID?.trim() || requestParsed.hostname,
      expectedOrigin: requestParsed.origin,
    };
  }

  const baseUrl =
    configuredOrigin ??
    parseUrlSafe(env.NEXT_PUBLIC_APP_URL) ??
    parseUrlSafe(env.AUTH_URL) ??
    parseUrlSafe(env.VERCEL_PROJECT_PRODUCTION_URL) ??
    parseUrlSafe(env.VERCEL_URL) ??
    requestParsed ??
    new URL(DEFAULT_PRODUCTION_URL);

  return {
    rpName: "Gridly",
    rpID: env.WEBAUTHN_RP_ID?.trim() || baseUrl.hostname,
    expectedOrigin: baseUrl.origin,
  };
}
