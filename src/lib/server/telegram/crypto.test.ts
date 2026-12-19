import test from "node:test";
import assert from "node:assert/strict";
import { isWellFormedTelegramLinkToken } from "../../telegram.ts";
import {
  generateTelegramLinkToken,
  hashTelegramLinkToken,
  isValidTelegramWebhookSecret,
} from "./crypto.ts";

test("link tokens are well formed and unique", () => {
  const a = generateTelegramLinkToken();
  const b = generateTelegramLinkToken();
  assert.equal(isWellFormedTelegramLinkToken(a), true);
  assert.notEqual(a, b);
});

test("link token hashes are deterministic sha256 hex", () => {
  const token = generateTelegramLinkToken();
  assert.equal(hashTelegramLinkToken(token), hashTelegramLinkToken(token));
  assert.match(hashTelegramLinkToken(token), /^[0-9a-f]{64}$/);
  assert.notEqual(hashTelegramLinkToken(token), hashTelegramLinkToken(generateTelegramLinkToken()));
});

test("webhook secret check accepts only the exact secret", () => {
  assert.equal(isValidTelegramWebhookSecret("s3cret", "s3cret"), true);
  assert.equal(isValidTelegramWebhookSecret("otro", "s3cret"), false);
  assert.equal(isValidTelegramWebhookSecret("", "s3cret"), false);
  assert.equal(isValidTelegramWebhookSecret(null, "s3cret"), false);
  assert.equal(isValidTelegramWebhookSecret("s3cret", ""), false);
});
