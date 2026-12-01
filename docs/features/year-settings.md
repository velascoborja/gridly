# Feature: Year Settings & Setup

This document describes how years are created, configured, and managed in Gridly.

## Year Creation Flow

Years are created through a guided setup process located at `/setup/[year]`.

1. **Setup Page:** `src/app/[locale]/setup/[year]/page.tsx` serves the setup form.
2. **Client Component:** `src/components/setup/setup-page-client.tsx` handles the form state and submission.
3. **Server Action:** `createAndPrefillYear` in `src/lib/server/actions/years.ts` validates ownership, inserts the year configuration, stores recurring expense templates, initializes all 12 months, copies recurring expenses into each month, propagates carry-over, and revalidates the app layout.
4. **Return Navigation:** The navigation create-year entry point includes a `redirect` query pointing to the current month or annual summary route. The year-ended dialog instead points this return target to the current month of the new calendar year. Navigation components use `buildSetupHrefFromPathname` from `src/lib/year-routes.ts` to derive this redirect from the current browser pathname at click time. This ensures that even if the user has navigated locally (via `pushState`), the setup flow returns them to the exact view they were looking at. After the Server Action completes, the setup client performs a hard navigation to the localized redirect target.

The setup screen is a single-page guided workspace. Desktop layouts use a left section stepper, central grouped setup form, and sticky year preview panel. Mobile layouts collapse the stepper into a horizontal section row and render the preview as a normal review block near submission. The mobile stepper sticks to the top on an opaque setup-background band so scrolled form content does not show through above or behind the toolbar. The mobile stepper selects Starting point when entering mobile mode, then scroll-linked active-step selection follows the first setup card that is fully visible in the viewport; desktop keeps the stepper as navigation and completion status without changing the selected tab while scrolling.

## Allowed Years and Calendar Catch-up

Years are created explicitly; crossing January 1 does not insert a new year. Desktop and mobile creation controls offer `max(current calendar year, latest registered Gridly year + 1)`. Summary-only historical imports do not determine this target.

For an account with existing Gridly years, guided setup, its Server Action, and `POST /api/years` allow either the immediate successor of the latest registered year or the current calendar year when it is later than that latest year. The server obtains the calendar year from its own date, never from the requested year. First-year setup retains its existing behavior. Other forward jumps and creation before or within the existing chain remain unavailable.

For example, with 2025 as the latest registered year in calendar year 2028, the default action offers 2028, while `/setup/2026` still allows the immediate successor. Creating 2028 does not create 2026 or 2027, and those skipped years cannot subsequently be backfilled through this creation flow. Setup prefills configuration and recurring expense templates from 2025, and its starting balance remains linked to December 2025. No data or interest is synthesized for the missing calendar years. See [Yearly Carry-over](balance-carry-over.md).

The REST request and success response shapes are unchanged; only the allowed-year rule expands. REST creation still requires the separate prefill request below to create months.

## Setup Layout

The creation screen groups setup fields by financial purpose:

- **Starting point:** `startingBalance`, including a locked derived state when the balance comes from the previous year. For every later year, the server derives this value from the predecessor regardless of the value submitted by the client.
- **Income:** `estimatedSalary`, `hasExtraPayments`, and `estimatedExtraPayment`.
- **Monthly plan:** `monthlyHomeExpense`, `monthlyPersonalBudget`, and `monthlyInvestment`.
- **Growth:** `interestRate`, exposed through a collapsed disclosure that users expand only if they want to set it.
- **Recurring expenses:** the year recurring expense template editor.
- **Review and create:** final error handling, live preview, and submit action.

The live preview is derived only from local form state. It shows the starting balance, monthly income, planned expenses, monthly investment, estimated monthly savings before interest, extra-pay status, and a reminder that recurring templates are copied into all 12 months. It does not add fields to the creation payload.

The create button is enabled only when the required setup sections are ready: Starting point, Income, and Monthly plan. Growth and recurring expenses remain optional for submission.

