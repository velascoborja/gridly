import test, { after } from "node:test";
import assert from "node:assert/strict";
import { loadFinancialModules } from "./helpers/financial-modules.mjs";

const harness = await loadFinancialModules({
  bridge: "src/lib/server/ai-mcp-bridge.ts",
  preview: "src/lib/server/ai-write-preview.ts",
  calculations: "src/lib/calculations.ts",
});
after(harness.cleanup);

const { bridge: bridgeMod, preview: previewMod, calculations } = harness.modules;

const EXPECTED_READ_TOOLS = [
  "get_evolution",
  "get_month",
  "get_year_summary",
  "list_entries",
  "list_tags",
  "list_years",
];

const EXPECTED_WRITE_TOOLS = [
  "add_entry",
  "create_historical_year",
  "create_tag",
  "delete_entry",
  "delete_historical_year",
  "update_entry",
  "update_expense_group",
  "update_historical_year",
  "update_month",
  "update_recurring_expense",
  "update_recurring_templates",
  "update_year_config",
];

test("in-memory MCP bridge exposes read tools autonomously and gates every write tool with needsApproval", async (t) => {
  const bridge = await bridgeMod.createGridlyChatMcpBridge("user-1");
  t.after(async () => {
    await bridge.close();
    // Second close is a safe no-op
    await bridge.close();
  });

  assert.deepEqual(bridge.readOnlyToolNames, EXPECTED_READ_TOOLS);
  assert.deepEqual(bridge.writeToolNames, EXPECTED_WRITE_TOOLS);

  for (const name of EXPECTED_READ_TOOLS) {
    assert.ok(bridge.tools[name], `missing read tool ${name}`);
    assert.notEqual(bridge.tools[name].needsApproval, true, `read tool ${name} must not require approval`);
  }

  for (const name of EXPECTED_WRITE_TOOLS) {
    assert.ok(bridge.tools[name], `missing write tool ${name}`);
    assert.equal(bridge.tools[name].needsApproval, true, `write tool ${name} must require approval`);
  }

  assert.ok(bridge.tools.show_metrics, "missing show_metrics display tool");
  assert.notEqual(bridge.tools.show_metrics.needsApproval, true);

  const metricsResult = await bridge.tools.show_metrics.execute(
    {
      items: [
        { label: "Ene-nov 2026", value: "1.284,50 €" },
        { label: "Diferencia", value: "+182,50 €", tone: "negative" },
      ],
    },
    { toolCallId: "tc-1", messages: [] }
  );
  assert.equal(metricsResult.items.length, 2);
});

function buildSampleYearData() {
  const config = {
    id: 1,
    year: 2026,
    startingBalance: 1000,
    estimatedSalary: 2500,
    hasExtraPayments: false,
    estimatedExtraPayment: 0,
    monthlyInvestment: 300,
    monthlyHomeExpense: 800,
    monthlyPersonalBudget: 482.4,
    interestRate: 0,
  };

  const rawMonths = Array.from({ length: 12 }, (_, idx) => ({
    id: idx + 1,
    yearId: 1,
    month: idx + 1,
    homeExpense: 800,
    personalExpense: 482.4,
    investment: 300,
    payslip: 2500,
    additionalPayslip: 0,
    interests: 0,
    interestsManualOverride: false,
    personalRemaining: 0,
    recurringExpenses: [],
    additionalExpenses:
      idx + 1 === 11
        ? [
            {
              id: 50,
              monthId: 11,
              groupId: null,
              type: "expense",
              label: "Seguro",
              amount: 100,
              isRecurring: false,
              isInvestment: false,
              isCompleted: true,
              tag: null,
            },
            {
              id: 51,
              monthId: 11,
              groupId: null,
              type: "expense",
              label: "Café",
              amount: 10,
              isRecurring: false,
              isInvestment: false,
              isCompleted: false,
              tag: null,
            },
          ]
        : [],
    additionalExpenseGroups:
      idx + 1 === 11
        ? [
            {
              id: 60,
              monthId: 11,
              label: "Viaje Roma",
              isCompleted: false,
              tagId: null,
              tag: null,
              entries: [
                {
                  id: 61,
                  monthId: 11,
                  groupId: 60,
                  type: "expense",
                  label: "Vuelos",
                  amount: 150,
                  isRecurring: false,
                  isInvestment: false,
                  isCompleted: false,
                  tagId: null,
                  tag: null,
                },
              ],
            },
          ]
        : [],
    additionalIncomes: [],
  }));

  return {
    config,
    recurringExpenses: [],
    months: calculations.computeMonthChain(rawMonths, config.startingBalance, config.interestRate),
  };
}

test("simulateAddEntry computes exact month savings before and after without mutating yearData", () => {
  const yearData = buildSampleYearData();
  const result = previewMod.simulateAddEntry(yearData, {
    month: 10,
    type: "expense",
    label: "Cena",
    amount: 46,
    resolvedTag: { id: 1, name: "Restaurantes", color: "rose" },
  });

  assert.equal(result.valid, true);
  assert.equal(result.summary.label, "Cena");
  assert.deepEqual(result.summary.tag, { name: "Restaurantes", color: "rose" });
  assert.equal(result.impact?.scope, "month");
  assert.equal(result.impact?.month, 10);
  assert.equal(result.impact?.savingsBefore, 917.6);
  assert.equal(result.impact?.savingsAfter, 871.6);
  // Original yearData untouched
  assert.equal(yearData.months[9].additionalExpenses.length, 0);
});

