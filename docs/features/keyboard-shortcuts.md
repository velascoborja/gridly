# Keyboard Shortcuts

Gridly supports keyboard shortcuts for fast navigation and common actions. All shortcuts use `Cmd` (macOS) or `Ctrl` (Windows/Linux).

Shortcuts are suppressed when focus is inside any input, textarea, or select element.

## Global (all pages)

| Shortcut | Action |
|---|---|
| `Cmd+J` | Open / toggle AI assistant |
| `Cmd+1` | Navigate to Meses (month view) |
| `Cmd+2` | Navigate to Años (annual summary) |
| `Cmd+3` | Navigate to Evolución |

`Cmd+J` works on every authenticated page whenever the AI assistant is enabled (`AI_GATEWAY_API_KEY` or Vercel OIDC configured). Tab shortcuts (`Cmd+1/2/3`) respect disabled state: if a historical year is selected, `Cmd+1` and `Cmd+2` are no-ops.

## In-year navigation (Meses, Años, and Ajustes)

| Shortcut | Action |
|---|---|
| `Cmd+K` | Open entry search |
| `Cmd+Shift+K` | Open direct month navigation |
| `Cmd+B` | Jump to current calendar month |

The direct month palette initially displays all 12 localized month names. Typing filters by a case- and diacritic-insensitive prefix, so `ene` or `sep` selects the matching Spanish month while `jan` works in English. Arrow keys move the active result and `Enter` opens it through the existing local month selector.

The entry and month palettes are mutually exclusive. `Cmd+B` switches locally when the active year matches the current calendar year, and navigates to the current calendar year's month when viewing another year (as long as the current calendar year exists as a registered Gridly year).

## Month navigation (Meses view)

| Shortcut | Action |
|---|---|
| `Cmd+Shift+←` | Previous month (from January, December of previous registered year with double confirmation) |
| `Cmd+Shift+→` | Next month (from December, January of next registered year with double confirmation) |

Within a year, `Cmd+Shift+←` and `Cmd+Shift+→` switch months immediately. At a year boundary (January when an earlier Gridly year exists, or December when a later Gridly year exists), the first press arms an inline confirmation prompt for 4 seconds without navigating; pressing again within that window navigates to December of the previous year or January of the next year. Held key repeats (`e.repeat`) are ignored at year boundaries so fast-forwarding through months stops cleanly at January or December. Pressing `Esc`, switching months/views, or opening a palette/assistant cancels the pending confirmation.

## Entries & groups (Meses view)

| Shortcut | Action |
|---|---|
| `Cmd+Shift+E` | Open add expense form |
| `Cmd+Shift+I` | Open add income form |
| `Cmd+Shift+G` | Open create expense group form |
| `Cmd+Shift+.` | Expand / collapse all expense groups |
| `Cmd+.` | Toggle expand/collapse fixed values |

Entry and group shortcuts are no-ops in read-only mode.

`Cmd+Shift+.` expands all groups when any group is collapsed; collapses all when every group is already expanded. It is a no-op when the current month has no expense groups.

## Hold-to-peek command overlay

Holding `Cmd` (macOS) or `Ctrl` (Windows/Linux) alone for 600 ms without pressing another key opens a centered dialog listing only the shortcuts available on the current screen (for example, hiding `Cmd+J` when the AI assistant is disabled, omitting `Cmd+1`/`Cmd+2` on historical years, hiding in-year shortcuts on `/evolution`, `/settings`, and `/help`, and hiding `Cmd+Shift+.` or boundary month steps when unavailable).

Releasing `Cmd`/`Ctrl` closes the overlay immediately. Pressing any other key before the 600 ms threshold cancels the timer so normal shortcuts (`Cmd+K`, `Cmd+C`, etc.) never flash the dialog. While the overlay is open, pressing `Shift` keeps it visible for `Cmd+Shift+...` combos, and pressing any shortcut action key closes the overlay without intercepting the event so the shortcut executes immediately. The overlay is suppressed while focus is inside an editable element or while another dialog/sheet/palette is open, and dismisses defensively on pointer interaction, scroll, window blur, or tab visibility changes.

## Settings reference card

The **Help & shortcuts** (`?section=help`) section of the Settings page (`/settings`) displays a read-only reference card listing all shortcuts grouped by context. It lives in `src/components/settings/shortcuts-card.tsx` and detects the user's OS from `navigator.userAgent` through a hydration-safe client snapshot to display `⌘` (macOS) or `Ctrl` (Windows/Linux). All strings are under the `KeyboardShortcuts` i18n namespace.

## Implementation

Shortcuts are split across five components/modules:

- **`src/components/assistant/assistant-provider.tsx`** — global `Cmd+J` / `Ctrl+J` toggle for the AI assistant across all authenticated pages. Suppressed while focus is in an input, textarea, select, or contenteditable element, and inactive when the assistant is disabled.
- **`src/components/layout/nav-selectors.tsx`** — `Cmd+1/2/3` tab navigation. Lives here so it works on every page, including `/evolution` which has no year-page client.
- **`src/components/year/year-page-client.tsx`** — all remaining shortcuts. Uses `useRef` callbacks registered by child components (`MonthOverview`, `AdditionalEntriesCard`) to trigger imperative actions like opening forms or toggling panels, and delegates cross-year boundary resolution and double confirmation to `src/lib/month-navigation.ts` and `src/components/year/use-cross-year-navigation.ts`.
- **`src/components/search/month-navigation-palette.tsx`** — localized month command palette. It reuses `handleMonthSelect`, so opening a result changes mounted state and calls `window.history.pushState()` without refetching `YearData`.
- **`src/lib/keyboard-shortcuts.ts` & `src/components/layout/command-shortcuts-dialog.tsx`** — pure hold-to-peek state machine and context-aware shortcut filtering, mounted inside `src/components/layout/app-shell.tsx` across all authenticated pages. Uses a non-modal, focus-safe Base UI `Dialog` (`modal={false}`, `initialFocus={false}`, `finalFocus={false}`) so dismissing the overlay on a command key never steals focus from the triggered shortcut's target UI.

`Cmd+Shift+.` uses `toggleAllGroupsRef`, which is wired through `MonthOverview` → `AdditionalEntriesCard`. The card owns the collapsed state for all groups (lifted from `AdditionalEntryGroupRow`) and registers the handler that reads current state and sets all groups expanded or collapsed atomically.
