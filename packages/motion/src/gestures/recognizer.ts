/**
 * The gesture recognizer: raw pointer, wheel and Safari gesture events (plain
 * objects) in, one stream of InputGesture out. Mouse, pen and touch share one
 * path; two fingers become a pinch (5 % scale or 10 px pan decides which, read
 * once both fingers have moved, so a pan's leading finger is no pinch); a
 * press becomes a drag only past a per-kind threshold, so a modifier+click
 * (Cmd/Ctrl+click to multi-select) stays a click for the content.
 *
 * One press at a time: a second mouse or pen while one is down is ignored, and
 * a second finger cancels the one-finger press ("multitouch") and starts a
 * pinch. After a pinch, the fingers left on the glass start nothing until all
 * are lifted.
 *
 * No DOM, no clock: timestamps come with the events and the long-press timer
 * is injected as the timer half of a ClockPort (without timers there is no
 * long press). The stale-press drop works from event timestamps, so it needs
 * no timer.
 */

import type { Point } from "../shapes";
import { platformButton, toModifiers } from "./modifiers";
import { createPinchTracker } from "./recognizer-pinch";
import {
  dist,
  finitePoint,
  kindOf,
  RECOGNIZER_DEFAULTS,
  type Recognizer,
  type RecognizerOptions,
  type RecognizerTimers,
} from "./recognizer-types";
import type {
  CancelReason,
  GesturePointer,
  InputGesture,
  ModifierKey,
  Platform,
  PointerKind,
  RawPointerEvent,
  RawWheelEvent,
} from "./types";
import { classifyWheel, WHEEL_DEFAULTS, wheelDelta, type WheelOptions } from "./wheel";

export { RECOGNIZER_DEFAULTS, type Recognizer, type RecognizerOptions, type RecognizerTimers };

interface Press {
  origin: GesturePointer;
  last: GesturePointer;
  dragging: boolean;
  longPressed: boolean;
  timer: number | undefined;
}

