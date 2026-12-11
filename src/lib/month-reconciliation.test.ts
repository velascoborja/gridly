import test from "node:test";
import assert from "node:assert/strict";
import {
  buildReconciliationApplyPayload,
  computeReconciliation,
  createReconciliationDraft,
  formatAmountInput,
  formatSignedCurrencyCents,
  getReconciliationAdjustment,
  getReconciliationChanges,
  hasExtraPayField,
  parseReconciliationDraft,
  roundCents,
  type ReconciliationDraft,
  type ReconciliationMonth,
} from "./month-reconciliation.ts";

const november: ReconciliationMonth = {
  month: 11,
  payslip: 2100,
  additionalPayslip: 0,
  interests: 6.12,
  homeExpense: 800,
  endingBalance: 4870,
};

// Most cases isolate income and cards: the home transfer is marked as already paid.
function draftWith(overrides: Partial<ReconciliationDraft>, month = november): ReconciliationDraft {
  return { ...createReconciliationDraft(month, "es"), homeExpensePaid: true, ...overrides };
}

function line(amount: string, label = "") {
  return { id: `test-${label}-${amount}`, label, amount };
}

test("the draft starts from the month's forecast with salary in the account and interest and home pending", () => {
  const draft = createReconciliationDraft(november, "es");
  assert.equal(draft.payslip, "2100");
  assert.equal(draft.interests, "6,12");
  assert.equal(draft.homeExpense, "800");
  assert.equal(draft.payslipInAccount, true);
  assert.equal(draft.interestsInAccount, false);
  assert.equal(draft.homeExpensePaid, false);
  assert.equal(draft.registerAdjustment, false);
  assert.equal(draft.accounts.length, 1);
  assert.equal(draft.cards.length, 1);
  assert.notEqual(draft.accounts[0].id, draft.cards[0].id);
});

test("amount inputs use the locale decimal separator without grouping", () => {
  assert.equal(formatAmountInput(1234.5, "es"), "1234,50");
  assert.equal(formatAmountInput(1234.5, "en"), "1234.50");
  assert.equal(formatAmountInput(2000, "es"), "2000");
});

test("real balance subtracts card debt and adds only income that is not yet in the account", () => {
  const draft = draftWith({
    accounts: [line("5350", "Cuenta corriente")],
    cards: [line("420", "Visa"), line("85,30", "Amex")],
  });
  const { values, errors } = parseReconciliationDraft(draft, november);
  assert.deepEqual(errors, {});

  const result = computeReconciliation(november, values);
  assert.equal(result.accountsTotal, 5350);
  assert.equal(result.cardsTotal, 505.3);
  assert.equal(result.pendingIncome, 6.12);
  assert.equal(result.realBalance, 4850.82);
  assert.equal(result.gridlyBalance, 4870);
  assert.equal(result.difference, -19.18);
  assert.equal(result.expectedAccounts, 5369.18);
  assert.equal(roundCents(result.accountsTotal - result.expectedAccounts), result.difference);
});

test("the next-month home transfer still in the account is subtracted until it is paid", () => {
  const pending = draftWith({
    accounts: [line("6150")],
    cards: [line("505,30")],
    homeExpensePaid: false,
  });
  const result = computeReconciliation(november, parseReconciliationDraft(pending, november).values);
  assert.equal(result.pendingExpenses, 800);
  assert.equal(result.realBalance, 4850.82);
  assert.equal(result.difference, -19.18);
  assert.equal(result.expectedAccounts, 6169.18);

  const paid = draftWith({ accounts: [line("5350")], cards: [line("505,30")], homeExpensePaid: true });
  const paidResult = computeReconciliation(november, parseReconciliationDraft(paid, november).values);
  assert.equal(paidResult.pendingExpenses, 0);
  assert.equal(paidResult.realBalance, 4850.82);
});

test("a confirmed home expense lowers Gridly's balance when applied", () => {
  const draft = draftWith({ accounts: [line("6150")], cards: [line("505,30")], homeExpense: "820", homeExpensePaid: false });
  const { values } = parseReconciliationDraft(draft, november);
  const result = computeReconciliation(november, values);
  assert.equal(result.realBalance, 4830.82);
  assert.equal(result.gridlyAdjustment, -20);
  assert.equal(result.gridlyBalanceAfterApply, 4850);
  assert.equal(result.differenceAfterApply, -19.18);
  assert.deepEqual(getReconciliationChanges(november, values), [{ field: "homeExpense", from: 800, to: 820 }]);
  assert.deepEqual(
    buildReconciliationApplyPayload(november, values, { registerAdjustment: false, adjustmentLabel: "Ajuste" }),
    { homeExpense: 820 },
  );
});

test("pending salary is added when the switch says it has not arrived yet", () => {
  const draft = draftWith({
    accounts: [line("3250")],
    cards: [line("505,30")],
    payslipInAccount: false,
    interestsInAccount: true,
  });
  const result = computeReconciliation(november, parseReconciliationDraft(draft, november).values);
  assert.equal(result.pendingIncome, 2100);
  assert.equal(result.realBalance, 4844.7);
});

