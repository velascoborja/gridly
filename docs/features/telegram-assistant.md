# Feature: Telegram Assistant

Users can chat with Gridly's [AI Assistant](ai-assistant.md) from Telegram after linking their account in Settings. The Telegram channel supports **both read queries and confirmed writes**: the assistant can look up data autonomously and propose changes using the same 12 MCP write tools as the in-app chat, always showing a dry-run preview with balance impact and inline **Confirm** / **Cancel** buttons before modifying anything.

## Configuration

The channel is on only when `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` and `TELEGRAM_WEBHOOK_SECRET` are all set **and** the in-app assistant is enabled (`isTelegramEnabled` in `src/lib/server/telegram/config.ts`). Otherwise the webhook returns `404` and the Settings card stays hidden. Links in bot messages use the app's public origin (`getPublicSiteOrigin`: `NEXT_PUBLIC_APP_URL`, else `VERCEL_PROJECT_PRODUCTION_URL`), like SEO metadata.

| Variable | Notes |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather. Never logged: Bot API errors (`TelegramApiError`) carry only the method, status and description. |
| `TELEGRAM_BOT_USERNAME` | Bot username without `@`, used for the `t.me` deep link. |
| `TELEGRAM_WEBHOOK_SECRET` | Random secret (`openssl rand -hex 32`) Telegram sends in `X-Telegram-Bot-Api-Secret-Token`. |
| `AI_TRANSCRIPTION_MODEL` | Optional Vercel AI Gateway speech-to-text slug for voice notes (default `deepgram/nova-3`; set to `off` / `false` / `0` / `none` / `disabled` to disable voice notes). |

`npm run telegram:set-webhook` points the bot at `${NEXT_PUBLIC_APP_URL}/api/telegram/webhook` with the secret, `allowed_updates: ["message", "callback_query"]` and `drop_pending_updates`, and registers the bot commands in Spanish (default) and English from `Telegram.command*` messages. Both scripts read `.env` and then `.env.local`. For local development, `npm run telegram:dev-poll` deletes the webhook and forwards `getUpdates` (`message` and `callback_query`) to `http://localhost:${PORT:-3000}/api/telegram/webhook`; use a separate development bot, never the production one.

## Account linking

1. In Settings, **Conectar Telegram** calls `POST /api/user/telegram`, which creates a single-use token (`createTelegramLinkToken`, 256-bit, stored as a SHA-256 hash, 10-minute TTL, replacing any previous token) and returns `https://t.me/<bot>?start=<token>`.
2. The user taps **Start** in Telegram; the bot receives `/start <token>`. `consumeTelegramLinkToken` deletes the token only if it has not expired (`DELETE … RETURNING`), so it works once.
3. If that Telegram account is already linked to another Gridly user the bot answers `Telegram.accountInUse`; otherwise it upserts `telegram_links` by `user_id` (one Telegram account per user and vice versa) and clears any old conversation or pending write proposals.

Users unlink from Settings (`DELETE /api/user/telegram`) or with `/desvincular` (`/unlink`). Unlinking deletes the link, pending link tokens, pending write proposals, and the stored conversation. All user-scoped tables cascade on user deletion.

## Webhook flow

`POST /api/telegram/webhook` (`maxDuration = 120`):

1. `404` if the channel is disabled; `401` unless the secret header matches (`isValidTelegramWebhookSecret`, constant time).
2. Parses the update with `parseTelegramUpdate` (`src/lib/telegram.ts`). Only private-chat `message` and `callback_query` updates from people are handled; anything else (groups, channels, edits, bots, invalid JSON) gets `200` so Telegram doesn't retry.
3. Schedules `handleTelegramUpdate` with Next's `after` and answers `200` at once, because Telegram only waits a few seconds.

`handleTelegramUpdate` (`src/lib/server/telegram/handle-update.ts`) never throws; failures are logged without message text and answered with `Telegram.error` (plus `answerCallbackQuery` for callback updates). The whole turn shares one 95 s budget measured from its start, so the model call is cut off in time to still send `Telegram.error` within the route's 120 s.

