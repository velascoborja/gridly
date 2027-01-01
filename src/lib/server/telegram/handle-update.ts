import { generateText } from "ai";
import { getTranslations } from "next-intl/server";
import { isWriteMcpTool, parseMcpToolOutput, type WriteMcpToolName } from "@/lib/ai-chat";
import {
  appendTelegramTurns,
  buildTelegramActionCallbackData,
  formatTelegramVoiceTranscriptQuote,
  isTelegramQueryCommand,
  isTelegramVoiceWithinLimits,
  isWellFormedTelegramLinkToken,
  parseBotCommand,
  parseTelegramActionCallbackData,
  telegramLocaleFromLanguageCode,
  toModelMessages,
  toScopeGuardMessages,
  type TelegramCallbackIncoming,
  type TelegramIncoming,
  type TelegramMessageIncoming,
  type TelegramQueryCommand,
  type TelegramTurn,
} from "@/lib/telegram";
import {
  formatTelegramWriteAppliedMarkdown,
  formatTelegramWriteCancelledMarkdown,
  formatTelegramWriteFailedMarkdown,
  formatTelegramWritePreviewMarkdown,
  summarizeTelegramWriteForHistory,
  type ActionTranslator,
} from "@/lib/telegram-write-format";
import {
  createGridlyChatMcpBridge,
  executeGridlyMcpWriteTool,
  type GridlyChatMcpBridge,
} from "@/lib/server/ai-mcp-bridge";
import { getAiTranscriptionModel, getUserMonthlyAiUsage } from "@/lib/server/ai-usage";
import { computeWriteActionPreview } from "@/lib/server/ai-write-preview";
import {
  buildAssistantModelSettings,
  createAssistantUsageRecorder,
  gateAssistantTurn,
} from "@/lib/server/assistant-engine";
import {
  answerTelegramCallbackQuery,
  clearTelegramMessageButtons,
  editTelegramMessage,
  sendTelegramMessage,
  sendTelegramTyping,
  setTelegramMessageReaction,
  TelegramFileTooLargeError,
  type TelegramInlineKeyboardMarkup,
} from "./api";
import { getAppUrl } from "./config";
import {
  claimTelegramUpdate,
  clearTelegramConversation,
  consumeTelegramLinkToken,
  consumeTelegramPendingAction,
  createTelegramPendingAction,
  deleteTelegramLinkByTelegramUser,
  deleteTelegramPendingActionByToken,
  findTelegramLinkUserId,
  getUserLocale,
  loadTelegramConversation,
  markTelegramLinkUsed,
  saveTelegramConversation,
} from "./store";
import { transcribeTelegramVoice } from "./transcribe";

// Handles one Telegram update end to end: account linking, bot commands,
// text & voice assistant turns (reads + write proposals) and inline confirmation callbacks.
// See docs/features/telegram-assistant.md.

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
  | "unsupportedMessage"
  | "voiceTooLong"
  | "voiceEmpty"
  | "tooLong"
  | "monthlyLimit"
  | "error"
  | "actionConfirm"
  | "actionDeleteConfirm"
  | "actionCancel"
  | "actionConfirmingToast"
  | "actionCancelledToast"
  | "actionExpired"
  | "actionExpiresNote";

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

interface ProposedTelegramWrite {
  toolName: WriteMcpToolName;
  input: Record<string, unknown>;
}

async function resolveQueryCommandPrompt(
  locale: Locale,
  command: TelegramQueryCommand,
  arg: string | null
): Promise<string> {
  const t = await getTranslations({ locale, namespace: "Telegram" });
  const keys = QUERY_COMMAND_PROMPT_KEYS[command];
  return arg ? t(keys.withArg, { arg }) : t(keys.base);
}

