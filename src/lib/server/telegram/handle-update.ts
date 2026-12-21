import { generateText } from "ai";
import { getTranslations } from "next-intl/server";
import {
  appendTelegramTurns,
  isTelegramQueryCommand,
  isWellFormedTelegramLinkToken,
  parseBotCommand,
  telegramLocaleFromLanguageCode,
  toModelMessages,
  toScopeGuardMessages,
  type TelegramIncoming,
  type TelegramQueryCommand,
  type TelegramTurn,
} from "@/lib/telegram";
import { createGridlyChatMcpBridge, type GridlyChatMcpBridge } from "@/lib/server/ai-mcp-bridge";
import {
  buildAssistantModelSettings,
  createAssistantUsageRecorder,
  gateAssistantTurn,
} from "@/lib/server/assistant-engine";
import { sendTelegramMessage, sendTelegramTyping, setTelegramMessageReaction } from "./api";
import { getAppUrl } from "./config";
import {
  claimTelegramUpdate,
  clearTelegramConversation,
  consumeTelegramLinkToken,
  deleteTelegramLinkByTelegramUser,
  findTelegramLinkUserId,
  getUserLocale,
  loadTelegramConversation,
  markTelegramLinkUsed,
  saveTelegramConversation,
} from "./store";

// Handles one Telegram update end to end: account linking, bot commands and
// read-only assistant turns. See docs/features/telegram-assistant.md.

type Locale = "es" | "en";

const MAX_USER_MESSAGE_CHARS = 4000;
// Budget for the whole turn, measured from when the update starts being handled.
// It ends before the webhook route's 120 s max duration so there is time left
// to send Telegram.error if the model runs out of time.
const TURN_BUDGET_MS = 95_000;

type TelegramMessageKey =
  | "notLinked"
  | "linked"
  | "alreadyLinked"
  | "linkInvalid"
  | "accountInUse"
  | "unlinked"
  | "historyCleared"
  | "help"
  | "onlyText"
  | "tooLong"
  | "monthlyLimit"
  | "error";

type TelegramPromptKey =
  | "promptMonth"
  | "promptMonthWithArg"
  | "promptSummary"
  | "promptSummaryWithArg"
  | "promptExpenses"
  | "promptExpensesWithArg"
  | "promptBalance"
  | "promptBalanceWithArg"
  | "promptRecurring"
  | "promptRecurringWithArg"
  | "promptEvolution"
  | "promptEvolutionWithArg";

const QUERY_COMMAND_PROMPT_KEYS: Record<
  TelegramQueryCommand,
  { base: TelegramPromptKey; withArg: TelegramPromptKey }
> = {
  month: { base: "promptMonth", withArg: "promptMonthWithArg" },
  summary: { base: "promptSummary", withArg: "promptSummaryWithArg" },
  expenses: { base: "promptExpenses", withArg: "promptExpensesWithArg" },
  balance: { base: "promptBalance", withArg: "promptBalanceWithArg" },
  recurring: { base: "promptRecurring", withArg: "promptRecurringWithArg" },
  evolution: { base: "promptEvolution", withArg: "promptEvolutionWithArg" },
};

async function resolveQueryCommandPrompt(
  locale: Locale,
  command: TelegramQueryCommand,
  arg: string | null
): Promise<string> {
  const t = await getTranslations({ locale, namespace: "Telegram" });
  const keys = QUERY_COMMAND_PROMPT_KEYS[command];
  return arg ? t(keys.withArg, { arg }) : t(keys.base);
}

async function reply(
  chatId: number,
  locale: Locale,
  key: TelegramMessageKey,
  values?: Record<string, string>
): Promise<void> {
  const t = await getTranslations({ locale, namespace: "Telegram" });
  await sendTelegramMessage(chatId, t(key, values));
}

/** Never throws: failures are logged and answered with a generic error message. */
export async function handleTelegramUpdate(incoming: TelegramIncoming): Promise<void> {
  const deadline = Date.now() + TURN_BUDGET_MS;
  let locale: Locale = telegramLocaleFromLanguageCode(incoming.languageCode);
  try {
    // Telegram retries updates it thinks failed; each one is answered once.
    if (!(await claimTelegramUpdate(incoming.updateId))) return;

    const userId = await findTelegramLinkUserId(incoming.fromId);
    if (!userId) {
      await handleUnlinkedUpdate(incoming, locale);
      return;
    }

    locale = await getUserLocale(userId);
    await markTelegramLinkUsed(incoming.fromId);
    await handleLinkedUpdate(incoming, userId, locale, deadline);
  } catch (error) {
    console.error("Telegram update failed:", error instanceof Error ? error.message : error);
    await reply(incoming.chatId, locale, "error").catch(() => {});
  }
}

