export type HorizontalSwipeDirection = "previous" | "next";
export type SwipeAxis = "horizontal" | "vertical";

/** Movement needed before a gesture is locked to one axis. */
const AXIS_LOCK_DISTANCE = 10;
/** A horizontal gesture must be clearly more horizontal than vertical. */
const HORIZONTAL_AXIS_RATIO = 1.2;
/** Distance that commits a month change regardless of speed. */
const MIN_HORIZONTAL_DISTANCE = 64;
/** A quick flick commits with less distance. Velocity is in px/ms. */
const MIN_FLICK_DISTANCE = 24;
const MIN_FLICK_VELOCITY = 0.45;
/** Flicking back against the drag cancels it even past the distance threshold. */
const CANCEL_VELOCITY = 0.3;
/** Dragging towards a month that does not exist only moves a fraction of the finger. */
const EDGE_RESISTANCE = 0.2;
const MAX_EDGE_OFFSET = 48;

/**
 * Locks a gesture to an axis once it has moved far enough. Returns null while
 * the movement is still too small to tell.
 */
export function getSwipeAxis(deltaX: number, deltaY: number): SwipeAxis | null {
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);

  if (Math.max(absX, absY) < AXIS_LOCK_DISTANCE) return null;
  return absX > absY * HORIZONTAL_AXIS_RATIO ? "horizontal" : "vertical";
}

/** Offset applied to the month content while the finger drags it. */
export function getSwipeDragOffset(
  deltaX: number,
  { canGoPrevious, canGoNext }: { canGoPrevious: boolean; canGoNext: boolean }
): number {
  const towardsAvailableMonth = deltaX > 0 ? canGoPrevious : canGoNext;
  if (towardsAvailableMonth) return deltaX;

  return Math.sign(deltaX) * Math.min(Math.abs(deltaX) * EDGE_RESISTANCE, MAX_EDGE_OFFSET);
}

/**
 * Decides, when a horizontal drag ends, whether it moves to another month.
 * Swiping left (negative deltaX) goes to the next month.
 */
export function getSwipeReleaseDirection({
  deltaX,
  velocityX,
}: {
  deltaX: number;
  velocityX: number;
}): HorizontalSwipeDirection | null {
  const distance = Math.abs(deltaX);
  if (distance === 0) return null;

  const dragSign = Math.sign(deltaX);
  const releaseSpeedAlongDrag = velocityX * dragSign;

  if (releaseSpeedAlongDrag <= -CANCEL_VELOCITY) return null;

  const committed =
    distance >= MIN_HORIZONTAL_DISTANCE ||
    (distance >= MIN_FLICK_DISTANCE && releaseSpeedAlongDrag >= MIN_FLICK_VELOCITY);

  if (!committed) return null;
  return deltaX < 0 ? "next" : "previous";
}
