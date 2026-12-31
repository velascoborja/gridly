import test from "node:test";
import assert from "node:assert/strict";
import {
  getLandingAiWritePreview,
  getLandingEvolutionPreview,
  getLandingReconciliationPreview,
  getLandingYearPreview,
  LANDING_AI_EXPENSE_AMOUNT,
  LANDING_TELEGRAM_EXPENSE_AMOUNT,
} from "./landing-preview-data.ts";

test("landing year preview preserves an unbroken 12-month balance chain with June/Dec extra pay", () => {
  const preview = getLandingYearPreview();
  const { months, config } = preview.yearData;

  assert.equal(months.length, 12);
  assert.equal(months[0].startingBalance, config.startingBalance);

  for (let i = 1; i < months.length; i += 1) {
    assert.equal(
      months[i].startingBalance,
      months[i - 1].endingBalance,
      `Month ${months[i].month} should carry over from month ${months[i - 1].month}`
    );
  }

  for (const month of months) {
    if (month.month === 6 || month.month === 12) {
      assert.equal(month.additionalPayslip, config.estimatedExtraPayment);
    } else {
      assert.equal(month.additionalPayslip, 0);
    }
  }

  assert.ok(preview.savingsRate !== null && preview.savingsRate > 0.2);
  assert.ok(preview.investmentRate !== null && preview.investmentRate > 0.1);
});

test("landing AI write preview computes exact before/after monthly savings impact", () => {
  const yearPreview = getLandingYearPreview();
  const aiPreview = getLandingAiWritePreview(yearPreview);

  assert.equal(aiPreview.webExpenseAmount, LANDING_AI_EXPENSE_AMOUNT);
  assert.equal(
    Number((aiPreview.webSavingsBefore - aiPreview.webSavingsAfter).toFixed(2)),
    LANDING_AI_EXPENSE_AMOUNT
  );
  assert.equal(
    Number((aiPreview.webEndingBalanceBefore - aiPreview.webEndingBalanceAfter).toFixed(2)),
    LANDING_AI_EXPENSE_AMOUNT
  );
  assert.equal(
    Number((aiPreview.telegramSavingsBefore - aiPreview.telegramSavingsAfter).toFixed(2)),
    LANDING_TELEGRAM_EXPENSE_AMOUNT
  );
  assert.equal(aiPreview.statementSelectedTotal, aiPreview.statementReportedTotal);
  assert.equal(
    Number((aiPreview.statementSavingsBefore - aiPreview.statementSavingsAfter).toFixed(2)),
    aiPreview.statementSelectedTotal
  );
});

test("landing reconciliation preview balances exactly to zero with real calculation engine", () => {
  const reconciliation = getLandingReconciliationPreview();

  assert.equal(reconciliation.result.difference, 0);
  assert.equal(reconciliation.result.realBalance, reconciliation.result.gridlyBalance);
  assert.ok(reconciliation.checkingAccount > 0);
  assert.ok(reconciliation.pendingHomeExpense > 0);
  assert.ok(reconciliation.pendingInterests > 0);
});

test("landing evolution preview connects historical years to 2026 and compounds portfolio returns", () => {
  const yearPreview = getLandingYearPreview();
  const evolution = getLandingEvolutionPreview(yearPreview);

  assert.equal(evolution.rows.length, 4);
  assert.equal(evolution.rows[0].source, "historical");
  assert.equal(evolution.rows[3].source, "gridly");
  assert.equal(evolution.rows[2].finalBalance, yearPreview.yearData.config.startingBalance);
  assert.ok(evolution.estimatedPortfolioValue > evolution.summary.accumulatedInvested);
  assert.ok(evolution.estimatedTotalWealth > evolution.summary.totalWealth);
});
