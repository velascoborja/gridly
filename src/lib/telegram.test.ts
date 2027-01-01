import test from "node:test";
import assert from "node:assert/strict";
import {
  appendTelegramTurns,
  buildTelegramActionCallbackData,
  buildTelegramDeepLink,
  buildTelegramMenuCommands,
  chunkMarkdown,
  formatTelegramVoiceTranscriptQuote,
  isTelegramConversationExpired,
  isTelegramQueryCommand,
  isTelegramVoiceWithinLimits,
  isWellFormedTelegramLinkToken,
  markdownToTelegramHtml,
  normalizeTelegramMarkdown,
  parseBotCommand,
  parseTelegramActionCallbackData,
  parseTelegramUpdate,
  stripTelegramHtml,
  TELEGRAM_BOT_MENU_COMMANDS,
  TELEGRAM_VOICE_MAX_DURATION_SECONDS,
  TELEGRAM_VOICE_MAX_FILE_BYTES,
  telegramLocaleFromLanguageCode,
  toModelMessages,
  toScopeGuardMessages,
  type TelegramTurn,
} from "./telegram.ts";

const msg = (over: Record<string, unknown> = {}) => ({
  update_id: 10,
  message: {
    message_id: 42,
    chat: { id: 5, type: "private" },
    from: { id: 7, is_bot: false, language_code: "en-GB" },
    text: "hola",
    ...over,
  },
});

const cb = (over: Record<string, unknown> = {}) => ({
  update_id: 11,
  callback_query: {
    id: "cbq-1",
    from: { id: 7, is_bot: false, language_code: "es" },
    message: {
      message_id: 99,
      chat: { id: 5, type: "private" },
    },
    data: `wr:c:${"a".repeat(43)}`,
    ...over,
  },
});

test("parseTelegramUpdate accepts private messages and callback queries only", () => {
  assert.deepEqual(parseTelegramUpdate(msg()), {
    kind: "message",
    updateId: 10,
    messageId: 42,
    chatId: 5,
    fromId: 7,
    languageCode: "en-GB",
    text: "hola",
    voice: null,
  });
  assert.equal(parseTelegramUpdate(msg({ message_id: undefined })), null);
  assert.equal(parseTelegramUpdate(msg({ chat: { id: 5, type: "group" } })), null);
  assert.equal(parseTelegramUpdate(msg({ from: { id: 7, is_bot: true } })), null);
  assert.equal(parseTelegramUpdate({ update_id: 1, edited_message: {} }), null);
  assert.equal(parseTelegramUpdate("nope"), null);
  const nonText = parseTelegramUpdate(msg({ text: undefined, photo: [{}] }));
  assert.equal(nonText?.kind, "message");
  if (nonText?.kind === "message") {
    assert.equal(nonText.text, null);
    assert.equal(nonText.voice, null);
  }

  const voiceMsg = parseTelegramUpdate(
    msg({
      text: undefined,
      voice: {
        file_id: "AwACAgQAAxkBAAIB",
        duration: 12,
        mime_type: "audio/ogg",
        file_size: 48_120,
      },
    })
  );
  assert.deepEqual(voiceMsg, {
    kind: "message",
    updateId: 10,
    messageId: 42,
    chatId: 5,
    fromId: 7,
    languageCode: "en-GB",
    text: null,
    voice: {
      fileId: "AwACAgQAAxkBAAIB",
      duration: 12,
      mimeType: "audio/ogg",
      fileSize: 48_120,
    },
  });

  // Malformed voice payloads are ignored rather than crashing update parsing.
  const badVoice = parseTelegramUpdate(msg({ text: undefined, voice: { file_id: "", duration: -1 } }));
  assert.equal(badVoice?.kind, "message");
  if (badVoice?.kind === "message") assert.equal(badVoice.voice, null);

  assert.deepEqual(parseTelegramUpdate(cb()), {
    kind: "callback_query",
    updateId: 11,
    callbackQueryId: "cbq-1",
    messageId: 99,
    chatId: 5,
    fromId: 7,
    languageCode: "es",
    data: `wr:c:${"a".repeat(43)}`,
  });
  assert.equal(parseTelegramUpdate(cb({ from: { id: 7, is_bot: true } })), null);
  assert.equal(parseTelegramUpdate(cb({ message: { message_id: 99, chat: { id: 5, type: "group" } } })), null);
  assert.equal(parseTelegramUpdate(cb({ message: undefined })), null);
  assert.equal(parseTelegramUpdate(cb({ data: undefined })), null);
});

