# Feature: Evolution Dashboard

The Evolution Dashboard is the read-only multi-year analytics view for Gridly. In Spanish UI it appears as `Evolución`.

## Navigation

The main navigation shows `Meses`, `Año`, and `Evolución`.

`Evolución` is always visible and enabled for authenticated users with a configured Gridly year. This is intentional even when there is only one full year, because the Evolution screen is where users can add summary-only historical imports.

The tab links to `/{locale}/evolution`. The year selector is hidden on this route. The dashboard compares all eligible Evolution sources up to the current calendar year by default. A session-only "Include future years" toggle in the dashboard header reveals configured future years when they exist; it resets to off on every page visit and is hidden when no future years are configured.

## Data Loading

The route loads all configured years and all historical imports for the authenticated user on the server, without a calendar-year cap. Future configured years are included in the data but hidden by default in the dashboard. The client applies a `year <= calendarYear` filter unless the user explicitly enables the "Include future years" toggle. The route derives compact dashboard metrics from normalized Evolution sources and does not reuse `YearPageClient`, which is scoped to a single selected year.

If the computed metrics result in fewer than two years, the route still renders. The client dashboard shows an empty state with the historical import action so single-year users can add pre-Gridly history from the same screen.

## Computation Layer

`src/lib/evolution.ts` exports three functions:

**`deriveEvolutionMetrics(sources: EvolutionMetricSource[]): EvolutionYearMetric[]`**

Sorts Gridly and historical sources chronologically and produces one `EvolutionYearMetric` per eligible source supplied by the route. Gridly years without a December month are skipped. `accumulatedInvested` is a running total that carries forward across eligible years in chronological order.

**`summarizeEvolutionMetrics(metrics: EvolutionYearMetric[]): EvolutionSummary`**

Collapses the per-year metrics into a single summary object used by the wealth header and KPI cards:

- `latestFinalBalance`: `finalBalance` of the most recent eligible year.
- `totalSaved`: sum of `savedAmount` across eligible years.
- `averageSavingsPerYear`: mean `savedAmount` across eligible years.
- `averageSavingsRate`: mean `savingsRate` across eligible years with a non-null savings rate (`null` when unavailable).
- `averageInvestmentPerYear`: mean `investedAmount` across all eligible years (including zero-investment years).
- `averageInvestmentRate`: mean `calculateInvestmentRate(investedAmount, totalIncome)` across eligible years with positive income (`null` when unavailable).
- `accumulatedInvested`: `accumulatedInvested` of the most recent eligible year.
- `totalWealth`: latest eligible final balance plus accumulated invested.
- `totalInterestsEarned`: sum of `interestsEarned` across eligible years.
- `topYears`: up to the top 3 years ranked by `savedAmount` descending.
- `topInvestmentYears`: up to the top 3 years with `investedAmount > 0` ranked by `investedAmount` descending (tie-breaker: most recent year).

**`calcEstimatedPortfolioValues(metrics: EvolutionYearMetric[], annualReturnRatePct: number)`**

Returns a per-year array of `{ year, estimatedPortfolioValue }`. For each year Y, `estimatedPortfolioValue` is the sum of all `investedAmount` values up to and including year Y, each compounded forward from its investment year to Y at the given annual rate: `investedAmount * (1 + rate/100)^(Y - investmentYear)`. Used when the user has entered a return rate assumption.

## Metric Definitions (`EvolutionYearMetric`)

- `source`: `gridly` for full Gridly years, `historical` for summary-only imports.
- `startingBalance`: the year's configured starting balance.
- `finalBalance`: December ending balance.
- `savedAmount`: `finalBalance - startingBalance`.
- `investedAmount`: sum of monthly programmed investments plus ungrouped additional expenses marked `isInvestment`, using `totalMonthlyInvestment`. This also feeds accumulated investment, total wealth, investment rates and portfolio projections.
- `accumulatedInvested`: running sum of `investedAmount` up to and including that year.
- `totalIncome`: sum of monthly total income for Gridly years, or `null` for historical imports.
- `totalExpenses`: sum of monthly total expenses for Gridly years, or `null` for historical imports.
- `savingsRate`: `savedAmount / totalIncome`, or `null` when income is zero, negative, or unavailable.
- `interestsEarned`: sum of monthly `interests` for Gridly years, or the entered interest for historical imports.
- `incomeAllocation`: annual `IncomeAllocationSummary` computed by `computeAnnualIncomeAllocation` (`src/lib/income-allocation.ts`) for Gridly years, or `null` for historical imports.

