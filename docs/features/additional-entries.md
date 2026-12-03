# Feature: Additional Entries

This document describes how variable income and expenses (Additional Entries) are managed.

## Overview

While `YearConfig` handles recurring fixed costs, `Additional Entries` allow users to track granular transactions throughout the month (e.g., a specific dinner, an unexpected gift, or a one-time repair).

## Data Structure

Each entry consists of:
- `label`: A description of the transaction.
- `amount`: The financial value (stored as numeric in DB).
- `type`: Either `income` or `expense`.
- `isCompleted`: Whether the expected transaction has occurred and is locked from further mutation.
- `isInvestment`: Whether an ungrouped expense is an additional investment. Defaults to `false` for existing entries and clients that omit it.

## Additional Investments

Ungrouped expenses expose an investment action in their create/edit form, including the mobile Actions menu. Saved rows show an `Additional investment` badge beside their description, including in read-only views. Below 640px, the badge shows only its trend icon and the description row stays on one line; its localized label remains available to screen readers and as a title. From 640px upward, the badge also shows the full label. Tags and annual recurrence remain independent. Completed entries must be reopened before changing the flag.

`POST` and `PATCH` accept a boolean `isInvestment`. Non-boolean values, marked incomes, and marked grouped entries return HTTP `400`; invalid combinations use `investment_requires_ungrouped_expense`. Moving a marked expense into a group is blocked in the menu, drag-and-drop, and API until the investment flag is removed. Month moves preserve it. Guided year creation copies it for annually recurring entries.

Marked amounts remain additional expenses in categories, monthly averages and cash-flow totals, while also contributing to investment metrics. Classification-only changes do not propagate cash balances. Saving updates shared year state immediately without refreshing the route, and preserves the draft with a localized error on failure. Apply `drizzle/0006_additional_investments.sql` before deploying code that reads the new column.

## UI & Implementation

- **Components:** `AdditionalEntriesCard` (src/components/monthly/additional-entries-card.tsx) manages the list, creation, editing, deletion, and move affordances for additional entries.
- **Month navigation:** Income and expense cards have distinct month-scoped React keys. Changing months closes add/edit forms, nested group editors, and pending action UI; drafts are not restored on return. Requests already started still finish and update the originating month through the mounted `MonthOverview`, without closing or changing editors in the destination month.
- **Amount inputs:** Creation and edit forms keep the typed amount text in component state, show an in-input Euro suffix as soon as the amount field is editable, and support temporary arithmetic expressions such as `20+30+40`, `(12,50+8,25)*2`, or `100/4`. The UI previews the computed amount while editing, then sends only the evaluated numeric amount to the API. The original expression is not persisted, so later edits start from the stored number.
- **Edit focus:** Clicking an entry description opens the edit row with focus on the description input; clicking the formatted amount opens the same edit row with focus on the amount input. `EntryFormRow` accepts `"label"` or `"amount"` as its edit focus target, and this behavior applies to ungrouped additional income/expenses and grouped expense entries.
- **Mobile keyboard:** `EntryFormRow` amount inputs always use `inputMode="decimal"` to request a numeric keyboard with a localized decimal separator, including expression mode. Arithmetic expressions remain supported through paste or physical keyboards. Description inputs retain the standard text keyboard.
- **API Endpoints:**
    - `POST /api/months/[monthId]/entries`: Create a new entry.
    - `PATCH /api/months/[monthId]/entries/[entryId]`: Edit an entry label/amount or move it to another month by sending `monthId`.
    - `DELETE /api/months/[monthId]/entries/[entryId]`: Remove an entry.