test("voice note limits and transcript quote formatting enforce bounds cleanly", () => {
  assert.equal(
    isTelegramVoiceWithinLimits({
      fileId: "f1",
      duration: TELEGRAM_VOICE_MAX_DURATION_SECONDS,
      mimeType: "audio/ogg",
      fileSize: TELEGRAM_VOICE_MAX_FILE_BYTES,
    }),
    true
  );
  assert.equal(
    isTelegramVoiceWithinLimits({
      fileId: "f1",
      duration: TELEGRAM_VOICE_MAX_DURATION_SECONDS + 1,
      mimeType: "audio/ogg",
      fileSize: 1000,
    }),
    false
  );
  assert.equal(
    isTelegramVoiceWithinLimits({
      fileId: "f1",
      duration: 10,
      mimeType: "audio/ogg",
      fileSize: TELEGRAM_VOICE_MAX_FILE_BYTES + 1,
    }),
    false
  );
  assert.equal(
    isTelegramVoiceWithinLimits({
      fileId: "f1",
      duration: 10,
      mimeType: null,
      fileSize: null,
    }),
    true
  );

  assert.equal(formatTelegramVoiceTranscriptQuote("   "), "");
  assert.equal(
    formatTelegramVoiceTranscriptQuote("Añade 45 €\n  de gimnasio"),
    "> 🎤 Añade 45 € de gimnasio"
  );
  const longQuote = formatTelegramVoiceTranscriptQuote("a".repeat(500));
  assert.ok(longQuote.startsWith("> 🎤 "));
  assert.ok(longQuote.endsWith("…"));
  assert.ok(longQuote.length <= 406);
  assert.equal(
    markdownToTelegramHtml(formatTelegramVoiceTranscriptQuote("Añade 45 € de gimnasio"), "https://gridly.app"),
    "<blockquote>🎤 Añade 45 € de gimnasio</blockquote>"
  );
});

test("action callback data encodes/decodes within Telegram's 64-byte limit", () => {
  const token = "AbCdEf0123456789_-AbCdEf0123456789_-AbCdEf0";
  assert.equal(token.length, 43);

  const confirm = buildTelegramActionCallbackData("confirm", token);
  const cancel = buildTelegramActionCallbackData("cancel", token);
  assert.ok(Buffer.byteLength(confirm, "utf8") <= 64);
  assert.ok(Buffer.byteLength(cancel, "utf8") <= 64);
  assert.deepEqual(parseTelegramActionCallbackData(confirm), { decision: "confirm", token });
  assert.deepEqual(parseTelegramActionCallbackData(cancel), { decision: "cancel", token });

  assert.equal(parseTelegramActionCallbackData("wr:z:" + token), null);
  assert.equal(parseTelegramActionCallbackData("wr:c:short"), null);
  assert.equal(parseTelegramActionCallbackData("other:c:" + token), null);
});

