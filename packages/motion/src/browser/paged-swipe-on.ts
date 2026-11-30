import type { TimerSource } from "../clock";
import { createPagedSwipe, PAGED_SWIPE_DEFAULTS, wheelDelta, type Machine, type PagedSwipeConfig, type PagedSwipeInput, type PagedSwipeState } from "../gestures";

/**
 * Put on an element whose content keeps its own gestures (a map, a carousel, a slider): a swipe that starts on it
 * never pages. Empty for both axes, or `"x"` / `"y"` for one.
 */
export const SWIPE_KEEP_ATTRIBUTE = "data-swipe-keep";

/**
 * Kept on every element a {@link pagedSwipeOn} runs on: the ways it can page, as `x+`, `x-`, `y+`, `y-` (the scroll
 * direction a swipe there has: a finger moving left is `x+`). Another swipe further out reads it the way it reads a
 * scroller that can still scroll, so the nearest one takes the gesture. It lives in the DOM, not in module memory, so
 * two copies of this module in one page still see each other.
 */
export const SWIPE_PAGES_ATTRIBUTE = "data-swipe-pages";

/** The px at the viewport's edges (along the swipe) where the system takes swipes: a start there never pages. */
export const SWIPE_EDGE_ZONE_PX = 24;

/** An element as the driver uses it (typed by shape, so the package builds without lib.dom). */
export interface SwipeElement {
  readonly parentElement: SwipeElement | null;
  readonly scrollLeft: number;
  readonly scrollTop: number;
  readonly scrollWidth: number;
  readonly scrollHeight: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  contains(other: unknown): boolean;
  addEventListener(type: string, listener: (event: never) => void, options?: { readonly passive?: boolean }): void;
  removeEventListener(type: string, listener: (event: never) => void): void;
}

/** The global the driver reads: the viewport, computed styles, and the document-wide scroll events. */
export interface SwipeHost {
  readonly innerWidth: number;
  readonly innerHeight: number;
  getComputedStyle(element: SwipeElement): { readonly overflowX: string; readonly overflowY: string; readonly direction: string };
  addEventListener(type: string, listener: (event: never) => void, options?: { readonly passive?: boolean; readonly capture?: boolean }): void;
  removeEventListener(type: string, listener: (event: never) => void, options?: { readonly capture?: boolean }): void;
}

interface TouchPoint {
  readonly identifier: number;
  readonly clientX: number;
  readonly clientY: number;
}
interface TouchLike {
  readonly target: unknown;
  readonly touches: { readonly length: number };
  readonly changedTouches: { readonly length: number; readonly [index: number]: TouchPoint | undefined };
}
interface WheelLike {
  readonly target: unknown;
  readonly deltaX: number;
  readonly deltaY: number;
  readonly deltaMode: number;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly cancelable?: boolean;
  preventDefault(): void;
}
interface ScrollLike {
  readonly target: unknown;
}

/** Options of {@link pagedSwipeOn}. */
export interface PagedSwipeOnOptions {
  /** The machine's clock: its `now()` stamps every sample. */
  readonly clock: TimerSource;
  readonly config?: Partial<PagedSwipeConfig>;
  /** A finger swipes. Default true. */
  readonly touch?: boolean;
  /** A trackpad's two-finger scroll (a wheel run) swipes. Default false. */
  readonly wheel?: boolean;
  /** Default {@link SWIPE_EDGE_ZONE_PX}. */
  readonly edgeZone?: number;
  /** Default `globalThis`. */
  readonly host?: SwipeHost;
}

/** What {@link pagedSwipeOn} returns: the running machine (send it `context`, `block`, `settled`), and the way out. */
export interface PagedSwipeOn {
  readonly swipe: Machine<PagedSwipeState, PagedSwipeInput>;
  dispose(): void;
}

const SCROLLABLE: ReadonlySet<string> = new Set(["auto", "scroll", "overlay"]);
const EPSILON = 1;

/** Whether one element can still scroll along `axis` towards `direction` (1: right / down), right-to-left included. */
export function canScrollFurther(element: SwipeElement, axis: "x" | "y", direction: 1 | -1, host: SwipeHost): boolean {
  const style = host.getComputedStyle(element);
  if (axis === "y") {
    if (!SCROLLABLE.has(style.overflowY)) return false;
    const max = element.scrollHeight - element.clientHeight;
    if (max <= EPSILON) return false;
    return direction === 1 ? element.scrollTop < max - EPSILON : element.scrollTop > EPSILON;
  }
  if (!SCROLLABLE.has(style.overflowX)) return false;
  const max = element.scrollWidth - element.clientWidth;
  if (max <= EPSILON) return false;
  const left = element.scrollLeft;
  if (style.direction === "rtl") return direction === 1 ? left < -EPSILON : left > -max + EPSILON;
  return direction === 1 ? left < max - EPSILON : left > EPSILON;
}

