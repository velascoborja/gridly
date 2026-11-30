import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Pool } from '@neondatabase/serverless';
import { getTableColumns } from 'drizzle-orm';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { loadFinancialModules } from './helpers/financial-modules.mjs';

// Runs the real MCP server, shared mutations, transactions and year loader against a
// scoped connection stub. No application database is contacted.
const harness = await loadFinancialModules({
  schema: 'src/db/schema.ts',
  server: 'src/lib/server/mcp-server.ts',
});
after(harness.cleanup);
const { schema, server: mcp } = harness.modules;

const READ_TOOLS = ['get_evolution', 'get_month', 'get_year_summary', 'list_entries', 'list_tags', 'list_years'];
const WRITE_TOOLS = ['add_entry', 'create_tag', 'delete_entry', 'update_entry', 'update_month', 'update_recurring_expense'];

async function connect(t, scope) {
  const server = mcp.createGridlyMcpServer('user-1', scope);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'gridly-test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

function connection(t, { months = true, entry = null } = {}) {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused';
  t.after(() => {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  });
  const events = [];
  let stored = entry;
  const monthRow = { id: 1, yearId: 7, month: 1, homeExpense: '0', personalExpense: '0', investment: '300',
    payslip: '2000', additionalPayslip: '0', interests: '0', interestsManualOverride: false, personalRemaining: '0' };
  const yearRow = { id: 7, userId: 'user-1', year: 2026, startingBalance: '1000', estimatedSalary: '2000',
    hasExtraPayments: false, estimatedExtraPayment: '0', monthlyInvestment: '300', monthlyHomeExpense: '0',
    monthlyPersonalBudget: '0', interestRate: '0', carryOverVersion: 0 };
  const tagRow = { id: 5, userId: 'user-1', name: 'Comida', color: 'green' };
  const row = (table, values) => Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);
  const entryColumns = getTableColumns(schema.additionalEntries);
  const entryKey = (name) => Object.keys(entryColumns).find((key) => entryColumns[key].name === name);
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async (query, parameters = []) => {
      const sql = typeof query === 'string' ? query : query.text;
      events.push(sql);
      if (sql.includes('for update')) return { rows: [['user-1']] };
      if (sql.startsWith('insert into "additional_entries"')) {
        const [, columns, values] = sql.match(/\((.*?)\) values \((.*?)\) returning/);
        stored = { id: 42 };
        columns.split(', ').forEach((column, index) => {
          const parameter = values.split(', ')[index].match(/\$(\d+)/);
          if (parameter) stored[entryKey(column.replaceAll('"', ''))] = parameters[Number(parameter[1]) - 1];
        });
        stored.isCompleted ??= false;
        return { rows: [row(schema.additionalEntries, stored)] };
      }
      if (sql.startsWith('delete from "additional_entries"')) { stored = null; return { rows: [] }; }
      if (sql.includes('from "additional_entries"')) {
        return { rows: stored ? [row(schema.additionalEntries, stored)] : [] };
      }
      if (sql.startsWith('select "id", "name" from "tags"')) return { rows: [[tagRow.id, tagRow.name]] };
      if (sql.includes('from "tags"')) return { rows: [row(schema.tags, tagRow)] };
      if (sql.includes('from "months"')) return { rows: months ? [row(schema.months, monthRow)] : [] };
      if (sql.startsWith('select "year" from')) return { rows: [[2026]] };
      if (sql.startsWith('select "year", "carry_over_version"')) return { rows: [[2026, 0]] };
      if (sql.includes('from "years"')) return { rows: [row(schema.years, yearRow)] };
      return { rows: [] };
    },
    release() {},
  }));
  t.mock.method(Pool.prototype, 'end', async () => {});
  return { events, current: () => stored };
}

const payload = (result) => JSON.parse(result.content[0].text);

test('read-only tokens see only the read tools and read-only instructions', async (t) => {
  const client = await connect(t, 'read');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), READ_TOOLS);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint === true));
  assert.match(client.getInstructions(), /Every tool is read-only/);

  const call = await client.callTool({ name: 'add_entry', arguments: { year: 2026, month: 1, type: 'expense', label: 'x', amount: 1 } });
  assert.equal(call.isError, true);
});

test('write tokens also get the write tools with honest annotations', async (t) => {
  const client = await connect(t, 'write');
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [...READ_TOOLS, ...WRITE_TOOLS].sort());
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));
  for (const name of WRITE_TOOLS) assert.equal(byName[name].readOnlyHint, false, name);
  assert.equal(byName.delete_entry.destructiveHint, true);
  assert.equal(byName.update_entry.destructiveHint, true);
  assert.equal(byName.add_entry.destructiveHint, false);
  assert.doesNotMatch(client.getInstructions(), /Every tool is read-only/);
  assert.match(client.getInstructions(), /change the user's real financial records/);
});

