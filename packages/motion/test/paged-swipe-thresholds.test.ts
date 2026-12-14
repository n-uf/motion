/**
 * Property tests (P-S1..P-S4), coverage floors, and red-control mutants for per-input start
 * thresholds (`PagedSwipeConfig.thresholds`) and first-class `"mouse"` swipes across gestures and browser drivers.
 */
import { describe, expect, it } from "vitest";
import {
  dispatchSwipeMouse,
  pagedSwipeOn,
  SWIPE_KEEP_ATTRIBUTE,
  SWIPE_LIFT_WAIT_MS,
  SWIPE_MOUSE_EVENT,
  SWIPE_PAGES_ATTRIBUTE,
  type SwipeElement,
  type SwipeHost,
} from "../browser";
import { createFakeClock } from "../src/clock";
import {
  PAGED_SWIPE_DEFAULTS,
  PAGED_SWIPE_IDLE,
  pagedSwipeReducer,
  type PagedSwipeConfig,
  type PagedSwipeContext,
  type PagedSwipeInput,
  type PagedSwipeState,
  type SwipeInput,
} from "../src/gestures";

const CONTEXT: PagedSwipeContext = { hasPrev: true, hasNext: true, size: 400, blocked: false, scrolledAt: null };
const BASE: PagedSwipeState = { ...PAGED_SWIPE_IDLE, context: CONTEXT };
const NO_MODS = { shift: false, ctrl: false, alt: false, meta: false };

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stepAll(events: ReadonlyArray<PagedSwipeInput>, config: PagedSwipeConfig, initial: PagedSwipeState = BASE): PagedSwipeState[] {
  const out: PagedSwipeState[] = [];
  let cur = initial;
  for (const ev of events) {
    cur = pagedSwipeReducer(cur, ev, config);
    out.push(cur);
  }
  return out;
}

function expectedThreshold(config: PagedSwipeConfig, input: SwipeInput): number {
  const base = Number.isFinite(config.threshold) ? Math.max(0, config.threshold) : PAGED_SWIPE_DEFAULTS.threshold;
  const specific = config.thresholds?.[input];
  if (specific !== undefined && Number.isFinite(specific)) return Math.max(0, specific);
  return input === "mouse" ? Math.min(base, 8) : base;
}

function armAndMoveBy(input: SwipeInput, dx: number, config: PagedSwipeConfig, dt = 20): PagedSwipeState {
  if (input === "wheel") {
    return stepAll([{ type: "wheel", dx, dy: 0, t: 10, modifiers: NO_MODS }], config).at(-1)!;
  }
  const kind = input === "touch" ? "touch" : "mouse";
  return stepAll(
    [
      { type: `${kind}-start`, x: 200, y: 200, t: 0 },
      { type: `${kind}-move`, x: 200 - dx, y: 200, t: dt },
    ],
    config,
  ).at(-1)!;
}

function naiveEntryVelocityBug(moves: ReadonlyArray<{ dx: number; t: number }>, endT: number, config: PagedSwipeConfig): PagedSwipeState {
  // Exact 26.11.64 entry-velocity bug applied to mouse-move: armed stays at travel=0 so threshold crossing divides total dx by dt.
  let travel = 0;
  let lastT = 0;
  let peak = 0;
  let tracking = false;
  const limit = expectedThreshold(config, "mouse");
  for (const m of moves) {
    const dt = m.t - lastT;
    if (!tracking) {
      if (Math.abs(m.dx) >= limit) {
        tracking = true;
        travel = m.dx;
        peak = dt > 0 ? m.dx / dt : 0;
      }
      lastT = m.t;
    } else {
      const step = m.dx - travel;
      peak = Math.max(peak, dt > 0 ? step / dt : 0);
      travel = m.dx;
      lastT = m.t;
    }
  }
  const commit = Math.abs(travel) / 400 >= config.commitFraction || peak >= config.commitVelocity;
  return {
    ...BASE,
    phase: "settling",
    input: "mouse",
    outcome: commit ? "commit" : "cancel",
    ended: endT,
    lastWheel: endT,
    progress: travel / 400,
    target: commit ? "next" : null,
  };
}