const isElement = (node: unknown): node is SwipeElement =>
  typeof node === "object" && node !== null && typeof (node as { getAttribute?: unknown }).getAttribute === "function";

/** The element an event target stands for (a text node's parent). */
function elementOf(target: unknown): SwipeElement | null {
  if (isElement(target)) return target;
  const parent = typeof target === "object" && target !== null ? (target as { parentElement?: unknown }).parentElement : null;
  return isElement(parent) ? parent : null;
}

const token = (axis: "x" | "y", direction: 1 | -1): string => `${axis}${direction === 1 ? "+" : "-"}`;

/**
 * A paged swipe on an element: the machine ({@link createPagedSwipe}) and the DOM that feeds it.
 *
 * - **The nearest thing that way takes the gesture.** From the touched element out to this one, the first of: a
 *   scroller that can still scroll that way, or another paged swipe ({@link SWIPE_PAGES_ATTRIBUTE}) with a page that
 *   way, takes it; this swipe then doesn't arm. One with `band` takes every swipe along its axis.
 * - **Claimed starts:** a finger that goes down within `edgeZone` of the viewport's edges along the swipe (where the
 *   system takes swipes: back, the home bar), or on an element marked {@link SWIPE_KEEP_ATTRIBUTE}, never pages.
 * - **Scrolls:** a scroll inside this element, or of the page, while or just before a finger swipes is sent as
 *   `scrolled` (the machine's rest rule).
 * - A second finger cancels. Touch listeners are passive; the wheel listener is passive except while a wheel run is
 *   tracking, when it holds the page still (`preventDefault`).
 *
 * The page size is the element's client extent along the swipe. The host sends `context` (which pages there are),
 * `block` (a drag owns the pointer), and `settled` when its page transition is done.
 */
