import type { ClockPort } from "../clock";
import { DOUBLE_CLICK } from "../double-click";
import type { Point } from "../shapes";
import type { CancelReason, ModifierKey, Platform, PointerKind, RawInputEvent } from "./types";
import type { WheelOptions } from "./wheel";

/** The timer half of a ClockPort: any clock (createBrowserClock, createFakeClock) is one. */
export type RecognizerTimers = Pick<ClockPort, "setTimer" | "clearTimer">;

export interface RecognizerOptions {
  /** Screen px (relative to the view) to canvas units, through the current camera; default: the same point (no camera) */
  toCanvas?: (screen: Point) => Point;
  /** For the long press: a clock; without timers no long press fires */
  timers?: RecognizerTimers;
  /**
   * The host's drag modifier, resolved (see resolveDragModifier); null = off. The recognizer reads it only for the
   * platform's secondary click: on macOS a Ctrl+press stays the primary button when Ctrl is the drag modifier
   * (platformButton). What a drag with it held does is the host's.
   */
  dragModifier?: ModifierKey | null;
  /** "mac": a mouse Ctrl+press is the secondary button, as the system has it (platformButton); default "other" */
  platform?: Platform;
  /** Click vs drag: a press becomes a drag after travelling more than this many screen px */
  thresholds?: Partial<Record<PointerKind, number>>;
  longPress?: { ms?: number; kinds?: readonly PointerKind[] };
  /** Two clicks within ms and px of each other count as a double click (default `DOUBLE_CLICK`: 500 ms, 5 px) */
  multiClick?: { ms?: number; px?: number };
  pinch?: { scaleThreshold?: number; panThreshold?: number };
  wheel?: Partial<WheelOptions>;
  /** A mouse or pen press, or a resting finger outside any gesture, untouched this long when another pointer goes down, lost its pointerup; default 1000 ms */
  stale?: number;
}

export const RECOGNIZER_DEFAULTS = Object.freeze({
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- the assertion names the published type (without it, the type is the literal values)
  thresholds: Object.freeze({ mouse: 4, pen: 6, touch: 8 }) as Readonly<Record<PointerKind, number>>,
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- the assertion names the published type (without it, the kinds are any string)
  longPress: Object.freeze({ ms: 500, kinds: Object.freeze(["touch", "pen"]) as readonly PointerKind[] }),
  // The package's one double click (`DOUBLE_CLICK`, shared with a grip's double-activate).
  multiClick: DOUBLE_CLICK,
  pinch: Object.freeze({ scaleThreshold: 0.05, panThreshold: 10 }),
});

export interface Recognizer {
  feed(event: RawInputEvent): void;
  /** Cancel the press and the pinch in flight (Escape, a tool change, the view losing focus) */
  cancel(reason: CancelReason): void;
  /** cancel("reset") and forget every pointer (e.g. after the window lost focus mid-touch) */
  reset(): void;
  /** The press in flight, if any */
  active(): { pointerId: number; kind: PointerKind; dragging: boolean } | null;
  pinching(): boolean;
  /** Change the drag modifier; applies from the next press */
  setDragModifier(key: ModifierKey | null): void;
  dispose(): void;
}

export function kindOf(pointerType: string): PointerKind {
  return pointerType === "touch" || pointerType === "pen" ? pointerType : "mouse";
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function mid(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function finitePoint(p: Point): Point {
  return { x: Number.isFinite(p.x) ? p.x : 0, y: Number.isFinite(p.y) ? p.y : 0 };
}