test('add_entry writes through the shared mutation and returns the entry and balances', async (t) => {
  const fixture = connection(t);
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'add_entry', arguments: {
    year: 2026, month: 1, type: 'expense', label: 'Supermercado', amount: 120.456, tag: 'comida',
  } });
  assert.equal(result.isError, undefined, result.content[0].text);
  const body = payload(result);
  assert.equal(body.entry.id, 42);
  assert.equal(body.entry.label, 'Supermercado');
  assert.equal(body.entry.amount, 120.46);
  assert.equal(body.entry.tag, 'Comida');
  assert.equal(body.months[0].month, 1);
  assert.equal(body.months[0].endingBalance, 2579.54);
  assert.equal(fixture.current().tagId, 5);
  assert.equal(fixture.events.filter((sql) => sql.startsWith('insert into "additional_entries"')).length, 1);
  assert.ok(fixture.events.some((sql) => sql.includes('for update')), 'writes take the user lock');
});

test('add_entry reports a missing month as a tool error without writing', async (t) => {
  const { events } = connection(t, { months: false });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'add_entry', arguments: {
    year: 2030, month: 2, type: 'income', label: 'Bonus', amount: 10,
  } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /No Gridly month 2030-02/);
  assert.equal(events.some((sql) => sql.startsWith('insert ')), false);
});

test('add_entry rejects a tag together with a group before touching the database', async (t) => {
  const { events } = connection(t);
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'add_entry', arguments: {
    year: 2026, month: 1, type: 'expense', label: 'x', amount: 1, tag: 'Comida', group: 'Viaje',
  } });
  assert.equal(result.isError, true);
  assert.deepEqual(events, []);
});

test('add_entry rejects an unknown tag without writing', async (t) => {
  const { events } = connection(t);
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'add_entry', arguments: {
    year: 2026, month: 1, type: 'expense', label: 'x', amount: 1, tag: 'Viajes',
  } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /No tag named "Viajes"/);
  assert.equal(events.some((sql) => sql.startsWith('insert ')), false);
});

test('completed entries stay locked for update_entry and delete_entry', async (t) => {
  const { events } = connection(t, { entry: { id: 9, monthId: 1, groupId: null, type: 'expense', label: 'Luz',
    amount: '50.00', isRecurring: false, isInvestment: false, isCompleted: true, tagId: null } });
  const client = await connect(t, 'write');
  const update = await client.callTool({ name: 'update_entry', arguments: { entryId: 9, amount: 60 } });
  assert.equal(update.isError, true);
  assert.match(update.content[0].text, /marked as completed/);
  const removal = await client.callTool({ name: 'delete_entry', arguments: { entryId: 9 } });
  assert.equal(removal.isError, true);
  assert.equal(events.some((sql) => sql.startsWith('update "additional_entries"') || sql.startsWith('delete ')), false);
});

test('delete_entry removes an open entry and returns what was deleted', async (t) => {
  const fixture = connection(t, { entry: { id: 9, monthId: 1, groupId: null, type: 'expense', label: 'Luz',
    amount: '50.00', isRecurring: false, isInvestment: false, isCompleted: false, tagId: null } });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'delete_entry', arguments: { entryId: 9 } });
  assert.equal(result.isError, undefined, result.content[0].text);
  const body = payload(result);
  assert.deepEqual(body.deleted, { id: 9, year: 2026, month: 1, type: 'expense', label: 'Luz', amount: 50 });
  assert.equal(body.months[0].endingBalance, 2700);
  assert.equal(fixture.current(), null);
});

test('update tools refuse empty changes and amounts outside the schema', async (t) => {
  connection(t, { entry: { id: 9, monthId: 1, groupId: null, type: 'expense', label: 'Luz',
    amount: '50.00', isRecurring: false, isInvestment: false, isCompleted: false, tagId: null } });
  const client = await connect(t, 'write');
  const empty = await client.callTool({ name: 'update_entry', arguments: { entryId: 9 } });
  assert.equal(empty.isError, true);
  assert.match(empty.content[0].text, /Nothing to update/);
  const negative = await client.callTool({ name: 'update_entry', arguments: { entryId: 9, amount: -5 } });
  assert.equal(negative.isError, true);
  const month = await client.callTool({ name: 'update_month', arguments: { year: 2026, month: 1 } });
  assert.equal(month.isError, true);
  assert.match(month.content[0].text, /Nothing to update/);
});
