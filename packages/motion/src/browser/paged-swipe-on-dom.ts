import type { TimerSource } from "../clock";
import type { Machine, PagedSwipeConfig, PagedSwipeInput, PagedSwipeState } from "../gestures";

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

export interface TouchPoint {
  readonly identifier: number;
  readonly clientX: number;
  readonly clientY: number;
}
export interface TouchLike {
  readonly target: unknown;
  readonly touches: { readonly length: number };
  readonly changedTouches: { readonly length: number; readonly [index: number]: TouchPoint | undefined };
}
export interface WheelLike {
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
export interface ScrollLike {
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

export interface SwipeMouseEventLike {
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

export const isElement = (node: unknown): node is SwipeElement =>
  typeof node === "object" && node !== null && typeof (node as { getAttribute?: unknown }).getAttribute === "function";

/** The element an event target stands for (a text node's parent). */
export function elementOf(target: unknown): SwipeElement | null {
  if (isElement(target)) return target;
  const parent = typeof target === "object" && target !== null ? (target as { parentElement?: unknown }).parentElement : null;
  return isElement(parent) ? parent : null;
}

/** The way a swipe pages, for one input, as {@link SWIPE_PAGES_ATTRIBUTE} writes it. */
export const token = (input: "touch" | "wheel", axis: "x" | "y", direction: 1 | -1): string =>
  `${input === "wheel" ? "w" : ""}${axis}${direction === 1 ? "+" : "-"}`;
