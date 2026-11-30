/**
 * Type-only (compiled on its own by `tsconfig.dom.json`, never run): the driver's shapes take the browser's own
 * objects, so a host passes a real element and `window` with no cast. Only this program has lib.dom.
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