class DomNode implements SwipeElement {
  parentElement: DomNode | null;
  scrollLeft = 0;
  scrollTop = 0;
  scrollWidth = 400;
  scrollHeight = 800;
  clientWidth = 400;
  clientHeight = 800;
  ox = "visible";
  oy = "visible";
  readonly attrs = new Map<string, string>();
  readonly handlers = new Map<string, Array<(ev: unknown) => void>>();
  constructor(parent: DomNode | null = null) {
    this.parentElement = parent;
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  contains(other: unknown): boolean {
    for (let n = other instanceof DomNode ? other : null; n !== null; n = n.parentElement) if (n === this) return true;
    return false;
  }
  addEventListener(type: string, fn: (ev: unknown) => void): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    this.handlers.set(
      type,
      (this.handlers.get(type) ?? []).filter((h) => h !== fn),
    );
  }
  dispatchEvent(raw: unknown): boolean {
    const ev = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    if (ev.target === undefined) ev.target = this;
    for (const fn of this.handlers.get(String(ev.type)) ?? []) fn(ev);
    return this.parentElement ? this.parentElement.dispatchEvent(ev) : true;
  }
}

function makeHost(withCustomEvent = true): SwipeHost & {
  fireScroll(target: unknown): void;
  CustomEvent?: new (type: string, init: { bubbles: boolean; composed: boolean; detail: unknown }) => unknown;
} {
  const scrollListeners = new Set<(ev: unknown) => void>();
  return {
    innerWidth: 400,
    innerHeight: 800,
    getComputedStyle: (el) => ({ overflowX: (el as DomNode).ox, overflowY: (el as DomNode).oy, direction: "ltr" }),
    addEventListener: (type, fn) => {
      if (type === "scroll") scrollListeners.add(fn as (ev: unknown) => void);
    },
    removeEventListener: (type, fn) => {
      if (type === "scroll") scrollListeners.delete(fn as (ev: unknown) => void);
    },
    fireScroll: (target) => {
      for (const fn of scrollListeners) fn({ target });
    },
    ...(withCustomEvent
      ? {
          CustomEvent: class {
            readonly type: string;
            readonly bubbles: boolean;
            readonly composed: boolean;
            readonly detail: unknown;
            constructor(type: string, init: { bubbles: boolean; composed: boolean; detail: unknown }) {
              this.type = type;
              this.bubbles = init.bubbles;
              this.composed = init.composed;
              this.detail = init.detail;
            }
          },
        }
      : {}),
  };
}

function sendTouch(node: DomNode, type: string, x: number, y: number, id = 1, fingers = 1): void {
  const pt = { identifier: id, clientX: x, clientY: y };
  node.dispatchEvent({ type, target: node, touches: { length: fingers }, changedTouches: Object.assign([pt], { length: 1 }) });
}

function sendWheel(node: DomNode, dx: number): void {
  node.dispatchEvent({
    type: "wheel",
    target: node,
    deltaX: dx,
    deltaY: 0,
    deltaMode: 0,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    preventDefault: () => undefined,
  });
}

