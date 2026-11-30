import { describe, expect, it } from "vitest";
import { createFakeClock } from "../src/clock";
import {
  createPagedSwipe,
  NO_MODIFIERS,
  PAGED_SWIPE_DEFAULTS,
  PAGED_SWIPE_IDLE,
  pagedSwipeDeadline,
  pagedSwipeReducer,
  rubberBand,
  swipeProgress,
  type Modifiers,
  type PagedSwipeConfig,
  type PagedSwipeInput,
  type PagedSwipeState,
} from "../src/gestures";

describe("paged swipe", () => {
  const BOTH = { type: "context", hasPrev: true, hasNext: true, size: 1000 } as const;
  const wheel = (dx: number, dy: number, t: number, extra: { modifiers?: Partial<Modifiers>; canScrollFurther?: boolean } = {}): PagedSwipeInput => ({
    type: "wheel",
    dx,
    dy,
    t,
    modifiers: { ...NO_MODIFIERS, ...extra.modifiers },
    ...(extra.canScrollFurther ? { canScrollFurther: true } : {}),
  });
  const run = (events: readonly PagedSwipeInput[], config: PagedSwipeConfig = PAGED_SWIPE_DEFAULTS, from: PagedSwipeState = PAGED_SWIPE_IDLE): PagedSwipeState =>
    events.reduce((s, e) => pagedSwipeReducer(s, e, config), from);

  it("a wheel run arms, tracks past the threshold, commits on going idle past the commit share, then locks out its momentum", () => {
    const armed = run([BOTH, wheel(10, 1, 0)]);
    expect(armed.phase).toBe("armed");
    const tracking = run([wheel(20, 0, 16), wheel(400, 0, 32)], undefined, armed);
    expect(tracking).toMatchObject({ phase: "tracking", target: "next" });
    expect(tracking.progress).toBeCloseTo(0.43, 5);
    // Still within the idle time: tracking goes on.
    expect(run([{ type: "tick", t: 151 }], undefined, tracking).phase).toBe("tracking");
    const settling = run([{ type: "tick", t: 152 }], undefined, tracking);
    expect(settling).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    const lockout = run([{ type: "settled" }], undefined, settling);
    expect(lockout).toMatchObject({ phase: "lockout", until: 152 + 350 });
    // Momentum during the lockout is swallowed; after it, the same run is still claimed and cannot arm.
    expect(run([wheel(30, 0, 300)], undefined, lockout).phase).toBe("lockout");
    const after = run([wheel(30, 0, 300), wheel(30, 0, 510)], undefined, lockout);
    expect(after).toMatchObject({ phase: "idle", claimed: true });
    expect(run([wheel(30, 0, 600)], undefined, after).phase).toBe("idle");
    // Once the wheel has rested `idle` ms, a new run arms.
    expect(run([wheel(30, 0, 700)], undefined, after).phase).toBe("tracking");
  });

  it("one large sample tracks at once; progress is travel over the page size", () => {
    const s = run([BOTH, wheel(-250, 0, 0)]);
    expect(s).toMatchObject({ phase: "tracking", target: "prev" });
    expect(s.progress).toBeCloseTo(-0.25, 5);
  });

  it("refuses to arm, claiming the run for scrolling, on each arming rule", () => {
    const refused = (s: PagedSwipeState): boolean => s.phase === "idle" && s.claimed;
    expect(refused(run([BOTH, wheel(10, 5, 0)]))).toBe(true); // not more than twice the cross movement
    expect(refused(run([BOTH, wheel(10, 0, 0, { modifiers: { ctrl: true } })]))).toBe(true); // a pinch
    expect(refused(run([BOTH, wheel(10, 0, 0, { canScrollFurther: true })]))).toBe(true); // something scrolls further
    expect(refused(run([{ ...BOTH, hasNext: false }, wheel(10, 0, 0)]))).toBe(true); // no page that way
    const meta: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, modifier: "meta" };
    expect(refused(run([BOTH, wheel(10, 0, 0)], meta))).toBe(true); // the modifier isn't held
    expect(run([BOTH, wheel(10, 0, 0, { modifiers: { meta: true } })], meta).phase).toBe("armed");
    // Blocked (a drag owns the pointer): nothing arms.
    expect(run([BOTH, { type: "block", on: true }, wheel(30, 0, 0)]).phase).toBe("idle");
    // A claimed run stays claimed while the wheel keeps going, then a rest frees it.
    const claimed = run([BOTH, wheel(10, 8, 0), wheel(30, 0, 50), wheel(30, 0, 160)]);
    expect(refused(claimed)).toBe(true);
    expect(run([wheel(30, 0, 290)], undefined, claimed).phase).toBe("tracking");
  });

  it("an armed wheel run that drifts across the swipe as a whole gives up", () => {
    const s = run([BOTH, wheel(10, 4, 0), wheel(-9, 4, 16)]);
    expect(s).toMatchObject({ phase: "idle", claimed: true });
  });

  it("holds progress at 0 towards a side with no page, unless wrapping, and within −1 to 1", () => {
    const onlyNext = { hasPrev: false, hasNext: true, size: 1000, blocked: false, scrolledAt: null };
    expect(swipeProgress(-300, 1000, onlyNext, false)).toBe(0);
    expect(swipeProgress(-300, 1000, onlyNext, true)).toBe(-0.3);
    expect(swipeProgress(3000, 1000, onlyNext, false)).toBe(1);
    expect(swipeProgress(-3000, 1000, { ...onlyNext, hasPrev: true }, false)).toBe(-1);
  });

  it("a fast swipe commits below the commit share; a slow short one snaps back", () => {
    const fast = run([BOTH, wheel(30, 0, 0), wheel(30, 0, 20), wheel(60, 0, 40), { type: "tick", t: 200 }]);
    expect(fast).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    const slow = run([BOTH, wheel(10, 0, 0), wheel(10, 0, 100), wheel(10, 0, 200), wheel(10, 0, 300), { type: "tick", t: 500 }]);
    expect(slow).toMatchObject({ phase: "settling", outcome: "cancel", target: null });
  });

  it("the peak speed starts over when the travel crosses zero: a fast fling out and a slow pull back doesn't commit the way back", () => {
    const s = run([BOTH, wheel(30, 0, 0), wheel(60, 0, 20), wheel(-20, 0, 120), wheel(-20, 0, 220), wheel(-20, 0, 320), wheel(-40, 0, 420), { type: "tick", t: 600 }]);
    expect(s).toMatchObject({ phase: "settling", outcome: "cancel" });
  });

  it("a finger swipe: jitter waits, moving left tracks towards next, lifting commits; moving across gives the touch to the page", () => {
    const start = run([BOTH, { type: "touch-start", x: 500, y: 300, t: 0 }]);
    expect(start.phase).toBe("armed");
    expect(run([{ type: "touch-move", x: 490, y: 305, t: 16 }], undefined, start).phase).toBe("armed");
    const tracking = run([{ type: "touch-move", x: 100, y: 310, t: 200 }], undefined, start);
    expect(tracking).toMatchObject({ phase: "tracking", input: "touch", target: "next" });
    expect(tracking.progress).toBeCloseTo(0.4, 5);
    expect(run([{ type: "touch-end", t: 220 }], undefined, tracking)).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    expect(run([{ type: "touch-move", x: 495, y: 200, t: 50 }], undefined, start)).toMatchObject({ phase: "idle", claimed: false });
    expect(run([{ type: "touch-end", t: 50 }], undefined, start).phase).toBe("idle");
  });

  it("gives way when blocked or cancelled mid-swipe: the pages go back", () => {
    const tracking = run([BOTH, wheel(100, 0, 0)]);
    expect(run([{ type: "block", on: true }], undefined, tracking)).toMatchObject({ phase: "settling", outcome: "cancel", target: null });
    expect(run([{ type: "cancel" }], undefined, tracking)).toMatchObject({ phase: "settling", outcome: "cancel" });
    expect(run([BOTH, wheel(10, 0, 0), { type: "block", on: true }]).phase).toBe("idle");
    expect(run([BOTH, wheel(10, 0, 0), { type: "cancel" }]).phase).toBe("idle");
    // A cancelled settle goes straight back to idle, no lockout.
    expect(run([{ type: "cancel" }, { type: "settled" }], undefined, tracking).phase).toBe("idle");
  });

  it("cancel while settling a commit can't leave it stuck, nor skip the lockout: momentum never commits twice", () => {
    const committing = run([BOTH, wheel(400, 0, 0), { type: "tick", t: 120 }]);
    expect(committing).toMatchObject({ phase: "settling", outcome: "commit" });
    const after = run([{ type: "cancel" }], undefined, committing);
    expect(after).toMatchObject({ phase: "lockout", until: 120 + 350, progress: 0, target: null });
    expect(after.context).toEqual(committing.context);
    // The momentum right after is swallowed; a cancel doesn't end the lockout either.
    expect(run([wheel(400, 0, 200)], undefined, after).phase).toBe("lockout");
    expect(run([{ type: "cancel" }], undefined, after).phase).toBe("lockout");
    // Once it has run out and the wheel rested, it swipes again.
    expect(run([{ type: "tick", t: 470 }, wheel(400, 0, 700)], undefined, after).phase).toBe("tracking");
    // A cancelled settle still goes straight back to idle.
    const cancelling = run([BOTH, wheel(100, 0, 0), { type: "cancel" }]);
    expect(run([{ type: "cancel" }], undefined, cancelling).phase).toBe("idle");
  });

  it("a wheel sample's speed is its own delta over its time step", () => {
    // (24.1 + 1.2) − 24.1 is a hair under 1.2 in floating point; the sample's own 1.2 px over 2 ms is exactly 0.6 px/ms.
    const s = run([BOTH, wheel(24.1, 0, 0), wheel(1.2, 0, 2), { type: "tick", t: 200 }]);
    expect(s).toMatchObject({ phase: "settling", outcome: "commit" });
  });

  it("a finger that rested before it lifted isn't flicking; one still moving is", () => {
    const flick = [BOTH, { type: "touch-start", x: 500, y: 300, t: 0 }, { type: "touch-move", x: 470, y: 300, t: 10 }, { type: "touch-move", x: 440, y: 300, t: 20 }] as const;
    expect(run([...flick, { type: "touch-end", t: 30 }])).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    expect(run([...flick, { type: "touch-end", t: 200 }])).toMatchObject({ phase: "settling", outcome: "cancel" });
  });

  it("a context sent mid-gesture changes neither the page nor the size of the gesture in progress; it holds after", () => {
    const touch = run([BOTH, { type: "touch-start", x: 500, y: 300, t: 0 }, { type: "touch-move", x: 300, y: 300, t: 50 }]);
    expect(touch).toMatchObject({ phase: "tracking", target: "next" });
    expect(touch.progress).toBeCloseTo(0.2, 9);
    // The page it heads to goes away, and the size changes: the gesture keeps both, and commits as it would have.
    const changed = run([{ type: "context", hasPrev: false, hasNext: false, size: 400 }, { type: "touch-move", x: 100, y: 300, t: 100 }], undefined, touch);
    expect(changed).toMatchObject({ phase: "tracking", target: "next" });
    expect(changed.progress).toBeCloseTo(0.4, 9);
    const settled = run([{ type: "touch-end", t: 110 }, { type: "settled" }], undefined, changed);
    // Once it has ended, the new context is the one the next gesture sees.
    expect(settled.context).toMatchObject({ hasPrev: false, hasNext: false, size: 400 });
    expect(run([{ type: "touch-start", x: 500, y: 300, t: 200 }, { type: "touch-move", x: 300, y: 300, t: 250 }], undefined, settled).phase).toBe("idle");
    // A wheel run too.
    const wheelRun = run([BOTH, wheel(200, 0, 0)]);
    const wheelChanged = run([{ type: "context", hasPrev: true, hasNext: false, size: 200 }, wheel(100, 0, 16)], undefined, wheelRun);
    expect(wheelChanged).toMatchObject({ phase: "tracking", target: "next" });
    expect(wheelChanged.progress).toBeCloseTo(0.3, 9);
  });

  it("in a lockout, a start that would not arm (claimed, or right after a scroll) leaves the lockout running", () => {
    const lockout = run([BOTH, wheel(400, 0, 0), { type: "tick", t: 120 }, { type: "settled" }]);
    expect(lockout).toMatchObject({ phase: "lockout", until: 470 });
    expect(run([{ type: "touch-start", x: 5, y: 300, t: 200, claimed: true }], undefined, lockout)).toBe(lockout);
    const scrolled = run([{ type: "scrolled", t: 190 }], undefined, lockout);
    expect(run([{ type: "touch-start", x: 300, y: 300, t: 200 }], undefined, scrolled).phase).toBe("lockout");
    // A finger that may swipe still ends it at once.
    expect(run([{ type: "touch-start", x: 300, y: 300, t: 200 }], undefined, lockout).phase).toBe("armed");
  });

  it("a config or context written before the finger rules needs none of their fields", () => {
    const older: PagedSwipeConfig = { threshold: 24, commitFraction: 0.35, commitVelocity: 0.6, idle: 120, lockout: 350, wrap: false, size: 800, modifier: null, along: "x" };
    const flick = [{ type: "context", hasPrev: true, hasNext: true } as const, { type: "touch-start", x: 500, y: 300, t: 0 } as const, { type: "touch-move", x: 440, y: 300, t: 20 } as const];
    // The defaults apply: no band, and a rest of 100 ms before the lift drops the flick.
    expect(run([...flick, { type: "touch-end", t: 30 }], older)).toMatchObject({ phase: "settling", outcome: "commit" });
    expect(run([...flick, { type: "touch-end", t: 200 }], older)).toMatchObject({ phase: "settling", outcome: "cancel" });
    const context: PagedSwipeState["context"] = { hasPrev: true, hasNext: true, size: 800, blocked: false };
    expect(pagedSwipeReducer({ ...PAGED_SWIPE_IDLE, context }, { type: "touch-start", x: 1, y: 1, t: 0 }, older).phase).toBe("armed");
  });

  it("a claimed start never arms, whatever follows", () => {
    const claimed = run([BOTH, { type: "touch-start", x: 5, y: 300, t: 0, claimed: true }, { type: "touch-move", x: 400, y: 300, t: 100 }, { type: "touch-end", t: 110 }]);
    expect(claimed.phase).toBe("idle");
    // Also as a second start while armed.
    expect(run([BOTH, { type: "touch-start", x: 500, y: 300, t: 0 }, { type: "touch-start", x: 5, y: 300, t: 5, claimed: true }, { type: "touch-move", x: 100, y: 300, t: 50 }]).phase).toBe("idle");
  });

  it("something that scrolled takes a finger's swipe, and none arms until it has rested idle", () => {
    const start = run([BOTH, { type: "touch-start", x: 500, y: 300, t: 0 }]);
    const tracking = run([{ type: "touch-move", x: 300, y: 300, t: 50 }], undefined, start);
    expect(run([{ type: "scrolled", t: 60 }], undefined, tracking)).toMatchObject({ phase: "settling", outcome: "cancel", target: null });
    expect(run([{ type: "scrolled", t: 10 }], undefined, start).phase).toBe("idle");
    // A flick right after a scroll's end doesn't arm; one after the rest does.
    const scrolled = run([BOTH, { type: "scrolled", t: 0 }]);
    expect(run([{ type: "touch-start", x: 500, y: 300, t: 50 }, { type: "touch-move", x: 300, y: 300, t: 100 }], undefined, scrolled).phase).toBe("idle");
    expect(run([{ type: "touch-start", x: 500, y: 300, t: 150 }, { type: "touch-move", x: 300, y: 300, t: 200 }], undefined, scrolled).phase).toBe("tracking");
    // A wheel run is judged by its own samples.
    expect(run([wheel(400, 0, 10)], undefined, scrolled).phase).toBe("tracking");
  });

  it("with band, a finger tracks towards a side with no page at progress 0 and never commits there; a wheel doesn't", () => {
    const band: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, band: true };
    const onlyNext = { type: "context", hasPrev: false, hasNext: true, size: 1000 } as const;
    const s = run([onlyNext, { type: "touch-start", x: 100, y: 300, t: 0 }, { type: "touch-move", x: 500, y: 300, t: 50 }], band);
    expect(s).toMatchObject({ phase: "tracking", progress: 0, target: null, travel: -400 });
    expect(run([{ type: "touch-end", t: 60 }], band, s)).toMatchObject({ phase: "settling", outcome: "cancel" });
    expect(run([onlyNext, { type: "touch-start", x: 100, y: 300, t: 0 }, { type: "touch-move", x: 500, y: 300, t: 50 }]).phase).toBe("idle");
    expect(run([onlyNext, wheel(-400, 0, 0)], band)).toMatchObject({ phase: "idle", claimed: true });
  });

  it("rubberBand grows ever more slowly, under the size, with the sign of the travel", () => {
    expect(rubberBand(0, 400)).toBe(0);
    expect(rubberBand(-100, 400)).toBeCloseTo(-rubberBand(100, 400), 10);
    let last = 0;
    let lastStep = Infinity;
    for (let over = 10; over <= 4000; over += 10) {
      const drawn = rubberBand(over, 400);
      expect(drawn).toBeGreaterThan(last);
      expect(drawn - last).toBeLessThanOrEqual(lastStep + 1e-9);
      expect(drawn).toBeLessThan(400);
      lastStep = drawn - last;
      last = drawn;
    }
    expect(rubberBand(1, 400)).toBeCloseTo(0.55, 2);
  });

  it("swipes on y when configured so", () => {
    const y: PagedSwipeConfig = { ...PAGED_SWIPE_DEFAULTS, along: "y" };
    expect(run([BOTH, wheel(0, 60, 0)], y)).toMatchObject({ phase: "tracking", target: "next" });
    expect(run([BOTH, wheel(60, 0, 0)], y)).toMatchObject({ phase: "idle", claimed: true });
  });

  it("asks for its idle and lockout ticks, and ends a wheel run on its own on a clock", () => {
    const armed = run([BOTH, wheel(10, 0, 40)]);
    expect(pagedSwipeDeadline(armed)?.at).toBe(160);
    expect(pagedSwipeDeadline(run([BOTH, { type: "touch-start", x: 0, y: 0, t: 0 }]))).toBeNull();
    const clock = createFakeClock();
    const swipe = createPagedSwipe({ clock });
    swipe.send(BOTH);
    swipe.send(wheel(400, 0, clock.now()));
    expect(swipe.state.phase).toBe("tracking");
    clock.tick(120);
    expect(swipe.state).toMatchObject({ phase: "settling", outcome: "commit" });
    swipe.send({ type: "settled" });
    expect(pagedSwipeDeadline(swipe.state)?.at).toBe(470);
    clock.tick(350);
    expect(swipe.state.phase).toBe("idle");
    expect(clock.pendingTimers).toBe(0);
  });
});
