import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const mutationsSource = readFileSync(new URL("../../../../../../lib/server/mutations/entries.ts", import.meta.url), "utf8");
const source = mutationsSource.slice(mutationsSource.indexOf("export async function updateAdditionalEntry"));
const deleteStart = source.indexOf("export async function deleteAdditionalEntry");
const patchSource = source.slice(0, deleteStart);
const deleteSource = source.slice(deleteStart);

test("entry routes delegate to the shared mutations inside a transaction", () => {
  assert.match(route, /withFinancialTransaction\(user\.id, \(db\) =>\s*updateAdditionalEntry\(/);
  assert.match(route, /withFinancialTransaction\(user\.id, \(db\) =>\s*deleteAdditionalEntry\(/);
  assert.match(route, /status: 204/);
});

test("entry PATCH supports moving an entry to another owned month in the same year", () => {
  assert.match(source, /body\.monthId !== undefined/);
  assert.match(source, /const targetMonthId = parseInt\(String\(body\.monthId\), 10\)/);
  assert.match(source, /ownedTargetMonth\.yearId !== month\.yearId/);
  assert.match(source, /updates\.monthId = targetMonth\.id/);
});

test("entry PATCH keeps existing label and amount edits while validating the source entry", () => {
  assert.match(source, /if \(body\.label !== undefined\)/);
  assert.match(source, /updates\.label = body\.label/);
  assert.match(source, /if \(body\.amount !== undefined\) \{[\s\S]*?isValidEntryAmount\(body\.amount\)[\s\S]*?updates\.amount = String\(body\.amount\)/);
  assert.match(source, /entry\.monthId !== month\.id/);
});

test("entry PATCH validates the final group, month, type, and recurrence state", () => {
  assert.match(patchSource, /eq\(additionalEntryGroups\.monthId, targetMonth\.id\)/);
  assert.match(patchSource, /GROUPED_ENTRY_MONTH_ERROR/);
  assert.match(patchSource, /validateGroupedEntryState/);
  assert.match(patchSource, /type: entry\.type/);
});

test("entry mutations enforce completion locks from the entry and its group", () => {
  assert.match(source, /isCompletionOnlyRequest\(body, entry\.isCompleted\)/);
  assert.match(source, /sourceGroup\?\.isCompleted/);
  assert.match(source, /group\.isCompleted/);
  assert.match(source, /fail\(409, COMPLETED_LOCK_ERROR\)/);
});

test("entry PATCH persists completion state", () => {
  assert.match(source, /updates\.isCompleted = body\.isCompleted/);
});

test("entries PATCH route reads isRecurring from the request body", () => {
  assert.match(source, /body\.isRecurring/);
});

test("entries PATCH route sets isRecurring on the updates object", () => {
  assert.match(source, /updates\.isRecurring/);
});

test("entries PATCH route applies destination group tagId when moving entry into a group", () => {
  assert.match(source, /updates\.tagId = group\.tagId \?\? null/);
});

test("entries PATCH route rejects direct tag changes on grouped entries", () => {
  assert.match(patchSource, /if \(targetGroup\)\s*\{\s*return fail\(400, GROUPED_ENTRY_TAG_ERROR\)/);
});

test("entries PATCH route only accepts a tag owned by the authenticated user", () => {
  assert.match(source, /eq\(tags\.id, newTagId\)/);
  assert.match(source, /eq\(tags\.userId, userId\)/);
  assert.match(source, /ownedTag\.length === 0/);
});

test("entry PATCH only propagates for a changed amount or actual month move", () => {
  assert.equal((patchSource.match(/affectsCarryOver =/g) ?? []).length, 2);
  assert.match(
    patchSource,
    /body\.amount !== undefined && Number\(body\.amount\) !== Number\(entry\.amount\)/,
  );
  assert.match(
    patchSource,
    /if \(targetMonth\.id !== entry\.monthId\) \{\s*affectsCarryOver = true/,
  );
  assert.match(
    patchSource,
    /if \(affectsCarryOver\) \{[\s\S]*propagateYearCarryOver/,
  );
});

test("entry DELETE keeps carry-over propagation", () => {
  assert.match(deleteSource, /propagateYearCarryOver/);
});
