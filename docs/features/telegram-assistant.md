# Feature: Telegram Assistant

Users can ask Gridly's [AI Assistant](ai-assistant.md) questions from Telegram after linking their account in Settings. The Telegram channel is **read-only**: the assistant can look up data but cannot create, edit or delete anything; when asked for a change it explains what to change and links to the right Gridly screen. Write confirmations over Telegram are a planned second phase.

## Configuration

The channel is on only when `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and `TELEGRAM_WEBHOOK_SECRET` are all set **and** the in-app assistant is enabled (`isTelegramEnabled` in `src/lib/server/telegram/config.ts`). Otherwise the webhook returns `404` and the Settings card stays hidden. Links in bot messages use the app's public origin (`getPublicSiteOrigin`: `NEXT_PUBLIC_APP_URL`, else `VERCEL_PROJECT_PRODUCTION_URL`), like SEO metadata.

| Variable | Notes |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather. Never logged: Bot API errors (`TelegramApiError`) carry only the method, status and description. |
| `TELEGRAM_BOT_USERNAME` | Bot username without `@`, used for the `t.me` deep link. |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret (`openssl rand -hex 32`) Telegram sends in `X-Telegram-Bot-Api-Secret-Token`. |

`npm run telegram:set-webhook` points the bot at `${NEXT_PUBLIC_APP_URL}/api/telegram/webhook` with the secret, `allowed_updates: ["message"]` and `drop_pending_updates`, and registers the bot commands in Spanish (default) and English from `Telegram.command*` messages. Both scripts read `.env` and then `.env.local`. For local development, `npm run telegram:dev-poll` deletes the webhook and forwards `getUpdates` to `http://localhost:${PORT:-3000}/api/telegram/webhook`; use a separate development bot, never the production one.

## Account linking

1. In Settings, **Conectar Telegram** calls `POST /api/user/telegram`, which creates a single-use token (`createTelegramLinkToken`, 256-bit, stored as a SHA-256 hash, 10-minute TTL, replacing any previous token) and returns `https://t.me/<bot>?start=<token>`.
2. The user taps **Start** in Telegram; the bot receives `/start <token>`. `consumeTelegramLinkToken` deletes the token only if it has not expired (`DELETE … RETURNING`), so it works once.
3. If that Telegram account is already linked to another Gridly user the bot answers `Telegram.accountInUse`; otherwise it upserts `telegram_links` by `user_id` (one Telegram account per user and vice versa) and clears any old conversation.

Users unlink from Settings (`DELETE /api/user/telegram`) or with `/desvincular` (`/unlink`). Unlinking deletes the link, pending tokens and the stored conversation. All three tables cascade on user deletion.

## Webhook flow

`POST /api/telegram/webhook` (`maxDuration = 120`):

1. `404` if the channel is disabled; `401` unless the secret header matches (`isValidTelegramWebhookSecret`, constant time).
2. Parses the update with `parseTelegramUpdate` (`src/lib/telegram.ts`). Only messages in private chats from people are handled; anything else (groups, channels, edits, bots, invalid JSON) gets `200` so Telegram doesn't retry.
3. Schedules `handleTelegramUpdate` with Next's `after` and answers `200` at once, because Telegram only waits a few seconds.

`handleTelegramUpdate` (`src/lib/server/telegram/handle-update.ts`) never throws; failures are logged without message text and answered with `Telegram.error`. The whole turn shares one 95 s budget measured from its start, so the model call is cut off in time to still send `Telegram.error` within the route's 120 s.

Every update is first claimed with `claimTelegramUpdate(updateId)`: an `INSERT … ON CONFLICT DO NOTHING` into `telegram_processed_updates`. An id already there is a webhook retry and is dropped, so each message is answered (and billed) once. Dedupe is by exact id, not by ordering, because Telegram may restart update ids at a random value after a week without updates and `after` callbacks can run out of order. Rows older than 48 h are pruned on every 100th update id.

- **Not linked:** `/start <token>` links the account; anything else gets `Telegram.notLinked` with a link to Settings (`/{locale}/settings`). Locale comes from Telegram's `language_code` (`en*` → English, else Spanish).
- **Linked:** locale comes from `users.language`, and `telegram_links.last_used_at` is updated.
- **Commands:**
  - Control commands: `/nuevo` (`/new`) clears the history, `/ayuda` (`/help`) and unknown commands show help, `/desvincular` (`/unlink`) unlinks, `/start` says the account is already linked.
  - Quick-query commands: `/mes` (`/month`), `/resumen` (`/summary`), `/gastos` (`/expenses`), `/saldo` (`/balance`), `/recurrentes` (`/recurring`), and `/evolucion` (`/evolution`), each accepting an optional argument (e.g. `/mes octubre`, `/resumen 2025`). They expand to the corresponding localized `Telegram.prompt*` prompt and run through the normal read-only assistant turn.
  - All user-facing commands are defined in `TELEGRAM_BOT_MENU_COMMANDS` (`src/lib/telegram.ts`) and registered via `buildTelegramMenuCommands` in `scripts/telegram-set-webhook.ts`.