Every update is first claimed with `claimTelegramUpdate(updateId)`: an `INSERT … ON CONFLICT DO NOTHING` into `telegram_processed_updates`. An id already there is a webhook retry and is dropped, so each message or button tap is handled (and billed) once. Dedupe is by exact id, not by ordering, because Telegram may restart update ids at a random value after a week without updates and `after` callbacks can run out of order. Rows older than 48 h are pruned on every 100th update id.

- **Not linked:** `/start <token>` links the account; anything else gets `Telegram.notLinked` with a link to Settings (`/{locale}/settings?section=integrations`). Callback queries from unlinked accounts clear the inline buttons and answer `Telegram.actionExpired`. Locale comes from Telegram's `language_code` (`en*` → English, else Spanish).
- **Linked:** locale comes from `users.language`, and `telegram_links.last_used_at` is updated.
- **Commands:**
  - Control commands: `/nuevo` (`/new`) clears the history, `/ayuda` (`/help`) and unknown commands show help, `/desvincular` (`/unlink`) unlinks, `/start` says the account is already linked.
  - Quick-query commands: `/mes` (`/month`), `/resumen` (`/summary`), `/gastos` (`/expenses`), `/saldo` (`/balance`), `/recurrentes` (`/recurring`), and `/evolucion` (`/evolution`), each accepting an optional argument (e.g. `/mes octubre`, `/resumen 2025`). They expand to the corresponding localized `Telegram.prompt*` prompt and run through the normal assistant turn.
  - All user-facing commands are defined in `TELEGRAM_BOT_MENU_COMMANDS` (`src/lib/telegram.ts`) and registered via `buildTelegramMenuCommands` in `scripts/telegram-set-webhook.ts`.