describe("P-S1: per-input threshold resolution and backwards compatibility", () => {
  it("resolves threshold >= 30 cases per input, >= 20 zero, >= 20 invalid/negative, and >= 20 defaults spreads", () => {
    const rnd = seeded(101);
    const scalars = [24, 40, 4, 0, Number.NaN, -5];
    const inputs: SwipeInput[] = ["touch", "wheel", "mouse"];
    const overrides = [undefined, 0, 5, 14, 32, -3, Number.NaN, Number.POSITIVE_INFINITY];

    // 30+ cases per input across scalar thresholds and overrides.
    for (const input of inputs) {
      for (let i = 0; i < 36; i += 1) {
        const threshold = scalars[i % scalars.length]!;
        const ov = overrides[Math.floor(rnd() * overrides.length)];
        const cfg: PagedSwipeConfig = {
          ...PAGED_SWIPE_DEFAULTS,
          threshold,
          thresholds: ov === undefined ? undefined : { [input]: ov },
        };
        const want = expectedThreshold(cfg, input);
        if (want > 1) {
          const below = armAndMoveBy(input, Math.max(1, want - 0.5), cfg);
          expect(below.phase, `${input} below ${want}`).toBe("armed");
        }
        const at = armAndMoveBy(input, Math.max(want, want === 0 ? 1 : want), cfg);
        expect(at.phase, `${input} at ${want}`).toBe("tracking");
      }
    }

    // >= 20 threshold === 0 checks (zero movement stays armed; non-zero tracks).
    for (let i = 0; i < 24; i += 1) {
      const cfg: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, threshold: 0, thresholds: i % 2 === 0 ? { touch: 0, wheel: 0, mouse: 0 } : undefined };
      const zeroMouse = stepAll(
        [
          { type: "mouse-start", x: 200, y: 200, t: 0 },
          { type: "mouse-move", x: 200, y: 200, t: 10 },
        ],
        cfg,
      ).at(-1)!;
      expect(zeroMouse.phase).toBe("armed");
      const zeroTouch = stepAll(
        [
          { type: "touch-start", x: 200, y: 200, t: 0 },
          { type: "touch-move", x: 200, y: 200, t: 10 },
        ],
        cfg,
      ).at(-1)!;
      expect(zeroTouch.phase).toBe("armed");
      expect(armAndMoveBy("mouse", 1, cfg).phase).toBe("tracking");
      expect(armAndMoveBy("touch", 1, cfg).phase).toBe("tracking");
    }

    // >= 20 invalid/negative override checks.
    const bads = [-10, -0.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (let i = 0; i < 25; i += 1) {
      const input = inputs[i % inputs.length]!;
      const bad = bads[Math.floor(i / inputs.length) % bads.length]!;
      const cfg: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, threshold: 20, thresholds: { [input]: bad } };
      const want = expectedThreshold(cfg, input);
      expect(want).toBe(bad < 0 && Number.isFinite(bad) ? 0 : input === "mouse" ? 8 : 20);
      if (want > 1) expect(armAndMoveBy(input, want - 1, cfg).phase).toBe("armed");
      expect(armAndMoveBy(input, want === 0 ? 1 : want, cfg).phase).toBe("tracking");
    }

    // >= 20 `{ ...PAGED_SWIPE_DEFAULTS, threshold: X }` spread checks.
    for (let i = 0; i < 24; i += 1) {
      const X = 12 + i * 2;
      const cfg: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, threshold: X };
      expect(armAndMoveBy("touch", X - 1, cfg).phase).toBe("armed");
      expect(armAndMoveBy("touch", X, cfg).phase).toBe("tracking");
      expect(armAndMoveBy("wheel", X - 1, cfg).phase).toBe("armed");
      expect(armAndMoveBy("wheel", X, cfg).phase).toBe("tracking");
      expect(armAndMoveBy("mouse", Math.min(X, 8) - 1, cfg).phase).toBe("armed");
      expect(armAndMoveBy("mouse", Math.min(X, 8), cfg).phase).toBe("tracking");
    }

    // Red controls: verify broken configs/assumptions violate P-S1.
    const redIgnore: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, threshold: 24, thresholds: { mouse: 12 } };
    expect(armAndMoveBy("mouse", 10, { ...redIgnore, thresholds: undefined }).phase).not.toBe(armAndMoveBy("mouse", 10, redIgnore).phase);
    const redBakedDefaults = { ...PAGED_SWIPE_DEFAULTS, thresholds: { touch: 24, wheel: 24, mouse: 8 }, threshold: 40 };
    expect(armAndMoveBy("touch", 25, redBakedDefaults).phase).toBe("tracking"); // would wrongly track < 40 if defaults baked `thresholds`
  });
});