- **Moving Entries:** In editable monthly views, ungrouped additional income and expense rows can be moved to another month in the same year from the entry edit row's "Move to month" menu. Desktop users can also drag an entry onto another month in the month strip. Ungrouped expenses can additionally be dragged onto an eligible expense group in the current month; the existing "Move to group" selector remains available for touch and keyboard use. A grouped entry cannot move independently while retaining its old group: the API requires the request to remove it from the group or assign a group in the destination month. Moving changes ownership only; it does not copy or duplicate the entry.
- **Completion lock:** Incomplete income and expense rows expose the animated open lock as a typed `command` in `EntryFormRow.actions`. Completing an entry optimistically closes its editor and returns it to the resting row, where Delete is replaced by a compact closed lock for direct reopen; this applies to ungrouped and grouped entries. `EntryHeightTransition` measures the editor and resting layouts and interpolates between them for 200ms without delaying the optimistic state. Resting rows keep a stable 40px minimum height and reserve the same amount/action footprints across idle, pending, and confirmation states, preventing late layout shifts. Pending locks stay busy and disabled and replace the lock icon with a centered spinner. After a successful `PATCH`, the shackle animates closed or open for 300ms; a reopened row keeps the temporary open lock until that confirmation ends, then restores its normal action without expanding the editor. Reduced-motion users skip both the height transition and lock articulation. If completion fails, no confirmation animation runs: the prior completion state and open editor are restored through the same reversible height transition so the localized error is visible. Completed rows remain visually muted and cannot be edited, tagged, moved, regrouped, deleted, or dragged until reopened. The API enforces the same rule and returns `409 { error: "completed_locked" }` for blocked mutations.
- **Moving Expense Groups:** A grouped expense collection can be moved as a whole to another month in the same year from the group header's "Move group to month" menu or by dragging the group header onto the target month. The group and all child entries are moved together.
- **Integration:** The sum of all additional income and expenses is automatically factored into the `totalIncome` and `totalExpenses` calculations in `src/lib/calculations.ts`.
- **Carry-over:** Creating or deleting an entry, changing its numeric amount, or moving it to a different month propagates the updated year ending balance into later years. Label, tag, group, recurrence, and completion-only changes do not propagate. Edit forms resend the current amount, so the API compares it numerically with the stored value before deciding whether propagation is necessary.

## Year Summary View

The year summary page displays average additional entries alongside the Balance and Savings charts:
- **Average Additional Expenses per Month:** Total of all additional expenses across all 12 months, divided by 12.
- **Average Additional Income per Month:** Total of all additional incomes across all 12 months, divided by 12.

These statistics appear as two stat cards on the year summary page, providing a quick view of typical monthly variable transactions.

The annual KPI header also includes an **Expected Entries** dialog for temporary, local-only income or expense estimates that adjust the summary projection without writing to the database. The dialog stores entries in account-and-year-scoped `localStorage`, with a separate namespace for public demo data. Logout and account deletion clear the current account's keys as well as obsolete unscoped keys. When no expected entries exist, the dialog renders an explicit empty state with copy pointing users to the add form instead of placeholder skeleton rows, so the empty state is not mistaken for loading.

**Relevant Code:**
- `avgAdditionalEntriesPerMonth()` in `src/lib/additional-entries.ts`: Calculates the yearly average for a given entry type (includes grouped entries for expense type).
- `AdditionalEntriesAverages` component in `src/components/annual/additional-entries-averages.tsx`: Renders the stat cards with currency formatting and tone-coded icon indicators (`financial-negative`/ArrowDownRight for expenses, `financial-positive`/ArrowUpRight for income, neutral/Minus when the value is zero).
- `ExpectedEntriesDialog` component in `src/components/annual/expected-entries-dialog.tsx`: Renders the expected-entry list, empty state, and add/delete controls used by the annual KPI header dialog.

## Expense Groups

Users can group related additional expenses within a month (e.g., "Viaje a Roma"). Groups are expenses-only and per-month.

The collection and item APIs enforce the same model as the UI: grouped entries must have type `expense`, must share the group's `monthId`, and cannot be recurring. Assigning an ungrouped recurring expense to a group clears recurrence. Requests that explicitly combine `groupId` with `type: "income"` or `isRecurring: true` return HTTP `400`.

### Data
- `additionalEntryGroups` table: `id`, `monthId`, `label`, `createdAt`. Cascade-deleted with their month.
- `additionalEntries.groupId` (nullable FK → `additionalEntryGroups`): `null` = ungrouped.
- `MonthData.additionalExpenses` contains only **ungrouped** expenses. `MonthData.additionalExpenseGroups` contains grouped expenses with their entries nested inside.
- Both sets are summed into `totalExpenses` (see `calculations.ts`).

### API
- `POST /api/months/[monthId]/entry-groups` — create a group `{ label }`.
- `PATCH /api/months/[monthId]/entry-groups/[groupId]` — rename `{ label }`, tag `{ label, tagId }`, or move the full group with `{ monthId }`.
- `DELETE /api/months/[monthId]/entry-groups/[groupId]` — delete group and all its entries (DB cascade).
- `PATCH /api/months/[monthId]/entries/[entryId]` — accepts `groupId: number | null` to move an entry into or out of a group.
- Both item `PATCH` endpoints accept `{ isCompleted: boolean }`. Reopening must be sent as the only mutation when the current resource is completed.