export function createRecognizer(options: RecognizerOptions, emit: (gesture: InputGesture) => void): Recognizer {
  const thresholds = { ...RECOGNIZER_DEFAULTS.thresholds, ...options.thresholds };
  const longPressMs = options.longPress?.ms ?? RECOGNIZER_DEFAULTS.longPress.ms;
  const longPressKinds = options.longPress?.kinds ?? RECOGNIZER_DEFAULTS.longPress.kinds;
  const multiClick = { ...RECOGNIZER_DEFAULTS.multiClick, ...options.multiClick };
  const pinchCfg = { ...RECOGNIZER_DEFAULTS.pinch, ...options.pinch };
  const wheelCfg: WheelOptions = { ...WHEEL_DEFAULTS, ...options.wheel };
  const timers = options.timers;
  const stale = options.stale ?? 1000;
  let dragModifier: ModifierKey | null = options.dragModifier ?? null;
  const platform: Platform = options.platform ?? "other";
  // A host with no camera: canvas units are screen px.
  const toCanvas = options.toCanvas ?? ((p: Point): Point => ({ x: p.x, y: p.y }));

  let press: Press | null = null;
  let lastClick: { time: number; screen: Point; button: number; count: number } | null = null;
  let lastTime = 0;
  let disposed = false;

  const pinchTracker = createPinchTracker(pinchCfg, toCanvas, emit);

  const pointerOf = (e: RawPointerEvent): GesturePointer => {
    const screen = finitePoint(e.screen);
    return {
      screen,
      canvas: toCanvas(screen),
      kind: kindOf(e.pointerType),
      buttons: e.buttons,
      modifiers: toModifiers(e.modifiers),
      pointerId: e.pointerId,
      button: e.button,
      time: e.time,
      ...(e.pressure !== undefined ? { pressure: e.pressure } : {}),
    };
  };

  const clearTimer = (p: Press) => {
    if (p.timer !== undefined && timers) timers.clearTimer(p.timer);
    p.timer = undefined;
  };

  const endPress = (): Press | null => {
    const p = press;
    if (p) clearTimer(p);
    press = null;
    return p;
  };

  const cancelPress = (reason: CancelReason, pointer?: GesturePointer) => {
    const p = endPress();
    if (!p) return;
    emit({ type: "cancel", pointer: pointer ?? p.last, origin: p.origin, reason, dragged: p.dragging });
  };

  const releasePress = (pointer: GesturePointer) => {
    const p = endPress();
    if (!p) return;
    const click = !p.dragging && !p.longPressed;
    let clickCount = 0;
    if (click) {
      const prev = lastClick;
      const repeat =
        !!prev &&
        prev.button === p.origin.button &&
        p.origin.time - prev.time <= multiClick.ms &&
        dist(prev.screen, p.origin.screen) <= multiClick.px;
      clickCount = repeat ? prev.count + 1 : 1;
      lastClick = { time: pointer.time, screen: p.origin.screen, button: p.origin.button, count: clickCount };
    } else {
      lastClick = null;
    }
    emit({ type: "release", pointer, origin: p.origin, click, clickCount, dragged: p.dragging });
  };

  /**
   * A pointerup that never came (released outside the page, a pen lifted out of range, a lost event):
   * a press of the same pointer, or a mouse / pen press untouched for `stale` ms, is over. A finger that
   * lands again under its old id, or one resting untouched for `stale` ms outside any press or pinch, is gone.
   */
  const dropMissedUps = (e: RawPointerEvent, kind: PointerKind) => {
    const p = press;
    if (p) {
      const same = p.origin.pointerId === e.pointerId;
      const mixed = kind !== "touch" || p.origin.kind !== "touch"; // two fingers make a pinch, never a stale press
      if (same || (mixed && e.time - p.last.time > stale)) cancelPress("missed-up");
    }
    if (kind === "touch") pinchTracker.dropMissedTouch(e, () => press?.origin.pointerId, stale);
  };

  const onDown = (e: RawPointerEvent) => {
    const down = pointerOf(e);
    // The press's button as the platform means it (macOS: Ctrl+click is a secondary click)
    const pointer: GesturePointer = { ...down, button: platformButton(down, platform, dragModifier) };
    dropMissedUps(e, pointer.kind);
    if (pointer.kind === "touch") {
      const handled = pinchTracker.onTouchDown(pointer, press ? press.origin.kind : null, () => cancelPress("multitouch"));
      if (handled) return;
    }
    if (press || pinchTracker.hasPinch()) return; // one press at a time
    const p: Press = {
      origin: pointer,
      last: pointer,
      dragging: false,
      longPressed: false,
      timer: undefined,
    };
    press = p;
    if (timers && longPressKinds.includes(pointer.kind)) {
      p.timer = timers.setTimer(() => {
        p.timer = undefined;
        if (press !== p || p.dragging || disposed) return;
        p.longPressed = true;
        emit({ type: "longPress", pointer: p.last, origin: p.origin });
      }, longPressMs);
    }
    emit({ type: "press", pointer });
  };

  const onMove = (e: RawPointerEvent) => {
    const kind = kindOf(e.pointerType);
    if (kind === "touch" && pinchTracker.onTouchMove(e)) return;
    if (press && press.origin.pointerId === e.pointerId) {
      const pointer = pointerOf(e);
      // A mouse or pen moving with no button down and no pointerup before it: the release was missed.
      if (pointer.kind !== "touch" && e.buttons === 0) {
        releasePress(pointer);
        return;
      }
      const p = press;
      p.last = pointer;
      if (!p.dragging) {
        if (dist(pointer.screen, p.origin.screen) <= thresholds[p.origin.kind]) return;
        p.dragging = true;
        clearTimer(p);
        emit({ type: "dragStart", pointer, origin: p.origin });
        return;
      }
      emit({ type: "move", pointer, origin: p.origin });
      return;
    }
    if (!press && kind !== "touch" && e.buttons === 0) emit({ type: "hover", pointer: pointerOf(e) });
  };

  const onUp = (e: RawPointerEvent) => {
    if (kindOf(e.pointerType) === "touch" && pinchTracker.onTouchUp(e)) return;
    if (press && press.origin.pointerId === e.pointerId) releasePress(pointerOf(e));
  };

  const onCancel = (e: RawPointerEvent, reason: CancelReason) => {
    if (kindOf(e.pointerType) === "touch" && pinchTracker.onTouchCancel(e)) return;
    if (press && press.origin.pointerId === e.pointerId) cancelPress(reason, pointerOf(e));
  };

  const onWheel = (e: RawWheelEvent) => {
    const modifiers = toModifiers(e.modifiers);
    const screen = finitePoint(e.screen);
    const at = { screen, canvas: toCanvas(screen) };
    const intent = classifyWheel(wheelDelta(e.deltaX, e.deltaY, e.deltaMode, wheelCfg), modifiers, wheelCfg);
    if (intent.kind === "zoom") {
      if (intent.factor !== 1) emit({ type: "zoom", factor: intent.factor, at, modifiers, time: e.time });
      return;
    }
    if (intent.delta.x === 0 && intent.delta.y === 0) return;
    emit({ type: "scroll", delta: intent.delta, at, modifiers, time: e.time });
  };

  const cancelAll = (reason: CancelReason) => {
    cancelPress(reason);
    pinchTracker.cancel(() => lastTime);
  };

  return {
    feed(event) {
      if (disposed) return;
      if (Number.isFinite(event.time)) lastTime = event.time;
      switch (event.type) {
        case "pointerdown":
          return onDown(event);
        case "pointermove":
          return onMove(event);
        case "pointerup":
          return onUp(event);
        case "pointercancel":
          return onCancel(event, "pointercancel");
        case "lostpointercapture":
          // Also fires right after pointerup; by then the press is gone and this is a no-op. The content
          // losing its capture (the surface just took the pointer) is not the gesture's end.
          if (event.lostBy === "content") return;
          return onCancel(event, "lostcapture");
        case "wheel":
          return onWheel(event);
        case "gesturestart":
        case "gesturechange":
        case "gestureend":
          return pinchTracker.onSafari(event);
      }
    },
    cancel: cancelAll,
    reset() {
      cancelAll("reset");
      pinchTracker.clearTouches();
      lastClick = null;
    },
    active() {
      return press ? { pointerId: press.origin.pointerId, kind: press.origin.kind, dragging: press.dragging } : null;
    },
    pinching() {
      return pinchTracker.isPinching();
    },
    setDragModifier(key) {
      dragModifier = key;
    },
    dispose() {
      if (press) clearTimer(press);
      press = null;
      pinchTracker.dispose();
      disposed = true;
    },
  };
}