Annual savings intentionally means cash balance growth. Investment remains a separate metric because Gridly counts monthly investment inside expenses.

The chart derives investment rates with `calculateInvestmentRate` from `src/lib/annual-investment-rate.ts`, shared with the annual summary. Evolution passes recorded annual income; the annual summary can additionally include expected income. Null or non-positive income produces `null`, and positive income preserves zero, negative, and above-100% investment rates.

## Historical Imports

Evolution can include both full Gridly years and summary-only historical imports. Historical imports are limited to years before the earliest full Gridly year and are intended for pre-Gridly history. They provide starting balance, final balance, and invested amount, while income, expenses, and savings rate remain unavailable.

## UI Components

| Component | File | Role |
|---|---|---|
| `EvolutionDashboard` | `evolution-dashboard.tsx` | Root client component; owns layout and calls `summarizeEvolutionMetrics` |
| `EvolutionKpiCards` | `evolution-kpi-cards.tsx` | Five summary KPI cards |
| `EvolutionCharts` | `evolution-charts.tsx` | Four charts |
| `EvolutionIncomeAllocation` | `evolution-income-allocation.tsx` | Multi-year average income distribution card and per-year comparison chart |
| `EvolutionDetailTable` | `evolution-detail-table.tsx` | Full year-by-year data table with historical row actions |
| `HistoricalYearDialog` | `historical-year-dialog.tsx` | Add/edit form for summary-only historical imports |

### Tags Dialog

When at least one full Gridly year has tagged or untagged expense data, the dashboard header shows a Tags icon button. The button opens a dialog titled by `Evolution.categoriesTitle` that contains a **year pager** reusing the annual `TagStatRow` and `DrilldownList` UI.

The dialog opens on page 0 — a combined **"Todos los años"** landing page — and subsequent pages show one Gridly year each in ascending chronological order. Navigation uses `‹`/`›` buttons with no wraparound (arrows are disabled at the ends). The dialog resets to the "Todos" page each time it is opened.

The set of years available in the pager respects the dashboard's **"incluir futuros" (`includeFuture`) toggle**: with it off (the default), only years `<= calendarYear` appear; with it on, configured future years appear as well. Historical summary-only imports are always excluded because they do not store entry-level expense or tag data. Gridly years with `totalAdditional === 0` (no tracked spending) are skipped so there are no blank pages.

Each page shows a per-page summary line with total spend and tag count. On the "Todos" page, `DrilldownList` groups expanded entries by year; on per-year pages, it groups by month — identical to the annual Categorías view, including month subtotals when a month contains multiple entries.

**Data flow**: the route passes only `tagYears`, a sorted list of Gridly years with spending, to `EvolutionDashboard`. When the dialog opens or its pager changes, the client requests the selected page from `GET /api/evolution/drilldown?kind=tags&year=all|YYYY&includeFuture=true|false`. The authenticated endpoint computes a single-year page with `computeTagStats`, or merges eligible years with `mergeTagStatsByYear` for the combined page. The client caches fetched pages for the dashboard visit and shows loading and retry states without placing drilldown entries in the initial React Server Component payload.

Grouped expenses are attributed to the group's tag, ungrouped additional expenses use their own tag, and recurring expenses are bucketed by their recurring expense tag.

### Fixed Expenses Dialog

When at least one full Gridly year has non-zero fixed expense data, the dashboard header shows a `LayoutList` icon button. The button opens a dialog titled by `Evolution.fixedExpensesTitle` with the same **year pager** structure as the Tags dialog.

