import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadFinancialModules } from './helpers/financial-modules.mjs';

const harness = await loadFinancialModules({
  route: 'src/app/api/months/[monthId]/reconciliation/route.ts',
  mutation: 'src/lib/server/mutations/reconciliation.ts',
});
after(harness.cleanup);
const { route, mutation } = harness.modules;

// Any database access fails the test: invalid requests must be rejected before it.
const untouchedDb = new Proxy({}, {
  get(_target, property) {
    throw new Error(`database accessed before validation finished (${String(property)})`);
  },
});

test('unauthenticated reconciliation requests are rejected without a transaction', async () => {
  harness.state.user = null;
  const response = await route.POST(
    new Request('http://gridly.test/api', { method: 'POST', body: JSON.stringify({ payslip: 100 }) }),
    { params: Promise.resolve({ monthId: '1' }) },
  );
  assert.equal(response.status, 401);
});

for (const [name, body, error] of [
  ['an empty draft', {}, 'Nothing to apply'],
  ['a negative salary', { payslip: -1 }, 'payslip must be a non-negative finite number'],
  ['a non-numeric interest', { interests: '7' }, 'interests must be a non-negative finite number'],
  ['an infinite extra pay', { additionalPayslip: Infinity }, 'additionalPayslip must be a non-negative finite number'],
  ['an adjustment without direction', { adjustment: { type: 'transfer', amount: 5, label: 'Ajuste' } }, "adjustment.type must be 'income' or 'expense'"],
  ['a zero adjustment', { adjustment: { type: 'income', amount: 0, label: 'Ajuste' } }, 'adjustment.amount must be a positive finite number'],
  ['a negative adjustment', { payslip: 100, adjustment: { type: 'expense', amount: -5, label: 'Ajuste' } }, 'adjustment.amount must be a positive finite number'],
  ['an unlabeled adjustment', { adjustment: { type: 'income', amount: 5, label: '  ' } }, 'adjustment.label is required'],
]) {
  test(`reconciliation rejects ${name} before writing`, async () => {
    const result = await mutation.applyMonthReconciliation('user-1', 1, body, untouchedDb);
    assert.deepEqual(result, { ok: false, status: 400, error });
  });
}

test('the adjustment is created through the shared entry mutation and completed in the same transaction', async () => {
  const source = await readFile('src/lib/server/mutations/reconciliation.ts', 'utf8');
  assert.match(source, /updateMonthFields\(userId, monthId, fields, db\)/);
  assert.match(source, /createAdditionalEntry\(userId, monthId, adjustmentInput, db\)/);
  assert.match(source, /set\(\{ isCompleted: true \}\)/);
  // A failure after the month write must abort the transaction instead of returning.
  assert.match(source, /if \(!month\) return created;\s+\/\/[^\n]*\n\s+throw new Error/);
});
