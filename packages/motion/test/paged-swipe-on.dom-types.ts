/**
 * Type-only (compiled on its own by `tsconfig.dom.json`, never run): the driver's shapes take the browser's own
 * objects, so a host passes a real element and `window` with no cast. Only this program has lib.dom.
 */
import {
  dispatchSwipeMouse,
  pagedSwipeOn,
  SWIPE_MOUSE_EVENT,
  type SwipeElement,
  type SwipeEventTarget,
  type SwipeHost,
  type SwipeMouseDetail,
} from "../browser";
import type { TimerSource } from "../src/clock";

export function onBody(clock: TimerSource): () => void {
  const element: SwipeElement = document.body;
  const host: SwipeHost = window;
  const div: HTMLDivElement = document.createElement("div");
  const target: SwipeEventTarget = div;
  const on = pagedSwipeOn(div, { clock, host });
  const onBodyToo = pagedSwipeOn(element, {
    clock,
    host,
    wheel: true,
    mouse: true,
    config: { thresholds: { mouse: 8, touch: 24, wheel: 24 } },
  });
  const detail: SwipeMouseDetail = { type: "mouse-start", x: 100, y: 200, elapsed: 12 };
  const sent: boolean = dispatchSwipeMouse(target, detail, host);
  void SWIPE_MOUSE_EVENT;
  void sent;
  return (): void => {
    on.dispose();
    onBodyToo.dispose();
  };
}
