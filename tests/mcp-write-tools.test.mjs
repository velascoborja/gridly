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
const WRITE_TOOLS = ['add_entry', 'create_historical_year', 'create_tag', 'delete_entry', 'delete_historical_year',
  'update_entry', 'update_expense_group', 'update_historical_year', 'update_month', 'update_recurring_expense',
  'update_recurring_templates', 'update_year_config'];

async function connect(t, scope) {
  const server = mcp.createGridlyMcpServer('user-1', scope);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'gridly-test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  t.after(async () => { await client.close(); await server.close(); });
  return client;
}

function connection(t, { months = true, entry = null, group = null, personalRemaining = '0', templates = [], historical = [] } = {}) {
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused';
  t.after(() => {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  });
  const events = [];
  let stored = entry ? { ...entry } : null;
  let storedGroup = group ? { ...group } : null;
  let storedHistorical = historical.map((item) => ({ ...item }));
  let nextHistoricalId = 100;
  const monthRows = [
    { id: 1, yearId: 7, month: 1, homeExpense: '0', personalExpense: '0', investment: '300',
      payslip: '2000', additionalPayslip: '0', interests: '0', interestsManualOverride: false, personalRemaining: '0' },
    { id: 2, yearId: 7, month: 2, homeExpense: '0', personalExpense: '0', investment: '300',
      payslip: '2000', additionalPayslip: '0', interests: '0', interestsManualOverride: false, personalRemaining: '0' },
  ];
  const yearRow = { id: 7, userId: 'user-1', year: 2026, startingBalance: '1000', estimatedSalary: '2000',
    hasExtraPayments: false, estimatedExtraPayment: '0', monthlyInvestment: '300', monthlyHomeExpense: '0',
    monthlyPersonalBudget: '0', interestRate: '0', carryOverVersion: 0 };
  const tagRow = { id: 5, userId: 'user-1', name: 'Comida', color: 'green' };
  const row = (table, values) => Object.keys(getTableColumns(table)).map((key) => values[key] ?? null);
  const entryColumns = getTableColumns(schema.additionalEntries);
  const entryKey = (name) => Object.keys(entryColumns).find((key) => entryColumns[key].name === name);
  const groupColumns = getTableColumns(schema.additionalEntryGroups);
  const groupKey = (name) => Object.keys(groupColumns).find((key) => groupColumns[key].name === name);
  const historicalColumns = getTableColumns(schema.historicalYears);
  const historicalKey = (name) => Object.keys(historicalColumns).find((key) => historicalColumns[key].name === name);
  const applySetClause = (target, keyFor, sql, parameters) => {
    const match = sql.match(/set (.*?) where/);
    if (!match) return;
    for (const assignment of match[1].split(', ')) {
      const colMatch = assignment.match(/"([^"]+)" = \$(\d+)/);
      if (colMatch) target[keyFor(colMatch[1])] = parameters[Number(colMatch[2]) - 1];
      else {
        const nullMatch = assignment.match(/"([^"]+)" = null/i);
        if (nullMatch) target[keyFor(nullMatch[1])] = null;
      }
    }
  };
  t.mock.method(Pool.prototype, 'connect', async () => ({
    query: async (query, parameters = []) => {
      const sql = typeof query === 'string' ? query : query.text;
      events.push(sql);
      if (sql.includes('for update')) return { rows: [['user-1']] };
      if (sql.startsWith('select "month", "personal_remaining"')) return { rows: [[1, personalRemaining]] };
      if (sql.startsWith('select "id", "label", "amount" from "year_recurring_expenses"')) {
        return { rows: templates.map((template) => [template.id, template.label, template.amount]) };
      }
      if (sql.startsWith('insert into "year_recurring_expenses"')) {
        return { rows: [row(schema.yearRecurringExpenses, { id: 99, yearId: 7, label: 'Gimnasio', amount: '40.00',
          sortOrder: templates.length, tagId: null })] };
      }
      if (sql.startsWith('update "year_recurring_expenses"') || sql.startsWith('select "id", "year_id"')
        && sql.includes('from "year_recurring_expenses"')) {
        return { rows: templates.map((template) => row(schema.yearRecurringExpenses, template)) };
      }
      if (sql.startsWith('update "additional_entry_groups"')) {
        if (storedGroup) applySetClause(storedGroup, groupKey, sql, parameters);
        return { rows: storedGroup ? [row(schema.additionalEntryGroups, storedGroup)] : [] };
      }
      if (sql.includes('from "additional_entry_groups"')) {
        return { rows: storedGroup ? [row(schema.additionalEntryGroups, storedGroup)] : [] };
      }
      if (sql.startsWith('update "additional_entries"')) {
        if (stored) applySetClause(stored, entryKey, sql, parameters);
        return { rows: stored ? [row(schema.additionalEntries, stored)] : [] };
      }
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
      if (sql.includes('from "months"')) {
        if (!months) return { rows: [] };
        if (sql.includes('"months"."month" =')) {
          const targetNum = parameters.find((p, i) => i === 2 && typeof p === 'number') ?? 1;
          const match = monthRows.find((m) => m.month === targetNum);
          return { rows: match ? [row(schema.months, match)] : [] };
        }
        if (sql.includes('"months"."id" =')) {
          const targetId = parameters.find((p) => typeof p === 'number');
          const match = monthRows.find((m) => m.id === targetId);
          return { rows: match ? [row(schema.months, match)] : [] };
        }
        return { rows: [row(schema.months, monthRows[0]), ...(storedGroup?.monthId === 2 ? [row(schema.months, monthRows[1])] : [])] };
      }
      if (sql.startsWith('insert into "historical_years"')) {
        const [, columns, values] = sql.match(/\((.*?)\) values \((.*?)\) returning/);
        const created = {
          id: nextHistoricalId++,
          userId: 'user-1',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        };
        columns.split(', ').forEach((column, index) => {
          const valToken = values.split(', ')[index].trim();
          const parameter = valToken.match(/\$(\d+)/);
          const key = historicalKey(column.replaceAll('"', ''));
          if (parameter) created[key] = parameters[Number(parameter[1]) - 1];
          else if (/^null$/i.test(valToken)) created[key] = null;
        });
        storedHistorical.push(created);
        return { rows: [row(schema.historicalYears, created)] };
      }
      if (sql.startsWith('update "historical_years"')) {
        const idParam = sql.match(/"historical_years"\."id" = \$(\d+)/);
        const id = idParam ? parameters[Number(idParam[1]) - 1] : parameters.at(-1);
        const target = storedHistorical.find((item) => item.id === id);
        if (target) applySetClause(target, historicalKey, sql, parameters);
        return { rows: target ? [row(schema.historicalYears, target)] : [] };
      }
      if (sql.startsWith('delete from "historical_years"')) {
        const idParam = sql.match(/"historical_years"\."id" = \$(\d+)/);
        const id = idParam ? parameters[Number(idParam[1]) - 1] : parameters.at(-1);
        const index = storedHistorical.findIndex((item) => item.id === id);
        if (index < 0) return { rows: [] };
        const [removed] = storedHistorical.splice(index, 1);
        return { rows: [row(schema.historicalYears, removed)] };
      }
      if (sql.includes('from "historical_years"')) {
        const idParam = sql.match(/"historical_years"\."id" = \$(\d+)/);
        if (idParam) {
          const id = parameters[Number(idParam[1]) - 1];
          const match = storedHistorical.find((item) => item.id === id);
          return { rows: match ? [row(schema.historicalYears, match)] : [] };
        }
        const yearParam = sql.match(/"historical_years"\."year" = \$(\d+)/);
        if (yearParam) {
          const targetYear = parameters[Number(yearParam[1]) - 1];
          const match = storedHistorical.find((item) => item.year === targetYear);
          return { rows: match ? [row(schema.historicalYears, match)] : [] };
        }
        return {
          rows: [...storedHistorical]
            .sort((a, b) => a.year - b.year)
            .map((item) => row(schema.historicalYears, item)),
        };
      }
      if (sql.startsWith('select "year" from')) return { rows: [[2026]] };
      if (sql.startsWith('select "year", "carry_over_version"')) return { rows: [[2026, 0]] };
      if (sql.includes('from "years"')) return { rows: [row(schema.years, yearRow)] };
      return { rows: [] };
    },
    release() {},
  }));
  t.mock.method(Pool.prototype, 'end', async () => {});
  return { events, current: () => stored, currentGroup: () => storedGroup, currentHistorical: () => storedHistorical };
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
  assert.equal(byName.update_expense_group.destructiveHint, true);
  assert.equal(byName.update_expense_group.idempotentHint, true);
  assert.equal(byName.add_entry.destructiveHint, false);
  assert.equal(byName.update_year_config.destructiveHint, true);
  assert.equal(byName.update_year_config.idempotentHint, true);
  assert.equal(byName.update_recurring_templates.destructiveHint, true);
  assert.equal(byName.update_recurring_templates.idempotentHint, false);
  assert.equal(byName.create_historical_year.destructiveHint, false);
  assert.equal(byName.update_historical_year.destructiveHint, true);
  assert.equal(byName.update_historical_year.idempotentHint, true);
  assert.equal(byName.delete_historical_year.destructiveHint, true);
  assert.equal(byName.delete_historical_year.idempotentHint, false);
  assert.doesNotMatch(client.getInstructions(), /Every tool is read-only/);
  assert.match(client.getInstructions(), /change the user's real financial records/);
});

