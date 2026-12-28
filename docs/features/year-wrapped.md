# Feature: Year Wrapped

Year Wrapped (`/{locale}/{year}/wrapped`) is a full-screen, story-style interactive recap of a completed Gridly year. It opens automatically the first time an authenticated user enters Gridly through the locale root (`/`, including the PWA `start_url`) after a calendar year change, and can be replayed at any time from the Annual Summary of any completed past year.

## Automatic Entry & Persistence

Seeing the Wrapped is tracked per user in Postgres via `users.last_wrapped_year_seen` (`drizzle/0014_wrapped_year_seen.sql`), so dismissal synchronizes across devices.

`getAppRedirectPath` in `src/lib/server/year-data.ts` loads the user's Gridly years and `lastWrappedYearSeen` in parallel and delegates to the pure `resolveAppRedirectPath` / `shouldAutoOpenWrapped` helpers in `src/lib/server/year-navigation.ts`:

- **Target year:** strictly `previousYear = currentYear - 1`.
- **Window:** active during Q1 (`currentMonth <= 3`, whether or not `currentYear` was already created) or at any point in the year while `currentYear` has not yet been created (`!userYears.includes(currentYear)`). This prevents active users in late-year rollouts from receiving a stale recap of an older year while still ensuring late-arriving users who have not created the new year see it.
- **Trigger:** when `inWrappedWindow`, `userYears.includes(previousYear)`, and `lastWrappedYearSeen === null || lastWrappedYearSeen < previousYear`, `/` redirects to `/{previousYear}/wrapped?auto=1`.
- **Marking seen:** when `YearWrappedClient` mounts in auto-entry mode (`auto=1`), it sends `POST /api/years/[year]/wrapped/seen` (`keepalive: true`) and cleans the transient `?auto=1` query parameter with `window.history.replaceState`. The endpoint authenticates the user, verifies ownership of the past year, and performs a monotonic SQL update (`GREATEST(COALESCE(last_wrapped_year_seen, 0), year)`) so replaying older years never regresses the stored watermark.
- **Coexistence with Year-ended Entry Dialog:** once `last_wrapped_year_seen` records `previousYear`, subsequent visits to `/` skip Wrapped. If `currentYear` still does not exist, `/` falls back to `/{latestYear}/summary?yearEnded=1` and shows the existing `YearRolloverDialog`. If `currentYear` exists, `/` opens `/{currentYear}/{currentMonth}`.

## Manual Replay & Eligibility

- The route `/{locale}/{year}/wrapped` requires authentication (`requireSessionUser`) and ownership of `year`.
- Completed past years (`year < currentCalendarYear`) are always eligible, and the current calendar year becomes eligible as soon as December begins (`year === currentCalendarYear && currentMonth === 12`) via `isYearEligibleForWrapped`. Earlier months of the current year and future years redirect to `/{year}/summary`.
- Previewing the current year in December never writes `last_wrapped_year_seen`, so the automatic New Year reveal still triggers on the first visit in January once the year has closed. Its final slide already targets `calendarYear + 1` (offering **Create {nextYear}** if not created yet).
- In `KpiCards` (Annual Summary), editable eligible years display a localized **Wrapped {year}** link alongside Yearly movements on desktop and above the icon toolbar on mobile (keeping the 5-icon + Export row intact at 375px).

## Data Engine & Chapters

`computeYearWrapped` in `src/lib/wrapped.ts` derives all metrics purely from `YearData` and `AnnualKpiComparisonData`, reusing `calculateSavingsRate`, `calculateInvestmentRate`, `totalMonthlyInvestment`, `computeTagStats`, and `computeFixedStats` so numbers match the Annual Summary and Evolution screens:

1. **Intro (`intro`):** editorial typographic cover with monumental closing year display, headline, and hairline-divided active months and additional entries ledger.
2. **Overview (`overview`):** monumental closing balance with inline signed delta and growth rate, followed by a hairline-divided ledger for total savings (with monthly average) and savings rate (with a linear proportion bar), plus inline comparisons vs previous year and multi-year average.
3. **Monthly rhythm (`rhythm`):** full-width unboxed interactive 12-month savings bar chart (hover, focus, or tap any month to inspect income, expenses, net savings, and savings rate while pausing auto-advance), best month, and longest consecutive positive-savings streak (2+ months).
4. **Cashflow (`cashflow`):** proportional total income vs total expenses bars, an interactive expense-mix segmented bar with unified hairline breakdown rows (fixed, non-investment variable, and investment), plus extra payslips and personal budget surplus callouts when present.
5. **Wealth (`wealth`, conditional):** shown when total investment or interest earned is greater than zero; displays total invested, investment rate, invested months, interest earned, and a matte highlight band for combined cash savings + investment.
6. **Spending (`spending`, conditional):** shown when tagged expenses or a variable expense highlight exist; displays top 4 tags in a ranked hairline table with expandable top 3 entries per tag, plus a matte highlight block for the largest single non-investment expense or expense group of the year.
7. **Summary & Next Step (`summary`):** Swiss-editorial poster card miniature matching the PNG export, PNG download/share, replay action, and context-aware primary CTA:
   - Missing current year: **Create {currentYear}** linking to `/setup/{currentYear}?redirect=/{currentYear}/{currentMonth}` with `useLinkStatus` loading feedback, plus secondary link to `{year}` summary.
   - Existing current year (auto entry): **Go to {currentYear}** (`/{currentYear}/{currentMonth}`) plus secondary link to `{year}` summary.
   - Manual replay: **Back to {year} summary** plus secondary link to `{currentYear}`.

## Interactive Controls, Motion & PNG Export

- Stories support segmented progress taps, optional auto-advance (10s per chapter, paused on final slide, on user interaction including month bar hover/focus/tap, or under `prefers-reduced-motion: reduce`), keyboard navigation (`ArrowLeft`, `ArrowRight`, `Space`, `Escape`), live 1:1 finger-tracked touch swipe gestures (via `src/lib/mobile-swipe.ts`), and left/right edge taps on touch screens.
- Visual tokens and Lead → Support motion keyframes live in `src/app/globals.css` (`.surface-wrapped-stage`, `.surface-wrapped-card`, `--wrapped-bg`, `--wrapped-surface`, `--wrapped-track`, and `wrapped-*` keyframes using `--ease-out`), using matte stepped dark surfaces (zero glassmorphism, glowing orbs, or floating particles) with full `prefers-reduced-motion` degradation.
- `renderWrappedCardPng` in `src/lib/wrapped-card-canvas.ts` renders a 1080×1350 Swiss-editorial PNG summary poster natively with the browser Canvas 2D API (no external dependencies), reading live CSS custom properties from `document.documentElement` and drawing the official Gridly monogram path for direct download (`gridly-wrapped-{year}.png`) or Web Share API sharing on supported mobile browsers.