Three rows appear — home expense, net personal spending (budget minus surplus), and aggregated recurring expenses — rendered using `FixedStatRow` (from `src/components/annual/fixed-stat-row.tsx`). Each row shows total, share of fixed spend, and a monthly (or cross-year) drilldown via the existing `DrilldownList` component. Monthly drilldown headers show a subtotal when the month contains multiple visible expense rows. Rows without nonzero monthly entries are omitted. Negative legacy adjustments and categories whose monthly entries cancel to zero remain visible; visual bar widths are clamped to 0–100%. Rows are sorted by total amount descending.

The set of years in the pager respects the `includeFuture` toggle. Historical summary-only imports are excluded. The dialog resets to the combined "Todos los años" page each time it is opened.

**Data flow**: the route passes only `fixedYears`, a sorted list of Gridly years with positive fixed expense data. The client loads the selected page from the same authenticated drilldown endpoint with `kind=fixed`. The endpoint uses `computeFixedStats` for one year and `mergeFixedStatsByYear` for the combined page. Pages are cached for the dashboard visit; future years are filtered on the server unless `includeFuture=true`.

### Total Wealth Header & Investment Return Rate

The main Total Wealth section displays the estimated total wealth on the left and a liquid-vs-invested breakdown on the right (stacking vertically below `lg`), with the annual return rate input in a full-width strip underneath:

- **Left**: `displayedWealth` (`latestFinalBalance + estimatedPortfolioValue` when a return rate is set, or `totalWealth` otherwise) and a descriptive note.
- **Right**:
  - **Liquid cash** (`latestFinalBalance`) with its share of total wealth and a primary indicator dot.
  - **Estimated portfolio / Accumulated investment**: shows `estimatedPortfolioValue` with the raw `accumulatedInvested` amount underneath when a return rate is set, or `accumulatedInvested` when no return rate is set, paired with its share of total wealth and a `chart-2` indicator dot matching the balance chart series.
  - **Allocation bar**: a subtle proportional bar (`bg-primary` for liquid, `bg-chart-2` for invested). Percentages and the bar are hidden when total wealth is non-positive or either component is negative.

The user can enter an annual return rate (%) directly in the bottom strip of the Total Wealth box. The value is persisted in `localStorage` under the key `evolution_return_rate`. When set:

- The Total Wealth figure updates to `latestFinalBalance + estimatedPortfolioValue` (instead of raw `accumulatedInvested`).
- The wealth note changes to describe the assumed rate.
- The right-side invested breakdown switches to **Estimated portfolio**, recalculates the liquid/invested percentages and allocation bar, and displays the raw invested capital underneath.
- The balance chart swaps its accumulated-investment and wealth lines for estimated equivalents.

### KPI Cards

Five cards derived from `EvolutionSummary` in a single 5-column row at `xl` (`grid-cols-2 md:grid-cols-3 xl:grid-cols-5`):

1. **Average Annual Savings** (`averageSavingsPerYear`) — Mean savings across all eligible years, with average savings rate underneath.
2. **Average Annual Investment** (`averageInvestmentPerYear`) — Mean investment across all eligible years (including zero-investment years), with average investment rate underneath.
3. **Best Account Savings Year** (`topYears[0]`) — Year with the highest `savedAmount`, showing generated savings in the note and up to two runner-up years underneath. Displays "Not available" when empty.
4. **Best Investment Year** (`topInvestmentYears[0]`) — Year with the highest positive `investedAmount`, showing invested amount in the note and up to two positive runner-up years underneath. Displays "Not available" when no year has investments.
5. **Total Interest** (`totalInterestsEarned`) — Total interest earned across all eligible years.

### Charts