test("parseBotCommand handles aliases, bot mentions and arguments", () => {
  assert.deepEqual(parseBotCommand("/start abc"), { command: "start", arg: "abc" });
  assert.deepEqual(parseBotCommand("/start@GridlyBot abc"), { command: "start", arg: "abc" });
  assert.deepEqual(parseBotCommand("/nuevo"), { command: "new", arg: null });
  assert.deepEqual(parseBotCommand("/new"), { command: "new", arg: null });
  assert.deepEqual(parseBotCommand("/ayuda"), { command: "help", arg: null });
  assert.deepEqual(parseBotCommand("/desvincular"), { command: "unlink", arg: null });
  assert.deepEqual(parseBotCommand("/unlink"), { command: "unlink", arg: null });
  assert.deepEqual(parseBotCommand("/mes"), { command: "month", arg: null });
  assert.deepEqual(parseBotCommand("/month octubre"), { command: "month", arg: "octubre" });
  assert.deepEqual(parseBotCommand("/resumen 2025"), { command: "summary", arg: "2025" });
  assert.deepEqual(parseBotCommand("/summary"), { command: "summary", arg: null });
  assert.deepEqual(parseBotCommand("/gastos"), { command: "expenses", arg: null });
  assert.deepEqual(parseBotCommand("/expenses 2025"), { command: "expenses", arg: "2025" });
  assert.deepEqual(parseBotCommand("/saldo"), { command: "balance", arg: null });
  assert.deepEqual(parseBotCommand("/balance 2025"), { command: "balance", arg: "2025" });
  assert.deepEqual(parseBotCommand("/recurrentes"), { command: "recurring", arg: null });
  assert.deepEqual(parseBotCommand("/recurring 2026"), { command: "recurring", arg: "2026" });
  assert.deepEqual(parseBotCommand("/evolucion"), { command: "evolution", arg: null });
  assert.deepEqual(parseBotCommand("/evolution 2024 2026"), { command: "evolution", arg: "2024 2026" });
  assert.deepEqual(parseBotCommand("/loquesea"), { command: "help", arg: null });
  assert.equal(parseBotCommand("¿cuánto ahorré?"), null);
});

test("isTelegramQueryCommand distinguishes shortcut queries from control commands", () => {
  for (const cmd of ["month", "summary", "expenses", "balance", "recurring", "evolution"] as const) {
    assert.equal(isTelegramQueryCommand(cmd), true);
  }
  for (const cmd of ["start", "new", "help", "unlink"] as const) {
    assert.equal(isTelegramQueryCommand(cmd), false);
  }
});

test("buildTelegramMenuCommands registers every command for both locales and validates descriptions", () => {
  const messages = Object.fromEntries(
    TELEGRAM_BOT_MENU_COMMANDS.map((spec) => [spec.descriptionKey, `desc:${spec.descriptionKey}`])
  );
  const esMenu = buildTelegramMenuCommands("es", messages);
  const enMenu = buildTelegramMenuCommands("en", messages);

  assert.equal(esMenu.length, TELEGRAM_BOT_MENU_COMMANDS.length);
  assert.equal(enMenu.length, TELEGRAM_BOT_MENU_COMMANDS.length);
  assert.deepEqual(
    esMenu.map((c) => c.command),
    ["mes", "resumen", "gastos", "saldo", "recurrentes", "evolucion", "nuevo", "ayuda", "desvincular"]
  );
  assert.deepEqual(
    enMenu.map((c) => c.command),
    ["month", "summary", "expenses", "balance", "recurring", "evolution", "new", "help", "unlink"]
  );
  for (const item of [...esMenu, ...enMenu]) {
    assert.match(item.command, /^[a-z0-9_]{1,32}$/);
    assert.ok(parseBotCommand(`/${item.command}`), `/${item.command} should be recognized`);
  }
  assert.throws(() => buildTelegramMenuCommands("es", {}), /Missing Telegram\./);
});

test("markdownToTelegramHtml escapes, formats and only keeps internal links", () => {
  const html = markdownToTelegramHtml(
    "## Octubre\n**Ahorro:** 1.284,50 € <ok> & `x`\n- uno\n[Ver octubre](/2026/10) [mal](https://evil.test)",
    "https://gridly.app"
  );
  assert.match(html, /<b>Octubre<\/b>/);
  assert.match(html, /<b>Ahorro:<\/b> 1\.284,50 € &lt;ok&gt; &amp; <code>x<\/code>/);
  assert.match(html, /• uno/);
  assert.match(html, /<a href="https:\/\/gridly\.app\/2026\/10">Ver octubre<\/a>/);
  assert.doesNotMatch(html, /evil\.test/);
  assert.match(html, /mal/);
  assert.equal(markdownToTelegramHtml("**sin cerrar", "https://gridly.app"), "**sin cerrar");
});

