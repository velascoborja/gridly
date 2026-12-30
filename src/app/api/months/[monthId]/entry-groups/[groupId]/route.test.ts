import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const mutationsSource = readFileSync(
  new URL("../../../../../../lib/server/mutations/entry-groups.ts", import.meta.url),
  "utf8",
);
const source = mutationsSource.slice(
  mutationsSource.indexOf("export async function updateAdditionalEntryGroup"),
);
const deleteStart = source.indexOf("export async function deleteAdditionalEntryGroup");
const patchSource = source.slice(0, deleteStart);
const deleteSource = source.slice(deleteStart);

test("entry-group routes delegate to the shared mutations inside a transaction", () => {
  assert.match(route, /withFinancialTransaction\(user\.id, \(db\) =>\s*updateAdditionalEntryGroup\(/);
  assert.match(route, /withFinancialTransaction\(user\.id, \(db\) =>\s*deleteAdditionalEntryGroup\(/);
  assert.match(route, /status: 204/);
});

test("entry-groups PATCH route reads tagId from the request body", () => {
  assert.match(patchSource, /body\.tagId/);
});

test("entry-groups PATCH route batch-updates entries when tagId is provided", () => {
  assert.match(patchSource, /update\(additionalEntries\)/);
  assert.match(patchSource, /groupId.*group\.id/);
});

test("entry-groups PATCH route can move a full group to another month in the same year", () => {
  assert.match(patchSource, /body\.monthId !== undefined/);
  assert.match(patchSource, /const targetMonthId = parseInt\(String\(body\.monthId\), 10\)/);
  assert.match(patchSource, /ownedTargetMonth\.yearId !== month\.yearId/);
  assert.match(patchSource, /groupUpdate\.monthId = ownedTargetMonth\.id/);
  assert.match(patchSource, /set\(\{ monthId: targetMonth\.id \}\)/);
});

test("entry-groups PATCH route only accepts a tag owned by the authenticated user", () => {
  assert.match(patchSource, /eq\(tags\.id, validatedTagId\)/);
  assert.match(patchSource, /eq\(tags\.userId, userId\)/);
  assert.match(patchSource, /ownedTag\.length === 0/);
});

test("entry-groups route only lets completed groups reopen", () => {
  assert.match(patchSource, /isCompletionOnlyRequest\(body, group\.isCompleted\)/);
  assert.match(patchSource, /groupUpdate\.isCompleted = body\.isCompleted/);
  assert.match(deleteSource, /if \(group\.isCompleted\)/);
  assert.match(source, /fail\(409, COMPLETED_LOCK_ERROR\)/);
});

test("entry-groups PATCH only propagates carry-over for an actual month move", () => {
  assert.equal((patchSource.match(/affectsCarryOver =/g) ?? []).length, 2);
  assert.match(patchSource, /let affectsCarryOver = false/);
  assert.match(
    patchSource,
    /affectsCarryOver = ownedTargetMonth\.id !== month\.id/,
  );
  assert.match(
    patchSource,
    /if \(affectsCarryOver\) \{[\s\S]*propagateYearCarryOver/,
  );
});

test("entry-groups DELETE keeps carry-over propagation", () => {
  assert.match(deleteSource, /propagateYearCarryOver/);
});