export function pagedSwipeOn(element: SwipeElement, options: PagedSwipeOnOptions): PagedSwipeOn {
  const config: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, ...options.config };
  const axis = config.along;
  const host: SwipeHost = options.host ?? (globalThis as unknown as SwipeHost);
  const edgeZone = options.edgeZone ?? SWIPE_EDGE_ZONE_PX;
  const touchOn = options.touch !== false;
  const wheelOn = options.wheel === true;
  const swipe = createPagedSwipe({ clock: options.clock, config });
  const now = (): number => options.clock.now();
  // An element with no layout yet (0) gives no size: the context's or the config's is used.
  const size = (): number | undefined => {
    const extent = axis === "y" ? element.clientHeight : element.clientWidth;
    return extent > 0 ? extent : undefined;
  };

  /** Whether something between `target` and this element (or this element as a scroller) goes that way first. */
  const nearerGoes = (target: unknown, direction: 1 | -1): boolean => {
    const wanted = token(axis, direction);
    for (let node = elementOf(target); node !== null; node = node.parentElement) {
      if (canScrollFurther(node, axis, direction, host)) return true;
      if (node === element) return false;
      const pages = node.getAttribute(SWIPE_PAGES_ATTRIBUTE);
      if (pages !== null && pages.split(" ").includes(wanted)) return true;
    }
    return false;
  };

  /** Whether content on the way from `target` to this element keeps its gestures on this axis. */
  const kept = (target: unknown): boolean => {
    for (let node = elementOf(target); node !== null && node !== element; node = node.parentElement) {
      const keep = node.getAttribute(SWIPE_KEEP_ATTRIBUTE);
      if (keep !== null && (keep === "" || keep === axis)) return true;
    }
    return false;
  };

  const inEdgeZone = (point: TouchPoint): boolean => {
    const at = axis === "y" ? point.clientY : point.clientX;
    const extent = axis === "y" ? host.innerHeight : host.innerWidth;
    return edgeZone > 0 && (at < edgeZone || at > extent - edgeZone);
  };

  // The ways this swipe pages, kept on its element for swipes further out.
  let shownPages: string | null = null;
  const showPages = (state: PagedSwipeState): void => {
    const ways: string[] = [];
    const wrapsAny = config.wrap && (state.context.hasPrev || state.context.hasNext);
    if (config.band || wrapsAny || state.context.hasNext) ways.push(token(axis, 1));
    if (config.band || wrapsAny || state.context.hasPrev) ways.push(token(axis, -1));
    const next = ways.join(" ");
    if (next === shownPages) return;
    shownPages = next;
    element.setAttribute(SWIPE_PAGES_ATTRIBUTE, next);
  };
  showPages(swipe.peek());

  let touch: { readonly id: number; readonly target: unknown; readonly x: number; readonly y: number } | null = null;
  const tracked = (event: TouchLike): TouchPoint | null => {
    if (touch === null) return null;
    for (let index = 0; index < event.changedTouches.length; index += 1) {
      const point = event.changedTouches[index];
      if (point !== undefined && point.identifier === touch.id) return point;
    }
    return null;
  };
  const cancelTouch = (): void => {
    if (touch === null) return;
    touch = null;
    swipe.send({ type: "cancel" });
  };

  const onTouchStart = (event: TouchLike): void => {
    if (event.touches.length > 1) {
      // A second finger: a pinch, not a swipe.
      cancelTouch();
      return;
    }
    const point = event.changedTouches[0];
    if (point === undefined) return;
    touch = { id: point.identifier, target: event.target, x: point.clientX, y: point.clientY };
    swipe.send({ type: "touch-start", x: point.clientX, y: point.clientY, t: now(), size: size(), claimed: inEdgeZone(point) || kept(event.target) });
  };
  const onTouchMove = (event: TouchLike): void => {
    if (touch === null) return;
    if (event.touches.length > 1) {
      cancelTouch();
      return;
    }
    const point = tracked(event);
    if (point === null) return;
    const state = swipe.peek();
    // The walk matters only at arming; a finger moving towards smaller x (or y) heads to `next`, scroll direction 1.
    const travel = axis === "y" ? touch.y - point.clientY : touch.x - point.clientX;
    const goes = state.phase === "armed" && travel !== 0 ? nearerGoes(touch.target, travel > 0 ? 1 : -1) : false;
    swipe.send({ type: "touch-move", x: point.clientX, y: point.clientY, t: now(), canScrollFurther: goes, size: size() });
  };
  const onTouchEnd = (event: TouchLike): void => {
    if (tracked(event) === null) return;
    touch = null;
    swipe.send({ type: "touch-end", t: now() });
  };
  const onTouchCancel = (event: TouchLike): void => {
    if (tracked(event) !== null) cancelTouch();
  };
  const onScroll = (event: ScrollLike): void => {
    // A scroll inside this swipe, or of the page itself (its target is the document, not an element).
    if (isElement(event.target) && !element.contains(event.target)) return;
    swipe.send({ type: "scrolled", t: now() });
  };

  let wheelPassive = true;
  const onWheel = (event: WheelLike): void => {
    const delta = wheelDelta(event.deltaX, event.deltaY, event.deltaMode === 1 || event.deltaMode === 2 ? event.deltaMode : 0);
    const main = axis === "y" ? delta.y : delta.x;
    const before = swipe.peek();
    const goes = main !== 0 && (before.phase === "idle" || before.phase === "armed") ? nearerGoes(event.target, main > 0 ? 1 : -1) : false;
    const after = swipe.send({
      type: "wheel",
      dx: delta.x,
      dy: delta.y,
      t: now(),
      modifiers: { ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey, shift: event.shiftKey },
      canScrollFurther: goes,
      size: size(),
    });
    if (after.phase === "tracking" && after.input === "wheel" && event.cancelable !== false) event.preventDefault();
  };
  const attachWheel = (passive: boolean): void => {
    element.removeEventListener("wheel", onWheel);
    element.addEventListener("wheel", onWheel, { passive });
    wheelPassive = passive;
  };

  const unsubscribe = swipe.subscribe((next, previous) => {
    if (next.context !== previous.context) showPages(next);
    // Non-passive only while a wheel run tracks, so page scrolling never waits on this listener.
    const holding = next.phase === "tracking" && next.input === "wheel";
    if (wheelOn && holding === wheelPassive) attachWheel(!holding);
  });

  if (touchOn) {
    element.addEventListener("touchstart", onTouchStart, { passive: true });
    element.addEventListener("touchmove", onTouchMove, { passive: true });
    element.addEventListener("touchend", onTouchEnd, { passive: true });
    element.addEventListener("touchcancel", onTouchCancel, { passive: true });
    host.addEventListener("scroll", onScroll, { passive: true, capture: true });
  }
  if (wheelOn) attachWheel(true);

  let disposed = false;
  return {
    swipe,
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      if (touchOn) {
        element.removeEventListener("touchstart", onTouchStart);
        element.removeEventListener("touchmove", onTouchMove);
        element.removeEventListener("touchend", onTouchEnd);
        element.removeEventListener("touchcancel", onTouchCancel);
        host.removeEventListener("scroll", onScroll, { capture: true });
      }
      if (wheelOn) element.removeEventListener("wheel", onWheel);
      element.removeAttribute(SWIPE_PAGES_ATTRIBUTE);
      swipe.dispose();
    },
  };
}
