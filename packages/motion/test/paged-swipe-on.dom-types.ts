/// <reference lib="dom" />
/**
 * Type-only (compiled by the test typecheck, never run): the driver's shapes take the browser's own objects, so a
 * host passes a real element and `window` with no cast. lib.dom is referenced here only; the library builds without it.
 */
import { pagedSwipeOn, type SwipeElement, type SwipeHost } from "../browser";
import type { TimerSource } from "../src/clock";

export function onBody(clock: TimerSource): () => void {
  const element: SwipeElement = document.body;
  const host: SwipeHost = window;
  const div: HTMLDivElement = document.createElement("div");
  const on = pagedSwipeOn(div, { clock, host });
  const onBodyToo = pagedSwipeOn(element, { clock, host, wheel: true });
  return (): void => {
    on.dispose();
    onBodyToo.dispose();
  };
}
