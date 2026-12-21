import test from "node:test";
import assert from "node:assert/strict";
import {
  appendTelegramTurns,
  buildTelegramDeepLink,
  chunkMarkdown,
  isTelegramConversationExpired,
  isWellFormedTelegramLinkToken,
  markdownToTelegramHtml,
  parseBotCommand,
  parseTelegramUpdate,
  stripTelegramHtml,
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

test("parseTelegramUpdate accepts private text messages only", () => {
  assert.deepEqual(parseTelegramUpdate(msg()), {
    updateId: 10,
    messageId: 42,
    chatId: 5,
    fromId: 7,
    languageCode: "en-GB",
    text: "hola",
  });
  assert.equal(parseTelegramUpdate(msg({ message_id: undefined })), null);
  assert.equal(parseTelegramUpdate(msg({ chat: { id: 5, type: "group" } })), null);
  assert.equal(parseTelegramUpdate(msg({ from: { id: 7, is_bot: true } })), null);
  assert.equal(parseTelegramUpdate({ update_id: 1, edited_message: {} }), null);
  assert.equal(parseTelegramUpdate("nope"), null);
  assert.equal(parseTelegramUpdate(msg({ text: undefined, photo: [{}] }))?.text, null);
});

test("parseBotCommand handles aliases, bot mentions and arguments", () => {
  assert.deepEqual(parseBotCommand("/start abc"), { command: "start", arg: "abc" });
  assert.deepEqual(parseBotCommand("/start@GridlyBot abc"), { command: "start", arg: "abc" });
  assert.deepEqual(parseBotCommand("/nuevo"), { command: "new", arg: null });
  assert.deepEqual(parseBotCommand("/new"), { command: "new", arg: null });
  assert.deepEqual(parseBotCommand("/ayuda"), { command: "help", arg: null });
  assert.deepEqual(parseBotCommand("/desvincular"), { command: "unlink", arg: null });
  assert.deepEqual(parseBotCommand("/unlink"), { command: "unlink", arg: null });
  assert.deepEqual(parseBotCommand("/loquesea"), { command: "help", arg: null });
  assert.equal(parseBotCommand("¿cuánto ahorré?"), null);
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
