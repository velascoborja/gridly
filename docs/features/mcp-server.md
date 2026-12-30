# Feature: MCP Server (AI Assistant Access)

Gridly exposes a [Model Context Protocol](https://modelcontextprotocol.io) server so Claude, Gemini or any MCP client can read a user's financial data and, with a token that allows it, record changes. Clients authenticate with a personal access token or through OAuth 2.1 (see [OAuth](#authentication-oauth-21)). Every token or grant is read-only unless it has the `write` scope.

## Endpoint

`POST /api/mcp` on the same deployment as the app (production: `https://appgridly.com/api/mcp`). It is a regular Next.js route handler (`src/app/api/mcp/route.ts`), so it ships with every deploy and uses the same `DATABASE_URL`. There is no extra infrastructure.

- **Transport:** Streamable HTTP via the SDK's `WebStandardStreamableHTTPServerTransport`, in **stateless** mode (`sessionIdGenerator: undefined`) with JSON responses (`enableJsonResponse: true`). Each request builds a fresh `McpServer` + transport and closes it afterwards, which suits serverless invocations.
- `GET` and `DELETE` return `405`: there is no session or server-initiated SSE stream to resume or end.
- Responses carry `Cache-Control: no-store`.

## Authentication: personal access tokens

MCP clients can't use the NextAuth session cookie, so the endpoint authenticates with a per-user token sent in either header:

- `Authorization: Bearer gridly_mcp_…`
- `x-api-key: gridly_mcp_…` (raw token, no `Bearer`). claude.ai custom connectors don't let you set `Authorization`, so they use this one.

`Authorization` wins when both are present (`extractMcpToken` in `src/lib/mcp-tokens.ts`). The same header also carries OAuth access tokens (`gridly_oat_…`); `authenticateMcpRequest` sends those to `authenticateOAuthAccessToken`.

- **Format:** `gridly_mcp_` + 32 random bytes in base64url (43 characters). Malformed values are rejected before any database query.
- **Storage:** only the SHA-256 hash (`token_hash`, unique) and a display prefix (`gridly_mcp_` + 4 chars) are stored. The plaintext is returned once, at creation, and never again. Generation and hashing live in the server-only `src/lib/server/mcp-token-crypto.ts`, so the client bundle never imports `node:crypto`.
- **Scope:** `read` (default) or `write`, chosen when the token is created and never changed afterwards; to change it, create another token. Stored values other than `write` are treated as `read` (`toMcpTokenScope`).
- **Lookup:** `authenticateMcpRequest` hashes the presented token, updates `last_used_at` and returns the owning `userId` and the token `scope` in a single `UPDATE … RETURNING`. An unknown or revoked token returns `401` with `WWW-Authenticate: Bearer realm="gridly-mcp", resource_metadata="<origin>/.well-known/oauth-protected-resource/api/mcp"`, which tells OAuth clients where discovery starts.
- **Limit:** 10 tokens per user (`MCP_TOKENS_PER_USER_LIMIT`). Names are trimmed, 1–60 characters.
- **Revocation** deletes the row, so access ends on the next request. Tokens cascade-delete with the user.

### `mcp_tokens` table (`src/db/schema.ts`, `drizzle/0007_mcp_tokens.sql`)

| Column | Type | Notes |
|---|---|---|
| `id` | serial PK | |
| `user_id` | text FK → `users.id` | `onDelete: cascade` |
| `name` | text NOT NULL | User label, e.g. "Claude" |
| `token_hash` | text NOT NULL UNIQUE | SHA-256 hex of the token |
| `token_prefix` | text NOT NULL | Shown in Settings to recognise the token |
| `scope` | text NOT NULL DEFAULT `'read'` | `read` or `write` (`drizzle/0008_mcp_token_scope.sql`) |
| `created_at` | timestamp | `defaultNow()` |
| `last_used_at` | timestamp | Updated on every authenticated MCP request |

### Token management API (session-authenticated)

| Method | Route | Result |
|---|---|---|
| `GET` | `/api/user/mcp-tokens` | The user's tokens (no hashes, no plaintext) |
| `POST` | `/api/user/mcp-tokens` `{ name, scope? }` | `201` with `{ token, …summary }`; `400 invalidName`; `400 invalidScope`; `409 tokenLimitReached`. A missing `scope` creates a read-only token |
| `DELETE` | `/api/user/mcp-tokens/[tokenId]` | `204`; `404` if the token isn't the user's |

### Settings UI

`McpTokensCard` (`src/components/settings/mcp-tokens-card.tsx`) sits in the **AI & integrations** (`?section=integrations`) section of the Settings page, below `AiAssistantUsageCard` and `TelegramCard`. It shows the endpoint URL (built from `window.location.origin`) with a copy button, a form to create a named token with an "Allow changes" checkbox (unchecked creates a read-only token), a one-time panel with the new plaintext token, and the token list with a scope badge and created and last-used dates. Revoking confirms through `AlertDialog`. Strings live under `Settings.mcp` in `messages/es.json` and `messages/en.json`.

## Authentication: OAuth 2.1

Clients that only connect remote servers through OAuth (the Gemini app) or prefer it (claude.ai, MCP Inspector) use Gridly as their authorization server. The user signs in with the usual Google account and approves the client on a consent screen; no token is copied by hand. The implementation is in-app, with no OAuth library: pure validation and metadata in `src/lib/oauth.ts` (unit-tested), hashing and PKCE in `src/lib/server/oauth/crypto.ts`, database access in `src/lib/server/oauth/store.ts` and response helpers in `src/lib/server/oauth/http.ts`.

### Discovery

| Path | Content |
|---|---|
| `/.well-known/oauth-protected-resource` and `…/api/mcp` | RFC 9728: `resource` = `<origin>/api/mcp`, `authorization_servers` = `[<origin>]`, scopes `read`, `write` |
| `/.well-known/oauth-authorization-server` | RFC 8414: endpoints below, `response_types_supported: ["code"]`, grants `authorization_code` and `refresh_token`, PKCE `S256`, `token_endpoint_auth_methods_supported: ["none"]` |
| `/.well-known/openid-configuration` | The same document. Gemini probes this path too, and uses the first one that answers, so neither may 404 |

The issuer is the request origin (`getPublicOrigin`). Discovery, token, register and revoke responses send `Access-Control-Allow-Origin: *` and answer `OPTIONS`. `src/proxy.ts` doesn't match `.well-known` or `/api`, so next-intl leaves them alone.

### Endpoints

| Method | Route | Behaviour |
|---|---|---|
| `POST` | `/api/oauth/register` | Dynamic Client Registration (RFC 7591). Every client is public (`token_endpoint_auth_method: "none"`, no secret). `redirect_uris`: 1–10, https, loopback http or a private-use scheme, no fragment. `client_name` defaults to "MCP client" (max 100 chars). Only the `authorization_code`/`refresh_token` grants and the `code` response type |
| `GET` | `/api/oauth/authorize` | Validates `client_id`, `redirect_uri` (exact match; may be omitted when only one is registered), `response_type=code`, `code_challenge` + `code_challenge_method=S256`. An unknown client or redirect gets a `400` page and is never redirected to; other errors go back to the client with `error=`. A valid request is forwarded with its query to `/oauth/consent` |
| — | `/[locale]/oauth/consent` | Asks a signed-out user to sign in with Google (returning to the same URL). Signed in: shows the client name, the redirect host and an "Allow changes" checkbox (pre-checked only when the client asked for `write`). `answerOAuthConsent` (`src/lib/server/actions/oauth-consent.ts`) validates everything again, creates the code and returns the client URL; the page then navigates with `window.location.assign`, because the CSP `form-action 'self'` would block a form post that redirects off-site. Cancel returns `error=access_denied` |
| `POST` | `/api/oauth/token` | Form-encoded (JSON accepted). `authorization_code`: needs `code`, `client_id`, `code_verifier` and, if sent, the same `redirect_uri`; checks PKCE, client and expiry. `refresh_token`: issues a new access token and returns the **same** refresh token. Errors follow RFC 6749 (`invalid_grant`, `invalid_request`, `unsupported_grant_type`) |
| `POST` | `/api/oauth/revoke` | RFC 7009. Either token deletes its grant. Always `200` |

- **Scopes:** `read` or `write`, like personal tokens. The requested `scope` is space-separated and unknown values (`openid`, `mcp`…) are ignored; only `write` asks for writes, and the user decides on the consent screen. Responses return `"read"` or `"read write"`.
- **Lifetimes:** codes 10 minutes, access tokens 1 hour, refresh tokens until revoked. Refresh tokens don't rotate: the Gemini app keeps a persistent link only while the same refresh token keeps working.
- **Secrets:** codes (`gridly_oac_`), access tokens (`gridly_oat_`) and refresh tokens (`gridly_ort_`) are 32 random bytes in base64url, stored only as SHA-256 hashes. Client ids are `gridly_client_` + 16 random bytes.
- **Atomicity:** the Neon HTTP driver has no interactive transactions, so each step is one statement. A code is redeemed with `DELETE … RETURNING` before any check, so it works once even if the checks fail; a refresh swaps the access token with one `UPDATE … RETURNING`. Expired codes are deleted whenever a new code is created.
- `resource` (RFC 8707) is not required: Gridly is the only resource for its own tokens and Gemini may omit it.

### Tables (`src/db/schema.ts`, `drizzle/0010_oauth.sql`)

| Table | Columns | Notes |
|---|---|---|
| `oauth_clients` | `client_id` PK, `client_name`, `redirect_uris` (jsonb), `created_at` | Registered clients |
| `oauth_authorization_codes` | `code_hash` PK, `client_id`, `user_id`, `redirect_uri`, `code_challenge`, `scope`, `expires_at` | Deleted when redeemed |
| `oauth_grants` | `id`, `user_id`, `client_id`, `scope`, `refresh_token_hash` (unique), `access_token_hash` (unique), `access_expires_at`, `created_at`, `last_used_at` | One per approval; holds the current access token |

Codes and grants cascade-delete with the user and with the client.

### Connected apps in Settings

`OAuthGrantsSection` (`src/components/settings/oauth-grants-section.tsx`) sits at the bottom of `McpTokensCard` and lists the user's grants with the client name, scope badge and connected and last-used dates. Disconnecting confirms through `AlertDialog` and calls `DELETE /api/user/oauth-grants/[grantId]` (`404` if it isn't the user's); `GET /api/user/oauth-grants` lists them. Strings live under `Settings.mcp` and `OAuth.consent`.

## Read tools

Defined in `src/lib/server/mcp-server.ts` and available to every token. All of them carry `readOnlyHint: true` and are scoped to the token owner's `userId`. They reuse the same loaders the UI uses (`getYearData`, `getYearsForUser`, `getHistoricalYearsForUser`, `getEvolutionSourcesForUser`), so balances and the month chain match the app exactly. The output shaping is pure and unit-tested in `src/lib/mcp-tool-data.ts`.

| Tool | Input | Returns |
|---|---|---|
| `list_years` | — | Gridly years and historical (summary-only) years |
| `get_year_summary` | `year` | Year configuration, recurring expense templates (`recurringTemplates`: id, label, amount, tag), annual totals (income, expenses, saved amount, savings rate, investment, interests, start/final balance) and a per-month overview |
| `get_month` | `year`, `month` | Balances, payslips, interests, fixed expenses, total investment, expense groups (`groups`: id, label, tag, completion, count, total) and every entry |
| `list_entries` | `year`, optional `month`, `type`, `tag`, `search` | Matching entries plus income/expense totals |
| `list_tags` | — | The user's tags |
| `get_evolution` | — | Per-year evolution metrics (Gridly and historical) and the overall summary |

Notes:

- Entries are flattened from additional incomes and expenses, grouped expenses (with their `group` label and `groupId`; they always inherit `group.tag` as the single source of truth) and monthly recurring expenses (`kind: "recurring"`).
- `tag` matches the exact tag name, ignoring case and accents. `search` matches text in the entry label or group name, also ignoring case and accents.
- Amounts are euros rounded to 2 decimals. Rates are fractions (`0.25` = 25%).
- A missing year or month returns a tool error (`isError: true`) with a hint to call `list_years`. Out-of-range arguments are rejected by the Zod input schemas.
- The server sends `instructions` describing these units and the domain rules (month chain, June/December extra pay). With a write token the instructions also say that the write tools change real records and ask the client to confirm deletions and bulk changes, point to `update_year_config` and `update_recurring_templates` for changes across months, and ask to confirm their month range first.

## Write tools

Defined in `src/lib/server/mcp-write-tools.ts`. `createGridlyMcpServer(userId, scope)` registers them only when the token scope is `write`, so a read-only token doesn't see them in `tools/list` and gets an error if it calls one.

They don't write to the database themselves. Each tool resolves the MCP arguments (year and month numbers, tag and group names) inside `withFinancialTransaction` and then calls the same shared mutation in `src/lib/server/mutations/` that the HTTP route uses. Validation, ownership checks, completion locks, manual-override flags and `propagateYearCarryOver` therefore behave exactly as in the app, and the whole write, including downstream years, commits or rolls back together. After the mutation, the tool reloads the year with `getYearData` on the same transaction and returns the result with the affected months' balances (`describeBalancesAfterWrite` in `src/lib/mcp-tool-data.ts`).

| Tool | Input | Mutation | Annotations |
|---|---|---|---|
| `add_entry` | `year`, `month`, `type`, `label`, `amount`, optional `tag`, `group`, `isInvestment`, `isRecurring` | `createAdditionalEntry` | additive |
| `update_entry` | `entryId`, optional `label`, `amount`, `tag` (`null` removes it; ungrouped expenses only), `isInvestment`, `isRecurring`, `isCompleted`, `month` (same year) | `updateAdditionalEntry` | destructive, idempotent |
| `delete_entry` | `entryId` | `deleteAdditionalEntry` | destructive |
| `update_expense_group` | `groupId`, optional `label`, `tag` (`null` removes it; applies to the group and all its entries), `isCompleted`, `month` (same year) | `updateAdditionalEntryGroup` | destructive, idempotent |
| `update_month` | `year`, `month`, optional `payslip`, `additionalPayslip`, `interests`, `homeExpense`, `personalExpense`, `personalRemaining`, `investment` | `updateMonthFields` | destructive, idempotent |
| `update_recurring_expense` | `entryId`, optional `label`, `amount`, `tag` | `updateMonthlyRecurringExpense` | destructive, idempotent |
| `update_year_config` | `year`, `applyFromMonth`, optional `estimatedSalary`, `hasExtraPayments`, `estimatedExtraPayment`, `monthlyHomeExpense`, `monthlyPersonalBudget`, `monthlyInvestment`, `interestRate`, `startingBalance` | `updateYearConfig` | destructive, idempotent |
| `update_recurring_templates` | `year`, `applyFromMonth`, optional `add` (`label`, `amount`), `update` (`id`, `label?`, `amount?`), `remove` (ids) | `replaceYearRecurringExpenses` | destructive |
| `create_tag` | `name`, `color` (a `TAG_COLOR_KEYS` key) | `createTag` | additive |
| `create_historical_year` | `year`, `startingBalance`, `finalBalance`, `investedAmount`, optional `interestsEarned`, `savingsRate` | `createHistoricalYearForUser` | additive |
| `update_historical_year` | `year`, optional `newYear`, `startingBalance`, `finalBalance`, `investedAmount`, `interestsEarned`, `savingsRate` | `updateHistoricalYearForUser` | destructive, idempotent |
| `delete_historical_year` | `year` | `deleteHistoricalYearForUser` | destructive |

Notes:

- Entry ids come from `list_entries` or `get_month`. Entries with `kind: "additional"` use `update_entry` / `delete_entry`; `kind: "recurring"` use `update_recurring_expense`. Group ids come from `get_month` (`groups`) or a grouped entry's `groupId`, and existing groups are edited with `update_expense_group`.
- `tag` and `group` are matched by name, ignoring case and accents (`findByName`). An unknown or ambiguous name is a tool error. An entry in a group takes the group's tag, so `add_entry` rejects `tag` together with `group`, and `update_entry` rejects `tag` on a grouped entry (use `update_expense_group` instead, which updates the group and batch-updates all its entries; `tagAppliedToAllEntries: true` in the result). `create_tag` rejects a name that already exists.
- Amounts are rounded to 2 decimals. Entry amounts must be positive (the type decides the sign); month fields and recurring amounts can be zero.
- Values set with `update_month` mark the field as a manual override, like an edit in the app. For a change that affects several months, `update_year_config` is the better fit. A tag change on a recurring expense created from the annual template applies to the template and every month (`tagAppliedToWholeSeries: true` in the result).
- Completed entries and completed groups (plus entries inside a completed group) are locked. `update_entry` or `update_expense_group` with only `isCompleted: false` reopens one.
- `update_year_config` is the MCP counterpart of the annual settings dialog: it saves the year configuration and reapplies its baseline to every month from `applyFromMonth` through December, clearing those months' manual overrides (see [Year Settings](year-settings.md#annual-summary--updates)). Earlier months, additional entries, recurring expenses and `personalRemaining` are kept. `applyFromMonth` is required, unlike the HTTP route where it defaults to January, so the client has to choose the range. A personal budget lower than a month's recorded `personalRemaining` is rejected and the error lists the affected months. `startingBalance` is accepted only on the earliest Gridly year. It returns the reloaded configuration and the balances of the affected months.
- `update_recurring_templates` takes incremental operations instead of the authoritative list the HTTP route expects: inside the transaction it reads the current templates, applies `remove`, `update` and `add` (new ones go last), rejects unknown ids, and passes the full list to `replaceYearRecurringExpenses`. Templates the call doesn't mention are kept. The monthly copies from `applyFromMonth` through December are recreated, so per-month edits to recurring expenses in that range are lost. Template ids come from `get_year_summary`.
- Historical years (`create_historical_year`, `update_historical_year`, `delete_historical_year`) are identified by calendar year instead of database id. They reuse `createHistoricalYearForUser`, `updateHistoricalYearForUser` and `deleteHistoricalYearForUser` (running inside `withFinancialTransaction`), enforce the same eligibility rules (must precede the earliest full Gridly year, no duplicates), only affect Evolution, and never trigger carry-over.
- Mutation error codes are turned into readable messages by `describeMutationError`; when a failure carries `months` (personal budget conflicts), they are appended to the message.
- Out of scope on purpose, because one call could overwrite or delete a lot: creating, prefilling or deleting full Gridly years, creating or deleting groups, and deleting tags.
- The stateless transport doesn't deduplicate retries: if a client retries `add_entry` after a network error, the entry can be added twice. The returned balances let the client check.
- There is no separate audit log; `last_used_at` shows which token was used last.

## Connecting a client

**With OAuth** (Gemini app, claude.ai, MCP Inspector): add a remote MCP server with only the URL `https://appgridly.com/api/mcp`. The client registers itself, opens Gridly's consent screen and keeps the connection alive with its refresh token. In the Gemini app leave the client ID and secret empty. Tool input schemas must stay free of `$ref`/`$defs`, which Gemini rejects (`tests/mcp-write-tools.test.mjs` checks this).

**With a personal token:**

1. In Gridly, open Settings → "Acceso para asistentes de IA (MCP)", create a token (check "Permitir cambios" if the assistant should record changes) and copy it.
2. Add a remote MCP server in the client with the endpoint URL and the token:
   - **claude.ai / Claude app** (Settings → Connectors → custom connector): header name `x-api-key`, value the token.
   - **Claude Code:**

     ```bash
     claude mcp add --transport http gridly https://appgridly.com/api/mcp \
       --header "Authorization: Bearer gridly_mcp_..."
     ```

## Shared mutations

`src/lib/server/mutations/` holds the write logic for monthly fields (`months.ts`), additional entries (`entries.ts`), expense groups (`entry-groups.ts`), monthly recurring expenses (`recurring.ts`), the year configuration and recurring templates (`years.ts`: `updateYearConfig`, `replaceYearRecurringExpenses` and the pure validator `parseRecurringTemplateInputs`) and tag creation (`tags.ts`). Each financial mutation takes the caller's `FinancialTransaction` as its last argument and returns a `MutationResult` (`result.ts`): `{ ok: true, value }`, or `{ ok: false, status, error, details? }` returned before any write. HTTP routes map it to a `Response` with `mutationResponse` / `failureResponse`; MCP tools map it to a tool result. `tests/financial-write-boundaries.test.mjs` checks that every caller runs these functions inside `withFinancialTransaction` and passes its client.

## Deploying

Apply `drizzle/0008_mcp_token_scope.sql` (or `npx drizzle-kit push`) before deploying code that reads `mcp_tokens.scope`, and `drizzle/0010_oauth.sql` before deploying the OAuth endpoints.

## Testing

- `tests/mcp-write-tools.test.mjs` runs the real MCP server through the SDK's in-memory client against a stubbed Neon connection: tool lists per scope, annotations, a full `add_entry`, `delete_entry`, `update_expense_group`, `update_year_config` and `update_recurring_templates`, grouped-entry tag guards, completion locks, personal budget conflicts and rejected inputs without writes.
- `src/app/api/mcp/route.test.ts` and `src/app/api/user/mcp-tokens/route.test.ts` check authentication, scope handling and that write tools go through the shared mutations.
- `src/lib/oauth.test.ts` covers PKCE, redirect URI and registration validation, authorization request parsing, scopes and discovery metadata. `tests/oauth-source.test.mjs` checks single-use codes, hash-only storage, non-rotating refresh, access token expiry, server-side consent validation and owner-scoped revocation.

## Future phases

Possible next steps: Client ID Metadata Documents for OAuth clients, cleanup of registered clients that never completed a grant, an idempotency key for `add_entry`, and an audit log of MCP writes.
