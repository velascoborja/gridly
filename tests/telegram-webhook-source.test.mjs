import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const route = read("../src/app/api/telegram/webhook/route.ts");
const handler = read("../src/lib/server/telegram/handle-update.ts");
const api = read("../src/lib/server/telegram/api.ts");
const config = read("../src/lib/server/telegram/config.ts");
const setWebhookScript = read("../scripts/telegram-set-webhook.ts");
const devPollScript = read("../scripts/telegram-dev-poll.ts");
const es = JSON.parse(read("../messages/es.json"));
const en = JSON.parse(read("../messages/en.json"));
const envExample = read("../.env.example");

test("webhook checks enablement and secret before parsing, and answers before processing", () => {
  const i = (s) => route.indexOf(s);
  assert.ok(i("isTelegramEnabled()") >= 0);
  assert.ok(i("isValidTelegramWebhookSecret(") > i("isTelegramEnabled()"));
  assert.ok(i("parseTelegramUpdate(") > i("isValidTelegramWebhookSecret("));
  assert.ok(i("after(") > i("parseTelegramUpdate("));
  assert.match(route, /status: 404/);
  assert.match(route, /status: 401/);
  assert.match(route, /x-telegram-bot-api-secret-token/);
  assert.match(route, /maxDuration = 120/);
  assert.doesNotMatch(route, /await handleTelegramUpdate/);
});

