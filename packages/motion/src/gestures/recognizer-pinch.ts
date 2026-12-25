import type { Point } from "../shapes";
import { toModifiers } from "./modifiers";
import { dist, finitePoint, mid } from "./recognizer-types";
import type { GesturePointer, InputGesture, PointerKind, RawPointerEvent, RawSafariGestureEvent } from "./types";

interface Touch {
  screen: Point;
  time: number;
}

interface Pinch {
  ids: [number, number];
  startDist: number;
  startCenter: Point;
  lastDist: number;
  lastCenter: Point;
  kind: "pinch" | "pan" | null;
  /** While undecided: each finger's moves (position changes) since the last look at the kind */
  reported: Map<number, number>;
}

/**
 * While two fingers are undecided, the kind is looked at once both have moved as often as each other since the last
 * look: one finger's events arrive before the other's (one or a burst), and a pan's leading finger alone changes the
 * distance like a pinch. A finger at rest sends no moves, so a finger this many moves ahead of the other is looked at
 * on its own (a pinch around an anchored thumb).
 */
const SOLO_MOVES = 3;

export interface PinchTracker {
  hasPinch(): boolean;
  isPinching(): boolean;
  dropMissedTouch(e: RawPointerEvent, activePressPointerId: () => number | undefined, stale: number): void;
  onTouchDown(pointer: GesturePointer, pressKind: PointerKind | null, cancelTouchPress: () => void): boolean;
  onTouchMove(e: RawPointerEvent): boolean;
  onTouchUp(e: RawPointerEvent): boolean;
  onTouchCancel(e: RawPointerEvent): boolean;
  onSafari(e: RawSafariGestureEvent): void;
  /** `lastTime` is read at each event it sends: a host that feeds the recognizer from the first one's callback moves it. */
  cancel(lastTime: () => number): void;
  clearTouches(): void;
  dispose(): void;
}

