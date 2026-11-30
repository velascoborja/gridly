import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const route = readFileSync(new URL("./route.ts", import.meta.url), "utf8");
const mutationsSource = readFileSync(new URL("../../../../../lib/server/mutations/entries.ts", import.meta.url), "utf8");
const routeSource = mutationsSource.slice(
  mutationsSource.indexOf("export async function createAdditionalEntry"),
  mutationsSource.indexOf("export async function updateAdditionalEntry"),
);
const groupRowSource = readFileSync(
  new URL("../../../../../components/monthly/additional-entry-group-row.tsx", import.meta.url),
  "utf8"
);

test("entries POST route delegates to the shared mutation inside a transaction", () => {
  assert.match(route, /withFinancialTransaction\(user\.id, \(db\) =>\s*createAdditionalEntry\(user\.id, id, body, db\)/);
  assert.match(route, /mutationResponse\(result, 201\)/);
});

test("entries POST route reads groupId from the request body", () => {
  assert.match(routeSource, /const \{ type, label, amount, groupId/);
});

test("entries POST route persists groupId to the database insert", () => {
  assert.match(routeSource, /groupId: groupId == null \? null : \(groupId as number\)/);
});

test("group row add-entry handler sends groupId in the POST body", () => {
  assert.match(
    groupRowSource,
    /body: JSON\.stringify\(\{ type: "expense", label: newLabel\.trim\(\), amount, groupId: group\.id \}\)/
  );
});

test("entries POST route reads isRecurring from the request body", () => {
  assert.match(routeSource, /isRecurring/);
});

test("entries POST route persists isRecurring in the database insert", () => {
  assert.match(routeSource, /isRecurring: groupId == null && isRecurring === true/);
});

test("entries POST route rejects income and recurring group combinations", () => {
  assert.match(routeSource, /validateGroupedEntryState/);
  assert.match(routeSource, /type,/);
  assert.match(routeSource, /isRecurring: isRecurring === true/);
});

test("entries POST route uses group tagId when groupId is provided", () => {
  assert.match(routeSource, /group\.tagId/);
});

test("entries POST route rejects additions to completed groups", () => {
  assert.match(routeSource, /if \(group\.isCompleted\)/);
  assert.match(routeSource, /fail\(409, COMPLETED_LOCK_ERROR\)/);
});

test("entries POST route only accepts a tag owned by the authenticated user", () => {
  assert.match(routeSource, /eq\(tags\.id, tagId\)/);
  assert.match(routeSource, /eq\(tags\.userId, userId\)/);
  assert.match(routeSource, /ownedTag\.length === 0/);
});