Currency labels on the setup page omit unit suffixes, while placeholder hints show the Euro symbol after the example amount. Editable setup currency inputs keep the numeric text in form state and show an in-input Euro suffix once the user enters a value. Recurring expense template amount inputs show the Euro suffix as soon as the amount field is editable. Setup amount inputs sanitize typed or pasted text through `sanitizeNumericInput`, keeping only digits plus `,` and `.` decimal separators before storing the value. `parseLocalizedNumber` converts localized input text back to a number for the live preview and `createAndPrefillYear` payload. The interest rate remains a percentage input inside a collapsed disclosure; when copied from the previous year, the stored decimal is converted to a locale-formatted percentage rounded to two decimals and shown with an in-input `%` suffix. Leaving it blank during setup stores `0`.

The section stepper derives completed state from local form readiness and only includes the setup sections that users need to navigate: Starting point, Income, Monthly plan, and Recurring expenses. Readiness uses `hasSetupFieldValue`, so any non-empty input, including `0`, counts as entered data. Starting point is complete once the editable starting balance is filled or when the balance is derived from the previous year. Income requires salary and, when extra pays are enabled, the extra-pay amount. Monthly plan requires only the three monthly currency values. Recurring expenses are optional, so the stepper marks that item with a neutral dashed treatment while empty, then switches to the green completed state once at least one recurring expense exists.

When the starting balance is derived from the previous year, the setup input is read-only and displays a locale-formatted Euro amount via `formatCurrency` (for example, `1.234,56 €` in `es`). Submission still sends the numeric carry-over value, not the formatted string.

The server remains authoritative for later-year creation: `createAndPrefillYear` and `POST /api/years` derive the starting balance from the latest existing year. After insertion they propagate from that predecessor so a concurrent predecessor update cannot be missed.

The HTTP API keeps a two-step creation contract:

1. `POST /api/years` creates the year configuration and recurring expense templates. It does not create month rows. Carry-over can still update this new year because propagation does not request a snapshot from the final destination.
2. `POST /api/years/[year]/prefill` creates all 12 months and their recurring expense copies, then propagates the completed month chain into any later years.

The guided setup Server Action performs the equivalent configuration, template, and month initialization work in one invocation for the UI; this does not change the two-step contract exposed by the Route Handlers.

## Navigation & Workspace Model

Gridly employs an "In-Year Workspace" model to manage the complex financial state of a year:

- **Unified Client Shell:** Both monthly and annual summary pages delegate rendering to `YearPageClient`. This component owns the current `YearData` and manages local navigation.
- **Pure Local Navigation:** Switching between months or views (summary/settings) uses `window.history.pushState()`. This avoids server-side data refetching, allowing the UI to remain responsive and preserve unsaved client-side recalculations.
- **Route Synchronization:** The `YearPageClient` listens for `popstate` events and uses `parseYearRoutePathname` from `src/lib/year-routes.ts` to keep the UI tabs and the URL in sync.
- **Server Navigation:** Changing the *year* (e.g., from 2024 to 2025) or going to the landing page uses standard Next.js router transitions, as these require entirely new data sets or different layouts.
- **Default entry:** The locale root opens the current month when the calendar year exists. Otherwise it opens the latest registered year's annual summary; when that year is in the past, it includes the transient `yearEnded=1` marker for the [year-ended dialog](annual-summary.md#year-ended-entry-dialog). With no registered years it opens initial setup. Direct month and summary links are not redirected by this rule.
- **Current Year Marker:** When more than one year is available, `NavSelectors` marks the real calendar year in the year selector with a localized compact badge (`Nav.currentYear`). The marker is informational only; it does not change the selected year or default routing.

## Configuration Fields (YearConfig)

The following fields define the financial baseline for a year:

| Field | Description | Note |
|---|---|---|
| `startingBalance` | Initial balance at the start of the year. | Only editable for the first year or if no previous year exists. |
| `estimatedSalary` | Expected monthly net income. | Used to prefill monthly `payslip`. |
| `hasExtraPayments` | Boolean indicating if the user receives extra pays (June/Dec). | |
| `estimatedExtraPayment`| Amount for each extra payment. | Used to prefill `additionalPayslip` in months 6 and 12. |
| `monthlyInvestment` | Standard monthly savings/investment goal. | Prefills monthly `investment`. |
| `monthlyHomeExpense` | Standard monthly housing/recurring expenses. | Prefills monthly `homeExpense`. |
| `monthlyPersonalBudget` | Standard monthly discretionary budget. | Prefills monthly `personalExpense`. |
| `interestRate` | Yearly interest rate for savings (decimal). | Optional during setup; blank setup input stores `0`. e.g., `0.02` for 2%. |