test("markdownToTelegramHtml converts grouped expense tables, italics and links cleanly", () => {
  const input = [
    "### Gastos de diciembre 2026",
    "",
    "| Categoría | Concepto | Importe |",
    "|-----------|----------|---------|",
    "| **Fijos** | Hogar | 2.300 € |",
    "| | Presupuesto personal | 700 € |",
    "| | Inversión | 300 € |",
    "| **Adicionales / recurrentes** | Plan de pensiones | 1.500 € |",
    "| | Gimnasio (recurrente) | 45 € |",
    "| **Total adicional** | – | 1.545 € |",
    "| **Total del mes** | – | 4.845 € |",
    "",
    "*Los importes están en euros.*",
    "",
    "[Ver diciembre](/2026/12) para el desglose completo.",
  ].join("\n");

  const html = markdownToTelegramHtml(input, "https://gridly.app");
  assert.doesNotMatch(html, /\|/);
  assert.doesNotMatch(html, /---/);
  assert.equal(
    html,
    [
      "<b>Gastos de diciembre 2026</b>",
      "",
      "<b>Fijos</b>",
      "• Hogar: 2.300 €",
      "• Presupuesto personal: 700 €",
      "• Inversión: 300 €",
      "",
      "<b>Adicionales / recurrentes</b>",
      "• Plan de pensiones: 1.500 €",
      "• Gimnasio (recurrente): 45 €",
      "",
      "<b>Total adicional</b>: 1.545 €",
      "<b>Total del mes</b>: 4.845 €",
      "",
      "<i>Los importes están en euros.</i>",
      "",
      '<a href="https://gridly.app/2026/12">Ver diciembre</a> para el desglose completo.',
    ].join("\n")
  );
});

test("markdownToTelegramHtml converts 2-column and multi-column comparison tables", () => {
  const twoCol = [
    "| Concepto | Importe |",
    "| --- | ---: |",
    "| Ingresos | 4.200 € |",
    "| **Ahorro** | **1.284,50 €** |",
  ].join("\n");
  assert.equal(
    markdownToTelegramHtml(twoCol, "https://gridly.app"),
    "• Ingresos: 4.200 €\n• <b>Ahorro</b>: <b>1.284,50 €</b>"
  );

  const multiCol = [
    "| Mes | Ingresos | Gastos | Ahorro |",
    "| --- | --- | --- | --- |",
    "| Octubre | 3.500 € | 2.215,50 € | 1.284,50 € |",
    "| Noviembre | 3.500 € | 2.100 € | 1.400 € |",
  ].join("\n");
  assert.equal(
    markdownToTelegramHtml(multiCol, "https://gridly.app"),
    [
      "• <b>Octubre</b>: Ingresos 3.500 € · Gastos 2.215,50 € · Ahorro 1.284,50 €",
      "• <b>Noviembre</b>: Ingresos 3.500 € · Gastos 2.100 € · Ahorro 1.400 €",
    ].join("\n")
  );

  // Idempotent normalization and preserves escaped pipes.
  const escaped = "| A | B |\n|---|---|\n| foo \\| bar | 10 € |";
  const once = normalizeTelegramMarkdown(escaped);
  assert.equal(once, "- foo | bar: 10 €");
  assert.equal(normalizeTelegramMarkdown(once), once);
});

