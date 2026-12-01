import assert from "node:assert/strict";
import test from "node:test";

const loadSwipe = () => import(new URL("./mobile-swipe.ts", import.meta.url).href);

test("swipe axis waits for enough movement and prefers vertical when ambiguous", async () => {
  const { getSwipeAxis } = await loadSwipe();

  assert.equal(getSwipeAxis(4, 3), null);
  assert.equal(getSwipeAxis(-30, 6), "horizontal");
  assert.equal(getSwipeAxis(20, 18), "vertical");
  assert.equal(getSwipeAxis(2, 40), "vertical");
});

test("drag offset follows the finger and resists towards a missing month", async () => {
  const { getSwipeDragOffset } = await loadSwipe();

  assert.equal(getSwipeDragOffset(-120, { canGoPrevious: true, canGoNext: true }), -120);
  assert.equal(getSwipeDragOffset(80, { canGoPrevious: true, canGoNext: false }), 80);
  assert.equal(getSwipeDragOffset(100, { canGoPrevious: false, canGoNext: true }), 20);
  assert.equal(getSwipeDragOffset(-600, { canGoPrevious: true, canGoNext: false }), -48);
});

test("release direction ignores short slow drags and maps left and right swipes", async () => {
  const { getSwipeReleaseDirection } = await loadSwipe();

  assert.equal(getSwipeReleaseDirection({ deltaX: 0, velocityX: 0 }), null);
  assert.equal(getSwipeReleaseDirection({ deltaX: -40, velocityX: -0.1 }), null);
  assert.equal(getSwipeReleaseDirection({ deltaX: -92, velocityX: 0 }), "next");
  assert.equal(getSwipeReleaseDirection({ deltaX: 92, velocityX: 0 }), "previous");
});

test("a quick flick commits with less distance and a flick back cancels", async () => {
  const { getSwipeReleaseDirection } = await loadSwipe();

  assert.equal(getSwipeReleaseDirection({ deltaX: -30, velocityX: -0.8 }), "next");
  assert.equal(getSwipeReleaseDirection({ deltaX: 30, velocityX: 0.8 }), "previous");
  assert.equal(getSwipeReleaseDirection({ deltaX: -120, velocityX: 0.6 }), null);
});