### UI
- **`AdditionalEntryGroupRow`** (`src/components/monthly/additional-entry-group-row.tsx`): self-contained collapsed/expanded group row. Owns its own UI state (collapsed, rename, add-entry form, per-entry edit/delete).
- Additional-entry cards stay expanded and interactive in every month. Their temporal context controls presentation only: past months use a faint `month-past` tint and leading edge, the current month uses the standard card surface, and future months use a faint `month-future` tint and leading edge; non-current cards also show their localized status beside the title.
- Groups render above ungrouped entries in `AdditionalEntriesCard`.
- Groups can be moved to another month from the group header. Desktop drag-and-drop and the compact month menu both persist through `PATCH /api/months/[monthId]/entry-groups/[groupId]` with a target `monthId`.
- Creating a group updates the mounted month state immediately. It does not call `router.refresh()`; route restores after leaving and returning to the year workspace reuse the latest local year state (see [Workspace Restores](internationalization.md#workspace-restores)).
- Collapsed state resets on reload (UI-only state, not persisted).
- Group name is editable inline: click the group label to rename, Enter or blur to save, Escape to cancel.
- Deleting a group opens a confirmation dialog listing the group name and entry count.
- Completing a group optimistically collapses it and replaces header Delete with a compact closed lock, making reopen available while collapsed. If completion fails, the group expands again so its localized error is visible; reopening never expands it automatically. The header keeps a uniform 48px minimum height on mobile, tablet, and desktop. Expanded open-lock controls are shown only for incomplete groups, so the completed group has one authoritative reopen action in its header.
- Entries can be moved to/from groups through the row editor's group selector (available in both `AdditionalEntryGroupRow` and `AdditionalEntriesCard`), keeping edit forms focused on label and amount only.
- The shared `EntryFormRow` keeps description and amount on the first line. Its secondary controls use a typed `EntryFormAction[]` contract with `command` and `selector` variants, ordered as tag, recurrence, completion/reopen, month move, and group move. Below 640px every applicable secondary action moves into the localized **Actions** popover; selector actions open inline subviews with a Back control rather than lateral submenus. From 640px upward, the same collection renders as the compact icon row.
- Save and Cancel remain visible together outside the responsive secondary-action container. Editors without secondary actions do not render Actions. Its 36px mobile trigger uses the same neutral treatment for income and expense entries regardless of assigned tags, recurrence, or completion state; active states remain visible on their corresponding menu items instead of changing the full trigger surface. It does not render a separate dot, counter, or badge. The trailing chevron rotates when the popover opens and skips its transition under reduced motion. While an action is pending, a spinner replaces the chevron, the **Actions** label remains visible, `aria-busy` is exposed, and duplicate activation is blocked.
- The popover uses Base UI dismissal and focus management: outside press and Escape close it, focus returns to the mounted trigger, and viewport-based width/height limits keep it usable on narrow screens and with a mobile keyboard.

## Recurring Entries

Any **ungrouped** additional entry (income or expense) can be marked as recurring. When a later year is created through guided setup, all recurring entries from the latest registered predecessor are automatically copied into the same month number in the new year, preserving label, amount, type, `isRecurring = true`, `isInvestment`, and `tagId` (so any assigned tag carries over too). The source is the latest registered year rather than the immediately preceding calendar year: creating 2028 after 2025 copies the recurring entries from 2025 without creating intermediate years. Grouped and non-recurring entries are not copied. The two-step REST creation/prefill contract does not add this guided-only additional-entry copy.

- **Toggle:** A repeat-icon `command` action in the add/edit form marks or unmarks an entry as recurring. The action is not included for entries inside expense groups.
- **Visual indicator:** Recurring entries show an "anual" pill badge after their label in the list view.
- **Amount carry-over:** The amount is read from the source entry at the moment the new year is created (not fixed at time of marking).
- **Schema:** `additionalEntries.isRecurring` (`boolean NOT NULL DEFAULT false` in `src/db/schema.ts`).
- **Year creation hook:** Implemented as step 4b in `createAndPrefillYear` in `src/lib/server/actions/years.ts`. Runs after monthly recurring expenses are linked and before carry-over propagation.
- **Completion reset:** Recurring entries copied into a newly created year always start with `isCompleted = false`, even when the source entry was completed.

## Atomic Persistence

Entry creation, edits, moves, and deletion run in the same transaction as any required carry-over. State/ownership checks run after acquiring the account lock, preventing an edit from using a stale month or group during a concurrent move. Metadata-only edits retain propagation suppression. See [Atomic Financial Writes](financial-transactions.md).


## Year Movements Screen

The Annual summary's **Yearly movements** button opens a separate read-only screen with all twelve months, a selector for additional expenses or income, annual and monthly totals, peak-month highlights, and entry/group breakdowns. Months start expanded and have sticky collapsible headers; savings/loss and ending balance provide secondary context. The screen shares the mounted year data and is also available in the public demo. See [Year Movements](year-movements.md) for calculation scope, routing and interaction details.