test("markdownToTelegramHtml handles emphasis, rules, quotes, code fences and safe edge cases", () => {
  const input = [
    "***Total*** __neto__ ~~viejo~~ _nota_",
    "2 * 3 * 4 y snake_case_value",
    "**negrita con *cursiva* dentro**",
    "**solapado *mal** cerrado*",
    "",
    "---",
    "",
    "> Línea uno",
    "> - punto citado",
    "",
    "```txt",
    "| no | es tabla |",
    "a < b & **crudo**",
    "```",
  ].join("\n");

  const html = markdownToTelegramHtml(input, "https://gridly.app");
  assert.equal(
    html,
    [
      "<b><i>Total</i></b> <b>neto</b> <s>viejo</s> <i>nota</i>",
      "2 * 3 * 4 y snake_case_value",
      "<b>negrita con <i>cursiva</i> dentro</b>",
      "<b>solapado *mal</b> cerrado*",
      "",
      "<blockquote>Línea uno\n• punto citado</blockquote>",
      "",
      "<pre>| no | es tabla |\na &lt; b &amp; **crudo**</pre>",
    ].join("\n")
  );
});

test("chunkMarkdown keeps every chunk under the limit and loses no text", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Párrafo ${i} ` + "x".repeat(200)).join("\n\n");
  const chunks = chunkMarkdown(text, 1000);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => c.length <= 1000));
  assert.equal(chunks.join("\n\n"), text);
  assert.ok(chunkMarkdown("y".repeat(2500), 1000).every((c) => c.length <= 1000));
  assert.equal(chunkMarkdown("y".repeat(2500), 1000).join(""), "y".repeat(2500));
  assert.deepEqual(chunkMarkdown("corto"), ["corto"]);
});

test("history keeps the last 12 turns and expires after 6 hours", () => {
  let history: TelegramTurn[] = [];
  for (let i = 0; i < 10; i++) history = appendTelegramTurns(history, `q${i}`, `a${i}`);
  assert.equal(history.length, 12);
  assert.deepEqual(history[0], { role: "user", text: "q4" });
  assert.deepEqual(history[11], { role: "assistant", text: "a9" });
  const now = new Date("2026-12-18T12:00:00Z");
  assert.equal(isTelegramConversationExpired(new Date("2026-12-18T06:00:01Z"), now), false);
  assert.equal(isTelegramConversationExpired(new Date("2026-12-18T05:59:59Z"), now), true);
});

test("deep link, locale and token helpers", () => {
  const token = "a".repeat(43);
  assert.equal(buildTelegramDeepLink("GridlyBot", token), `https://t.me/GridlyBot?start=${token}`);
  assert.equal(isWellFormedTelegramLinkToken(token), true);
  assert.equal(isWellFormedTelegramLinkToken("a".repeat(42)), false);
  assert.equal(isWellFormedTelegramLinkToken("a".repeat(42) + "!"), false);
  assert.equal(telegramLocaleFromLanguageCode("en-US"), "en");
  assert.equal(telegramLocaleFromLanguageCode("es"), "es");
  assert.equal(telegramLocaleFromLanguageCode(null), "es");
  assert.equal(stripTelegramHtml("<b>a &amp; b</b> &lt;c&gt;"), "a & b <c>");
});

test("history converts to scope guard and model messages ending with the new user text", () => {
  const history: TelegramTurn[] = [
    { role: "user", text: "¿cuánto ahorré?" },
    { role: "assistant", text: "1.000 €" },
  ];
  const scope = toScopeGuardMessages(history, "¿y en marzo?");
  assert.equal(scope.length, 3);
  assert.deepEqual(scope[2], { role: "user", parts: [{ type: "text", text: "¿y en marzo?" }] });
  assert.deepEqual(scope[1], { role: "assistant", parts: [{ type: "text", text: "1.000 €" }] });

  const model = toModelMessages(history, "¿y en marzo?");
  assert.deepEqual(
    model.map((m) => [m.role, m.content]),
    [
      ["user", "¿cuánto ahorré?"],
      ["assistant", "1.000 €"],
      ["user", "¿y en marzo?"],
    ]
  );
});

test("chunkMarkdown never splits an emoji when it cuts a very long line", () => {
  const line = `${"a".repeat(3499)}😀${"b".repeat(200)}`;
  const chunks = chunkMarkdown(line);
  const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 3500);
    assert.doesNotMatch(chunk, loneSurrogate);
  }
  assert.equal(chunks.join(""), line);
});
