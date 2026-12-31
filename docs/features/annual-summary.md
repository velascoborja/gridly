# Feature: Annual Summary

The annual summary is the in-year overview shown at `/{locale}/{year}/summary`. It reuses the same `YearPageClient` state as monthly management, so local month edits and annual setup changes stay reflected in the KPI cards and charts without a full client-side refetch.

`AnnualView` is a separate `next/dynamic` client chunk within `YearPageClient`. Month routes therefore do not include the annual UI or Recharts in their initial JavaScript; opening the summary for the first time renders an in-shell skeleton until the chunk is available. Direct summary visits retain server rendering and load the annual chunk immediately, while later in-year switches reuse the cached chunk and shared `YearData`.

## Year-ended Entry Dialog

When an authenticated user enters through the locale root after a calendar year change, the first visit opens the previous year's [Year Wrapped](year-wrapped.md) experience (stored per user in `users.last_wrapped_year_seen`). Once Wrapped has been seen, if the current calendar year still does not exist, `getAppRedirectPath` opens the latest registered Gridly year's summary instead of January. A past fallback year carries `yearEnded=1`; a future fallback year opens its summary without a year-ended message. With no registered Gridly years, the root retains initial setup. Direct month and summary links retain their normal behavior.

The summary server route validates that the marker accompanies the latest registered year, that the viewed year is past, and that the actual calendar year remains absent. The shared year workspace shows a localized dialog over the summary explaining that the displayed year has ended and the current year has not been created. Its actions are:

- **Create the current year:** Opens guided setup with the new year's current month as its post-creation destination. Navigation provides immediate loading feedback and uses localized routing.
- **Continue in the displayed year:** Dismisses the dialog and leaves the summary and normal editing/navigation available. Escape and outside dismissal have the same effect.

The client consumes only the transient marker with `window.history.replaceState`, preserving other query parameters and avoiding a data reload. Dismissal is local state, with no local-storage or session-storage preference: local view changes, history restores, and reload after consumption do not reopen it. A new entry through the root can show it again while the current year is still absent. Creating a new year remains an explicit setup submission, never a side effect of showing the dialog.