- **Other input:** non-text messages get `Telegram.onlyText`; messages over 4,000 characters get `Telegram.tooLong`.
- **Assistant turn:** sends a typing action and reacts to the user's message with 👀 (`setMessageReaction`, best-effort) in parallel, loads the history, runs `gateAssistantTurn` (monthly EUR cap → `Telegram.monthlyLimit`; scope guard → `Assistant.scopeRefusal`), then opens `createGridlyChatMcpBridge(userId, { scope: "read", includeMetricsTool: false })` (write tools are never registered) and calls `generateText` with `buildAssistantModelSettings({ channel: "telegram", … })`, the remaining turn budget as timeout and `createAssistantUsageRecorder(userId, true)`. The bridge is closed in `finally`. The answer is sent and both texts are appended to the history. The history is saved only while the user is still linked (one `INSERT … SELECT … WHERE EXISTS` statement), so a turn that finishes after unlinking leaves nothing behind.

Usage counts against the same `ai_monthly_usage` cap as the in-app chat.

## Message formatting

`buildAssistantSystemPrompt(..., "telegram")` instructs the model to format answers for a narrow mobile chat using short bold section headings, flat bullet lists, and bold totals—and never Markdown tables, horizontal rules, fenced code blocks, nested lists, or raw HTML (the web chat prompt is unaffected).

As a deterministic safeguard, `sendTelegramMessage` (`src/lib/server/telegram/api.ts`) first runs `normalizeTelegramMarkdown` (`src/lib/telegram.ts`) to rewrite any Markdown pipe tables that slip through into mobile-friendly grouped sections and bullet lists (outside fenced code blocks), then splits the result with `chunkMarkdown` (whole paragraphs, at most 3,500 characters, below Telegram's 4,096 limit; a single longer line is cut without splitting an emoji's surrogate pair) and converts each chunk with `markdownToTelegramHtml`: HTML-escapes the text, turns headings and `**bold**`/`__bold__` into `<b>`, `*italic*`/`_italic_` into `<i>`, `~~strikethrough~~` into `<s>`, inline code into `<code>`, fenced code blocks into `<pre>`, blockquotes into `<blockquote>`, horizontal rules into clean spacing, list markers into `•`, and internal Gridly links (validated with `resolveSafeGridlyHref`) into absolute links on the app's public origin; any other link keeps only its text. Messages are sent with `parse_mode: "HTML"` and link previews off; if Telegram rejects a chunk with `400`, it is resent as plain text (`stripTelegramHtml`). A `429` with `retry_after` of at most 5 s is waited out once, so long answers sent in several chunks are not left half-sent.

## Conversation history

`telegram_conversations` keeps only the final user and assistant texts (no tool calls), at most 12 turns (`TELEGRAM_HISTORY_MAX_TURNS`), as JSON encrypted with `encryptSecret`. A history untouched for 6 hours (`TELEGRAM_CONVERSATION_TTL_MS`) or that fails to decrypt starts fresh. Scope-guard refusals are not stored.

Known limitation: two messages sent almost at once are processed in parallel and the history keeps whichever finishes last.

## Data model (`drizzle/0011_telegram.sql`)

| Table | Columns |
|---|---|
| `telegram_links` | `id` serial PK, `user_id` unique FK, `telegram_user_id` bigint unique, `chat_id` bigint, `created_at`, `last_used_at` |
| `telegram_processed_updates` | `update_id` bigint PK, `created_at` (pruned after 48 h) |
| `telegram_link_tokens` | `token_hash` PK, `user_id` FK, `expires_at` |
| `telegram_conversations` | `user_id` PK FK, `messages` (encrypted JSON), `updated_at` |

## Privacy

Chats with Telegram bots are not end-to-end encrypted: messages pass through Telegram's servers. The Settings card says so before linking.

## Settings & Help

`TelegramCard` (`src/components/settings/telegram-card.tsx`) sits below the AI usage card. It reads `GET /api/user/telegram` (`{ enabled, linked, linkedAt, lastUsedAt }`), hides itself when `enabled` is false and there is no link (with the bot disabled, an existing link still shows so it can be removed; deployments without the Telegram tables report no link), and offers connect (opens the deep link and shows the 10-minute notice), reopen and disconnect (with confirmation). When the deep link expires, the card goes back to the Connect button so the user can create a new one. Strings live under `Settings.telegram`, bot messages under `Telegram`, and the Help page mentions the channel in `Help.aiAssistantTelegram` only when `isTelegramEnabled()` (passed from the server page as `telegramEnabled`).

## Testing

- `src/lib/telegram.test.ts`: update parsing, commands, Markdown → HTML, chunking, history and locale helpers.
- `src/lib/server/telegram/crypto.test.ts`: link tokens, hashes and the webhook secret check.
- `tests/telegram-store-source.test.mjs`, `tests/telegram-webhook-source.test.mjs` and `tests/telegram-settings-source.test.mjs`: single-use tokens, exact-id update dedupe, the turn budget, link expiry in the card, encrypted history, cascades, webhook ordering, read-only bridge, i18n coverage and the Settings API.
- `integration/telegram-store.integration.mjs` (`npm run test:integration`, needs `TEST_DATABASE_URL` on an isolated Neon branch with `drizzle/0011_telegram.sql` applied, because the neon-http driver ignores a `search_path` option): reused and expired tokens, accounts linked elsewhere, exact-id dedupe in any order, unlink cleanup, no history saved after unlinking, and cascades on user deletion. Rows use random ids and are removed afterwards.

## Deploying

Apply `drizzle/0011_telegram.sql`, set the three variables on the deployment, deploy, then run `npm run telegram:set-webhook` with `NEXT_PUBLIC_APP_URL` set to the production URL.
