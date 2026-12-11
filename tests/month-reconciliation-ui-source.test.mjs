import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function readSource(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

function flattenKeys(value, prefix = "") {
  return Object.entries(value).flatMap(([key, child]) =>
    child && typeof child === "object"
      ? flattenKeys(child, `${prefix}${key}.`)
      : [`${prefix}${key}`]);
}

test("the month header opens the reconciliation only for the current month in editable views", async () => {
  const source = await readSource("src/components/monthly/month-overview.tsx");
  assert.match(source, /<Calculator className="size-3\.5" aria-hidden="true" \/>/);
  assert.match(source, /const canReconcile = !readOnly && isSelectedMonthCurrent;/);
  assert.match(source, /\{canReconcile \? \(\s*<button[\s\S]*?onClick=\{openReconciliation\}/);
  assert.match(source, /\{canReconcile \? \(\s*<MonthReconciliationModal/);
});

test("reconciliation drafts stay in memory and are discarded after applying", async () => {
  const overview = await readSource("src/components/monthly/month-overview.tsx");
  const modal = await readSource("src/components/monthly/month-reconciliation-modal.tsx");
  for (const source of [overview, modal]) {
    assert.doesNotMatch(source, /localStorage|sessionStorage/);
  }
  assert.match(overview, /useState<Record<number, ReconciliationDraft>>\(\{\}\)/);
  assert.match(overview, /fetch\(`\/api\/months\/\$\{month\.id\}\/reconciliation`/);
  assert.match(overview, /delete next\[month\.id\];[\s\S]*?setReconciliationOpen\(false\)/);
  // Applied values refresh the month chain like any other monthly mutation.
  assert.match(overview, /handleReconciliationApply[\s\S]*?commitMonthsChange\(/);
});

test("the popup follows the stats modal: dialog on desktop, sheet on mobile", async () => {
  const modal = await readSource("src/components/monthly/month-reconciliation-modal.tsx");
  assert.match(modal, /if \(useSheet\) \{[\s\S]*?<Sheet /);
  assert.match(modal, /<Dialog open=\{open\}/);
  assert.match(modal, /finance-number/);
  assert.match(modal, /sanitizeMoneyExpressionInput/);
  assert.match(modal, /parseMoneyExpression/);
  assert.match(modal, /aria-pressed=\{/);
  assert.match(modal, /role="switch"/);
  assert.match(modal, /md:max-w-4xl/);
  assert.match(modal, /<MobileResultStrip[\s\S]*?<SheetBody>/);
});

test("reconciliation copy exists in both locales", async () => {
  const es = JSON.parse(await readSource("messages/es.json"));
  const en = JSON.parse(await readSource("messages/en.json"));
  const esKeys = flattenKeys(es.Monthly.reconciliation).sort();
  assert.deepEqual(flattenKeys(en.Monthly.reconciliation).sort(), esKeys);

  const modal = await readSource("src/components/monthly/month-reconciliation-modal.tsx");
  const overview = await readSource("src/components/monthly/month-overview.tsx");
  const used = new Set([
    ...[...modal.matchAll(/\bt\("([A-Za-z]+)"/g)].map((match) => match[1]),
    ...[...overview.matchAll(/tReconciliation\("([A-Za-z]+)"/g)].map((match) => match[1]),
  ]);
  for (const key of used) assert.ok(esKeys.includes(key), `missing Monthly.reconciliation.${key}`);
  for (const key of ["Help.reconciliationTitle", "Help.reconciliationSummary", "Help.reconciliationDetail"]) {
    const [namespace, name] = key.split(".");
    assert.ok(es[namespace][name] && en[namespace][name], `missing ${key}`);
  }
});