For accounts missing several calendar years, the primary action offers the actual calendar year. The latest registered predecessor supplies the linked starting balance, setup defaults, and recurring entries without creating intermediate years. See [Year Settings & Setup](year-settings.md#allowed-years-and-calendar-catch-up).

## Hero KPI Card

The main card shows three primary metrics side by side (`md:grid-cols-3`): final balance, total savings, and total invested for the selected year.

- **Final balance:** December ending balance, adjusted by expected entries when any are present.
- **Total savings:** Sum of savings across months with activity, adjusted by expected entries when any are present.
- **Total invested:** Sum of programmed monthly investments and ungrouped additional expenses marked `isInvestment` across all loaded months via `totalMonthlyInvestment`, styled with the brand primary tone rather than positive/negative cashflow colors. Its badge reports the invested-month count; when additional investments exist (`additionalMonthlyInvestment !== 0`), a detail divider below the month count splits scheduled vs. extra contributions.
- **Expected entries:** Stored in browser local storage per account and year and displayed as estimate annotations in the hero card. Public demo projections use a separate namespace, and account projection keys are cleared after logout or account deletion.

### Savings Rate

Below the Total savings description, the card shows the annual savings rate with one localized decimal place, replacing the active-month count. Its label is muted; the percentage uses positive, negative, or neutral comparison colors. When expected entries exist, the label explicitly identifies the rate as estimated, followed by the base savings amount without expected entries.

The numerator is the displayed total savings, including expected income minus expected expenses. The denominator is the sum of `totalIncome` across all loaded months, including configured future months, plus expected income. Expected expenses only affect the numerator. The starting balance is not income, and investment remains an expense rather than being added back to savings, matching Evolution's cash savings definition.

`src/lib/annual-savings-rate.ts` provides the pure ratio calculation and localized percentage formatter. Zero or negative adjusted income produces `null`, displayed as `—`; zero savings with positive income displays 0.0%, and negative rates or rates above 100% are preserved. The rate is an annual aggregate, not an average of monthly percentages.

`KpiCards` derives the value directly from its existing props during render, so edits to months, annual setup, and expected entries update it immediately without additional requests or stored state. Without expected entries, its displayed rate matches Evolution for the same full year.

### Investment Rate

Below the Total invested description in its own Hero column, the card shows the annual investment rate. It uses the same localized one-decimal percentage format, muted label, and positive/negative/neutral value colors. The label becomes estimated whenever expected entries are present (because expected income adjusts the denominator).

The numerator is the sum of programmed investments and ungrouped additional expenses marked `isInvestment` across all loaded months, including configured future months. The Total invested KPI and its invested-month count use the same shared `totalMonthlyInvestment` helper. The denominator is the same adjusted annual income used by the savings rate, including expected income when expected entries exist. Expected expenses do not affect the investment rate. `src/lib/annual-investment-rate.ts` exports `calculateInvestmentRate`, shared with Evolution's chart; without expected entries, both screens show the same investment rate. Income that is null, zero or negative produces `null`, displayed as `—`; zero investment with positive income displays 0.0%, and negative rates or rates above 100% are preserved. The value is derived during render, so edits update it immediately without additional requests or stored state.

## Supporting KPI Card

Beside the Hero card (`xl:grid-cols-[minmax(0,1.8fr)_minmax(18rem,0.85fr)]`), the neutral supporting card displays three rows:

- **Savings + investment:** `displayedTotalSavings + totalInvestment` (with an `*` estimate marker when expected entries exist), together with the combined rate over adjusted annual income (`calculateSavingsRate(displayedCombinedSavingsAndInvestment, adjustedTotalIncome)`). This surfaces total annual wealth retained (cash savings plus investments) even when heavy investment lowers cash savings.
- **Average savings:** Mean monthly savings across active months and the best month amount.
- **Interest earned:** Total interest earned across the year and the number of months with positive interest.

## Comparison Lines

The hero KPI card adds extra context from Evolution metrics:

- Under **Total savings**, the card shows the difference versus the previous available year and versus the multi-year average.
- Under **Final balance**, the card shows the percentage change versus the previous available year.
- Comparison line labels stay muted; only the amount or percentage fragment receives the green/red/neutral comparison color.
- The previous baseline prefers the exact previous calendar year. If it does not exist, Gridly uses the nearest earlier registered Evolution year. If no earlier year exists, the previous-year line is hidden.
- The average baseline uses all Evolution metrics except the viewed year, including summary-only historical imports.
- If expected entries are present, comparison lines use the same displayed estimate as the large KPI value.
- The final-balance percentage line is hidden when the previous final balance is zero.

Annual savings follows the Evolution definition: cash balance growth, with investment tracked separately because Gridly counts monthly investment inside expenses.

The month and summary server routes load this comparison context through `getAnnualKpiComparisonContextForUser`. The helper uses four grouped queries for configured years/months, additional-entry totals, recurring-expense totals, and historical summaries. It excludes the viewed year's month-level rows because that year is not part of either comparison baseline, and it does not hydrate full `YearData`, tags, groups, or recurring templates for the other years. The compact calculation shares the same month-chain financial primitive as the full year loader, including automatic and manually overridden interest behavior.

## Fixed Expenses Drilldown

The Fixed expenses dialog groups annual fixed spend into home expense, net personal spending (budget minus surplus), and recurring expenses. Expanding a row shows the chronological monthly drilldown. Month headers show a subtotal when that month contains more than one visible expense row, so recurring-expense months with multiple items can be read without manual addition.

## Monthly Savings Chart

Positioned in the featured primary row (`xl:grid-cols-[minmax(0,1.8fr)_minmax(18rem,0.85fr)]`) aligned with the Hero card above and paired with `AdditionalEntriesAverages` as a two-row lateral card on the right on `xl` (with `AdditionalEntriesAverages` ordered above `SavingsChart` on smaller viewports so all numeric summary cards stay grouped before the charts), the monthly savings chart plots each month's net savings as bars (`maxBarSize={32}` to preserve clean proportions across the wider frame). Positive months stay green and negative months stay red so the savings direction remains the primary signal. `AnnualView` also passes the selected calendar year into `SavingsChart`; when the viewed year matches the browser's current year, the current month bar receives a subtle primary-colored outline and glow, and the tooltip labels it as the current month.

Negative-month abbreviations on the X axis use the same red status color as their bars. This negative-state color takes priority over the primary-colored current-month label, while the small primary dot beneath the label continues to identify the current month.

The chart overlays two lines on the secondary percent axis (right side), matching Evolution: each month's savings rate (`var(--color-chart-3)`, computed via `calculateSavingsRate`) and each month's investment rate (`var(--color-chart-2)`, dashed, computed via `calculateInvestmentRate(totalMonthlyInvestment(m), m.totalIncome)`), with a legend for all series. Months with zero or negative income have no rate and leave a gap (`connectNulls={false}`) instead of plotting 0%. The tooltip shows savings in currency and both rates with one localized decimal place. Both Y axes come from `alignedZeroScales` in `src/lib/dual-axis-ticks.ts` using both rate series on the right axis: they share the same number of evenly spaced ticks and put zero at the same height, so a negative bar and a negative rate always sit below one common baseline. Euro ticks are shown in thousands with up to one localized decimal (for example `1,5k`).

## Monthly Balance Chart

Paired side by side with `InvestmentChart` (`md:grid-cols-2`) below the featured savings row, the month-by-month balance chart (`BalanceChart`) plots each month's ending balance (`var(--color-primary)`). When any month in the year has non-zero investment (`totalMonthlyInvestment(m) !== 0`), it adds a second dashed series (`var(--color-chart-2)`) plotting `endingBalance + cumulativeInvestedInYear` along with a legend, so cash trajectory and cash-plus-year-investment growth can be read together. Its Y axis is derived from the visible range of all plotted series with a small rounded margin, instead of always anchoring at zero, so high-balance years still show monthly movement without excessive empty space below the line.

`AnnualView` passes the selected calendar year into `BalanceChart`, which compares it with the browser's current date to identify the current month. The balance line keeps a single consistent color, while only the current month's dot is emphasized with a subtle animated halo and the tooltip labels it as the current month.

When the viewed year is the current calendar year, the X-axis tick for the current month is also highlighted with primary-colored text and a small dot, so the temporal position remains visible even before reading the line marker.

## Monthly Investment Chart

`InvestmentChart` (`src/components/annual/investment-chart.tsx`) plots each month's investments as bars beside `BalanceChart`. Scheduled monthly investments (`month.investment`) render in `var(--color-primary)`. When any month contains ungrouped additional expenses marked `isInvestment` (`additionalMonthlyInvestment(m) !== 0`), extra contributions stack on top in `var(--color-chart-2)` (`stackOffset="sign"`) and a legend labels both segments; when a year has only scheduled investments, the legend is omitted.

When the viewed year matches the browser's current calendar year, the current month's bar receives a subtle primary outline and halo, its X-axis tick is highlighted with primary text and a dot, and the tooltip labels it as the current month (and includes the combined monthly total when both scheduled and extra amounts are non-zero). Years with zero investment across all 12 months display a concise empty state inside the chart frame.

## Income Distribution

Below the `BalanceChart` and `InvestmentChart` row, `AnnualIncomeAllocationCard` (`src/components/annual/annual-income-allocation-card.tsx`) displays the annual share of income across the four buckets computed by `computeAnnualIncomeAllocation` (`src/lib/income-allocation.ts`): **Home** (`≤ 30%`), **Discretionary** (net personal spending + non-investment additional expenses, `≤ 30%`), **Recurring** (no fixed threshold), and **Savings & investment** (`savings + totalMonthlyInvestment`, `≥ 20%`). It renders a stacked composition bar above a two-column (`md:grid-cols-2`) breakdown via the shared `IncomeAllocationContent` component, updates live from mounted `months` state without extra requests, and works in both editable and demo annual views.

## Personal Surplus Warnings and Adjustments

A localized warning lists every month whose surplus is outside its personal budget. Personal fixed-expense drilldowns use net spending and retain negative legacy adjustments, including categories that cancel to zero across months. Bar widths stay within 0–100%. Months with negative totals or savings remain included in savings KPIs. Income totals and savings-rate denominators exclude personal surplus; cash savings are unchanged.


## Year Movements Screen

The Annual summary's **Yearly movements** button opens a separate read-only screen with all twelve months, a selector for additional expenses or income, annual and monthly totals, peak-month highlights, and entry/group breakdowns. Months start expanded and have sticky collapsible headers; savings/loss and ending balance provide secondary context. The screen shares the mounted year data and is also available in the public demo. See [Year Movements](year-movements.md) for calculation scope, routing and interaction details.


From 640px, the movements action is a text-and-icon link without a visible border, background or shadow, retaining keyboard focus feedback. Below 640px it becomes an icon-only link in the action row, including the read-only demo. In editable years, all five icon controls and Export share a single non-wrapping row, with Export filling the remaining width at the same height. Below 480px, Export shows only its download icon while retaining its full localized accessible name and title; spacing between controls reduces to 4px. From 480px, Export also shows its localized label.
