# Feature: Application Security

## Overview

Gridly applies defense-in-depth controls to authentication records stored in PostgreSQL and to every HTTP response served by Next.js. These controls reduce the value of a database read compromise and constrain browser behavior if untrusted content reaches a page.

## Key Components

- `src/lib/server/encryption.ts`: AES-256-GCM helpers. Lookup fields use deterministic encryption; non-queryable secrets use randomized IVs.
- `src/lib/server/encrypted-adapter.ts`: Auth.js adapter wrapper that encrypts user profile fields, OAuth tokens, and database session tokens before storage and decrypts them at the adapter boundary.
- `next.config.ts`: Global Content Security Policy and related response headers, plus removal of the `X-Powered-By` header.
- `src/lib/server/encryption.test.ts`, `src/lib/server/encrypted-adapter.test.ts`, and `next.config.test.ts`: Executable regression coverage for encryption round trips, encrypted storage and lookup behavior, legacy session compatibility, and response-header configuration.

## Implementation Details

`ENCRYPTION_KEY` must be a base64-encoded 32-byte key. User email, name, image, and session tokens use deterministic AES-256-GCM ciphertext because Auth.js must look them up by their plaintext values. OAuth `refresh_token`, `access_token`, `id_token`, and string `session_state` values use a fresh random IV for every write because they are not lookup keys. Adapter consumers only receive plaintext values.

The adapter attempts an encrypted session-token lookup first and then a plaintext lookup. This keeps sessions created before session-token encryption valid until they expire. All newly created sessions and linked OAuth accounts are stored encrypted. Existing provider-token rows should be rotated or relinked during deployment so old plaintext provider tokens are removed from the database.

Every route receives a Content Security Policy that limits content to Gridly's own origin, permits the configured Google profile-image host, blocks plugins and framing, and constrains base URLs and form submissions. Production responses also request upgrades for insecure subresources. `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` provide compatibility and additional browser restrictions. HSTS remains a deployment-layer responsibility so local HTTP development is not affected.

Secrets Gridly issues itself to MCP clients (personal access tokens, and OAuth authorization codes, access tokens and refresh tokens) are 256-bit random values stored only as SHA-256 hashes, so a database read can't replay them. The OAuth endpoints and discovery documents send `Access-Control-Allow-Origin: *` because MCP clients call them cross-origin; they never read the session cookie. The OAuth consent screen doesn't post a form to the client: its server action returns the redirect URL and the page navigates there, so the `form-action 'self'` policy stays strict (see [MCP Server](mcp-server.md#authentication-oauth-21)).

The Telegram webhook (`/api/telegram/webhook`) accepts a request only when its `X-Telegram-Bot-Api-Secret-Token` header matches `TELEGRAM_WEBHOOK_SECRET` (constant-time comparison). Telegram account-link tokens are single-use 256-bit values stored as SHA-256 hashes, and the stored Telegram conversation history is encrypted with `encryptSecret` (see [Telegram Assistant](telegram-assistant.md)).

Users can optionally enable account-level **Passkey App Lock & Step-up Verification** using WebAuthn (`userVerification: "required"`). Lock state and recent step-up timestamps are stored on `sessions` and enforced server-side across all authenticated pages, APIs, and critical actions, with single-use challenges stored in `webauthn_challenges` (see [Passkey App Lock](passkey-app-lock.md)).