test('tool input schemas are self-contained, without $ref or $defs (the Gemini app rejects them)', async (t) => {
  const client = await connect(t, 'write');
  const { tools } = await client.listTools();
  const schemas = JSON.stringify(tools.map((tool) => tool.inputSchema));
  assert.doesNotMatch(schemas, /"\$ref"|"\$defs"|"definitions"/);
  for (const tool of tools) assert.match(tool.name, /^[a-z][a-z0-9_]*$/, tool.name);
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

test('update_year_config rewrites the year and its months from applyFromMonth in one transaction', async (t) => {
  const { events } = connection(t);
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'update_year_config', arguments: {
    year: 2026, applyFromMonth: 3, monthlyPersonalBudget: 400.456,
  } });
  assert.equal(result.isError, undefined, result.content[0].text);
  const body = payload(result);
  assert.equal(body.applyFromMonth, 3);
  assert.equal(body.config.monthlyPersonalBudget, 0, 'config is reloaded from the year row');
  assert.equal(typeof body.yearFinalBalance, 'number');
  const yearUpdate = events.findIndex((sql) => sql.startsWith('update "years"'));
  const monthsUpdate = events.findIndex((sql) => sql.startsWith('update "months"') && sql.includes('"month" >='));
  assert.ok(yearUpdate >= 0 && monthsUpdate > yearUpdate, 'the year and then its months are updated');
  assert.ok(events.findIndex((sql) => sql.includes('for update')) < yearUpdate, 'writes take the user lock');
});