describe("P-S2: honest frame-delta entry velocity on mouse-move", () => {
  it("keeps >= 30 slow creeps un-committed, >= 30 fast flicks committed, and >= 20 2-sample handoffs exact", () => {
    const rnd = seeded(202);

    // >= 30 multi-frame slow mouse creeps across 8 px and custom thresholds.
    for (let i = 0; i < 32; i += 1) {
      const limit = 8 + (i % 4) * 4;
      const cfg: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, thresholds: { mouse: limit } };
      const steps = limit + 2;
      const dt = 8; // real speed ~0.125 px/ms (< 0.6), whereas broken total/dt would be ~limit/8 >= 1.0!
      const events: PagedSwipeInput[] = [{ type: "mouse-start", x: 300, y: 200, t: 0 }];
      const moves: Array<{ dx: number; t: number }> = [];
      for (let s = 1; s <= steps; s += 1) {
        const dx = s;
        const t = s * dt;
        events.push({ type: "mouse-move", x: 300 - dx, y: 200, t });
        moves.push({ dx, t });
      }
      const endT = (steps + 1) * dt;
      events.push({ type: "mouse-end", t: endT });
      const res = stepAll(events, cfg).at(-1)!;
      expect(res).toMatchObject({ phase: "settling", input: "mouse", outcome: "cancel" });
      if (res.phase === "settling") expect(res.releaseVelocity).toBeCloseTo(1 / dt, 8);
      // Red control: reverting armed mouse-move to total/dt falsely commits every slow creep here.
      expect(naiveEntryVelocityBug(moves, endT, cfg)).toMatchObject({ outcome: "commit" });
    }

    // >= 30 fast flicks commit cleanly.
    for (let i = 0; i < 32; i += 1) {
      const dt = 6 + Math.floor(rnd() * 10);
      const jump = Math.ceil((0.75 + rnd() * 0.6) * dt + 8);
      const end = stepAll(
        [
          { type: "mouse-start", x: 300, y: 200, t: 0 },
          { type: "mouse-move", x: 300 - jump, y: 200, t: dt },
          { type: "mouse-end", t: dt + 2 },
        ],
        PAGED_SWIPE_DEFAULTS,
      ).at(-1)!;
      expect(end).toMatchObject({ phase: "settling", input: "mouse", outcome: "commit", target: "next" });
    }

    // >= 20 2-sample host handoffs (including dt === 0, negative dt, small/large positive dt).
    for (let i = 0; i < 24; i += 1) {
      const dx = 9 + (i % 15);
      const dt = i < 4 ? 0 : i < 8 ? -5 : (i - 7) * 4;
      const track = stepAll(
        [
          { type: "mouse-start", x: 300, y: 200, t: 100 },
          { type: "mouse-move", x: 300 - dx, y: 200, t: 100 + dt },
        ],
        PAGED_SWIPE_DEFAULTS,
      ).at(-1)!;
      expect(track.phase).toBe("tracking");
      if (track.phase === "tracking") {
        expect(Number.isFinite(track.peak)).toBe(true);
        expect(track.travel).toBe(dx);
        expect(track.progress).toBeCloseTo(dx / 400, 12);
        expect(track.peak).toBe(dt > 0 ? dx / dt : 0);
      }
    }
  });
});

