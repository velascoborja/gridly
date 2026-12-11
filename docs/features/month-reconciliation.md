# Feature: Month Reconciliation

The month reconciliation ("Cuadre del mes") checks whether the money the user really holds matches the month's ending balance in Gridly. It replaces the end-of-month exercise of adding up bank accounts, subtracting pending credit-card debt and adding income not yet received with a calculator or spreadsheet.

## Entry Point

The current calendar month's header shows a calculator icon button next to the stats button (`aria-label` "Cuadrar {month} con tus cuentas"). Past and future months do not show it, nor do read-only views such as the public demo. The popup (`src/components/monthly/month-reconciliation-modal.tsx`) follows `MonthStatsModal`: a centered two-column `Dialog` on desktop (`>= 768px`, `md:max-w-4xl`) with the scrollable form on the left and the live verdict, step-by-step breakdown, and actions rail on the right; and a bottom `Sheet` on mobile (`< 768px`) with a compact live result strip pinned below the header while the form, breakdown, and actions scroll inside `SheetBody`.

## Draft

The draft is one-off and lives only in memory. `MonthOverview` keeps one draft per month ID while the year page is mounted, so closing and reopening the popup keeps what was typed. Drafts are discarded on reload, after a successful apply, or with "Vaciar borrador", which rebuilds the draft from the month's current values. Switching months closes the popup and keeps the other month's draft. Nothing is persisted and there is no schema change.

A new draft (`createReconciliationDraft`) contains:

- **Saldo en cuentas:** one row, with "Cuenta corriente" as its placeholder name, a live section subtotal, plus "Añadir cuenta" for more accounts.
- **Tarjetas de crédito:** one empty row, a live negative section subtotal, plus "Añadir tarjeta". Each row holds a name and the pending debt.
- **Pendientes del mes:** prefilled monthly items whose timing or confirmed amount can affect the reconciliation, each with an explicit two-state segmented control (**Pendiente** vs. **Ya ha salido** / **Ya en cuenta**) that shows the row's live signed effect (`Resta X`, `Suma X`, `Ya descontado`, `Ya en tu saldo`, or `Sin efecto`), a forecast hint (`Previsto: X` and, once edited, the signed change), and an inline per-field reset button when edited:
  - Next-month home expense (`homeExpense`, "Casa (mes siguiente)"), prefilled with the month's value and **Pendiente** by default (`homeExpensePaid = false`). Gridly subtracts it in the month it is recorded, but the transfer leaves the account the following month, so while pending it is subtracted from the account balances.
  - Salary (`payslip`) and extra pay (`additionalPayslip`, only in June, December or any month with a non-zero extra pay), prefilled with the month's values and sharing one segmented control (**Ya en cuenta** by default, `payslipInAccount = true`).
  - Interest (`interests`), prefilled with the month's current value and **Pendiente** by default (`interestsInAccount = false`).

All amounts accept the same arithmetic expressions as additional entries (`420+85,30`) through `parseMoneyExpression`, displaying an inline `= X` preview when an expression is typed; negative or malformed values show an inline error and block applying. Empty account and card rows count as 0; an empty confirmed income falls back to its forecast.

## Calculation (`src/lib/month-reconciliation.ts`)

All values are rounded to cents.

```ts
pendingIncome   = (payslipInAccount ? 0 : payslip + additionalPayslip) + (interestsInAccount ? 0 : interests)
pendingExpenses = homeExpensePaid ? 0 : homeExpense
realBalance     = Σ accounts − Σ cards − pendingExpenses + pendingIncome
difference    = realBalance − month.endingBalance
```

- `expectedAccounts = endingBalance + Σ cards + pendingExpenses − pendingIncome` and `expectedAccountsAfterApply = gridlyBalanceAfterApply + Σ cards + pendingExpenses − pendingIncome`. The latter is shown under the accounts section as "Para cuadrar en cuentas" so the target reflects any confirmed field edits as well. It is a hint only: prefilling the account would hide every mismatch.
- `gridlyAdjustment` is the sum of `confirmed − current` for salary, extra pay and interest, minus the same change for the home expense (a higher expense lowers Gridly's balance). `differenceAfterApply = realBalance − (endingBalance + gridlyAdjustment)` tells whether applying the confirmed values resolves the mismatch.
- The summary rail (and mobile bottom breakdown) displays the step-by-step components (`Cuentas`, `Tarjetas`, `Pagos pendientes`, `Cobros pendientes` → `Saldo real` vs. `Saldo final en Gridly`, plus `Gridly tras aplicar` when confirmed fields differ). When confirmed fields are edited, the headline highlights `differenceAfterApply` ("Diferencia tras aplicar") with the pre-apply difference shown as a secondary reference.
- The draft stores only what the user types, never Gridly figures, so the difference follows any later change to the month.
- Until at least one account amount is typed, the real balance and difference show "—" and the adjustment switch is hidden. Once an account balance is entered, the adjustment switch appears only when a non-zero remaining difference exists.

A positive difference means the user holds more than Gridly records; a negative one usually points to an unrecorded expense.

## Applying to the Month

"Aplicar al mes" sends `POST /api/months/[monthId]/reconciliation` with only what changes:

- `payslip`, `additionalPayslip`, `interests`, `homeExpense`: the confirmed values that differ from the month. They are stored through `updateMonthFields`, so they set the matching manual override flags exactly like inline edits and can be reset the same way. Fixing interest stops its automatic calculation for that month; later months' automatic interest follows the new balances.
- `adjustment` (optional, "Registrar la diferencia restante como ajuste", off by default): `{ type, amount, label }` with the remaining `differenceAfterApply`. It becomes an ungrouped additional income (positive difference) or expense (negative), labelled "Ajuste de cuadre" in the user's language and marked completed.

The summary lists every field change ("Intereses: 4,58 € → 7,00 €") and the adjustment before applying. When nothing differs and no adjustment is selected, the apply button is disabled.

`applyMonthReconciliation` (`src/lib/server/mutations/reconciliation.ts`) validates the whole body before writing (non-negative finite amounts, a positive adjustment with a direction and label), then runs `updateMonthFields` and `createAdditionalEntry` on the caller's transaction and completes the adjustment. If the adjustment fails after the month fields were written, it throws so `withFinancialTransaction` rolls back both. Balances and carry-over propagate through the shared mutations. On success the client merges the values and the new entry into the month and recomputes the chain with `commitMonthsChange`.

## Known Limits

- Re-saving the annual configuration from a month onwards resets salary, extra pay and interest overrides in those months, including values applied from a reconciliation.
- Reconciliations are not exposed through the MCP server or the AI assistant, and are not part of the Excel export.

## Tests

- `src/lib/month-reconciliation.test.ts`: defaults, switches, pending home expense, extra-pay months, expressions and errors, apply payload and adjustment sign.
- `tests/month-reconciliation-routes.test.mjs`: authentication and validation before any database access.
- `tests/month-reconciliation-ui-source.test.mjs`: header wiring, in-memory drafts and locale parity.
- `integration/financial-writes.integration.mjs`: an injected failure on the adjustment insert rolls back the confirmed month values.
