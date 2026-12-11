export interface AxisScale {
  domain: [number, number];
  ticks: number[];
}

const SEGMENTS = 4;

function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const magnitude = 10 ** exponent;
  const fraction = raw / magnitude;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return nice * magnitude;
}

function extent(values: ReadonlyArray<number | null | undefined>) {
  let negative = 0;
  let positive = 0;
  for (const value of values) {
    if (value === null || value === undefined || !Number.isFinite(value)) continue;
    if (value < 0) negative = Math.max(negative, -value);
    else positive = Math.max(positive, value);
  }
  return { negative, positive };
}

function scaleFor(negative: number, positive: number, negativeSegments: number, fallbackStep: number): AxisScale {
  const positiveSegments = SEGMENTS - negativeSegments;
  const step = niceStep(
    Math.max(
      negativeSegments > 0 ? negative / negativeSegments : 0,
      positiveSegments > 0 ? positive / positiveSegments : 0,
    ) || fallbackStep,
  );
  const ticks = Array.from({ length: SEGMENTS + 1 }, (_, i) => Number(((i - negativeSegments) * step).toPrecision(12)));
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks };
}

/**
 * Builds two axis scales with the same number of evenly spaced ticks and the
 * zero line at the same height, so a bar series and a ratio line plotted on
 * separate axes share one visual baseline.
 */
export function alignedZeroScales(
  left: ReadonlyArray<number | null | undefined>,
  right: ReadonlyArray<number | null | undefined>,
  fallbackSteps: { left: number; right: number } = { left: 1, right: 1 },
): { left: AxisScale; right: AxisScale } {
  const l = extent(left);
  const r = extent(right);
  const share = (e: { negative: number; positive: number }) =>
    e.negative + e.positive > 0 ? e.negative / (e.negative + e.positive) : 0;
  const negativeShare = Math.max(share(l), share(r));
  const anyNegative = l.negative > 0 || r.negative > 0;
  const anyPositive = l.positive > 0 || r.positive > 0;

  let negativeSegments = Math.round(negativeShare * SEGMENTS);
  if (anyNegative) negativeSegments = Math.max(1, negativeSegments);
  if (anyPositive) negativeSegments = Math.min(SEGMENTS - 1, negativeSegments);
  if (!anyNegative) negativeSegments = 0;

  return {
    left: scaleFor(l.negative, l.positive, negativeSegments, fallbackSteps.left),
    right: scaleFor(r.negative, r.positive, negativeSegments, fallbackSteps.right),
  };
}