async function handleUnlinkedUpdate(incoming: TelegramIncoming, locale: Locale): Promise<void> {
  const command = incoming.text ? parseBotCommand(incoming.text) : null;
  if (command?.command === "start" && command.arg && isWellFormedTelegramLinkToken(command.arg)) {
    const result = await consumeTelegramLinkToken(command.arg, incoming.fromId, incoming.chatId);
    if (result.status === "linked") {
      await reply(incoming.chatId, await getUserLocale(result.userId), "linked");
    } else {
      await reply(incoming.chatId, locale, result.status === "in_use" ? "accountInUse" : "linkInvalid");
    }
    return;
  }
  if (command?.command === "start" && command.arg) {
    await reply(incoming.chatId, locale, "linkInvalid");
    return;
  }
  await reply(incoming.chatId, locale, "notLinked", { url: `${getAppUrl()}/${locale}/settings` });
}

async function handleLinkedUpdate(
  incoming: TelegramIncoming,
  userId: string,
  locale: Locale,
  deadline: number
): Promise<void> {
  const { chatId, text } = incoming;
  if (text === null) {
    await reply(chatId, locale, "onlyText");
    return;
  }

  if (text.length > MAX_USER_MESSAGE_CHARS) {
    await reply(chatId, locale, "tooLong");
    return;
  }

  let userPrompt = text;
  const command = parseBotCommand(text);
  if (command) {
    if (isTelegramQueryCommand(command.command)) {
      userPrompt = await resolveQueryCommandPrompt(locale, command.command, command.arg);
    } else {
      switch (command.command) {
        case "start":
          await reply(chatId, locale, "alreadyLinked");
          return;
        case "new":
          await clearTelegramConversation(userId);
          await reply(chatId, locale, "historyCleared");
          return;
        case "unlink":
          await deleteTelegramLinkByTelegramUser(incoming.fromId);
          await reply(chatId, locale, "unlinked");
          return;
        case "help":
          await reply(chatId, locale, "help");
          return;
      }
    }
  }

  await Promise.all([
    sendTelegramTyping(chatId).catch(() => {}),
    setTelegramMessageReaction(chatId, incoming.messageId, "👀").catch(() => {}),
  ]);
  const history = await loadTelegramConversation(userId);

  const gate = await gateAssistantTurn(userId, toScopeGuardMessages(history, userPrompt));
  if (gate.status === "limit_reached") {
    await reply(chatId, locale, "monthlyLimit");
    return;
  }
  if (gate.status === "out_of_scope") {
    const t = await getTranslations({ locale, namespace: "Assistant" });
    await sendTelegramMessage(chatId, t("scopeRefusal"));
    return;
  }

  const answer = await answerWithAssistant(userId, locale, history, userPrompt, deadline);
  if (!answer.trim()) {
    await reply(chatId, locale, "error");
    return;
  }
  await sendTelegramMessage(chatId, answer);
  await saveTelegramConversation(userId, appendTelegramTurns(history, userPrompt, answer));
}

async function answerWithAssistant(
  userId: string,
  locale: Locale,
  history: TelegramTurn[],
  text: string,
  deadline: number
): Promise<string> {
  let bridge: GridlyChatMcpBridge | null = null;
  try {
    // Read scope: write tools are never registered, so nothing can be changed from Telegram.
    bridge = await createGridlyChatMcpBridge(userId, { scope: "read", includeMetricsTool: false });
    const result = await generateText({
      ...buildAssistantModelSettings({
        channel: "telegram",
        context: { locale, currentYear: null, currentMonth: null, view: "overview", availableYears: [] },
        tools: bridge.tools,
      }),
      messages: toModelMessages(history, text),
      abortSignal: AbortSignal.timeout(Math.max(1_000, deadline - Date.now())),
      onStepEnd: createAssistantUsageRecorder(userId, true),
    });
    return result.text;
  } finally {
    await bridge?.close();
  }
}