describe("P-S3: hybrid-device input isolation and mouse lifecycle", () => {
  it("isolates touch, wheel, and mouse across lockout, scroll, foreign events, and settling", () => {
    const rnd = seeded(303);

    for (let i = 0; i < 28; i += 1) {
      // 1) Mouse bypasses wheel lockout and scrolledRecently; skips lockout on settled AND cancel from committing settling.
      const commitWheel = stepAll(
        [
          { type: "wheel", dx: 200, dy: 0, t: 0, modifiers: NO_MODS },
          { type: "tick", t: 120 },
          { type: "settled" },
        ],
        PAGED_SWIPE_DEFAULTS,
      ).at(-1)!;
      expect(commitWheel.phase).toBe("lockout");

      const duringLockout = stepAll(
        [
          { type: "mouse-start", x: 300, y: 200, t: 150 + i },
          { type: "mouse-move", x: 290, y: 200, t: 165 + i },
          { type: "scrolled", t: 170 + i },
          // Foreign touch events do nothing while mouse is tracking.
          { type: "touch-move", x: 100, y: 200, t: 172 + i },
          { type: "touch-end", t: 175 + i },
          { type: "mouse-move", x: 120, y: 200, t: 185 + i },
          { type: "mouse-end", t: 190 + i },
        ],
        PAGED_SWIPE_DEFAULTS,
        commitWheel,
      );
      expect(duringLockout[1]).toMatchObject({ phase: "tracking", input: "mouse" });
      expect(duringLockout[2]).toMatchObject({ phase: "tracking", input: "mouse" });
      expect(duringLockout[4]).toMatchObject({ phase: "tracking", input: "mouse" });
      const settledEnd = duringLockout.at(-1)!;
      expect(settledEnd).toMatchObject({ phase: "settling", input: "mouse", outcome: "commit" });
      expect(pagedSwipeReducer(settledEnd, { type: "settled" }, PAGED_SWIPE_DEFAULTS).phase).toBe("idle");
      expect(pagedSwipeReducer(settledEnd, { type: "cancel" }, PAGED_SWIPE_DEFAULTS).phase).toBe("idle");

      // 2) Touch and wheel committing settles still enter lockout on both settled and cancel.
      const commitTouch = stepAll(
        [
          { type: "touch-start", x: 300, y: 200, t: 0 },
          { type: "touch-move", x: 120, y: 200, t: 20 },
          { type: "touch-end", t: 25 },
        ],
        PAGED_SWIPE_DEFAULTS,
      ).at(-1)!;
      expect(pagedSwipeReducer(commitTouch, { type: "settled" }, PAGED_SWIPE_DEFAULTS).phase).toBe("lockout");
      expect(pagedSwipeReducer(commitTouch, { type: "cancel" }, PAGED_SWIPE_DEFAULTS).phase).toBe("lockout");

      // 3) Mouse bypasses scrolledRecently.
      const scrolled = pagedSwipeReducer(BASE, { type: "scrolled", t: 1000 }, PAGED_SWIPE_DEFAULTS);
      expect(pagedSwipeReducer(scrolled, { type: "mouse-start", x: 300, y: 200, t: 1020 }, PAGED_SWIPE_DEFAULTS)).toMatchObject({
        phase: "armed",
        input: "mouse",
      });

      // 4) Active tracking ignores foreign starts, and touch ignores interleaved mouse-move/mouse-end.
      const trackingTouch = stepAll(
        [
          { type: "touch-start", x: 300, y: 200, t: 0 },
          { type: "touch-move", x: 250, y: 200, t: 20 },
        ],
        PAGED_SWIPE_DEFAULTS,
      ).at(-1)!;
      const afterForeign = stepAll(
        [
          { type: "mouse-start", x: 300, y: 200, t: 25 },
          { type: "mouse-move", x: 100, y: 200, t: 30 },
          { type: "mouse-end", t: 35 },
          { type: "wheel", dx: 40 + rnd() * 20, dy: 0, t: 40, modifiers: NO_MODS },
        ],
        PAGED_SWIPE_DEFAULTS,
        trackingTouch,
      );
      for (const s of afterForeign) expect(s).toMatchObject({ phase: "tracking", input: "touch", travel: 50 });
    }
  });
});

