import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { loadFinancialModules, financialModulePaths } from './helpers/financial-modules.mjs';

const helperNames = new Set(['getOwnedYear', 'getOwnedMonth', 'getOwnedEntry', 'getOwnedGroup',
  'getOwnedGroupById', 'getOwnedRecurringExpense', 'getYearNumberForYearId', 'getYearData', 'getYearDataSnapshot',
  'getYearsForUser', 'propagateYearCarryOver', 'applyYearConfigToStoredMonths']);

const mutationModulePaths = [
  'src/lib/server/mutations/entries.ts',
  'src/lib/server/mutations/entry-groups.ts',
  'src/lib/server/mutations/months.ts',
  'src/lib/server/mutations/reconciliation.ts',
  'src/lib/server/mutations/recurring.ts',
  'src/lib/server/mutations/years.ts',
];

function collectCalls(node) {
  const calls = [];
  (function collect(current) {
    if (ts.isCallExpression(current)) calls.push(current);
    ts.forEachChild(current, collect);
  })(node);
  return calls;
}

function assertHelpersUseClient(path, calls, ast, within) {
  for (const call of calls.filter((node) => helperNames.has(node.expression.getText(ast)))) {
    if (within) assert.ok(call.pos >= within.pos && call.end <= within.end, `${path}: helper escaped transaction`);
    assert.equal(call.arguments.at(-1)?.getText(ast), 'db', `${path}: helper must receive the same client`);
  }
}

async function parse(path) {
  const source = await readFile(path, 'utf8');
  return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
}

const mutationNames = new Set();
for (const path of mutationModulePaths) {
  const ast = await parse(path);
  for (const fn of ast.statements.filter(ts.isFunctionDeclaration)) {
    // Pure validators exported next to the mutations don't touch the database.
    if (fn.name && fn.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
      && fn.parameters.at(-1)?.name.getText(ast) === 'db') {
      mutationNames.add(fn.name.text);
    }
  }
}

test('every financial handler confines its dependent helpers to the transaction client', async () => {
  let operations = 0;
  const handlerPaths = Object.values(financialModulePaths).filter((path) => path.includes('/api/') || path.includes('/actions/'));
  for (const path of handlerPaths) {
    const ast = await parse(path);
    for (const fn of ast.statements.filter(ts.isFunctionDeclaration)) {
      if (!fn.body || !fn.getText(ast).includes('propagateYearCarryOver')) continue;
      const calls = collectCalls(fn.body);
      const transaction = calls.find((node) => node.expression.getText(ast) === 'withFinancialTransaction');
      assert.ok(transaction, `${path}: ${fn.name.text} must use a transaction`);
      const callback = transaction.arguments[1];
      assert.equal(callback.parameters[0].name.getText(ast), 'db');
      assertHelpersUseClient(path, calls, ast, callback);
      operations++;
    }
  }
  // Shared mutations (used by HTTP routes and MCP tools) run on the caller's transaction.
  for (const path of mutationModulePaths) {
    const ast = await parse(path);
    for (const fn of ast.statements.filter(ts.isFunctionDeclaration)) {
      if (!fn.body || !fn.getText(ast).includes('propagateYearCarryOver')) continue;
      const client = fn.parameters.at(-1);
      assert.equal(client?.name.getText(ast), 'db', `${path}: ${fn.name.text} must take the transaction client last`);
      assert.equal(client.type?.getText(ast), 'FinancialTransaction', `${path}: ${fn.name.text} requires a transaction`);
      assertHelpersUseClient(path, collectCalls(fn.body), ast);
      operations++;
    }
  }
  assert.equal(operations, 14);
});

test('callers run shared financial mutations inside a transaction on its client', async () => {
  const callerPaths = [...Object.values(financialModulePaths), 'src/lib/server/mcp-write-tools.ts']
    .filter((path) => path.includes('/api/') || path.endsWith('mcp-write-tools.ts'));
  let delegated = 0;
  for (const path of callerPaths) {
    const ast = await parse(path);
    const calls = collectCalls(ast);
    const transactions = calls.filter((node) => node.expression.getText(ast) === 'withFinancialTransaction');
    for (const call of calls.filter((node) => mutationNames.has(node.expression.getText(ast)))) {
      const transaction = transactions.find((node) => call.pos >= node.arguments[1].pos && call.end <= node.arguments[1].end);
      assert.ok(transaction, `${path}: ${call.expression.getText(ast)} must run inside withFinancialTransaction`);
      assert.equal(transaction.arguments[1].parameters[0].name.getText(ast), 'db');
      assert.equal(call.arguments.at(-1)?.getText(ast), 'db', `${path}: mutation must receive the transaction client`);
      delegated++;
    }
  }
  assert.ok(delegated >= 10 + 8, `expected route and MCP delegations, found ${delegated}`);
});

test('integration harness loads the real route graph and generates its current schema', async () => {
  const harness = await loadFinancialModules(financialModulePaths);
  try {
    const { modules, state } = harness;
    // No database connection is opened when authentication fails.
    const response = await modules.years.POST(new Request('http://gridly.test', { method: 'POST' }));
    assert.equal(response.status, 401);
    assert.deepEqual(state.invalidations, []);
    const migration = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(modules.schema));
    assert.ok(migration.some((sql) => sql.includes('CREATE TABLE "months"')));
    assert.ok(migration.some((sql) => sql.includes('ON DELETE cascade')));
  } finally { await harness.cleanup(); }
});
