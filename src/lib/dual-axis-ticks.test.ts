import test from "node:test";
import assert from "node:assert/strict";
import { alignedZeroScales } from "./dual-axis-ticks.ts";

function zeroIndex(ticks: number[]) {
  return ticks.indexOf(0);
}

test("aligned scales keep zero on the same tick for both axes", () => {
  const { left, right } = alignedZeroScales([-900, 300, 1500, 1200], [-0.27, 0.05, 0.36, 0.33]);
  assert.equal(left.ticks.length, right.ticks.length);
  assert.ok(zeroIndex(left.ticks) > 0);
  assert.equal(zeroIndex(left.ticks), zeroIndex(right.ticks));
  assert.ok(left.domain[0] <= -900 && left.domain[1] >= 1500);
  assert.ok(right.domain[0] <= -0.27 && right.domain[1] >= 0.36);
});

test("a negative-only series on one axis still aligns zero with a positive-only series", () => {
  const { left, right } = alignedZeroScales([500, 800], [-0.1, -0.2]);
  assert.equal(zeroIndex(left.ticks), zeroIndex(right.ticks));
  assert.ok(right.domain[0] <= -0.2);
  assert.ok(left.domain[1] >= 800);
});

test("all-positive data starts both axes at zero and ignores null rates", () => {
  const { left, right } = alignedZeroScales([0, 1200, 2000], [null, 0.2, 0.31]);
  assert.equal(left.domain[0], 0);
  assert.equal(right.domain[0], 0);
  assert.ok(left.domain[1] >= 2000);
  assert.ok(right.domain[1] >= 0.31);
});

test("empty data falls back to the given steps", () => {
  const { left, right } = alignedZeroScales([], [null, null], { left: 500, right: 0.1 });
  assert.deepEqual(left.ticks, [0, 500, 1000, 1500, 2000]);
  assert.deepEqual(right.ticks, [0, 0.1, 0.2, 0.3, 0.4]);
});