- **Voice notes (`message.voice`):** when `AI_TRANSCRIPTION_MODEL` is enabled, voice notes up to 3 minutes (`TELEGRAM_VOICE_MAX_DURATION_SECONDS`) and 10 MiB (`TELEGRAM_VOICE_MAX_FILE_BYTES`) are accepted (larger/longer ones get `Telegram.voiceTooLong`). The monthly EUR cap is checked first via `getUserMonthlyAiUsage` so capped users do not incur transcription charges; then typing + 👀 acknowledgement is sent, the `.oga` (`audio/ogg` Opus) file is downloaded with `downloadTelegramFile` (`src/lib/server/telegram/api.ts`, token-safe errors) and transcribed via `transcribeTelegramVoice` (`src/lib/server/telegram/transcribe.ts`) using Vercel AI SDK's `transcribe()` through `gateway.transcriptionModel(...)`. Silent or unintelligible clips get `Telegram.voiceEmpty`. The transcription cost is recorded in `ai_monthly_usage` (`extractTranscriptionCostUsd`, preferring gateway cost metadata with a conservative per-minute fallback). The resulting text enters the exact same scope-guard, assistant, write-preview and history pipeline, and a compact blockquote (`> 🎤 …`, `formatTelegramVoiceTranscriptQuote`) is prepended to the bot's reply so the user can verify what was understood.
- **Other input:** unsupported non-text messages (photos, stickers, documents…) get `Telegram.unsupportedMessage` (or `Telegram.onlyText` when voice transcription is disabled); messages (or transcripts) over 4,000 characters get `Telegram.tooLong`.
- **Assistant turn:** sends a typing action and reacts to the user's message with 👀 (`setMessageReaction`, best-effort) in parallel, loads the history, runs `gateAssistantTurn` (monthly EUR cap → `Telegram.monthlyLimit`; scope guard → `Assistant.scopeRefusal`), then opens `createGridlyChatMcpBridge(userId, { scope: "write", includeMetricsTool: false })` (every write tool carries `needsApproval: true`, so `generateText` can never mutate the database directly) and calls `generateText` with `buildAssistantModelSettings({ channel: "telegram", … })`, the remaining turn budget as timeout and `createAssistantUsageRecorder(userId, true)`. The bridge is closed in `finally`.
  - **Read-only answer:** the answer is sent and both texts are appended to the history.
  - **Write proposals:** if `result.content` includes one or more `tool-approval-request` parts for write tools, any preamble text is sent first, then each proposal is simulated read-only via `computeWriteActionPreview(userId, toolName, input)` and formatted with `formatTelegramWritePreviewMarkdown` (`src/lib/telegram-write-format.ts`). Valid proposals are stored encrypted in `telegram_pending_actions` (15-minute TTL, `TELEGRAM_PENDING_ACTION_TTL_MS`, SHA-256 hashed 256-bit token encoded as `wr:c:<token>` / `wr:x:<token>` within Telegram's 64-byte `callback_data` limit) and sent with inline **Confirm** (or **Delete** for `delete_entry` and `delete_historical_year`) / **Cancel** buttons. Invalid proposals show their validation error without buttons. Compact proposal notes are saved to the conversation history so follow-up corrections have context.
  - The history is saved only while the user is still linked (one `INSERT … SELECT … WHERE EXISTS` statement), so a turn that finishes after unlinking leaves nothing behind.

### Write confirmation callbacks

When a user taps an inline button, Telegram sends a `callback_query`:

1. `parseTelegramActionCallbackData` validates the `wr:c:<token>` / `wr:x:<token>` payload.
2. `consumeTelegramPendingAction(token, userId, chatId)` atomically deletes and returns the pending action only if it belongs to the linked user and chat and has not expired (`DELETE … RETURNING`). Double-taps or stale buttons cannot execute a write twice; expired or already-handled taps answer `Telegram.actionExpired` and clear the buttons with `clearTelegramMessageButtons`.
3. **Cancel:** answers the callback query (`Telegram.actionCancelledToast`), edits the confirmation message in place with `editTelegramMessage` (removing the buttons) to show the cancelled state, and appends a concise turn to `telegram_conversations`.
4. **Confirm:** answers the callback query immediately (`Telegram.actionConfirmingToast`), executes the write tool directly in-process via `executeGridlyMcpWriteTool(userId, toolName, input)` (going through the exact same MCP Zod validation, `withFinancialTransaction`, shared mutations and carry-over propagation as the web chat — deterministic and at zero extra AI cost), edits the confirmation message in place with the applied summary, updated balances and a Gridly link (or error message if state changed since preview), and records the outcome in `telegram_conversations`.

Usage counts against the same `ai_monthly_usage` cap as the in-app chat.

## Message formatting

`buildAssistantSystemPrompt(..., "telegram")` instructs the model to format answers for a narrow mobile chat using short bold section headings, flat bullet lists, and bold totals—and never Markdown tables, horizontal rules, fenced code blocks, nested lists, or raw HTML (the web chat prompt is unaffected).

As a deterministic safeguard, `sendTelegramMessage` (`src/lib/server/telegram/api.ts`) first runs `normalizeTelegramMarkdown` (`src/lib/telegram.ts`) to rewrite any Markdown pipe tables that slip through into mobile-friendly grouped sections and bullet lists (outside fenced code blocks), then splits the result with `chunkMarkdown` (whole paragraphs, at most 3,500 characters, below Telegram's 4,096 limit; a single longer line is cut without splitting an emoji's surrogate pair) and converts each chunk with `markdownToTelegramHtml`: HTML-escapes the text, turns headings and `**bold**`/`__bold__` into `<b>`, `*italic*`/`_italic_` into `<i>`, `~~strikethrough~~` into `<s>`, inline code into `<code>`, fenced code blocks into `<pre>`, blockquotes into `<blockquote>`, horizontal rules into clean spacing, list markers into `•`, and internal Gridly links (validated with `resolveSafeGridlyHref`) into absolute links on the app's public origin; any other link keeps only its text. Messages are sent with `parse_mode: "HTML"` and link previews off; if Telegram rejects a chunk with `400`, it is resent as plain text (`stripTelegramHtml`). A `429` with `retry_after` of at most 5 s is waited out once, so long answers sent in several chunks are not left half-sent.

## Conversation history

`telegram_conversations` keeps only the final user and assistant texts (no raw tool calls), at most 12 turns (`TELEGRAM_HISTORY_MAX_TURNS`), as JSON encrypted with `encryptSecret`. A history untouched for 6 hours (`TELEGRAM_CONVERSATION_TTL_MS`) or that fails to decrypt starts fresh. Scope-guard refusals are not stored.

Known limitation: two messages sent almost at once are processed in parallel and the history keeps whichever finishes last.

## Data model (`drizzle/0011_telegram.sql`, `drizzle/0012_telegram_pending_actions.sql`)

| Table | Columns |
|---|---|
| `telegram_links` | `id` serial PK, `user_id` unique FK, `telegram_user_id` bigint unique, `chat_id` bigint, `created_at`, `last_used_at` |
| `telegram_processed_updates` | `update_id` bigint PK, `created_at` (pruned after 48 h) |
| `telegram_link_tokens` | `token_hash` PK, `user_id` FK, `expires_at` |
| `telegram_conversations` | `user_id` PK FK, `messages` (encrypted JSON), `updated_at` |
| `telegram_pending_actions` | `token_hash` PK, `user_id` FK, `chat_id` bigint, `payload` (encrypted JSON), `expires_at`, `created_at` |

## Privacy

Chats with Telegram bots are not end-to-end encrypted: messages pass through Telegram's servers. The Settings card says so before linking. Voice notes are downloaded transiently in memory, transcribed through the configured Vercel AI Gateway speech-to-text provider, and never stored as audio by Gridly (only the resulting text is kept in encrypted `telegram_conversations`).

## Settings & Help

`TelegramCard` (`src/components/settings/telegram-card.tsx`) sits in the **AI & integrations** (`?section=integrations`) section of Settings, below the AI usage card. It reads `GET /api/user/telegram` (`{ enabled, linked, linkedAt, lastUsedAt }`), hides itself when `enabled` is false and there is no link (with the bot disabled, an existing link still shows so it can be removed; deployments without the Telegram tables report no link), and offers connect (opens the deep link and shows the 10-minute notice), reopen and disconnect (with confirmation). When the deep link expires, the card goes back to the Connect button so the user can create a new one. Strings live under `Settings.telegram`, bot messages under `Telegram` (write action labels are shared with `Assistant.actions`), and the Help page mentions the channel in `Help.aiAssistantTelegram` only when `isTelegramEnabled()` (passed from the server page as `telegramEnabled`).

## Testing

- `src/lib/telegram.test.ts`: message, voice note & callback query parsing, voice limits and transcript quote formatting, callback data encoding/decoding, commands, Markdown → HTML, chunking, history and locale helpers.
- `src/lib/ai-usage.test.ts`: transcription model env parsing (`AI_TRANSCRIPTION_MODEL`) and `extractTranscriptionCostUsd` gateway/duration cost fallback.
- `src/lib/telegram-write-format.test.ts`: preview, applied, cancelled, failed and history formatting across write tools in both locales.
- `src/lib/server/telegram/crypto.test.ts`: link tokens, hashes and the webhook secret check.
- `tests/telegram-store-source.test.mjs`, `tests/telegram-webhook-source.test.mjs` and `tests/telegram-settings-source.test.mjs`: single-use tokens, atomic pending-action consumption, exact-id update dedupe, the turn budget, voice note limits/cap/transcription wiring, bounded file downloads, link expiry in the card, encrypted history and pending payloads, cascades, webhook ordering, approval-gated write bridge, i18n coverage and the Settings API.
- `integration/telegram-store.integration.mjs` (`npm run test:integration`, needs `TEST_DATABASE_URL` on an isolated Neon branch with `drizzle/0011_telegram.sql` and `drizzle/0012_telegram_pending_actions.sql` applied, because the neon-http driver ignores a `search_path` option): reused and expired tokens, accounts linked elsewhere, exact-id dedupe in any order, single-use & user/chat-scoped pending actions, unlink cleanup, no history saved after unlinking, and cascades on user deletion. Rows use random ids and are removed afterwards.

## Deploying

Apply `drizzle/0011_telegram.sql` and `drizzle/0012_telegram_pending_actions.sql`, set the three variables on the deployment, deploy, then run `npm run telegram:set-webhook` with `NEXT_PUBLIC_APP_URL` set to the production URL (re-running `telegram:set-webhook` is required so Telegram delivers `callback_query` updates for confirmation buttons).