async function getActionTranslator(locale: Locale): Promise<ActionTranslator> {
  const t = (await getTranslations({ locale, namespace: "Assistant.actions" })) as unknown as ActionTranslator;
  return (key, values) => (values ? t(key, values) : t(key));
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
      if (incoming.kind === "callback_query") {
        const t = await getTranslations({ locale, namespace: "Telegram" });
        await Promise.all([
          answerTelegramCallbackQuery(incoming.callbackQueryId, t("actionExpired")).catch(() => {}),
          clearTelegramMessageButtons(incoming.chatId, incoming.messageId).catch(() => {}),
        ]);
        return;
      }
      await handleUnlinkedUpdate(incoming, locale);
      return;
    }

    locale = await getUserLocale(userId);
    await markTelegramLinkUsed(incoming.fromId);

    if (incoming.kind === "callback_query") {
      await handleCallbackQuery(incoming, userId, locale);
      return;
    }

    await handleLinkedMessage(incoming, userId, locale, deadline);
  } catch (error) {
    console.error("Telegram update failed:", error instanceof Error ? error.message : error);
    if (incoming.kind === "callback_query") {
      const t = await getTranslations({ locale, namespace: "Telegram" }).catch(() => null);
      await answerTelegramCallbackQuery(
        incoming.callbackQueryId,
        t ? t("error") : undefined
      ).catch(() => {});
    }
    await reply(incoming.chatId, locale, "error").catch(() => {});
  }
}

async function handleUnlinkedUpdate(
  incoming: TelegramMessageIncoming,
  locale: Locale
): Promise<void> {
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
  await reply(incoming.chatId, locale, "notLinked", {
    url: `${getAppUrl()}/${locale}/settings?section=integrations`,
  });
}

async function handleCallbackQuery(
  incoming: TelegramCallbackIncoming,
  userId: string,
  locale: Locale
): Promise<void> {
  const tTelegram = await getTranslations({ locale, namespace: "Telegram" });
  const parsedCallback = parseTelegramActionCallbackData(incoming.data);
  if (!parsedCallback) {
    await answerTelegramCallbackQuery(incoming.callbackQueryId).catch(() => {});
    return;
  }

  const pending = await consumeTelegramPendingAction(
    parsedCallback.token,
    userId,
    incoming.chatId
  );
  if (!pending) {
    await Promise.all([
      answerTelegramCallbackQuery(incoming.callbackQueryId, tTelegram("actionExpired")).catch(() => {}),
      clearTelegramMessageButtons(incoming.chatId, incoming.messageId).catch(() => {}),
    ]);
    return;
  }

  const tActions = await getActionTranslator(locale);

  if (parsedCallback.decision === "cancel") {
    await answerTelegramCallbackQuery(
      incoming.callbackQueryId,
      tTelegram("actionCancelledToast")
    ).catch(() => {});

    const markdown = formatTelegramWriteCancelledMarkdown({
      preview: pending.preview,
      rawInput: pending.input,
      locale,
      tActions,
    });
    await editTelegramMessage(incoming.chatId, incoming.messageId, markdown);

    const history = await loadTelegramConversation(userId);
    const summary = summarizeTelegramWriteForHistory({
      status: "cancelled",
      preview: pending.preview,
      rawInput: pending.input,
      locale,
      tActions,
    });
    await saveTelegramConversation(
      userId,
      appendTelegramTurns(history, tActions("cancel"), summary)
    ).catch(() => {});
    return;
  }

  // Confirmed: acknowledge the tap right away so Telegram clears its spinner
  // while the transactional write runs.
  await answerTelegramCallbackQuery(
    incoming.callbackQueryId,
    tTelegram("actionConfirmingToast")
  ).catch(() => {});

  const rawOutput = await executeGridlyMcpWriteTool(userId, pending.toolName, pending.input);
  const parsedOutput = parseMcpToolOutput(rawOutput);

  if (parsedOutput.isError) {
    const markdown = formatTelegramWriteFailedMarkdown({
      preview: pending.preview,
      rawInput: pending.input,
      errorMessage: parsedOutput.errorText,
      locale,
      tActions,
    });
    await editTelegramMessage(incoming.chatId, incoming.messageId, markdown);

    const history = await loadTelegramConversation(userId);
    const summary = summarizeTelegramWriteForHistory({
      status: "failed",
      preview: pending.preview,
      rawInput: pending.input,
      locale,
      tActions,
      errorMessage: parsedOutput.errorText,
    });
    await saveTelegramConversation(
      userId,
      appendTelegramTurns(history, tActions("confirm"), summary)
    ).catch(() => {});
    return;
  }

  const markdown = formatTelegramWriteAppliedMarkdown({
    preview: pending.preview,
    rawInput: pending.input,
    toolOutput: rawOutput,
    locale,
    tActions,
  });
  await editTelegramMessage(incoming.chatId, incoming.messageId, markdown);

  const history = await loadTelegramConversation(userId);
  const summary = summarizeTelegramWriteForHistory({
    status: "applied",
    preview: pending.preview,
    rawInput: pending.input,
    locale,
    tActions,
  });
  await saveTelegramConversation(
    userId,
    appendTelegramTurns(history, tActions("confirm"), summary)
  ).catch(() => {});
}

