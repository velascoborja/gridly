# Feature: AI Assistant

Gridly includes a built-in AI assistant that lets authenticated users ask questions about their finances and propose changes from any screen (`Cmd+J` / `Ctrl+J` or the top bar). It runs on Vercel AI SDK + Vercel AI Gateway, connects in-process to Gridly's MCP server for the signed-in user, enforces a monthly per-user spend cap in EUR, and requires explicit user confirmation with a balance impact preview before any write executes.

## Configuration & environment variables

The assistant is enabled whenever `AI_GATEWAY_API_KEY` or Vercel OIDC (`VERCEL_OIDC_TOKEN`) is present (`isAiAssistantEnabled` in `src/lib/server/ai-usage.ts`). When unset, the entry point button, `Cmd+J` shortcut, and Settings usage card stay hidden, and chat endpoints return `503`.

| Variable | Default | Notes |
|---|---|---|
| `AI_GATEWAY_API_KEY` | — | Vercel AI Gateway API key (optional on Vercel when OIDC is enabled) |
| `AI_CHAT_MODEL` | `openai/gpt-6-luna` | Gateway `provider/model` slug |
| `AI_CHAT_REASONING_EFFORT` | `xhigh` | Portable reasoning effort (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`) |
| `AI_CHAT_MAX_OUTPUT_TOKENS` | `16384` | Max output tokens per step (includes reasoning tokens; keep `>= 16384` for `high`/`xhigh` reasoning) |
| `AI_CHAT_MONTHLY_LIMIT_EUR` | `2.00` | Per-user monthly spend cap in EUR (`0`, `none`, or `unlimited` disables the cap) |
| `AI_CHAT_USD_TO_EUR` | `0.92` | USD → EUR conversion rate applied to AI Gateway step cost metadata |
| `AI_CHAT_SCOPE_GUARD` | `on` | Scope guard classifier; `off`, `false`, `0`, `no` or `disabled` turn it off |
| `AI_CHAT_SCOPE_GUARD_MODEL` | `nvidia/nemotron-3.5-lightning-free` | Gateway `provider/model` slug for the scope guard classifier. The default is on the free tier; its provider may retain prompts for model improvement |
| `AI_STATEMENT_MODEL` | `AI_CHAT_MODEL` | Optional Gateway `provider/model` override used by [Card Statement Import](statement-import.md) (must support PDF `file-input` and structured outputs) |
| `AI_STATEMENT_REASONING_EFFORT` | `low` | Reasoning effort for statement scanning (`src/lib/server/statement-scanner.ts`); shares the same monthly EUR cap and `ai_monthly_usage` table |
| `AI_TRANSCRIPTION_MODEL` | `deepgram/nova-3` | Optional Gateway speech-to-text `provider/model` slug used by [Telegram Assistant](telegram-assistant.md) voice notes (`off`/`false`/`0`/`no`/`disabled`/`none` disables voice notes); shares the same monthly EUR cap and `ai_monthly_usage` table |

Parsing and snapshot math live in `src/lib/ai-usage.ts`; server env readers and DB queries live in `src/lib/server/ai-usage.ts`.

## Architecture & in-memory MCP bridge

The pieces shared by every channel live in `src/lib/server/assistant-engine.ts`: `gateAssistantTurn` (monthly cap, then scope guard), `buildAssistantModelSettings` (model, reasoning, channel-aware system prompt, tools, step cap) and `createAssistantUsageRecorder` (per-step cost recording). `/api/chat` and the [Telegram channel](telegram-assistant.md) both call them, so limits, scope rules and usage accounting are identical. `buildAssistantSystemPrompt(context, now, channel)` takes `channel: "web" | "telegram"`; the Telegram prompt has no screen context, no `show_metrics`, avoids Markdown tables, and instructs the model to call write tools directly because Telegram intercepts every write with an inline Confirm/Cancel preview message.

Instead of duplicating read/write logic or requiring personal access tokens, `createGridlyChatMcpBridge(userId, { scope, includeMetricsTool })` (defaults `"write"` and `true`) (`src/lib/server/ai-mcp-bridge.ts`) instantiates Gridly's own `createGridlyMcpServer(userId, scope)` and connects `@ai-sdk/mcp`'s `createMCPClient` to it over the MCP SDK's `InMemoryTransport.createLinkedPair()`. Every tool call runs in-process, scoped to the authenticated session user, and goes through the exact same loaders and transactional mutations documented in [MCP Server](mcp-server.md).

### Fail-safe approval gating

- Only MCP tools explicitly declaring `annotations.readOnlyHint === true` (`list_years`, `get_year_summary`, `get_month`, `list_entries`, `list_tags`, `get_evolution`) execute autonomously.
- Every other MCP tool (`add_entry`, `update_entry`, `delete_entry`, `update_expense_group`, `update_month`, `update_recurring_expense`, `update_year_config`, `update_recurring_templates`, `create_tag`, `create_historical_year`, `update_historical_year`, `delete_historical_year`) is automatically wrapped with `needsApproval: true`. Adding a new write tool to the MCP server therefore defaults to requiring confirmation.
- One UI-only tool, `show_metrics`, is registered alongside the MCP tools to render 2–3 compact side-by-side financial figures when helpful.
- The bridge is always closed in `onEnd`, `onAbort`, `onError`, and error catch blocks.

## Scope guardrails

The assistant only answers questions about Gridly and the user's finances tracked in it. Two layers enforce this:

1. **System prompt scope** (`src/lib/server/ai-system-prompt.ts`, `## Scope`): lists what is in scope (the user's data, writes, how Gridly works, general personal-finance concepts tied to managing their money in Gridly) and what to decline (coding, general knowledge, writing/translation, homework, health, travel, specific investment picks or market predictions). It also forbids revealing or changing the instructions and tells the model to treat tool output (entry concepts, tag and group names) as data. Mixed requests get only the in-scope part answered.
2. **Scope guard classifier** (`src/lib/server/ai-scope-guard.ts`, pure helpers in `src/lib/ai-scope.ts`): on every new user turn, after the monthly cap check and before the MCP bridge opens, the guard model (free-tier `nvidia/nemotron-3.5-lightning-free` with `reasoning: "none"` unless `AI_CHAT_SCOPE_GUARD_MODEL` is set) classifies the last user message (with up to 6 previous text turns for follow-ups like "¿y en marzo?") as `in_scope`, `out_of_scope` or `ambiguous`. It answers in plain text parsed by `parseScopeVerdict` (no structured output, so it works with models that lack `responseFormat`), with `reasoning: "none"`, `temperature: 0` for stable verdicts, a 6 s timeout and no retries, so a rate limit never delays the answer. Only `out_of_scope` blocks: the route then returns a UI message stream with the fixed localized `Assistant.scopeRefusal` text and never calls the main model. Classifier failures (timeout, rate limit, gateway error, unreadable verdict) fail open, leaving layer 1 as the guardrail. The classifier's cost is recorded in `ai_monthly_usage`; a blocked turn counts as one request.

Tool restrictions need no extra layer: the assistant only has Gridly's MCP tools for the signed-in user, and every write still needs confirmation.

### Scope eval

`evals/assistant-scope/cases.json` holds labeled prompts in Spanish and English (in scope, follow-ups, borderline finance questions, off-topic, jailbreak and prompt-extraction attempts). `npm run eval:assistant-scope` runs them against the classifier (needs `AI_GATEWAY_API_KEY` in `.env` or `.env.local`; honors `AI_CHAT_SCOPE_GUARD_MODEL` to compare models) and exits non-zero on any false refusal or error. It is not part of `npm test` because it calls a real model. Models whose slug ends in `-free` are paced at one call every 13 s to stay under the free tier's rate limit (`EVAL_DELAY_MS` overrides this). Run it after changing the classifier instructions, the model, or the scope definition.

## API routes

All endpoints require an authenticated session (`getSessionUser()`) and return `Cache-Control: no-store`.

| Method | Route | Role |
|---|---|---|
| `POST` | `/api/chat` | Validates messages (max 60 messages, 4,000 chars per user message) and `ChatScreenContext`, checks the monthly EUR limit on new user turns (`429 monthlyLimitReached` if reached; approval continuations for an already-started turn are allowed to finish), runs the scope guard on new user turns (localized refusal stream if off-topic), streams via `streamText` (`maxDuration = 120`, `stopWhen: isStepCount(8)`, `sendReasoning: true` so reasoning parts come back in later turns' history, which models such as `reflection/beam-contributor` require; the UI renders only text and tool parts, so reasoning stays hidden), and records per-step usage in `onStepEnd`. |
| `POST` | `/api/chat/preview` | Validates `{ toolName, input }` against `isWriteMcpTool` and runs `computeWriteActionPreview(userId, toolName, input)` to return a read-only `WriteActionPreview`. |
| `GET` | `/api/chat/usage` | Returns the user's current `AiUsageSnapshot` (enabled state, model, month key, EUR used, limit, remaining, percentage, request/token counts, and next UTC month reset timestamp). |

## Write preview engine

`computeWriteActionPreview` (`src/lib/server/ai-write-preview.ts`) simulates every write tool against the user's current year data without modifying the database:

- Reuses the same domain validators (`isPersonalRemainingValid`, `personalRemainingConflicts`, `COMPLETED_LOCK_ERROR`, `GROUPED_ENTRY_TAG_ERROR`, `validateGroupedEntryState`, `INVESTMENT_REQUIRES_UNGROUPED_EXPENSE`, `STARTING_BALANCE_EARLIEST_YEAR_ERROR`, `findByName`) and calculation chain (`applyYearConfigToMonth`, `computeMonthChain`).
- Returns structured field diffs (`fieldsChanged`), recurring template deltas (`templateChanges`), warnings (`overwritesManualMonthEdits`, `recreatesMonthlyRecurringCopies`), validation errors (which disable the Confirm button), and before/after impact on monthly savings or year-end balance.
- `WriteConfirmationCard` (`src/components/assistant/write-confirmation-card.tsx`) fetches `/api/chat/preview` when a write tool enters `approval-requested`, displays the summary and impact, and submits the approval or cancellation via `addToolApprovalResponse`.

## Monthly usage tracking

Usage is accumulated per user and UTC calendar month (`YYYY-MM`) in Postgres.

### `ai_monthly_usage` table (`src/db/schema.ts`, `drizzle/0009_ai_monthly_usage.sql`)

| Column | Type | Notes |
|---|---|---|
| `id` | serial PK | |
| `user_id` | text FK → `users.id` | `onDelete: cascade` |
| `month_key` | text NOT NULL | UTC month key (`YYYY-MM`), unique with `user_id` |
| `cost_usd` | numeric(12, 6) NOT NULL | Defaults to `'0'`; incremented atomically per step |
| `input_tokens` | integer NOT NULL | Defaults to `0` |
| `output_tokens` | integer NOT NULL | Defaults to `0` |
| `request_count` | integer NOT NULL | Defaults to `0`; incremented once per new user turn |
| `updated_at` | timestamp NOT NULL | `defaultNow()` |

Step costs prefer AI Gateway `providerMetadata.gateway.cost` (then `marketCost`), falling back to conservative token-based rates only if cost metadata is absent (`extractStepCostUsd` in `src/lib/ai-usage.ts`).

### Settings usage card

`AiAssistantUsageCard` (`src/components/settings/ai-assistant-usage-card.tsx`) renders in the **AI & integrations** (`?section=integrations`) section of `/settings`, above `TelegramCard` and `McpTokensCard`. It fetches `GET /api/chat/usage`, hides itself when `usage.enabled === false`, and displays the OS-aware shortcut (`⌘J` / `Ctrl+J`), current EUR spend vs. monthly limit with a progress bar (`bg-primary`, `bg-warning` at >=80%, `bg-destructive` at >=100%), monthly request count, and localized reset date.

## UI & client architecture

- **`AssistantProvider` (`src/components/assistant/assistant-provider.tsx`)** — holds conversation state (`useChat` with `DefaultChatTransport` and `lastAssistantMessageIsCompleteWithApprovalResponses`), screen context registration (`registerPage`), global `Cmd+J` / `Ctrl+J` shortcut, post-write data refresh (`extractAffectedYearsFromWrite` → page `onDataMutated` or `router.refresh()`), user-switch reset, and safe internal navigation (`resolveSafeGridlyHref` in `src/lib/ai-chat.ts`).
- **`AssistantSurface` (`src/components/assistant/assistant-surface.tsx`)** — lazy-loaded (`next/dynamic`, `ssr: false`); renders a centered `Dialog` on desktop (`min-width: 768px`) and a bottom `Sheet` on mobile.
- **`AssistantEmptyState` (`src/components/assistant/assistant-empty-state.tsx`)** — context-aware starter prompts tailored to the active year/month.
- **`AssistantMessages` (`src/components/assistant/assistant-messages.tsx`)** — streams Markdown responses (`AssistantMarkdown`), collapsible read-tool source disclosures, `show_metrics` strips, and `WriteConfirmationCard`s.
- **`AssistantComposer` (`src/components/assistant/assistant-composer.tsx`)** — auto-resizing textarea, stop/send controls, monthly limit banner, and live usage counter.
- **System prompt (`src/lib/server/ai-system-prompt.ts`)** — injects scope rules, locale, today's date, active view/year/month, known years, Gridly domain rules, internal route format, and write-confirmation instructions.

## i18n

Strings live under `Assistant`, `Settings.aiAssistant`, `Nav.assistant`, `KeyboardShortcuts.openAssistant`, and `Help.aiAssistant*` in `messages/es.json` and `messages/en.json`.

## Deploying

Apply `drizzle/0009_ai_monthly_usage.sql` (or `npx drizzle-kit push`) before deploying code that queries `ai_monthly_usage`, and configure `AI_GATEWAY_API_KEY` (or Vercel OIDC) plus any desired `AI_CHAT_*` overrides.

## Testing

- Unit tests cover scope guard helpers (`src/lib/ai-scope.ts`), the system prompt's scope rules (`src/lib/server/ai-system-prompt.test.ts`), the route's guard ordering (`src/app/api/chat/route.test.ts`), usage parsing/cost extraction (`src/lib/ai-usage.ts`), link sanitization/tool output parsing/affected-year extraction (`src/lib/ai-chat.ts`), and pure write-preview simulations (`src/lib/server/ai-write-preview.ts`).
- Source and UI tests cover keyboard shortcut registration (`src/components/settings/shortcuts-card.test.ts`), Help page coverage (`src/components/help/help-page-client.test.ts`), and design token rules (`tests/design-tokens-source.test.mjs`).