test("extra pay counts with salary in June and December", () => {
  const june: ReconciliationMonth = { month: 6, payslip: 2100, additionalPayslip: 2100, interests: 0, homeExpense: 0, endingBalance: 9000 };
  assert.equal(hasExtraPayField(june), true);
  assert.equal(hasExtraPayField(november), false);

  const draft = draftWith({ accounts: [line("4800")], payslipInAccount: false, additionalPayslip: "2050" }, june);
  const { values } = parseReconciliationDraft(draft, june);
  const result = computeReconciliation(june, values);
  assert.equal(result.pendingIncome, 4150);
  assert.equal(result.realBalance, 8950);
  assert.deepEqual(getReconciliationChanges(june, values), [{ field: "additionalPayslip", from: 2100, to: 2050 }]);
});

test("the extra pay field is ignored outside extra-pay months", () => {
  const draft = draftWith({ additionalPayslip: "500" });
  assert.equal(parseReconciliationDraft(draft, november).values.additionalPayslip, 0);
});

test("amounts accept arithmetic expressions and report invalid input per field", () => {
  const draft = draftWith({
    cards: [line("120,50+35+12,99", "Visa"), line("abc(", "Amex")],
    interests: "-3",
  });
  const { values, errors } = parseReconciliationDraft(draft, november);
  assert.equal(values.cards[0], 168.49);
  assert.equal(values.cards[1], 0);
  assert.equal(errors["test-Amex-abc("], "syntax");
  assert.equal(errors.interests, "negative");
  assert.equal(values.interests, 6.12);
});

test("empty confirmed values fall back to the forecast and empty rows count as zero", () => {
  const draft = draftWith({ payslip: " ", interests: "", accounts: [line("")], cards: [line("")] });
  const { values, errors } = parseReconciliationDraft(draft, november);
  assert.deepEqual(errors, {});
  assert.equal(values.payslip, 2100);
  assert.equal(values.interests, 6.12);
  assert.deepEqual(values.accounts, [0]);
});

test("applying confirmed values shifts Gridly's balance and the remaining difference", () => {
  const draft = draftWith({ accounts: [line("5384,56")], cards: [line("505,30")], payslip: "2134,56", interests: "7" });
  const { values } = parseReconciliationDraft(draft, november);
  const result = computeReconciliation(november, values);

  assert.equal(result.realBalance, 4886.26);
  assert.equal(result.difference, 16.26);
  assert.equal(result.gridlyAdjustment, 35.44);
  assert.equal(result.gridlyBalanceAfterApply, 4905.44);
  assert.equal(result.differenceAfterApply, -19.18);
  assert.deepEqual(getReconciliationAdjustment(result), { type: "expense", amount: 19.18 });
});

test("the apply payload holds only changed fields and the optional adjustment", () => {
  const draft = draftWith({ accounts: [line("5400")], cards: [line("505,30")], interests: "7" });
  const { values } = parseReconciliationDraft(draft, november);

  assert.deepEqual(
    buildReconciliationApplyPayload(november, values, { registerAdjustment: false, adjustmentLabel: "Ajuste de cuadre" }),
    { interests: 7 },
  );
  assert.deepEqual(
    buildReconciliationApplyPayload(november, values, { registerAdjustment: true, adjustmentLabel: "Ajuste de cuadre" }),
    { interests: 7, adjustment: { type: "income", amount: 30.82, label: "Ajuste de cuadre" } },
  );
});

test("a balanced month with forecast values has nothing to apply", () => {
  const draft = draftWith({ accounts: [line("4863,88")] });
  const { values } = parseReconciliationDraft(draft, november);
  const result = computeReconciliation(november, values);
  assert.equal(result.difference, 0);
  assert.equal(getReconciliationAdjustment(result), null);
  assert.equal(
    buildReconciliationApplyPayload(november, values, { registerAdjustment: true, adjustmentLabel: "Ajuste" }),
    null,
  );
});

test("expectedAccountsAfterApply matches expectedAccounts without edits and tracks differenceAfterApply with edits", () => {
  const unchangedDraft = draftWith({
    accounts: [line("5350")],
    cards: [line("505,30")],
  });
  const unchanged = computeReconciliation(november, parseReconciliationDraft(unchangedDraft, november).values);
  assert.equal(unchanged.expectedAccountsAfterApply, unchanged.expectedAccounts);
  assert.equal(roundCents(unchanged.accountsTotal - unchanged.expectedAccountsAfterApply), unchanged.differenceAfterApply);

  const editedDraft = draftWith({
    accounts: [line("5384,56")],
    cards: [line("505,30")],
    payslip: "2134,56",
    interests: "7",
    homeExpense: "820",
    homeExpensePaid: false,
  });
  const edited = computeReconciliation(november, parseReconciliationDraft(editedDraft, november).values);
  assert.equal(edited.gridlyAdjustment, 15.44);
  assert.equal(edited.expectedAccountsAfterApply, roundCents(edited.expectedAccounts + edited.gridlyAdjustment));
  assert.equal(roundCents(edited.accountsTotal - edited.expectedAccountsAfterApply), edited.differenceAfterApply);
});

test("signed currency keeps cents and never shows a negative zero", () => {
  assert.equal(formatSignedCurrencyCents(19.18, "en"), "+€19.18");
  assert.equal(formatSignedCurrencyCents(-19.18, "en"), "-€19.18");
  assert.equal(formatSignedCurrencyCents(-0.001, "en"), "€0.00");
});
