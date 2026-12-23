# Feature: Passkey App Lock & Step-up Verification

## Overview

Gridly provides an optional, account-level **Passkey App Lock** powered by WebAuthn (`@simplewebauthn/server` + `@simplewebauthn/browser`). It adds server-enforced protection to active browser sessions without replacing Google OAuth or risking permanent account lockout:

- **Inactivity & manual lock**: sessions automatically lock after a configurable inactivity window (`5`, `15`, `30`, or `60` minutes, or manual-only `0`), or immediately when clicking the lock button. While locked, no financial pages or `/api/*` endpoints return data.
- **Step-up verification for critical actions**: when App Lock is enabled, sensitive operations require a WebAuthn passkey assertion (`userVerification: "required"`) within the last 5 minutes.
- **Safe recovery**: signing out and signing back in with Google creates a fresh unlocked session. Within 5 minutes of that fresh login, the user can register a replacement passkey, delete a lost passkey, or disable App Lock.

## Key Components

- `src/db/schema.ts` & `drizzle/0013_passkey_app_lock.sql`:
  - `users`: `app_lock_enabled` (boolean, default `false`), `app_lock_timeout_minutes` (integer, default `15`).
  - `sessions`: `created_at`, `last_activity_at`, `locked_at`, `step_up_verified_at`.
  - `user_passkeys`: registered WebAuthn credentials (`credential_id`, COSE `public_key`, `counter` as `bigint`, `device_type`, `backed_up`, `transports`, `name`, `created_at`, `last_used_at`), `ON DELETE CASCADE` on `users.id`.
  - `webauthn_challenges`: single-use 5-minute challenges consumed atomically (`DELETE ... RETURNING`) and bound to `(id, userId, purpose)`.
- `src/lib/app-lock.ts`: pure lock/timeout/step-up/recovery rules, activity throttling (`60s`), and `next` return-path sanitization.
- `src/lib/server/passkeys/config.ts`: WebAuthn `rpID` and `expectedOrigin` resolution (supports optional `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` env overrides and automatic `localhost` detection in development).
- `src/lib/server/passkeys/store.ts`: Drizzle persistence for passkeys, single-use challenges, account lock settings, and encrypted session-row updates.
- `src/auth.ts` & `src/lib/server/session.ts`: exposes lock metadata from the existing `sessions JOIN users` query, blocks locked sessions inside `getSessionUser()` (returning `null` -> `401`) and `requireSessionUser()` (redirecting to `/{locale}/lock?next=...`), and provides `requireStepUp()` / `checkStepUpForCurrentSession()`.
- `src/app/[locale]/lock/page.tsx` & `src/components/auth/lock-screen-client.tsx`: dedicated server-gated lock screen rendering zero financial data.
- `src/components/auth/app-lock-guard.tsx`: client inactivity watcher, throttled heartbeat (`POST /api/user/app-lock/heartbeat`), visibility/focus status check, and cross-tab sync via `BroadcastChannel`.
- `src/components/settings/security-passkeys-card.tsx`: Settings UI inside the **General** tab for managing passkeys, toggling App Lock, choosing the inactivity timeout, and locking immediately.

## Server Enforcement & Critical Actions

1. **Session Lock**:
   - `isSessionLocked()` returns `true` if `appLockEnabled` is `true` and either `lockedAt != null` or `now - lastActivityAt >= timeoutMinutes * 60_000` (when `timeoutMinutes > 0`).
   - While locked, `getSessionUser()` returns `null`, protecting every authenticated API route automatically.
   - `requireSessionUser()` redirects to `/{locale}/lock?next=...` using the sanitized `x-gridly-pathname` header forwarded by `src/proxy.ts`.
   - When locking from the browser, `lockAppAndRedirect()` navigates with `window.location.assign()` so the React tree and any in-memory financial state are completely cleared.
   - External non-cookie channels (`/api/mcp` Bearer tokens and `/api/telegram/webhook`) are unaffected by browser session lock.

2. **Step-up Verification (`STEP_UP_REQUIRED`)**:
   - Protected routes return `403` with `{ error: "stepUpRequired", code: "STEP_UP_REQUIRED" }` when `appLockEnabled` is `true` and `stepUpVerifiedAt` is missing or older than 5 minutes:
     - `DELETE /api/user/settings` (account deletion)
     - `POST /api/user/mcp-tokens` (create MCP token)
     - `POST /api/user/telegram` (generate Telegram link)
     - `answerOAuthConsent` when `approve === true` (OAuth MCP grant)
   - Security management routes also accept the 5-minute fresh Google login window (`allowFreshSessionRecovery: true`) so a user who lost a passkey device can recover after signing back in with Google:
     - `PATCH /api/user/app-lock` (when App Lock is already enabled)
     - `POST /api/user/passkeys/register/options` & `/verify` (when App Lock is already enabled)
     - `DELETE /api/user/passkeys/[passkeyId]`
   - Deleting a user's last passkey automatically sets `app_lock_enabled = false` and clears `locked_at` inside a transaction so an account can never remain locked with zero passkeys.

## API Endpoints

All endpoints send `Cache-Control: no-store`:

- `GET /api/user/passkeys`: list registered passkeys and App Lock status.
- `DELETE /api/user/passkeys/[passkeyId]`: delete a passkey (step-up guarded).
- `POST /api/user/passkeys/register/options` & `/verify`: WebAuthn registration ceremony (`residentKey: "preferred"`, `userVerification: "required"`, max 10 passkeys per user).
- `POST /api/user/passkeys/verify/options` & `/verify`: WebAuthn authentication ceremony for `purpose: "unlock" | "step_up"` (`userVerification: "required"`).
- `PATCH /api/user/app-lock`: toggle App Lock (requires >= 1 passkey to enable) and update inactivity timeout.
- `POST /api/user/app-lock/lock`: lock the current session immediately.
- `POST /api/user/app-lock/heartbeat`: refresh `last_activity_at` while unlocked; returns `423` if already locked.
- `GET /api/user/app-lock/status`: lightweight lock status for tab/focus synchronization.
