# Feature: Monthly Management

This document describes the core monthly tracking interface and logic in Gridly.

## Overview

The Monthly View (`/locale/[year]/[month]`) is the primary workspace for users. It allows tracking income, fixed expenses, and monitoring the monthly financial health.

## Key Components

- **Fixed Values Panel (`FixedPlanPanel`):** A single panel with a soft brand-purple diagonal gradient (`bg-linear-to-br from-primary/10 via-primary/5 to-primary/[0.02]`, a faint `border-primary/20` border and `divide-primary/15` dividers, no shadow) holds every fixed value of the month in two columns (expenses | income). On phones the same panel renders inside the fixed-values bottom sheet, where the columns stack with a divider. The additional-entry cards stay elevated white cards, which keeps fixed and variable data visually distinct. The panel has no header or totals footer: month totals already appear in the month summary header.
- **Fixed Expenses Column (`FixedExpensesCard`):** Tracks housing (`homeExpense`), personal budget (`personalExpense`) with its net spending (`personalExpense - personalRemaining`), and investments (`investment`). Each row shows an icon chip through the optional `InlineEditField` `icon` prop.
- **Fixed Income Column (`IncomeCard`):** Displays net salary (`payslip`), extra payments (`additionalPayslip`), and generated interests, each with its icon. The personal surplus (`personalRemaining`) editor remains here with a note explaining that it reduces personal spending, rather than increasing income.
- The net spending and personal surplus notes sit directly below their respective rows, aligned with the field labels in both the desktop panel and mobile sheet.
- **Recurring Expenses Section:** Shows named planned expenses copied from the year template inside the fixed expenses column. Users can edit or delete rows for the current month only.
- **Summary Card:** Provides a real-time breakdown of `Total Income`, `Total Expenses`, and the resulting `Savings`.
- **Month Chain:** Shows the `Starting Balance` (inherited from the previous month) and the `Ending Balance` (starting balance + savings).
- **Year-End Projection:** For January through November, the monthly header shows a subtle projected December balance next to the month status on desktop and underneath it on smaller screens, using the same recomputed month chain.

## Logic & Interactions

### Data Persistence
- Client-side edits to fields (e.g., `payslip`, `homeExpense`) are saved via `PATCH /api/months/[monthId]`.
- Fixed income and expense edit inputs keep numeric text in component state, show an in-input Euro suffix once a value is entered, and sanitize typed or pasted text through `sanitizeNumericInput`, keeping only digits plus `,` and `.` decimal separators before parsing the amount sent to the API.
- Additional income and expense entry amount inputs also accept temporary arithmetic expressions such as `20+30+40`, `(12,50+8,25)*2`, or `100/4`. The expression is evaluated client-side for preview and save, but only the final numeric value is persisted.
- Setup-backed monthly fields track explicit manual override flags: `payslipManualOverride`, `additionalPayslipManualOverride`, `homeExpenseManualOverride`, `personalExpenseManualOverride`, and `investmentManualOverride`. User edits set the related flag to `true`; reset actions clear it to `false`.
- Recurring expense edit/delete operations are saved via `/api/months/[monthId]/recurring-expenses/[entryId]`.
- Additional income and expense entries can be moved between months from the month view. The edit row exposes a "Move to month" menu for touch and keyboard-friendly movement, while desktop drag-and-drop onto a different month tab remains available as a shortcut. Both paths persist through `PATCH /api/months/[monthId]/entries/[entryId]` with a target `monthId`.
- The fixed values panel (`FixedPlanPanel` with `FixedExpensesCard` and `IncomeCard`) follows the same three temporal states. The current month keeps the purple gradient panel and its plain "Gastos fijos" header. Past months use a faint `month-past` tint and border; forecast months use a dashed `month-future` border with a faint `month-future` tint. Both columns stay editable in every month.
- `FixedExpensesCard` compares the month with the annual plan through `buildFixedExpensePlan` (`src/lib/fixed-expense-plan.ts`), using the year config defaults and the year's recurring templates:
  - Home, personal budget and investment count as adjusted only when their `*ManualOverride` flag is set and the value differs from the annual default. Values without the flag are treated as the plan, so months rewritten by an apply-from-month config change are not flagged.
  - A monthly recurring expense counts as adjusted when its amount differs from its linked template. Copies without a template have no plan to compare.
  - **Past months** ("Gastos fijos · real") show the actual fixed total (`homeExpense + net personal + investment + recurring`), the plan total, and the signed difference (red when spending was above plan, green when below). Adjusted rows show their planned amount next to the value ("plan 39,90 €"). The personal budget row shows a spent-of-budget bar with how much was left over (or overspent) instead of the net spending line.
  - **Forecast months** ("Gastos fijos · previstos") show the expected total (personal budget counted in full) and how many values were adjusted from the plan. Values that follow the plan render in `muted-foreground`; adjusted ones keep the foreground color and carry an "Ajustado" mark.
  - The current month shows no plan comparison.
