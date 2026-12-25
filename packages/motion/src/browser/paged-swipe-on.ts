import type { TimerSource } from "../clock";
import { createPagedSwipe, PAGED_SWIPE_DEFAULTS, wheelDelta, type Machine, type PagedSwipeConfig, type PagedSwipeInput, type PagedSwipeState } from "../gestures";

/**
 * Put on an element whose content keeps its own gestures (a map, a carousel, a slider): a swipe that starts on it
 * never pages. Empty for both axes, or `"x"` / `"y"` for one.
 */
export const SWIPE_KEEP_ATTRIBUTE = "data-swipe-keep";

/**
 * Kept on every element a {@link pagedSwipeOn} runs on: the ways it can page, per input, space-separated. A finger's
 * are `x+`, `x-`, `y+`, `y-` (the scroll direction a swipe there has: a finger moving left is `x+`); a wheel run's
 * carry a `w` before them (`wx+`). Another swipe further out reads it the way it reads a scroller that can still
 * scroll, for the input in hand, so the nearest one that can take that gesture does. It lives in the DOM, not in
 * module memory, so two copies of this module in one page still see each other.
 */
export const SWIPE_PAGES_ATTRIBUTE = "data-swipe-pages";

/** The px at the viewport's edges (along the swipe) where the system takes swipes: a finger that starts there never pages. */
export const SWIPE_EDGE_ZONE_PX = 24;

/**
 * ms a finger's lift waits before it ends the swipe: the scroll events of the frame the finger lifted in arrive after
 * the lift, and a swipe during which something scrolled must not commit. Two frames at 60 Hz.
 */
export const SWIPE_LIFT_WAIT_MS = 34;