describe("P-S4: browser SWIPE_MOUSE_EVENT nested composition, hybrid subtree, elapsed, and flags", () => {
  it("handles nested pagers, keep, scrollers, hybrid touch+mouse, elapsed clocks, and fallback dispatch >= 20 cases", () => {
    // >= 20 nested inner vs outer resolution cases under varied page availability.
    const rnd = seeded(404);
    for (let i = 0; i < 24; i += 1) {
      const clock = createFakeClock();
      const host = makeHost(i % 2 === 0);
      const outerEl = new DomNode();
      const innerEl = new DomNode(outerEl);
      const targetEl = new DomNode(innerEl);
      const outer = pagedSwipeOn(outerEl, { clock, host });
      const inner = pagedSwipeOn(innerEl, { clock, host });
      const innerNext = i % 3 !== 0;
      outer.swipe.send({ type: "context", hasPrev: true, hasNext: true });
      inner.swipe.send({ type: "context", hasPrev: false, hasNext: innerNext });

      clock.tick(100);
      const elapsed = 12 + Math.floor(rnd() * 20);
      dispatchSwipeMouse(targetEl, { type: "mouse-start", x: 200, y: 400, elapsed }, host);
      dispatchSwipeMouse(targetEl, { type: "mouse-move", x: 185, y: 400 }, host); // left = next (15 px > 8 px)
      if (innerNext) {
        expect(inner.swipe.peek()).toMatchObject({ phase: "tracking", input: "mouse", target: "next" });
        expect(outer.swipe.peek().phase).toBe("idle");
      } else {
        expect(inner.swipe.peek().phase).toBe("idle");
        expect(outer.swipe.peek()).toMatchObject({ phase: "tracking", input: "mouse", target: "next" });
      }
      outer.dispose();
      inner.dispose();
    }

    // >= 20 hybrid real touch + mouse + data-swipe-keep + canScrollFurther + elapsed edge cases on same subtree.
    for (let i = 0; i < 22; i += 1) {
      const clock = createFakeClock();
      const host = makeHost(true);
      const root = new DomNode();
      const kept = new DomNode(root);
      kept.setAttribute(SWIPE_KEEP_ATTRIBUTE, "x");
      const scroller = new DomNode(root);
      scroller.ox = "auto";
      scroller.scrollWidth = 900;
      const on = pagedSwipeOn(root, { clock, host, wheel: true });
      on.swipe.send({ type: "context", hasPrev: true, hasNext: true });
      expect(root.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x- wx+ wx-");

      // Mouse respects data-swipe-keep and scroller that canScrollFurther.
      dispatchSwipeMouse(kept, { type: "mouse-start", x: 200, y: 400 }, host);
      dispatchSwipeMouse(kept, { type: "mouse-move", x: 180, y: 400 }, host);
      expect(on.swipe.peek().phase).toBe("idle");

      dispatchSwipeMouse(scroller, { type: "mouse-start", x: 200, y: 400 }, host);
      dispatchSwipeMouse(scroller, { type: "mouse-move", x: 180, y: 400 }, host);
      expect(on.swipe.peek().phase).toBe("idle");

      // Mouse ignores edgeZone (starts at x=4), activates at 8 px, and ends immediately (no 34 ms wait).
      const elapsedCases = [16, 0, -10, Number.NaN, undefined];
      const elapsed = elapsedCases[i % elapsedCases.length];
      clock.tick(20);
      dispatchSwipeMouse(root, { type: "mouse-start", x: 4, y: 400, elapsed }, host);
      dispatchSwipeMouse(root, { type: "mouse-move", x: -12, y: 400 }, host);
      const tracked = on.swipe.peek();
      expect(tracked).toMatchObject({ phase: "tracking", input: "mouse", travel: 16 });
      if (tracked.phase === "tracking") expect(tracked.peak).toBe(elapsed === 16 ? 1 : 0);
      dispatchSwipeMouse(root, { type: "mouse-end" }, host);
      expect(on.swipe.peek()).toMatchObject({
        phase: "settling",
        input: "mouse",
        outcome: elapsed === 16 ? "commit" : "cancel",
      }); // immediate without clock.tick(SWIPE_LIFT_WAIT_MS)
      on.swipe.send({ type: "settled" });
      expect(on.swipe.peek().phase).toBe("idle");

      // Same element with real touch: edgeZone claims x=4, 15 px (< 24) stays armed, 25 px tracks, touchend waits 34 ms.
      sendTouch(root, "touchstart", 4, 400);
      sendTouch(root, "touchmove", 50, 400);
      expect(on.swipe.peek().phase).toBe("idle");

      sendTouch(root, "touchstart", 200, 400);
      clock.tick(10);
      sendTouch(root, "touchmove", 185, 400);
      expect(on.swipe.peek()).toMatchObject({ phase: "armed", input: "touch" });
      clock.tick(10);
      sendTouch(root, "touchmove", 170, 400);
      expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "touch" });
      sendTouch(root, "touchend", 170, 400);
      expect(on.swipe.peek().phase).toBe("tracking"); // waiting SWIPE_LIFT_WAIT_MS
      clock.tick(SWIPE_LIFT_WAIT_MS);
      expect(on.swipe.peek().phase).toBe("settling");
      on.swipe.send({ type: "settled" });
      clock.tick(500);

      // Foreign cancel isolation across touchcancel, mouse cancel, and active wheel tracking.
      dispatchSwipeMouse(root, { type: "mouse-start", x: 200, y: 400 }, host);
      dispatchSwipeMouse(root, { type: "mouse-move", x: 180, y: 400 }, host);
      sendTouch(root, "touchcancel", 180, 400);
      expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "mouse" });
      dispatchSwipeMouse(root, { type: "cancel" }, host);
      expect(on.swipe.peek()).toMatchObject({ phase: "settling", input: "mouse", outcome: "cancel" });
      on.swipe.send({ type: "settled" });
      expect(on.swipe.peek().phase).toBe("idle");

      sendWheel(root, 40);
      expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
      dispatchSwipeMouse(root, { type: "mouse-start", x: 200, y: 400 }, host);
      dispatchSwipeMouse(root, { type: "cancel" }, host);
      expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });

      on.dispose();
    }

    // Touch-off + mouse-on announces x+ x-; mouse: false and touch: false without mouse attach zero mouse listeners.
    const clock = createFakeClock();
    const host = makeHost(true);
    const el = new DomNode();
    const mouseOnly = pagedSwipeOn(el, { clock, host, touch: false, mouse: true, wheel: true });
    mouseOnly.swipe.send({ type: "context", hasPrev: true, hasNext: true });
    expect(el.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x- wx+ wx-");
    expect(SWIPE_MOUSE_EVENT).toBe("swipe-mouse");
    mouseOnly.dispose();
    expect(el.handlers.get(SWIPE_MOUSE_EVENT)?.length ?? 0).toBe(0);

    const noMouse = pagedSwipeOn(el, { clock, host, touch: true, mouse: false });
    noMouse.swipe.send({ type: "context", hasPrev: true, hasNext: true });
    expect(el.handlers.get(SWIPE_MOUSE_EVENT)?.length ?? 0).toBe(0);
    dispatchSwipeMouse(el, { type: "mouse-start", x: 200, y: 400 }, host);
    dispatchSwipeMouse(el, { type: "mouse-move", x: 180, y: 400 }, host);
    expect(noMouse.swipe.peek().phase).toBe("idle");
    noMouse.dispose();

    const wheelDefault = pagedSwipeOn(el, { clock, host, touch: false, wheel: true });
    wheelDefault.swipe.send({ type: "context", hasPrev: true, hasNext: true });
    expect(el.handlers.get(SWIPE_MOUSE_EVENT)?.length ?? 0).toBe(0);
    expect(el.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("wx+ wx-");
    wheelDefault.dispose();

    // Blocked contexts ignore mouse-start in idle and lockout; claimed mouse-start while armed returns to idle.
    const blockedIdle = { ...BASE, context: { ...CONTEXT, blocked: true } };
    expect(pagedSwipeReducer(blockedIdle, { type: "mouse-start", x: 200, y: 400, t: 0 }, PAGED_SWIPE_DEFAULTS).phase).toBe("idle");
    const blockedLockout: PagedSwipeState = { phase: "lockout", context: { ...CONTEXT, blocked: true }, until: 500, lastWheel: 100, progress: 0, target: null };
    expect(pagedSwipeReducer(blockedLockout, { type: "mouse-start", x: 200, y: 400, t: 200 }, PAGED_SWIPE_DEFAULTS).phase).toBe("lockout");
    const armedMouse = pagedSwipeReducer(BASE, { type: "mouse-start", x: 200, y: 400, t: 0 }, PAGED_SWIPE_DEFAULTS);
    expect(armedMouse).toMatchObject({ phase: "armed", input: "mouse" });
    expect(pagedSwipeReducer(armedMouse, { type: "mouse-start", x: 200, y: 400, t: 10, claimed: true }, PAGED_SWIPE_DEFAULTS).phase).toBe("idle");
  });
});