export function createPinchTracker(
  pinchCfg: { readonly scaleThreshold: number; readonly panThreshold: number },
  toCanvas: (screen: Point) => Point,
  emit: (gesture: InputGesture) => void,
): PinchTracker {
  let pinch: Pinch | null = null;
  const touches = new Map<number, Touch>();
  /** After a pinch (or a reset mid-touch), fingers still down start nothing until all are up */
  let touchLocked = false;
  let safari: { last: number } | null = null;

  const pinchState = (): { center: Point; d: number } | null => {
    if (!pinch) return null;
    const a = touches.get(pinch.ids[0]);
    const b = touches.get(pinch.ids[1]);
    if (!a || !b) return null;
    return { center: mid(a.screen, b.screen), d: Math.max(1, dist(a.screen, b.screen)) };
  };

  const pinchEvent = (
    phase: "start" | "update" | "end" | "cancel",
    center: Point,
    scale: number,
    pan: Point,
    time: number,
    modifiers: GesturePointer["modifiers"],
    source: "touch" | "trackpad",
    kind: "pinch" | "pan",
  ): InputGesture => ({
    type: "pinch",
    phase,
    source,
    kind,
    center: { screen: center, canvas: toCanvas(center) },
    scale,
    pan,
    modifiers,
    time,
  });

  const endPinch = (phase: "end" | "cancel", time: number, modifiers: GesturePointer["modifiers"]) => {
    const p = pinch;
    pinch = null;
    touchLocked = touches.size > 0;
    if (p && p.kind) emit(pinchEvent(phase, p.lastCenter, 1, { x: 0, y: 0 }, time, modifiers, "touch", p.kind));
  };

  /**
   * A pinch finger moved (`id`), or lifts (`lifting`: the last look, whatever moved). The kind is decided on both
   * fingers' latest positions (see SOLO_MOVES); the thresholds keep their meaning.
   */
  const updatePinch = (id: number, time: number, modifiers: GesturePointer["modifiers"], moved: boolean, lifting = false) => {
    const p = pinch;
    const now = pinchState();
    if (!p || !now) return;
    if (!p.kind) {
      if (!moved && !lifting) return; // a move that changed nothing (pressure only) is no move
      const moves = (p.reported.get(id) ?? 0) + (moved ? 1 : 0);
      p.reported.set(id, moves);
      const other = p.reported.get(p.ids[0] === id ? p.ids[1] : p.ids[0]) ?? 0;
      const even = moves > 0 && moves === other;
      if (!lifting && !even && Math.abs(moves - other) < SOLO_MOVES) return;
      p.reported.clear();
      const scaleChange = Math.abs(now.d / p.startDist - 1);
      const panDist = dist(now.center, p.startCenter);
      if (scaleChange > pinchCfg.scaleThreshold) p.kind = "pinch";
      else if (panDist > pinchCfg.panThreshold) p.kind = "pan";
      else return;
      // The first event carries everything since the second finger landed, so nothing is lost.
      const scale = p.kind === "pinch" ? now.d / p.startDist : 1;
      const pan = { x: now.center.x - p.startCenter.x, y: now.center.y - p.startCenter.y };
      p.lastDist = now.d;
      p.lastCenter = now.center;
      emit(pinchEvent("start", now.center, scale, pan, time, modifiers, "touch", p.kind));
      return;
    }
    const scale = p.kind === "pinch" ? now.d / p.lastDist : 1;
    const pan = { x: now.center.x - p.lastCenter.x, y: now.center.y - p.lastCenter.y };
    p.lastDist = now.d;
    p.lastCenter = now.center;
    if (scale === 1 && pan.x === 0 && pan.y === 0) return;
    emit(pinchEvent("update", now.center, scale, pan, time, modifiers, "touch", p.kind));
  };

  return {
    hasPinch: () => pinch !== null,
    isPinching: () => !!pinch?.kind || !!safari,

    dropMissedTouch(e, activePressPointerId, stale) {
      if (touches.has(e.pointerId)) {
        if (pinch?.ids.includes(e.pointerId)) endPinch("cancel", e.time, toModifiers(e.modifiers));
        touches.delete(e.pointerId);
      }
      for (const [id, t] of touches) {
        const busy = activePressPointerId() === id || !!pinch?.ids.includes(id);
        if (!busy && e.time - t.time > stale) touches.delete(id);
      }
      if (touches.size === 0) touchLocked = false;
    },

    onTouchDown(pointer, pressKind, cancelTouchPress) {
      touches.set(pointer.pointerId, { screen: pointer.screen, time: pointer.time });
      if (touchLocked || pinch) return true; // a third finger, or fingers after a pinch
      if (touches.size === 2) {
        const ids = [...touches.keys()] as [number, number];
        // The second finger: whatever the first one started is cancelled, a pinch may begin.
        if (pressKind === "touch") cancelTouchPress();
        else if (pressKind !== null) {
          touches.delete(pointer.pointerId); // a mouse or pen press owns the input; ignore the finger
          return true;
        }
        const a = touches.get(ids[0])!;
        const b = touches.get(ids[1])!;
        const d = Math.max(1, dist(a.screen, b.screen));
        const c = mid(a.screen, b.screen);
        pinch = { ids, startDist: d, startCenter: c, lastDist: d, lastCenter: c, kind: null, reported: new Map() };
        return true;
      }
      return touches.size > 2;
    },

    onTouchMove(e) {
      const t = touches.get(e.pointerId);
      const to = finitePoint(e.screen);
      const moved = !t || t.screen.x !== to.x || t.screen.y !== to.y;
      if (t) {
        t.screen = to;
        t.time = e.time;
      }
      if (pinch && pinch.ids.includes(e.pointerId)) {
        updatePinch(e.pointerId, e.time, toModifiers(e.modifiers), moved);
        return true;
      }
      return false;
    },

    onTouchUp(e) {
      // A finger lifting from an undecided pinch: its last position is looked at once, so a quick pinch still counts
      const t = touches.get(e.pointerId);
      if (t && pinch && !pinch.kind && pinch.ids.includes(e.pointerId)) {
        const to = finitePoint(e.screen);
        const moved = t.screen.x !== to.x || t.screen.y !== to.y;
        t.screen = to;
        updatePinch(e.pointerId, e.time, toModifiers(e.modifiers), moved, true);
      }
      touches.delete(e.pointerId);
      if (pinch && pinch.ids.includes(e.pointerId)) {
        endPinch("end", e.time, toModifiers(e.modifiers));
        return true;
      }
      if (touches.size === 0) touchLocked = false;
      return false;
    },

    onTouchCancel(e) {
      const tracked = touches.delete(e.pointerId);
      if (pinch && pinch.ids.includes(e.pointerId)) {
        if (tracked) endPinch("cancel", e.time, toModifiers(e.modifiers));
        return true;
      }
      if (touches.size === 0) touchLocked = false;
      return false;
    },

    onSafari(e) {
      // iOS Safari fires gesture events for touch pinches too; the pointer path handles those.
      if (touches.size > 0 || pinch) return;
      const modifiers = toModifiers(e.modifiers);
      const screen = finitePoint(e.screen);
      const scaleNow = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
      const none = { x: 0, y: 0 };
      if (e.type === "gesturestart") {
        safari = { last: scaleNow };
        emit(pinchEvent("start", screen, 1, none, e.time, modifiers, "trackpad", "pinch"));
        return;
      }
      if (!safari) return;
      const scale = scaleNow / safari.last;
      safari.last = scaleNow;
      if (e.type === "gesturechange") {
        if (scale !== 1) emit(pinchEvent("update", screen, scale, none, e.time, modifiers, "trackpad", "pinch"));
        return;
      }
      safari = null;
      emit(pinchEvent("end", screen, scale, none, e.time, modifiers, "trackpad", "pinch"));
    },

    cancel(lastTime) {
      if (pinch) endPinch("cancel", lastTime(), toModifiers(undefined));
      if (safari) {
        safari = null;
        emit(pinchEvent("cancel", { x: 0, y: 0 }, 1, { x: 0, y: 0 }, lastTime(), toModifiers(undefined), "trackpad", "pinch"));
      }
    },

    clearTouches() {
      touches.clear();
      touchLocked = false;
    },

    dispose() {
      pinch = null;
      safari = null;
      touches.clear();
    },
  };
}