test('update_year_config refuses empty changes and budget conflicts without writing', async (t) => {
  const { events } = connection(t, { personalRemaining: '50' });
  const client = await connect(t, 'write');
  const empty = await client.callTool({ name: 'update_year_config', arguments: { year: 2026, applyFromMonth: 1 } });
  assert.equal(empty.isError, true);
  assert.match(empty.content[0].text, /Nothing to update/);

  const conflict = await client.callTool({ name: 'update_year_config', arguments: {
    year: 2026, applyFromMonth: 1, monthlyPersonalBudget: 10,
  } });
  assert.equal(conflict.isError, true);
  assert.match(conflict.content[0].text, /personal budget[\s\S]*Affected months: 1\./);
  assert.equal(events.some((sql) => sql.startsWith('update ')), false);

  const missingMonth = await client.callTool({ name: 'update_year_config', arguments: { year: 2026, monthlyInvestment: 1 } });
  assert.equal(missingMonth.isError, true, 'applyFromMonth is required');
});

test('update_recurring_templates rejects unknown template ids without writing', async (t) => {
  const { events } = connection(t, { templates: [
    { id: 3, yearId: 7, label: 'Netflix', amount: '12.99', sortOrder: 0, tagId: null },
  ] });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'update_recurring_templates', arguments: {
    year: 2026, applyFromMonth: 1, remove: [4],
  } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /No recurring template with id 4/);
  assert.equal(events.some((sql) => /^(update|insert|delete) /.test(sql)), false);

  const empty = await client.callTool({ name: 'update_recurring_templates', arguments: { year: 2026, applyFromMonth: 1 } });
  assert.equal(empty.isError, true);
  assert.match(empty.content[0].text, /Nothing to update/);
});