## Recurring Expense Templates

Year setup also supports any number of recurring expense templates. These are stored in `year_recurring_expenses` and contain:

| Field | Description |
|---|---|
| `label` | Expense name shown to the user. |
| `amount` | Non-negative monthly amount copied into each month. Client and server reject negative or non-finite values. |
| `sortOrder` | Stable ordering for setup, annual settings, and monthly views. |

During setup, the client sends `recurringExpenses` to `createAndPrefillYear`. The Server Action stores valid templates and then copies them into `monthly_recurring_expenses` for all 12 months.

## Annual Summary & Updates

Once a year is created, its configuration can be modified within the **Annual Summary** view (`src/app/[locale]/[year]/summary/page.tsx`).

- **Component:** `src/components/annual/year-config-form.tsx` allows inline editing of all fields.
- **Layout:** The annual setup dialog groups setup fields into Starting point, Income, Monthly allocation, and Growth assumptions. The form is single-column on mobile and pairs Income with Monthly allocation on larger screens.
- **Scroll Chrome:** The annual setup dialog header is sticky with a translucent blurred card background so metadata and actions remain visible while the form body scrolls underneath.
- **Apply Scope:** The dialog includes an "Apply changes from" selector, defaulting to January. Monthly setup value saves and recurring expense reapplications only overwrite months from the selected month through December. `startingBalance` remains a year-level chain anchor.
- **Apply Scope Validation:** The update APIs accept `applyFromMonth` as an integer from 1 through 12. Omitting it preserves the legacy January default; explicitly invalid values return HTTP `400` before any monthly data is changed.
- **Persistence:** Changes are sent via `PATCH /api/years/[year]`. The route delegates to `updateYearConfig` in `src/lib/server/mutations/years.ts`, which the MCP `update_year_config` tool also uses (see [MCP Server](mcp-server.md#write-tools)).
- **Confirmation:** Before saving any setup value, the form shows a warning that the change will overwrite monthly fixed values from the selected month onward.
- **Cache Refresh:** After a successful save, the client calls `router.refresh()` so route cache restores after visiting setup or another route include the updated annual balance.
- **Side Effects:** Saving a monthly setup value reapplies the annual baseline to the selected apply-from range. The client uses `applyYearConfigToMonth(month, config, applyFromMonth)` for immediate recalculation, and `PATCH /api/years/[year]` persists the same overwrite rules for months in that range:
  - `payslip` = `estimatedSalary`.
  - `homeExpense` = `monthlyHomeExpense`.
  - `personalExpense` = `monthlyPersonalBudget`.
  - `investment` = `monthlyInvestment`.
  - `additionalPayslip` = `estimatedExtraPayment` for June/December when extra pays are enabled, otherwise `0`.
  - Manual override flags for the setup-backed fields are cleared for the selected range.
  - `interestsManualOverride` is reset to `false` so interest follows the current annual rate again.
  - Manual monthly fixed-value edits are overwritten only in the selected range; earlier months keep their existing fixed values. Additional entries and personal remaining values are preserved.

The year-row update, month baseline rewrite, and downstream carry-over run in one database transaction after locking the user row. The month update reads the current values directly from the updated year row, so concurrent field saves serialize and cannot overwrite monthly baselines with an older configuration snapshot.

Annual Summary also includes the recurring expense template editor.

- **Endpoint:** `PUT /api/years/[year]/recurring-expenses`. The route validates the list with `parseRecurringTemplateInputs` before opening the transaction and delegates the rewrite to `replaceYearRecurringExpenses` in `src/lib/server/mutations/years.ts`, shared with the MCP `update_recurring_templates` tool.
- **Identity:** Existing drafts include their template `id`; new drafts use `id: null`. Updates preserve the identity and tag of retained templates even when their label changes. Invalid or stale identities are rejected before any write.
- **Side Effect:** The template list is authoritative. Saving it updates retained templates, adds or removes the remaining templates, then deletes monthly recurring expense rows from the selected apply-from month through December and recreates them from the resulting list. Manual monthly recurring expense edits are overridden only in that range; earlier copies remain linked to retained series.
- **Confirmation:** The UI shows a localized confirmation dialog before applying this overwrite.

## Implementation Details

### Currency Handling
- **Database:** Stored as `numeric(12, 2)` (PostgreSQL).
- **TypeScript:** Converted to `number` for calculations and back to `string` for DB operations.
- **Formatting:** Use `formatCurrency` from `@/lib/utils`.

### Month Prefill Logic
The setup prefill logic in `createAndPrefillYear` follows these rules:
- All 12 months are created.
- `payslip` = `estimatedSalary`.
- `homeExpense` = `monthlyHomeExpense`.
- `personalExpense` = `monthlyPersonalBudget`.
- `investment` = `monthlyInvestment`.
- If `hasExtraPayments` is `true`: Months 6 and 12 get `additionalPayslip` = `estimatedExtraPayment`.
- Every `year_recurring_expenses` row is copied into every month as a `monthly_recurring_expenses` row.
- `POST /api/years/[year]/prefill` propagates the recreated month chain into all downstream year starting balances before returning.

### Interest Calculation
Interests are typically calculated based on the `interestRate` and the monthly balance, unless manually overridden.
When a year setup value is saved from the annual summary, monthly interest overrides are cleared so the updated annual setup controls the projected balance chain.

## Year Deletion

A year and all its data can be permanently deleted from the Year Configuration panel in the Annual Summary.

- **Endpoint:** `DELETE /api/years/[year]`.
- **Ownership:** The API validates that the requesting user owns the year before deleting.
- **Cascade:** Deleting a year cascades to all 12 months, recurring expense templates, monthly recurring expense copies, and additional entries via DB foreign key `onDelete: "cascade"`.
- **Carry-over repair:** After deletion the API finds the nearest preceding year (if any) and calls `propagateYearCarryOver` so that any later years have their starting balances recalculated from the updated chain.
- **UI flow:** Two-step confirmation dialog (identical pattern to account deletion):
  1. **Impact step** — describes what will be deleted irreversibly.
  2. **Typed confirmation step** — user must type the year number (e.g., `2026`) to unlock the final delete button.
- **Post-deletion navigation:** The client navigates to the locale root (`/`), which redirects to the next available year or the landing page.

## Atomic Persistence

Guided setup, REST creation, annual configuration updates, prefill, and year deletion each run their complete database operation and downstream carry-over in one user-serialized transaction. The two-step REST creation contract remains unchanged. Cache invalidation occurs after commit. See [Atomic Financial Writes](financial-transactions.md) for transaction boundaries and verification.

## Personal Budget Conflicts

Before any annual configuration or month write, `PATCH /api/years/[year]` checks the resulting personal budget against the surplus of every stored month from `applyFromMonth` through December. This also applies when another setting triggers reapplication of the existing annual budget. Negative or non-finite budgets, negative surplus, or surplus exceeding the new budget reject the entire operation with HTTP 400, `code: PERSONAL_REMAINING_OUT_OF_RANGE`, and the affected `months` array. Earlier months do not block a later range. This validation runs under the same per-user transaction lock as the writes.

The configuration dialog translates conflicts into month names and preserves the previous configuration, monthly values and save state. Legacy invalid values are preserved until corrected manually; no migration is performed.

## Annually Recurring Additional Investments

When guided year creation copies ungrouped additional entries marked `isRecurring` from the latest registered predecessor, it also preserves `isInvestment`. This uses the same predecessor even when calendar years are skipped; it does not require the preceding calendar year to exist. Copies reopen with `isCompleted: false`, retaining their investment classification and tags. The investment flag alone never schedules or copies an entry.