test("handler dedupes, gates, opens an approval-gated write bridge and confirms writes via callbacks", () => {
  const i = (s) => handler.indexOf(s);
  assert.ok(i("claimTelegramUpdate(incoming.updateId)") >= 0);
  assert.ok(i("claimTelegramUpdate(incoming.updateId)") < i("findTelegramLinkUserId("), "unlinked updates are deduped too");
  assert.ok(i("claimTelegramUpdate(incoming.updateId)") < i("gateAssistantTurn("));
  assert.ok(i("gateAssistantTurn(") < i("createGridlyChatMcpBridge("));
  assert.match(handler, /createGridlyChatMcpBridge\(userId, \{ scope: "write", includeMetricsTool: false \}\)/);
  assert.match(handler, /part\.type !== "tool-approval-request"/);
  assert.match(handler, /computeWriteActionPreview\(userId, proposal\.toolName, proposal\.input\)/);
  assert.match(handler, /createTelegramPendingAction\(/);
  assert.match(handler, /consumeTelegramPendingAction\(/);
  assert.match(handler, /executeGridlyMcpWriteTool\(userId, pending\.toolName, pending\.input\)/);
  assert.match(handler, /channel: "telegram"/);
  assert.match(handler, /finally \{[\s\S]*bridge[\s\S]*close\(\)/);
  assert.match(handler, /createAssistantUsageRecorder\(userId, true\)/);
  assert.match(handler, /saveTelegramConversation\(/);
});

test("the whole turn shares one time budget that ends before the route's max duration", () => {
  assert.match(handler, /const deadline = Date\.now\(\) \+ TURN_BUDGET_MS;/);
  assert.match(handler, /TURN_BUDGET_MS = 95_000/);
  assert.match(handler, /abortSignal: AbortSignal\.timeout\(Math\.max\(1_000, deadline - Date\.now\(\)\)\)/);
  assert.doesNotMatch(handler, /ASSISTANT_TIMEOUT_MS/);
});

const transcribeService = read("../src/lib/server/telegram/transcribe.ts");

test("Telegram messages exist in both locales", () => {
  for (const key of [
    "notLinked",
    "linked",
    "alreadyLinked",
    "linkInvalid",
    "accountInUse",
    "unlinked",
    "historyCleared",
    "help",
    "onlyText",
    "unsupportedMessage",
    "voiceTooLong",
    "voiceEmpty",
    "tooLong",
    "monthlyLimit",
    "error",
    "actionConfirm",
    "actionDeleteConfirm",
    "actionCancel",
    "actionConfirmingToast",
    "actionCancelledToast",
    "actionExpired",
    "actionExpiresNote",
    "commandMonth",
    "commandSummary",
    "commandExpenses",
    "commandBalance",
    "commandRecurring",
    "commandEvolution",
    "commandNew",
    "commandHelp",
    "commandUnlink",
    "promptMonth",
    "promptMonthWithArg",
    "promptSummary",
    "promptSummaryWithArg",
    "promptExpenses",
    "promptExpensesWithArg",
    "promptBalance",
    "promptBalanceWithArg",
    "promptRecurring",
    "promptRecurringWithArg",
    "promptEvolution",
    "promptEvolutionWithArg",
  ]) {
    assert.ok(es.Telegram?.[key] && en.Telegram?.[key], key);
  }
  assert.match(es.Telegram.notLinked, /\{url\}/);
  assert.match(en.Telegram.notLinked, /\{url\}/);
  for (const key of [
    "promptMonthWithArg",
    "promptSummaryWithArg",
    "promptExpensesWithArg",
    "promptBalanceWithArg",
    "promptRecurringWithArg",
    "promptEvolutionWithArg",
  ]) {
    assert.match(es.Telegram[key], /\{arg\}/, `es ${key}`);
    assert.match(en.Telegram[key], /\{arg\}/, `en ${key}`);
  }
});

test("set-webhook and dev-poll scripts subscribe to messages and callback queries", () => {
  assert.match(setWebhookScript, /allowed_updates:\s*\["message",\s*"callback_query"\]/);
  assert.match(devPollScript, /allowed_updates:\s*\["message",\s*"callback_query"\]/);
  assert.match(setWebhookScript, /buildTelegramMenuCommands\("es", es\)/);
  assert.match(setWebhookScript, /buildTelegramMenuCommands\("en", en\)/);
  assert.match(handler, /isTelegramQueryCommand\(command\.command\)/);
  assert.match(handler, /resolveQueryCommandPrompt\(locale, command\.command, command\.arg\)/);
});

test("Telegram API client supports inline keyboards, message edits, callback answers and bounded file downloads", () => {
  assert.doesNotMatch(api, /console\.\w+\([^)]*TELEGRAM_BOT_TOKEN/);
  assert.doesNotMatch(api, /console\.\w+\([^)]*getTelegramBotToken/);
  assert.match(api, /stripTelegramHtml\(/);
  assert.match(api, /parse_mode: "HTML"/);
  assert.match(api, /chunkMarkdown\(normalizeTelegramMarkdown\(/);
  assert.match(api, /callTelegramApiWithRetry\("editMessageText"/);
  assert.match(api, /callTelegramApi\("editMessageReplyMarkup"/);
  assert.match(api, /callTelegramApi\("answerCallbackQuery"/);
  assert.match(api, /callTelegramApi\("getFile"/);
  assert.match(api, /export async function downloadTelegramFile\(/);
  assert.match(api, /class TelegramFileTooLargeError/);
});

test("voice notes check limits and monthly cap before transcribing via AI Gateway and record usage", () => {
  const i = (s) => handler.indexOf(s);
  assert.ok(i("isTelegramVoiceWithinLimits(voice)") >= 0);
  assert.ok(i("getUserMonthlyAiUsage(userId)") > i("isTelegramVoiceWithinLimits(voice)"));
  assert.ok(i("transcribeTelegramVoice(") > i("getUserMonthlyAiUsage(userId)"));
  assert.match(handler, /formatTelegramVoiceTranscriptQuote\(/);
  assert.match(handler, /TelegramFileTooLargeError/);
  assert.match(transcribeService, /downloadTelegramFile\(/);
  assert.match(transcribeService, /gateway\.transcriptionModel\(/);
  assert.match(transcribeService, /NoTranscriptGeneratedError\.isInstance/);
  assert.match(transcribeService, /extractTranscriptionCostUsd\(/);
  assert.match(transcribeService, /recordAiUsageStep\(/);
  assert.match(envExample, /AI_TRANSCRIPTION_MODEL=/);
});

test("the channel needs the bot token, username, webhook secret and the assistant", () => {
  for (const name of ["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_WEBHOOK_SECRET"]) {
    assert.match(config, new RegExp(name));
    assert.match(envExample, new RegExp(`^${name}=`, "m"));
  }
  assert.match(config, /isAiAssistantEnabled\(\)/);
});

test("a rate-limited send waits Telegram's retry_after once instead of leaving a half-sent answer", () => {
  assert.match(api, /readonly retryAfterSeconds/);
  assert.match(api, /parameters\?\.retry_after/);
  assert.match(api, /error\.status !== 429/);
  assert.match(api, /MAX_RETRY_AFTER_SECONDS = 5/);
});

test("the bot's Settings link carries the locale and opens the integrations section", () => {
  assert.match(handler, /url: `\$\{getAppUrl\(\)\}\/\$\{locale\}\/settings\?section=integrations`/);
});

test("bot links use the same public origin as the rest of the app, also without NEXT_PUBLIC_APP_URL", () => {
  assert.match(config, /import \{ getPublicSiteOrigin \} from "@\/lib\/public-seo";/);
  assert.match(config, /return getPublicSiteOrigin\(process\.env\);/);
});

test("assistant turns acknowledge the incoming message with an eyes reaction without failing the turn", () => {
  assert.match(api, /callTelegramApi\("setMessageReaction"/);
  assert.match(handler, /setTelegramMessageReaction\(chatId, incoming\.messageId, "👀"\)\.catch\(\(\) => \{\}\)/);
});