test('update_recurring_templates keeps unmentioned templates and recreates the monthly copies', async (t) => {
  const { events } = connection(t, { templates: [
    { id: 3, yearId: 7, label: 'Netflix', amount: '12.99', sortOrder: 0, tagId: null },
  ] });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'update_recurring_templates', arguments: {
    year: 2026, applyFromMonth: 2, add: [{ label: 'Gimnasio', amount: 40 }],
  } });
  assert.equal(result.isError, undefined, result.content[0].text);
  assert.equal(payload(result).applyFromMonth, 2);
  assert.ok(events.some((sql) => sql.startsWith('update "year_recurring_expenses"')), 'the existing template is kept');
  assert.ok(events.some((sql) => sql.startsWith('insert into "year_recurring_expenses"')));
  assert.equal(events.some((sql) => sql.startsWith('delete from "year_recurring_expenses"')), false);
});

test('update_expense_group updates group tag and propagates to child entries in one transaction', async (t) => {
  const fixture = connection(t, {
    group: { id: 30, monthId: 1, label: 'Viaje Roma', isCompleted: false, tagId: null },
    entry: { id: 31, monthId: 1, groupId: 30, type: 'expense', label: 'Vuelos',
      amount: '150.00', isRecurring: false, isInvestment: false, isCompleted: false, tagId: null },
  });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'update_expense_group', arguments: {
    groupId: 30, tag: 'comida', label: 'Viaje a Roma',
  } });
  assert.equal(result.isError, undefined, result.content[0].text);
  const body = payload(result);
  assert.equal(body.group.id, 30);
  assert.equal(body.group.label, 'Viaje a Roma');
  assert.equal(body.group.tag, 'Comida');
  assert.equal(body.tagAppliedToAllEntries, true);
  assert.equal(fixture.currentGroup().tagId, 5);
  assert.equal(fixture.current().tagId, 5);
  assert.ok(fixture.events.some((sql) => sql.startsWith('update "additional_entry_groups"')));
  assert.ok(fixture.events.some((sql) => sql.startsWith('update "additional_entries"')));
  assert.ok(fixture.events.some((sql) => sql.includes('for update')));
});

test('update_expense_group enforces completion locks and rejects empty updates without writing', async (t) => {
  const { events } = connection(t, {
    group: { id: 30, monthId: 1, label: 'Viaje Roma', isCompleted: true, tagId: null },
  });
  const client = await connect(t, 'write');
  const locked = await client.callTool({ name: 'update_expense_group', arguments: {
    groupId: 30, tag: 'comida',
  } });
  assert.equal(locked.isError, true);
  assert.match(locked.content[0].text, /marked as completed/);

  const empty = await client.callTool({ name: 'update_expense_group', arguments: { groupId: 30 } });
  assert.equal(empty.isError, true);
  assert.match(empty.content[0].text, /Nothing to update/);
  assert.equal(events.some((sql) => sql.startsWith('update "additional_entry_groups"')), false);
});

