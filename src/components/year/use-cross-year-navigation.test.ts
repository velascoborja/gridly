import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const hookSource = readFileSync(
  new URL("./use-cross-year-navigation.ts", import.meta.url),
  "utf8",
);
const yearClientSource = readFileSync(
  new URL("./year-page-client.tsx", import.meta.url),
  "utf8",
);
const overviewSource = readFileSync(
  new URL("../monthly/month-overview.tsx", import.meta.url),
  "utf8",
);
const esMessages = JSON.parse(
  readFileSync(new URL("../../../messages/es.json", import.meta.url), "utf8"),
);
const enMessages = JSON.parse(
  readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8"),
);

test("useCrossYearNavigation transitions across years without routePrefix or router.refresh", () => {
  assert.match(hookSource, /import \{ useRouter \} from "@\/i18n\/routing"/);
  assert.match(hookSource, /useTransition/);
  assert.match(hookSource, /router\.push\(buildYearMonthHref\(undefined, target\.year, target\.month\)\)/);
  assert.match(hookSource, /router\.push\(buildYearMonthHref\(undefined, year, month\)\)/);
  assert.doesNotMatch(hookSource, /router\.refresh\(\)/);
  assert.match(hookSource, /event\.key === "Escape"/);
  assert.match(hookSource, /YEAR_STEP_CONFIRM_WINDOW_MS/);
});

test("YearPageClient wires cross-year keyboard shortcuts with key-repeat guard and clears pending state on overlays", () => {
  assert.match(yearClientSource, /useCrossYearNavigation/);
  assert.match(yearClientSource, /resolveCurrentMonthJump/);
  assert.match(yearClientSource, /navigateToYearMonth\(target\.year, target\.month\)/);
  assert.match(yearClientSource, /resolveMonthStep/);
  assert.match(yearClientSource, /if \(e\.repeat\) return;/);
  assert.match(yearClientSource, /triggerYearBoundaryStep\(step\.direction, "keyboard"\)/);
  assert.match(yearClientSource, /clearPendingYearStep\(\)/);
  assert.match(yearClientSource, /onYearBoundaryStep=\{triggerYearBoundaryStep\}/);
  assert.match(yearClientSource, /onConfirmYearStep=\{confirmPendingYearStep\}/);
  assert.match(yearClientSource, /onCancelYearStep=\{clearPendingYearStep\}/);
});

test("MonthOverview exposes cross-year boundary buttons, swipe confirmation, and inline status bar", () => {
  assert.match(overviewSource, /onClick=\{\(\) => onYearBoundaryStep\("previous", "button"\)\}/);
  assert.match(overviewSource, /onClick=\{\(\) => onYearBoundaryStep\("next", "button"\)\}/);
  assert.match(overviewSource, /canGoPrevious: Boolean\(previousMonth\) \|\| isPreviousYearArmed/);
  assert.match(overviewSource, /canGoNext: Boolean\(nextMonth\) \|\| isNextYearArmed/);
  assert.match(overviewSource, /onYearBoundaryStep\("next", "swipe"\)/);
  assert.match(overviewSource, /onYearBoundaryStep\("previous", "swipe"\)/);
  assert.match(overviewSource, /role="status"/);
  assert.match(overviewSource, /aria-live="polite"/);
  assert.match(overviewSource, /onClick=\{onConfirmYearStep\}/);
  assert.match(overviewSource, /onClick=\{onCancelYearStep\}/);
});

test("cross-year double-confirmation messages exist in both es and en locales", () => {
  const requiredKeys = [
    "previousYearMonth",
    "nextYearMonth",
    "confirmYearMonth",
    "yearStepConfirmButton",
    "yearStepConfirmKeyboard",
    "yearStepConfirmSwipe",
    "yearStepOpening",
    "yearStepConfirmAction",
    "yearStepCancelAria",
  ];

  for (const key of requiredKeys) {
    assert.equal(typeof esMessages.Monthly.overview[key], "string", `missing es Monthly.overview.${key}`);
    assert.equal(typeof enMessages.Monthly.overview[key], "string", `missing en Monthly.overview.${key}`);
  }
});
