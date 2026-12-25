/**
 * `@n-uf/motion/browser`: everything that touches a host. The clock on
 * requestAnimationFrame, performance.now and setTimeout, the reduced-motion
 * media query, and the DOM writers: a layout item drawn onto an element's
 * style (`domDrawable`, `layOutBox`, `drawBox`) and FLIP for DOM groups
 * (`flip`, `rectOf`), and the paged swipe on an element (`pagedSwipeOn`: the touch and wheel listeners, the scroll
 * chain, the screen edge, and the nearest swipe that way taking the gesture). The root entry has no host access at all.
 *
 * See docs/motion.md, "Browser".
 */
export { createBrowserClock, prefersReducedMotion } from "./src/browser/browser-clock";
export type { BrowserClockOptions, BrowserHost } from "./src/browser/browser-clock";
export { domDrawable, drawBox, layOutBox } from "./src/browser/dom";
export type { BoxNodes, StyleLike, Styled } from "./src/browser/dom";
export { flip, rectOf } from "./src/browser/flip";
export type { FlipEntry, Measurable, RectLike } from "./src/browser/flip";
export {
  canScrollFurther,
  dispatchSwipeMouse,
  pagedSwipeOn,
  SWIPE_EDGE_ZONE_PX,
  SWIPE_KEEP_ATTRIBUTE,
  SWIPE_LIFT_WAIT_MS,
  SWIPE_MOUSE_EVENT,
  SWIPE_PAGES_ATTRIBUTE,
} from "./src/browser/paged-swipe-on";
export type { PagedSwipeOn, PagedSwipeOnOptions, SwipeElement, SwipeEventTarget, SwipeHost, SwipeListener, SwipeMouseDetail } from "./src/browser/paged-swipe-on";