test('update_entry rejects direct tag changes on a grouped entry without writing', async (t) => {
  const { events } = connection(t, {
    group: { id: 30, monthId: 1, label: 'Viaje Roma', isCompleted: false, tagId: null },
    entry: { id: 31, monthId: 1, groupId: 30, type: 'expense', label: 'Vuelos',
      amount: '150.00', isRecurring: false, isInvestment: false, isCompleted: false, tagId: null },
  });
  const client = await connect(t, 'write');
  const result = await client.callTool({ name: 'update_entry', arguments: {
    entryId: 31, tag: 'comida',
  } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /update_expense_group/);
  assert.equal(events.some((sql) => sql.startsWith('update "additional_entries"')), false);
});

test('create_historical_year inserts a historical import and rejects ineligible years without writing', async (t) => {
  const fixture = connection(t);
  const client = await connect(t, 'write');

  const invalid = await client.callTool({
    name: 'create_historical_year',
    arguments: { year: 2026, startingBalance: 1000, finalBalance: 2000, investedAmount: 500 },
  });
  assert.equal(invalid.isError, true);
  assert.match(invalid.content[0].text, /already tracked as a full Gridly year/);
  assert.equal(fixture.events.some((sql) => sql.startsWith('insert into "historical_years"')), false);

  const created = await client.callTool({
    name: 'create_historical_year',
    arguments: {
      year: 2024,
      startingBalance: 5000,
      finalBalance: 8250.556,
      investedAmount: 1200,
      interestsEarned: 45.2,
      savingsRate: 0.25,
    },
  });
  assert.equal(created.isError, undefined, created.content[0].text);
  const body = payload(created);
  assert.deepEqual(body.historicalYear, {
    year: 2024,
    startingBalance: 5000,
    finalBalance: 8250.56,
    savedAmount: 3250.56,
    investedAmount: 1200,
    interestsEarned: 45.2,
    savingsRate: 0.25,
  });
  assert.equal(fixture.currentHistorical().length, 1);
  assert.ok(fixture.events.some((sql) => sql.includes('for update')));
});

test('update_historical_year merges partial changes and rejects empty or missing updates without writing', async (t) => {
  const fixture = connection(t, {
    historical: [{
      id: 12,
      userId: 'user-1',
      year: 2024,
      startingBalance: '5000.00',
      finalBalance: '8000.00',
      investedAmount: '1000.00',
      interestsEarned: '50.00',
      savingsRate: '0.2000',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    }],
  });
  const client = await connect(t, 'write');

  const empty = await client.callTool({ name: 'update_historical_year', arguments: { year: 2024 } });
  assert.equal(empty.isError, true);
  assert.match(empty.content[0].text, /Nothing to update/);

  const missing = await client.callTool({
    name: 'update_historical_year',
    arguments: { year: 2020, finalBalance: 9000 },
  });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /No historical year 2020/);
  assert.equal(fixture.events.some((sql) => sql.startsWith('update "historical_years"')), false);

  const updated = await client.callTool({
    name: 'update_historical_year',
    arguments: { year: 2024, newYear: 2023, finalBalance: 9500, savingsRate: null },
  });
  assert.equal(updated.isError, undefined, updated.content[0].text);
  assert.deepEqual(payload(updated).historicalYear, {
    year: 2023,
    startingBalance: 5000,
    finalBalance: 9500,
    savedAmount: 4500,
    investedAmount: 1000,
    interestsEarned: 50,
    savingsRate: null,
  });
});

test('delete_historical_year removes an existing historical import and returns what was deleted', async (t) => {
  const fixture = connection(t, {
    historical: [{
      id: 12,
      userId: 'user-1',
      year: 2024,
      startingBalance: '5000.00',
      finalBalance: '8000.00',
      investedAmount: '1000.00',
      interestsEarned: '50.00',
      savingsRate: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    }],
  });
  const client = await connect(t, 'write');

  const missing = await client.callTool({ name: 'delete_historical_year', arguments: { year: 2022 } });
  assert.equal(missing.isError, true);
  assert.match(missing.content[0].text, /No historical year 2022/);

  const removed = await client.callTool({ name: 'delete_historical_year', arguments: { year: 2024 } });
  assert.equal(removed.isError, undefined, removed.content[0].text);
  assert.deepEqual(payload(removed).deleted, {
    year: 2024,
    startingBalance: 5000,
    finalBalance: 8000,
    savedAmount: 3000,
    investedAmount: 1000,
    interestsEarned: 50,
    savingsRate: null,
  });
  assert.equal(fixture.currentHistorical().length, 0);
});