test("simulateDeleteEntry rejects completed entries and previews unlocked deletions", () => {
  const yearData = buildSampleYearData();

  const locked = previewMod.simulateDeleteEntry(yearData, 50, 11);
  assert.equal(locked.valid, false);
  assert.match(locked.validationError ?? "", /completed/i);

  const unlocked = previewMod.simulateDeleteEntry(yearData, 51, 11);
  assert.equal(unlocked.valid, true);
  assert.equal(unlocked.summary.label, "Café");
  assert.equal(unlocked.impact?.savingsAfter, calculations.round2((unlocked.impact?.savingsBefore ?? 0) + 10));
});

test("simulateUpdateYearConfig previews multi-month balance impact and enforces earliest-year rule", () => {
  const yearData = buildSampleYearData();

  const blockedStart = previewMod.simulateUpdateYearConfig(yearData, [2025, 2026], {
    applyFromMonth: 1,
    startingBalance: 5000,
  });
  assert.equal(blockedStart.valid, false);
  assert.match(blockedStart.validationError ?? "", /earliest/i);

  const valid = previewMod.simulateUpdateYearConfig(yearData, [2026], {
    applyFromMonth: 7,
    estimatedSalary: 2700,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.impact?.scope, "months");
  assert.equal(valid.impact?.affectedMonthCount, 6);
  assert.equal(
    calculations.round2((valid.impact?.yearFinalBalanceAfter ?? 0) - (valid.impact?.yearFinalBalanceBefore ?? 0)),
    1200
  );
  assert.deepEqual(valid.warnings, ["overwritesManualMonthEdits"]);
});

test("simulateUpdateExpenseGroup previews tag updates and rejects tag changes via simulateUpdateEntry on grouped entries", () => {
  const yearData = buildSampleYearData();

  const blockedEntryTag = previewMod.simulateUpdateEntry(yearData, {
    entryId: 61,
    sourceMonthNumber: 11,
    resolvedTag: { id: 1, name: "Viajes", color: "blue" },
  });
  assert.equal(blockedEntryTag.valid, false);
  assert.match(blockedEntryTag.validationError ?? "", /update_expense_group/);

  const groupTag = previewMod.simulateUpdateExpenseGroup(yearData, {
    groupId: 60,
    sourceMonthNumber: 11,
    resolvedTag: { id: 1, name: "Viajes", color: "blue" },
  });
  assert.equal(groupTag.valid, true);
  assert.equal(groupTag.summary.label, "Viaje Roma");
  assert.equal(groupTag.summary.amount, 150);
  assert.deepEqual(groupTag.summary.tag, { name: "Viajes", color: "blue" });
  assert.equal(groupTag.summary.tagAppliedToGroupEntries, true);
  assert.equal(groupTag.impact?.scope, "none");

  const movedGroup = previewMod.simulateUpdateExpenseGroup(yearData, {
    groupId: 60,
    sourceMonthNumber: 11,
    targetMonthNumber: 12,
  });
  assert.equal(movedGroup.valid, true);
  assert.equal(movedGroup.summary.fromMonth, 11);
  assert.equal(movedGroup.summary.toMonth, 12);
  assert.equal(movedGroup.impact?.scope, "months");
  assert.equal(movedGroup.impact?.affectedMonthCount, 2);
});

test("historical year preview simulators validate eligibility, compute diffs, and summarize deletions", () => {
  const blocked = previewMod.simulateCreateHistoricalYear({
    gridlyYears: [2025, 2026],
    historicalYears: [2023],
    year: 2025,
    startingBalance: 1000,
    finalBalance: 2000,
    investedAmount: 500,
  });
  assert.equal(blocked.valid, false);
  assert.match(blocked.validationError ?? "", /full Gridly year/i);

  const created = previewMod.simulateCreateHistoricalYear({
    gridlyYears: [2025, 2026],
    historicalYears: [2023],
    year: 2024,
    startingBalance: 10000,
    finalBalance: 14500,
    investedAmount: 2000,
    interestsEarned: 120,
    savingsRate: 0.3,
  });
  assert.equal(created.valid, true);
  assert.equal(created.summary.year, 2024);
  assert.equal(created.summary.historicalSummary?.savedAmount, 4500);
  assert.equal(created.impact?.scope, "historical");
  assert.equal(created.impact?.savingsAfter, 4500);

  const updated = previewMod.simulateUpdateHistoricalYear({
    gridlyYears: [2025, 2026],
    historicalYears: [2023, 2024],
    existing: {
      year: 2024,
      startingBalance: 10000,
      finalBalance: 14500,
      investedAmount: 2000,
      interestsEarned: 120,
      savingsRate: 0.3,
    },
    finalBalance: 16000,
    savingsRate: 0.35,
  });
  assert.equal(updated.valid, true);
  assert.equal(updated.impact?.scope, "historical");
  assert.equal(updated.impact?.savingsBefore, 4500);
  assert.equal(updated.impact?.savingsAfter, 6000);
  assert.deepEqual(updated.summary.fieldsChanged, [
    { field: "finalBalance", before: 14500, after: 16000 },
    { field: "savingsRate", before: 0.3, after: 0.35 },
  ]);

  const deleted = previewMod.simulateDeleteHistoricalYear({
    year: 2023,
    startingBalance: 5000,
    finalBalance: 10000,
    investedAmount: 1500,
    interestsEarned: 0,
    savingsRate: null,
  });
  assert.equal(deleted.valid, true);
  assert.equal(deleted.summary.year, 2023);
  assert.equal(deleted.summary.historicalSummary?.savedAmount, 5000);
  assert.equal(deleted.impact?.scope, "none");
});