function prependVoiceQuote(voiceQuote: string | null, markdown: string): string {
  return voiceQuote ? `${voiceQuote}\n\n${markdown}` : markdown;
}

async function handleLinkedMessage(
  incoming: TelegramMessageIncoming,
  userId: string,
  locale: Locale,
  deadline: number
): Promise<void> {
  const { chatId, text, voice } = incoming;
  let userPrompt: string;
  let voiceQuote: string | null = null;

  if (text !== null) {
    if (text.length > MAX_USER_MESSAGE_CHARS) {
      await reply(chatId, locale, "tooLong");
      return;
    }

    userPrompt = text;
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
  } else {
    const transcriptionModel = getAiTranscriptionModel();
    if (!voice || !transcriptionModel) {
      await reply(chatId, locale, transcriptionModel ? "unsupportedMessage" : "onlyText");
      return;
    }

    if (!isTelegramVoiceWithinLimits(voice)) {
      await reply(chatId, locale, "voiceTooLong");
      return;
    }

    const usage = await getUserMonthlyAiUsage(userId);
    if (usage.isLimitReached) {
      await reply(chatId, locale, "monthlyLimit");
      return;
    }

    await Promise.all([
      sendTelegramTyping(chatId).catch(() => {}),
      setTelegramMessageReaction(chatId, incoming.messageId, "👀").catch(() => {}),
    ]);

    let transcriptText: string;
    try {
      const transcript = await transcribeTelegramVoice({
        userId,
        locale,
        voice,
        modelId: transcriptionModel,
        abortSignal: AbortSignal.timeout(Math.max(1_000, deadline - Date.now())),
      });
      transcriptText = transcript.text;
    } catch (error) {
      if (error instanceof TelegramFileTooLargeError) {
        await reply(chatId, locale, "voiceTooLong");
        return;
      }
      throw error;
    }

    if (!transcriptText) {
      await reply(chatId, locale, "voiceEmpty");
      return;
    }

    if (transcriptText.length > MAX_USER_MESSAGE_CHARS) {
      await reply(chatId, locale, "tooLong");
      return;
    }

    userPrompt = transcriptText;
    voiceQuote = formatTelegramVoiceTranscriptQuote(transcriptText) || null;
    await sendTelegramTyping(chatId).catch(() => {});
  }

  const history = await loadTelegramConversation(userId);

  const gate = await gateAssistantTurn(userId, toScopeGuardMessages(history, userPrompt));
  if (gate.status === "limit_reached") {
    await reply(chatId, locale, "monthlyLimit");
    return;
  }
  if (gate.status === "out_of_scope") {
    const t = await getTranslations({ locale, namespace: "Assistant" });
    await sendTelegramMessage(chatId, prependVoiceQuote(voiceQuote, t("scopeRefusal")));
    return;
  }

  const { text: answer, proposals } = await answerWithAssistant(
    userId,
    locale,
    history,
    userPrompt,
    deadline
  );

  if (proposals.length === 0) {
    if (!answer.trim()) {
      await reply(chatId, locale, "error");
      return;
    }
    await sendTelegramMessage(chatId, prependVoiceQuote(voiceQuote, answer));
    await saveTelegramConversation(userId, appendTelegramTurns(history, userPrompt, answer));
    return;
  }

  const historyNotes: string[] = [];
  if (answer.trim()) {
    await sendTelegramMessage(chatId, prependVoiceQuote(voiceQuote, answer));
    historyNotes.push(answer.trim());
  } else if (voiceQuote) {
    await sendTelegramMessage(chatId, voiceQuote);
  }

  const tTelegram = await getTranslations({ locale, namespace: "Telegram" });
  const tActions = await getActionTranslator(locale);

  for (const proposal of proposals) {
    const preview = await computeWriteActionPreview(userId, proposal.toolName, proposal.input);
    const previewMarkdown = formatTelegramWritePreviewMarkdown({
      preview,
      rawInput: proposal.input,
      locale,
      tActions,
      expiresNote: preview.valid ? tTelegram("actionExpiresNote") : undefined,
    });

    if (!preview.valid) {
      await sendTelegramMessage(chatId, previewMarkdown);
      historyNotes.push(
        summarizeTelegramWriteForHistory({
          status: "failed",
          preview,
          rawInput: proposal.input,
          locale,
          tActions,
          errorMessage: preview.validationError,
        })
      );
      continue;
    }

    const { token } = await createTelegramPendingAction(userId, chatId, {
      toolName: proposal.toolName,
      input: proposal.input,
      preview,
    });
    const confirmLabel =
      proposal.toolName === "delete_entry" || proposal.toolName === "delete_historical_year"
        ? tTelegram("actionDeleteConfirm")
        : tTelegram("actionConfirm");
    const replyMarkup: TelegramInlineKeyboardMarkup = {
      inline_keyboard: [
        [
          {
            text: confirmLabel,
            callback_data: buildTelegramActionCallbackData("confirm", token),
          },
          {
            text: tTelegram("actionCancel"),
            callback_data: buildTelegramActionCallbackData("cancel", token),
          },
        ],
      ],
    };

    try {
      await sendTelegramMessage(chatId, previewMarkdown, { replyMarkup });
    } catch (error) {
      await deleteTelegramPendingActionByToken(token).catch(() => {});
      throw error;
    }

    historyNotes.push(
      summarizeTelegramWriteForHistory({
        status: "proposed",
        preview,
        rawInput: proposal.input,
        locale,
        tActions,
      })
    );
  }

  await saveTelegramConversation(
    userId,
    appendTelegramTurns(history, userPrompt, historyNotes.join("\n"))
  );
}

async function answerWithAssistant(
  userId: string,
  locale: Locale,
  history: TelegramTurn[],
  text: string,
  deadline: number
): Promise<{ text: string; proposals: ProposedTelegramWrite[] }> {
  let bridge: GridlyChatMcpBridge | null = null;
  try {
    // Write scope with fail-safe approval gating: every write tool carries
    // `needsApproval: true`, so generateText never mutates data directly and
    // returns `tool-approval-request` parts for user confirmation.
    bridge = await createGridlyChatMcpBridge(userId, { scope: "write", includeMetricsTool: false });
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

    const proposals: ProposedTelegramWrite[] = [];
    for (const part of result.content) {
      if (part.type !== "tool-approval-request") continue;
      const { toolName, input } = part.toolCall;
      if (!isWriteMcpTool(toolName)) continue;
      const normalizedInput =
        input && typeof input === "object" && !Array.isArray(input)
          ? (input as Record<string, unknown>)
          : {};
      proposals.push({ toolName, input: normalizedInput });
    }

    return { text: result.text, proposals };
  } finally {
    await bridge?.close();
  }
}