1. **Final Balance (LineChart)** — Year-over-year trend. Without a return rate: three lines — `finalBalance` (primary), `accumulatedInvested` (teal, dashed), `totalWealth` (orange, dotted). With a return rate: `finalBalance` (primary), `estimatedPortfolioValue` (teal, dashed), `estimatedTotalWealth` (orange, dotted). A legend labels each line.
2. **Savings per Year (ComposedChart)** — `savedAmount` per year (left Y-axis, currency). Bars are green when `savedAmount ≥ 0` and red when negative. Two trend lines share the right percentage Y-axis: `savingsRate` uses `var(--color-chart-3)`, and `investmentRate` uses dashed teal (`var(--color-chart-2)`) with point markers. The chart derives `investmentRate` with the shared `calculateInvestmentRate(investedAmount, totalIncome)` helper using recorded annual investment, independently of portfolio return assumptions. Positive income with zero investment produces 0%; null or non-positive income produces `null`, including historical imports without income data. Rates are not capped at 100%. Both lines use `connectNulls={false}`, and manually supplied historical savings rates remain visible. The legend labels both rates; tooltips format them as localized percentages with one decimal place while savings amounts remain currency values.
3. **Investment per Year (BarChart)** — `investedAmount` per year in primary color.
4. **Interest per year (BarChart)** — `interestsEarned` per year in teal (`chart-2`). The secondary-chart row is a 3-column grid at `lg`.

Y-axes on all currency charts are formatted as `Xk` (thousands). The savings chart has a second right Y-axis formatted as `%` shared by the savings and investment rate lines.

Each chart is hosted in a fixed-height, `min-w-0` frame, and each Recharts `ResponsiveContainer` sets `minWidth={0}` and `minHeight={0}` so responsive grid measurement cannot produce invalid negative dimensions.

### Income Distribution

Between `EvolutionCharts` and `EvolutionDetailTable`, `EvolutionIncomeAllocation` (`src/components/evolution/evolution-income-allocation.tsx`) aggregates visible Gridly years with positive income via `summarizeEvolutionIncomeAllocation` (`src/lib/income-allocation.ts`), respecting the dashboard's `includeFuture` toggle and excluding summary-only historical imports (which lack expense breakdown data):

- **Average income distribution card:** displays the multi-year mean annual share and mean annual amount across eligible Gridly years using the shared `IncomeAllocationContent` component with the same orientative benchmarks (`Home ≤ 30%`, `Discretionary ≤ 30%`, `Recurring` neutral, `Savings & investment ≥ 20%`).
- **Distribution by year chart:** a grouped Recharts `BarChart` comparing each Gridly year's income share across the four buckets, with tooltips showing both percentage and annual currency amount and negative savings & investment bars highlighted in `var(--color-financial-negative)`.

### Detail Table

Displays all `EvolutionYearMetric` fields for each eligible year: source, year, starting balance, final balance, saved amount, invested amount, accumulated invested, interest earned, total income, total expenses, and savings rate. Savings rate is shown as a percentage with one decimal place, or `—` when `null`. Historical rows expose edit and delete actions; full Gridly years remain read-only from this table.

### Empty State

When there are fewer than two metric rows, `EvolutionDashboard` replaces the charts and detail table with an empty state. The header KPIs remain visible, and the empty state explains that a single year is not enough for a useful trend. The primary action opens `HistoricalYearDialog`, letting the user add a summary-only historical import without leaving Evolution.

## Loading State

The Tags and Fixed Expenses dialogs share `DrilldownLoading` while fetching an uncached page. Its three placeholder rows mirror the label, amount, bar, and metadata of the final rows, with a repeating shimmer using the global `shimmer-slide` animation. The decorative shimmer is hidden for `prefers-reduced-motion`; the localized accessible loading status remains available.

`loading.tsx` renders inside `BaseAppShell` so the app background, sticky header, wordmark, and navigation area remain stable while the server loads all years. The skeleton mirrors the final dashboard structure: hero/header copy, total wealth stripe, five KPI cards, the primary balance chart, three secondary charts, and the detail table grid. The three secondary chart placeholders stack in one column on phones and fit within the page gutters.

## Out Of Scope

The first version does not include forecasting, planning controls, scenario comparisons, or export.

## Personal Surplus Classification

Gridly year income excludes personal surplus, which instead reduces personal expenses in the shared month-chain calculation. Cash savings, balances and interests remain unchanged. Savings and investment rates use corrected income. Fixed-spending drilldowns include negative legacy adjustments across individual and combined years, even when the grand total is zero or negative. Historical summary-only imports remain unchanged.
