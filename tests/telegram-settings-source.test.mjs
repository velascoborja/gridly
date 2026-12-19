import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const api = read("../src/app/api/user/telegram/route.ts");
const card = read("../src/components/settings/telegram-card.tsx");
const settingsForm = read("../src/components/settings/settings-form.tsx");
const helpPage = read("../src/components/help/help-page-client.tsx");
const es = JSON.parse(read("../messages/es.json"));
const en = JSON.parse(read("../messages/en.json"));

test("telegram user API authenticates, disables caching and hides when disabled", () => {
  assert.match(api, /getSessionUser\(\)/);
  assert.match(api, /status: 401/);
  assert.match(api, /status: 503/);
  assert.match(api, /Cache-Control": "no-store"/);
  for (const method of ["GET", "POST", "DELETE"]) {
    assert.match(api, new RegExp(`export async function ${method}\\(`));
  }
  assert.match(api, /buildTelegramDeepLink\(getTelegramBotUsername\(\), token\)/);
  assert.match(api, /createTelegramLinkToken\(user\.id\)/);
  assert.match(api, /deleteTelegramLink\(user\.id\)/);
  assert.match(api, /isTelegramEnabled\(\)/);
});

test("telegram card uses tokens and translations only, and sits below the AI usage card", () => {
  assert.doesNotMatch(card, /#[0-9a-fA-F]{3,6}\b/);
  assert.doesNotMatch(card, /\b(bg|text|border)-(red|blue|green|gray|slate|zinc)-\d{2,3}\b/);
  assert.match(card, /useTranslations\("Settings\.telegram"\)/);
  assert.match(card, /if \(!status \|\| \(!status\.enabled && !status\.linked\)\) return null/);
  assert.match(card, /window\.open\(/);
  // An expired deep link must not leave the card stuck on "Open Telegram".
  assert.match(card, /setTimeout\(\(\) => setPending\(null\), pending\.expiresAt - Date\.now\(\)\)/);
  assert.ok(settingsForm.indexOf("<TelegramCard />") > settingsForm.indexOf("<AiAssistantUsageCard />"));
  assert.ok(settingsForm.indexOf("<TelegramCard />") < settingsForm.indexOf("<McpTokensCard />"));
});

test("telegram settings and help strings exist in both locales", () => {
  for (const key of ["title", "description", "privacy", "connect", "pending", "openAgain", "connectedSince", "disconnect", "disconnectConfirmTitle", "disconnectConfirm", "cancel", "error"]) {
    assert.ok(es.Settings?.telegram?.[key] && en.Settings?.telegram?.[key], key);
  }
  assert.ok(es.Help.aiAssistantTelegram && en.Help.aiAssistantTelegram);
  assert.match(helpPage, /t\("aiAssistantTelegram"\)/);
});

const helpServerPage = read("../src/app/[locale]/help/page.tsx");

test("Help mentions Telegram only when the bot is configured", () => {
  assert.match(helpServerPage, /<HelpPageClient telegramEnabled=\{isTelegramEnabled\(\)\} \/>/);
  assert.match(helpPage, /telegramEnabled \? `\$\{t\("aiAssistantDetail"\)\} \$\{t\("aiAssistantTelegram"\)\}` : t\("aiAssistantDetail"\)/);
});

test("an existing link can still be removed from Settings while the bot is disabled", () => {
  const disabledBranch = api.slice(api.indexOf("if (!isTelegramEnabled())"), api.indexOf("const status = await getTelegramLinkStatus(user.id);"));
  assert.match(disabledBranch, /getTelegramLinkStatus\(user\.id\)\.catch\(\(\) => null\)/);
  assert.match(card, /if \(!status \|\| \(!status\.enabled && !status\.linked\)\) return null;/);
});