/** A DOM listener as `addEventListener` takes it. Typed `any` so a real element or window (lib.dom) can be passed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- lib.dom's listeners take each event's own type; this shape must accept them all
export type SwipeListener = (event: any) => void;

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
  addEventListener(type: string, listener: SwipeListener, options?: { readonly passive?: boolean }): void;
  removeEventListener(type: string, listener: SwipeListener): void;
}

/** The global the driver reads: the viewport, computed styles, and the document-wide scroll events. */
export interface SwipeHost {
  readonly innerWidth: number;
  readonly innerHeight: number;
  getComputedStyle(element: SwipeElement): { readonly overflowX: string; readonly overflowY: string; readonly direction: string };
  addEventListener(type: string, listener: SwipeListener, options?: { readonly passive?: boolean; readonly capture?: boolean }): void;
  removeEventListener(type: string, listener: SwipeListener, options?: { readonly capture?: boolean }): void;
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

/** Bubbling CustomEvent name for host-driven mouse swipes across nested {@link pagedSwipeOn} instances. */
export const SWIPE_MOUSE_EVENT = "swipe-mouse";

/** Payload attached as `event.detail` on a {@link SWIPE_MOUSE_EVENT}. Clock times are always stamped by the receiver. */
export type SwipeMouseDetail =
  | { readonly type: "mouse-start"; readonly x: number; readonly y: number; readonly elapsed?: number }
  | { readonly type: "mouse-move"; readonly x: number; readonly y: number }
  | { readonly type: "mouse-end" }
  | { readonly type: "cancel" };

/** Structural target that dispatches synthetic or CustomEvent objects (no lib.dom types). */
export interface SwipeEventTarget {
  dispatchEvent(event: unknown): boolean;
}

interface SwipeMouseEventLike {
  readonly target?: unknown;
  readonly detail?: SwipeMouseDetail;
}

type CustomEventConstructor = new (type: string, init: { readonly bubbles: boolean; readonly composed: boolean; readonly detail: SwipeMouseDetail }) => unknown;

/** Dispatch a bubbling {@link SWIPE_MOUSE_EVENT} on `target` so nested {@link pagedSwipeOn} drivers compose with mouse drags. */
export function dispatchSwipeMouse(target: SwipeEventTarget, detail: SwipeMouseDetail, host?: SwipeHost): boolean {
  const ctor = ((host ?? globalThis) as { readonly CustomEvent?: CustomEventConstructor }).CustomEvent;
  const event = typeof ctor === "function" ? new ctor(SWIPE_MOUSE_EVENT, { bubbles: true, composed: true, detail }) : { type: SWIPE_MOUSE_EVENT, target, detail };
  return target.dispatchEvent(event);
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
  /** Accept host-driven {@link SWIPE_MOUSE_EVENT} mouse swipes. Default follows `touch`. */
  readonly mouse?: boolean;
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

/** The way a swipe pages, for one input, as {@link SWIPE_PAGES_ATTRIBUTE} writes it. */
const token = (input: "touch" | "wheel", axis: "x" | "y", direction: 1 | -1): string => `${input === "wheel" ? "w" : ""}${axis}${direction === 1 ? "+" : "-"}`;

/**
 * A paged swipe on an element: the machine ({@link createPagedSwipe}) and the DOM that feeds it.
 *
 * - **The nearest thing that way takes the gesture.** From the touched element out to this one, the first of: a
 *   scroller that can still scroll that way, or another paged swipe ({@link SWIPE_PAGES_ATTRIBUTE}) with a page that
 *   way for the same input, takes it; this swipe then doesn't arm. One with `band` takes every finger's swipe along its
 *   axis.
 * - **Claimed starts (a finger only):** a finger that goes down within `edgeZone` of the viewport's edges along the
 *   swipe (where the system takes swipes: back, the home bar), or on an element marked {@link SWIPE_KEEP_ATTRIBUTE},
 *   never pages. A wheel run ignores both.
 * - **Scrolls:** a scroll inside this element, or of the page, while or just before a finger swipes is sent as
 *   `scrolled` (the machine's rest rule). A lift ends the swipe {@link SWIPE_LIFT_WAIT_MS} later, so the scroll events
 *   of its last frame still count.
 * - A second finger, or the browser taking the touch, cancels. A cancel that has nothing to animate back (progress 0)
 *   ends at once; any other settle waits for the host's `settled`.
 * - Touch listeners are passive; the wheel listener is passive except while a wheel run is tracking, when it holds the
 *   page still (`preventDefault`).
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
  const mouseOn = options.mouse ?? touchOn;
  const swipe = createPagedSwipe({ clock: options.clock, config });
  const now = (): number => options.clock.now();
  // An element with no layout yet (0) gives no size: the context's or the config's is used.
  const size = (): number | undefined => {
    const extent = axis === "y" ? element.clientHeight : element.clientWidth;
    return extent > 0 ? extent : undefined;
  };

  /** Whether something between `target` and this element (or this element as a scroller) goes that way first. */
  const nearerGoes = (target: unknown, direction: 1 | -1, input: "touch" | "wheel"): boolean => {
    const wanted = token(input, axis, direction);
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

  // The ways this swipe pages, per input, kept on its element for swipes further out.
  let shownPages: string | null = null;
  const showPages = (state: PagedSwipeState): void => {
    const ways: string[] = [];
    // Blocked (a drag owns the pointer), it pages nowhere: a swipe further out must not yield to it.
    const open = !state.context.blocked;
    const wrapsAny = open && config.wrap && (state.context.hasPrev || state.context.hasNext);
    const next = open && (wrapsAny || state.context.hasNext);
    const prev = open && (wrapsAny || state.context.hasPrev);
    const band = open && config.band === true;
    // A finger's or mouse's band takes every drag along the axis; a wheel run never arms towards nothing.
    if ((touchOn || mouseOn) && (band || next)) ways.push(token("touch", axis, 1));
    if ((touchOn || mouseOn) && (band || prev)) ways.push(token("touch", axis, -1));
    if (wheelOn && next) ways.push(token("wheel", axis, 1));
    if (wheelOn && prev) ways.push(token("wheel", axis, -1));
    const shown = ways.join(" ");
    if (shown === shownPages) return;
    shownPages = shown;
    element.setAttribute(SWIPE_PAGES_ATTRIBUTE, shown);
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
  const cancelActive = (input: "touch" | "mouse"): void => {
    const state = swipe.peek();
    if ((state.phase === "armed" || state.phase === "tracking") && state.input === input) swipe.send({ type: "cancel" });
  };
  const cancelTouch = (): void => {
    if (touch === null) return;
    touch = null;
    cancelActive("touch");
  };
  // A lift waits SWIPE_LIFT_WAIT_MS, stamped with its own time, so the scrolls of its last frame are seen first.
  let lift: { readonly t: number; readonly timer: number } | null = null;
  const endLift = (): void => {
    if (lift === null) return;
    const { t, timer } = lift;
    lift = null;
    options.clock.clearTimer(timer);
    swipe.send({ type: "touch-end", t });
  };

  const onTouchStart = (event: TouchLike): void => {
    // A new finger before the last lift was judged: judge it now.
    endLift();
    if (event.touches.length > 1) {
      // A second finger: a pinch, not a swipe.
      cancelTouch();
      return;
    }
    const point = event.changedTouches[0];
    if (point === undefined) return;
    const after = swipe.send({ type: "touch-start", x: point.clientX, y: point.clientY, t: now(), size: size(), claimed: inEdgeZone(point) || kept(event.target) });
    touch = after.phase === "armed" && after.input === "touch" ? { id: point.identifier, target: event.target, x: point.clientX, y: point.clientY } : null;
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
    const goes = state.phase === "armed" && travel !== 0 ? nearerGoes(touch.target, travel > 0 ? 1 : -1, "touch") : false;
    swipe.send({ type: "touch-move", x: point.clientX, y: point.clientY, t: now(), canScrollFurther: goes, size: size() });
  };
  const onTouchEnd = (event: TouchLike): void => {
    if (tracked(event) === null) return;
    touch = null;
    endLift();
    lift = { t: now(), timer: options.clock.setTimer(endLift, SWIPE_LIFT_WAIT_MS) };
  };
  const onTouchCancel = (event: TouchLike): void => {
    if (tracked(event) !== null) cancelTouch();
  };
  const onScroll = (event: ScrollLike): void => {
    // A scroll inside this swipe, or of the page itself (its target is the document, not an element).
    if (isElement(event.target) && !element.contains(event.target)) return;
    swipe.send({ type: "scrolled", t: now() });
  };

  let mouse: { readonly target: unknown; readonly x: number; readonly y: number } | null = null;
  const cancelMouse = (): void => {
    if (mouse === null) return;
    mouse = null;
    cancelActive("mouse");
  };
  const onSwipeMouse = (event: SwipeMouseEventLike): void => {
    const detail = event.detail;
    if (detail === undefined) return;
    if (detail.type === "mouse-start") {
      endLift();
      const elapsed = detail.elapsed !== undefined && Number.isFinite(detail.elapsed) ? Math.max(0, detail.elapsed) : 0;
      const after = swipe.send({ type: "mouse-start", x: detail.x, y: detail.y, t: now() - elapsed, size: size(), claimed: kept(event.target) });
      mouse = after.phase === "armed" && after.input === "mouse" ? { target: event.target, x: detail.x, y: detail.y } : null;
      return;
    }
    if (detail.type === "mouse-move") {
      if (mouse === null) return;
      const state = swipe.peek();
      const travel = axis === "y" ? mouse.y - detail.y : mouse.x - detail.x;
      const goes = state.phase === "armed" && state.input === "mouse" && travel !== 0 ? nearerGoes(mouse.target, travel > 0 ? 1 : -1, "touch") : false;
      const after = swipe.send({ type: "mouse-move", x: detail.x, y: detail.y, t: now(), canScrollFurther: goes, size: size() });
      if (after.phase === "idle") mouse = null;
      return;
    }
    if (detail.type === "mouse-end") {
      if (mouse === null) return;
      mouse = null;
      swipe.send({ type: "mouse-end", t: now() });
      return;
    }
    cancelMouse();
  };

  let wheelPassive = true;
  const onWheel = (event: WheelLike): void => {
    const delta = wheelDelta(event.deltaX, event.deltaY, event.deltaMode === 1 || event.deltaMode === 2 ? event.deltaMode : 0);
    const main = axis === "y" ? delta.y : delta.x;
    const before = swipe.peek();
    // `preventDefault` only works on a non-passive registration: the one this sample arrived on.
    const holdable = !wheelPassive;
    const goes = main !== 0 && (before.phase === "idle" || before.phase === "armed") ? nearerGoes(event.target, main > 0 ? 1 : -1, "wheel") : false;
    const after = swipe.send({
      type: "wheel",
      dx: delta.x,
      dy: delta.y,
      t: now(),
      modifiers: { ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey, shift: event.shiftKey },
      canScrollFurther: goes,
      size: size(),
    });
    if (holdable && after.phase === "tracking" && after.input === "wheel" && event.cancelable !== false) event.preventDefault();
  };
  const attachWheel = (passive: boolean): void => {
    element.removeEventListener("wheel", onWheel);
    element.addEventListener("wheel", onWheel, { passive });
    wheelPassive = passive;
  };

  const unsubscribe = swipe.subscribe((next, previous) => {
    if (next.context !== previous.context) showPages(next);
    // A cancel with nothing drawn away from rest has nothing to animate back: it ends at once.
    if (next.phase === "settling" && previous.phase !== "settling" && next.outcome === "cancel" && next.progress === 0) swipe.send({ type: "settled" });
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
  if (mouseOn) element.addEventListener(SWIPE_MOUSE_EVENT, onSwipeMouse);

  let disposed = false;
  return {
    swipe,
    dispose: (): void => {
      if (disposed) return;
      disposed = true;
      if (lift !== null) options.clock.clearTimer(lift.timer);
      lift = null;
      mouse = null;
      unsubscribe();
      if (touchOn) {
        element.removeEventListener("touchstart", onTouchStart);
        element.removeEventListener("touchmove", onTouchMove);
        element.removeEventListener("touchend", onTouchEnd);
        element.removeEventListener("touchcancel", onTouchCancel);
        host.removeEventListener("scroll", onScroll, { capture: true });
      }
      if (wheelOn) element.removeEventListener("wheel", onWheel);
      if (mouseOn) element.removeEventListener(SWIPE_MOUSE_EVENT, onSwipeMouse);
      element.removeAttribute(SWIPE_PAGES_ATTRIBUTE);
      swipe.dispose();
    },
  };
}