- Additional income and expense cards remain fully expanded and editable across all months while exposing a three-state temporal treatment. Past months use a faint `month-past` tint and border, the current month uses the standard card surface, and future months use a dashed `month-future` border with a faint `month-future` tint, matching the fixed values panel. Past and forecast cards include their localized status beside the title.
- Additional income, expense, and expense-group rows can be completed once the expected transaction occurs. Completing an entry closes its editor through a shared 200ms measured-height transition; completing a group collapses its body. Entry resting rows retain a stable 40px minimum height and identical amount/action footprints across idle, pending, and confirmation states. Failed completion reverses the transition and restores the prior open view so the existing error remains visible, while reopening does not auto-expand. Completed entries replace Delete with a compact closed lock in the resting row, and completed groups use the authoritative header lock. During the optimistic request, a centered spinner replaces the lock icon without changing the action footprint. A successful response then articulates the lock shackle for 300ms; reopening keeps the temporary open lock in place until that confirmation finishes before restoring the normal row or header action. Reduced-motion users receive the final state immediately without height or shackle animation. Group headers keep a uniform 48px height across breakpoints, and a completed group still locks its child entries without overwriting their individual completion state.
- Additional expense groups can also be moved as a whole to another month in the same year. The group header exposes a compact "Move group to month" menu and can be dragged onto a month tab on desktop. The API updates both the group and all child entries to the target month.
- After every successful monthly mutation (fixed values, additional entries, expense groups, moves, completion, and recurring expense edits or tags), `MonthOverview` recomputes the full month chain and lifts the updated `YearData` to `YearPageClient`, preserving the mounted client state while navigating between months. The monthly workspace never calls `router.refresh()`: after an in-year `pushState`, the router URL (`/2026/12`) no longer matches the server-rendered `[month]` segment (`11`), so a refresh would remount the month segment and flash `[month]/loading.tsx`. Freshness after leaving and restoring the route with browser back/forward comes from `YearPageClient`'s `latestLocalYearData` store instead; see [Workspace Restores](internationalization.md#workspace-restores).
- Because the full month chain is recomputed after edits, the projected year-end balance displayed in the month status area updates immediately without switching to the Annual Summary tab.
- The fixed-values show/hide toggle renders both localized labels in the same layout cell and switches visibility only, keeping the month header width stable when the panel is expanded or collapsed.
- On phones (`max-width: 767px`) the fixed-values toggle opens the fixed values panel in a modal bottom sheet (`src/components/ui/sheet.tsx`, built on Base UI Dialog) instead of expanding them inline, so they never stack directly above the additional-entry cards. The sheet title names the month, the body scrolls independently, and Escape, the backdrop or the close button dismisses it. The personal-surplus warning and fixed-save errors are repeated inside the sheet so they stay visible while editing. The keyboard shortcut and `recurring-*` search highlights open the sheet on mobile and the inline panel on larger screens. Pointer events from the sheet are ignored by the month swipe handler. Resizing past the breakpoint closes the sheet and restores the inline panel state. While the on-screen keyboard is open, the sheet stays anchored to the bottom of the screen behind the keyboard; it reads `window.visualViewport` to measure how much of the sheet the keyboard covers, adds that height as bottom padding to the sheet body so every field can be scrolled above the keyboard, and scrolls the body so the focused field sits just above it.
- Each editable month header exposes a Markdown export action. It downloads `GET /api/years/[year]/months/[month]/export`, generating a single-month `.md` file that follows the visible monthly template sections: next-month expenses, fixed expenses, current-month expenses, income, and current balance.
- The UI uses optimistic updates or instant feedback to ensure a smooth experience.

