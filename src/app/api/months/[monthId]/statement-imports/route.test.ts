import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = process.cwd();
const scanRoute = readFileSync(
  join(root, "src/app/api/months/[monthId]/statement-imports/scan/route.ts"),
  "utf8"
);
const importRoute = readFileSync(
  join(root, "src/app/api/months/[monthId]/statement-imports/route.ts"),
  "utf8"
);

test("statement scan route checks auth, assistant flag, month ownership, and monthly quota before scanning", () => {
  const authIdx = scanRoute.indexOf("getSessionUser()");
  const enabledIdx = scanRoute.indexOf("isAiAssistantEnabled()");
  const ownedIdx = scanRoute.indexOf("getOwnedMonth(");
  const usageIdx = scanRoute.indexOf("getUserMonthlyAiUsage(");
  const scanIdx = scanRoute.indexOf("scanStatementDocumentWithAi(");

  assert.ok(authIdx > -1, "must authenticate session");
  assert.ok(enabledIdx > authIdx, "must check AI availability after auth");
  assert.ok(ownedIdx > enabledIdx, "must verify month ownership before quota/scan");
  assert.ok(usageIdx > ownedIdx, "must check monthly AI usage limit before scanning");
  assert.ok(scanIdx > usageIdx, "must call AI scanner only after quota check");
  assert.ok(scanRoute.includes('"Cache-Control": "no-store"'), "must disable response caching");
});

test("statement import route delegates writes to importStatementExpenseGroup inside withFinancialTransaction", () => {
  assert.ok(importRoute.includes("getSessionUser()"), "must authenticate session");
  assert.ok(importRoute.includes("withFinancialTransaction("), "must run inside financial transaction");
  assert.ok(importRoute.includes("importStatementExpenseGroup("), "must use shared mutation");
});
