import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { loadFinancialModules } from '../tests/helpers/financial-modules.mjs';

// Real Drizzle + Neon behavior of the Telegram store: single-use tokens,
// exact-id update dedupe and unlink cleanup (docs/features/telegram-assistant.md).

function databaseIdentity(value) {
  const url = new URL(value);
  return `${url.hostname.replace('-pooler', '')}:${url.port}${url.pathname}`;
}

// The store uses Drizzle's neon-http driver, which ignores a search_path option,
// so this runs in the public schema of an isolated branch that already has
// drizzle/0011_telegram.sql applied. Every row it creates uses random ids and
// is removed at the end.
test('telegram store keeps its guarantees on isolated Neon', { timeout: 120000 }, async (t) => {
  const testUrl = process.env.TEST_DATABASE_URL;
  assert.ok(testUrl, 'Configure TEST_DATABASE_URL with an isolated Neon branch/database');
  assert.ok(process.env.ENCRYPTION_KEY, 'ENCRYPTION_KEY is needed to store the conversation');
  const previousUrl = process.env.DATABASE_URL;
  if (previousUrl) assert.notEqual(databaseIdentity(testUrl), databaseIdentity(previousUrl), 'TEST_DATABASE_URL must not identify the application database');
  process.env.DATABASE_URL = testUrl;
  const fixture = new Pool({ connectionString: testUrl });
  const createdUsers = [];
  const claimedUpdates = [];
  // Random ids so reruns on the same branch never collide.
  const base = 1_000_000_000 + Math.floor(Math.random() * 1_000_000_000);
  let harness;
  try {
    harness = await loadFinancialModules({ store: 'src/lib/server/telegram/store.ts' });
    const { store } = harness.modules;
    const newUser = async () => {
      const id = crypto.randomUUID();
      createdUsers.push(id);
      await fixture.query('insert into users (id, email) values ($1, $2)', [id, `${id}@example.test`]);
      return id;
    };
    const claim = (id) => { claimedUpdates.push(id); return store.claimTelegramUpdate(id); };
    const count = async (table, userId) =>
      (await fixture.query(`select count(*)::int as n from "${table}" where user_id = $1`, [userId])).rows[0].n;

    await t.test('a link token links once and is rejected when reused', async () => {
      const userId = await newUser();
      const { token } = await store.createTelegramLinkToken(userId);
      assert.deepEqual(await store.consumeTelegramLinkToken(token, base + 1, base + 1), { status: 'linked', userId });
      assert.deepEqual(await store.consumeTelegramLinkToken(token, base + 1, base + 1), { status: 'invalid' });
      assert.equal(await store.findTelegramLinkUserId(base + 1), userId);
    });

    await t.test('an expired link token is rejected', async () => {
      const userId = await newUser();
      const { token } = await store.createTelegramLinkToken(userId, new Date(Date.now() - 11 * 60 * 1000));
      assert.deepEqual(await store.consumeTelegramLinkToken(token, base + 2, base + 2), { status: 'invalid' });
      assert.equal(await store.findTelegramLinkUserId(base + 2), null);
    });

    await t.test('a Telegram account linked to another user is refused', async () => {
      const otherUser = await newUser();
      const { token } = await store.createTelegramLinkToken(otherUser);
      assert.deepEqual(await store.consumeTelegramLinkToken(token, base + 1, base + 1), { status: 'in_use' });
    });

    await t.test('updates are claimed once, in any order', async () => {
      assert.equal(await claim(base + 102), true);
      assert.equal(await claim(base + 101), true, 'an older id arriving later is still answered');
      assert.equal(await claim(base + 102), false, 'a retry is dropped');
      assert.equal(await claim(base - 500_000_000), true, 'ids restarting lower after a quiet week are still answered');
    });

    await t.test('pending write actions are single-use, scoped to owner/chat and expire', async () => {
      const userId = await newUser();
      const otherUser = await newUser();
      const samplePayload = {
        toolName: 'add_entry',
        input: { year: 2026, month: 12, type: 'expense', label: 'Café', amount: 3.5 },
        preview: { toolName: 'add_entry', valid: true, summary: { year: 2026, month: 12, label: 'Café', amount: 3.5 } },
      };

      const { token } = await store.createTelegramPendingAction(userId, base + 10, samplePayload);
      assert.equal(await store.consumeTelegramPendingAction(token, otherUser, base + 10), null, 'wrong user rejected');
      assert.equal(await store.consumeTelegramPendingAction(token, userId, base + 99), null, 'wrong chat rejected');
      assert.deepEqual(await store.consumeTelegramPendingAction(token, userId, base + 10), samplePayload);
      assert.equal(await store.consumeTelegramPendingAction(token, userId, base + 10), null, 'reused token rejected');

      const expired = await store.createTelegramPendingAction(
        userId,
        base + 10,
        samplePayload,
        new Date(Date.now() - 16 * 60 * 1000)
      );
      assert.equal(await store.consumeTelegramPendingAction(expired.token, userId, base + 10), null, 'expired rejected');
    });

    await t.test('unlinking removes the link, pending tokens, pending actions and the conversation', async () => {
      const userId = await newUser();
      const { token } = await store.createTelegramLinkToken(userId);
      await store.consumeTelegramLinkToken(token, base + 3, base + 3);
      await store.saveTelegramConversation(userId, [{ role: 'user', text: 'hola' }]);
      assert.deepEqual(await store.loadTelegramConversation(userId), [{ role: 'user', text: 'hola' }]);
      await store.createTelegramLinkToken(userId);
      await store.createTelegramPendingAction(userId, base + 3, {
        toolName: 'add_entry',
        input: { year: 2026, month: 12, type: 'expense', label: 'Test', amount: 10 },
        preview: { toolName: 'add_entry', valid: true, summary: {} },
      });
      await store.deleteTelegramLink(userId);
      assert.equal(await store.findTelegramLinkUserId(base + 3), null);
      assert.equal(await count('telegram_link_tokens', userId), 0);
      assert.equal(await count('telegram_conversations', userId), 0);
      assert.equal(await count('telegram_pending_actions', userId), 0);
    });

    await t.test('a turn that finishes after unlinking does not store the conversation again', async () => {
      const userId = await newUser();
      const { token } = await store.createTelegramLinkToken(userId);
      await store.consumeTelegramLinkToken(token, base + 4, base + 4);
      await store.deleteTelegramLinkByTelegramUser(base + 4);
      await store.saveTelegramConversation(userId, [{ role: 'user', text: 'tarde' }]);
      assert.equal(await count('telegram_conversations', userId), 0);
    });

    await t.test('deleting the user cascades to every Telegram table', async () => {
      const userId = await newUser();
      const { token } = await store.createTelegramLinkToken(userId);
      await store.consumeTelegramLinkToken(token, base + 5, base + 5);
      await store.saveTelegramConversation(userId, [{ role: 'user', text: 'hola' }]);
      await store.createTelegramLinkToken(userId);
      await store.createTelegramPendingAction(userId, base + 5, {
        toolName: 'add_entry',
        input: { year: 2026, month: 12, type: 'expense', label: 'Cascade', amount: 5 },
        preview: { toolName: 'add_entry', valid: true, summary: {} },
      });
      await fixture.query('delete from users where id = $1', [userId]);
      for (const table of ['telegram_links', 'telegram_link_tokens', 'telegram_conversations', 'telegram_pending_actions']) {
        assert.equal(await count(table, userId), 0, table);
      }
    });
  } finally {
    if (createdUsers.length) await fixture.query('delete from users where id = any($1)', [createdUsers]);
    if (claimedUpdates.length) await fixture.query('delete from telegram_processed_updates where update_id = any($1)', [claimedUpdates]);
    await fixture.end();
    await harness?.cleanup();
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
});