### Month Navigation

- Fixed income, fixed expense, and additional-entry cards are keyed by month ID. Switching months closes their editors and resets local pending/error state, including nested recurring-expense and expense-group editors. Returning to a month opens fresh editors rather than restoring drafts. `MonthOverview` stays mounted: requests already started continue and their callbacks update the originating month and recompute the shared year balances without affecting the destination month's editors. The fixed-values panel's open/closed state and shared tag catalog are preserved.
- Month, summary, and settings switches inside `YearPageClient` update local React state and call `window.history.pushState()`. All URL generation uses the shared utilities in `src/lib/year-routes.ts`. Next.js 16 integrates native history updates with router state, so the URL changes without forcing a new server navigation for each month.
- `YearPageClient` loads `MonthOverview`, `AnnualView`, and `SettingsForm` as separate client chunks. A direct month visit loads the monthly workspace without the annual charts or settings code; the first switch to another view shows an in-shell skeleton while its chunk loads. Switching between months never crosses this lazy boundary because all 12 months reuse the already-loaded `MonthOverview` and in-memory `YearData`.
- Direct month-route loading and the deferred `MonthOverview` chunk reuse the same monthly skeleton. It mirrors the resting workspace with the month strip, KPI header, and two additional-entry cards; fixed-value editors stay absent because the loaded editable view starts with that panel collapsed. The direct route also reserves the final app-header controls to avoid layout shifts during hydration.
- `Cmd/Ctrl+Shift+K` opens a direct month palette from the monthly, annual-summary, or settings view within the loaded year. The palette shows all 12 months before typing, filters localized names by normalized prefix, and routes arrow-key, Enter, or pointer selection through the same local `handleMonthSelect` path.
- Opening or switching to the current calendar year defaults the monthly view to the current calendar month. Opening or switching to any other year defaults to January so historical/future years start from the beginning of that year instead of inheriting today's month.
- The month header is the screen's one dark featured surface. Its gradients (`.surface-hero`, `.surface-hero-past`, `.surface-hero-future`), text, borders, controls and amount colors come from the `hero-*` tokens in `src/app/globals.css`, so the header stays dark in both themes without hex or raw palette classes in the component. KPI labels are sentence case; amounts use `finance-number` at weight 300. The month strip marks active past and future months with the `month-past` / `month-future` tokens.
- When a selected month is not the current calendar month, the month header shows a compact shortcut back to the current month. The arrow points right from past months and left from future months to indicate the direction of travel.
- On mobile viewports, `MonthOverview` also supports horizontal swipe navigation across months, using the same local `onMonthSelect` handler as the month strip so the mounted `YearData` is reused. The swipe area is the month content below the month strip (hero card, alerts and additional-entry cards); the strip keeps its own horizontal scroll. Pointer events that start on interactive elements or inside dialogs/sheets are ignored.
  - The gesture logic lives in `src/lib/mobile-swipe.ts`: `getSwipeAxis` locks the gesture to an axis after 10px (vertical gestures are left to the browser's scroll), `getSwipeDragOffset` moves the content 1:1 with the finger and adds rubber-band resistance towards a month that does not exist (before January, after December), and `getSwipeReleaseDirection` commits after 64px or after a quick flick (≥ 24px at ≥ 0.45px/ms); flicking back against the drag cancels it.
  - Animation: while dragging, the content follows the finger. A committed swipe slides the current month out with ease-in (140ms) and then `onMonthSelect` runs; the new month enters from the opposite side with the app's ease-out curve (240ms). A cancelled swipe settles back to place (200ms). Animations use the Web Animations API directly on the content element, so dragging does not re-render the month. On phones the content wrapper uses `overflow-x: clip` with the page gutter, so the sliding month is clipped at the screen edges instead of widening the page.
  - With `prefers-reduced-motion: reduce`, the content does not move; the month changes on release and fades in.
- Crossing a year boundary from January (`<`, `Cmd/Ctrl+Shift+←`, or swiping right on mobile) or December (`>`, `Cmd/Ctrl+Shift+→`, or swiping left on mobile) steps to December of the nearest earlier registered Gridly year or January of the nearest later registered Gridly year when one exists (historical summary-only years are excluded, and single-year or demo views keep boundary controls disabled). Unlike instant in-year month changes, crossing years requires double confirmation:
  - The first trigger arms a 4-second inline confirmation bar inside the month-strip card (`role="status"`, `aria-live="polite"`) with a trigger-specific prompt, a direct confirm action (`Ir a {year}` / `Go to {year}`), and a dismiss button, while highlighting the boundary chevron.
  - A second trigger within the window (from any of the three controls or the bar's confirm button) initiates the Next.js App Router transition to `/[year]/[1|12]` via `src/components/year/use-cross-year-navigation.ts` (`useTransition`) with immediate pending spinner feedback.
  - On mobile swipe, the first swipe at a year boundary uses rubber-band edge resistance and arms confirmation on release; once armed, a second swipe drags 1:1 and commits the transition while settling the content safely.
  - Held keyboard repeats are ignored at year boundaries, and `Escape`, timeout expiry, switching months/views, or opening search, month navigation, or the AI assistant clears the pending confirmation.
- Direct visits to `/locale/[year]/[month]` and browser back/forward still hydrate from the App Router pages and use `parseYearRoutePathname` from `src/lib/year-routes.ts` to synchronize back into the client state.

### Recurring Expense Behavior

Monthly recurring expense rows live in `monthly_recurring_expenses`.

- Rows copied from the annual template keep `yearRecurringExpenseId`.
- Monthly changes affect only the selected month.
- If the annual template list is later saved from Annual Summary, monthly recurring expense rows from the selected apply-from month through December are replaced from the updated template.

### Interest Calculation
- Monthly interest is calculated based on the `Starting Balance` and the `YearConfig.interestRate`.
- Formula: `(Starting Balance * interestRate) / 12`.
- Users can manually override the interest amount if needed.
- Fixed income and expense fields expose reset actions only when their explicit manual override flag is set. Salary and extra pay reset to the annual setup values, fixed expenses reset to their annual setup values, interest resets to the calculated value and clears `interestsManualOverride`, and personal surplus resets to `0` when it has a non-zero value.

### Spanish Employment Conventions
- **Extra Pays:** In Spain, net salary is often paid in 14 payments. Gridly automatically handles this by prefilling `additionalPayslip` in June (Month 6) and December (Month 12) if the year is configured with extra payments.

## Atomic Persistence

Monthly fixed-field saves and financial mutations commit together with downstream year balances. A failed propagation rolls back the originating change. Mixed metadata/financial handlers also serialize their ownership and state checks within the same account transaction. See [Atomic Financial Writes](financial-transactions.md).

## Personal Budget and Surplus Validation

Editing either `personalExpense` or `personalRemaining` validates the resulting pair inside the financial transaction, before writing. Both values must be finite numbers and satisfy `0 <= personalRemaining <= personalExpense`, including a zero budget. Resetting the budget follows the same validation. Invalid requests return HTTP 400 with `code: PERSONAL_REMAINING_OUT_OF_RANGE` and `months: number[]`; values and override flags remain unchanged. The client shows a localized error and clears pending state while retaining the editor.

Legacy out-of-range values produce a warning above the fixed editors, even when the panel is collapsed. Unrelated monthly fields remain editable; users can correct the pair by changing the budget or surplus. No automatic data repair occurs.

## Additional Investments

Ungrouped additional expenses can be marked as investments when creating or editing them. Desktop forms expose a toggle icon; mobile forms expose the action in the Actions menu. Saved rows display a localized investment badge at both sizes. The flag changes investment analytics without adding a second cash expense. Completed rows must be reopened to change it. Saving shows pending/disabled controls and keeps the draft with a localized error on failure.

## Month Reconciliation

The current calendar month's header (editable views only) also exposes a calculator button that opens the month reconciliation popup: account balances, credit-card debts, the pending next-month home expense, and the month's salary, extra pay and interest prefilled from the forecast, compared live with the month's ending balance. Applying writes the confirmed values as manual overrides and can record the remaining difference as a completed adjustment entry. See [Month Reconciliation](month-reconciliation.md).

## Monthly Stats

Every monthly view (past, current, and future months, in both editable and read-only demo views) exposes a stats icon button in the month header beside the fixed-values toggle. It opens `MonthStatsModal` (`src/components/monthly/month-stats-modal.tsx`) as a centered `Dialog` on desktop (`>= 768px`) and a bottom `Sheet` on mobile (`< 768px`, reusing the `useUsesFixedValuesSheet` breakpoint).

All metrics are derived client-side from the mounted `MonthData` via `computeMonthStats` (`src/lib/month-stats.ts`), without extra API requests or Recharts:

- **Monthly ratios:**
  - **Savings rate:** `calculateSavingsRate(savings, totalIncome)` (`—` when `totalIncome <= 0`), matching Annual Summary and Evolution.
  - **Investment rate:** `calculateInvestmentRate(totalMonthlyInvestment(month), totalIncome)` (`—` when `totalIncome <= 0`), combining programmed monthly investment and ungrouped additional expenses marked `isInvestment`.
- **Income vs. expenses comparison:** pairs `totalIncome` (`bg-financial-positive`) and `totalExpenses` (`bg-financial-negative`) as horizontal bars scaled to `max(max(0, totalIncome), max(0, totalExpenses))`, displays signed net savings in the section header, and reports the expense-to-income ratio (`totalExpenses / totalIncome`, noting when expenses exceed income or when no income is recorded). Months with zero income and zero expenses show a concise empty state.
- **Expense breakdown:** ranks up to five categories (`home`, `personal`, `investment`, `recurring`, `additional`) by descending amount, with a stacked composition bar and per-row proportional bars using the semantic `chart-1`…`chart-5` tokens, followed by the **Fixed vs. variable split** (`homeExpense + (personalExpense - personalRemaining) + investment + recurringExpenses` against all additional expenses) in a two-segment CSS bar.
  - To avoid double-counting `isInvestment` entries, the `investment` row totals `totalMonthlyInvestment(month)` (expanding to list programmed + additional investments when additional investments exist) while the `additional` row excludes `isInvestment` entries, so the five rows always sum to `totalExpenses`.
  - `personal` displays net personal spending (`personalExpense - personalRemaining`) and includes a budget/surplus detail line whenever `personalRemaining !== 0`. It stays visible when a budget is fully offset to zero by its surplus.
  - Multi-item categories (`recurring`, `additional`, and `investment` when additional investments exist) expand inline to list individual items (and groups with entry counts) sorted by descending amount.
  - Legacy negative personal net values are retained in the list with bar widths clamped to `0–100%` and excluded from positive-only stacked segments.
