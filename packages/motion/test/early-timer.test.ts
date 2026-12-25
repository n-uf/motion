// A host's timeout may run a fraction of a millisecond before the clock reaches its time. These tests wake timers early
// on purpose and check that nothing is lost, and that nothing spins.
import { describe, expect, it, vi } from "vitest";
import { createBrowserClock, type BrowserHost } from "../browser";
import { createFakeClock, type TimerSource } from "../src/clock";
import {
  createDwellMachine,
  createMachine,
  createPagedSwipe,
  createTouchPress,
  DWELL_DEFAULTS,
  dwellDeadline,
  dwellReducer,
  PAGED_SWIPE_DEFAULTS,
  pagedSwipeDeadline,
  type PagedSwipeInput,
  pagedSwipeReducer,
  TOUCH_PRESS_DEFAULTS,
  touchPressDeadline,
  touchPressReducer,
} from "../src/gestures";

/** How early the wakeups are, in ms. */
const EARLY = [0.01, 0.1, 0.5, 1];

/** A host whose timeouts run when the test says, at the time the test says. */
function handHost(start = 1000) {
  let now = start;
  let nextHandle = 1;
  const pending = new Map<number, { readonly ms: number; readonly callback: () => void }>();
  const delays: number[] = [];
  const host: BrowserHost = {
    performance: { now: () => now },
    setTimeout: (callback, ms = 0) => {
      const handle = nextHandle++;
      pending.set(handle, { ms, callback });
      delays.push(ms);
      return handle;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  return {
    host,
    /** Every delay asked for, in order. */
    delays,
    get pending() {
      return pending.size;
    },
    /** Set the time and run the one pending timeout. */
    wakeAt(time: number) {
      now = time;
      const [entry] = pending;
      if (entry === undefined || pending.size !== 1) throw new Error(`expected one pending timeout, got ${pending.size}`);
      pending.delete(entry[0]);
      entry[1].callback();
    },
  };
}

/** A fake clock, starting at `start`, whose first `wakeups` timers run `early` ms before their time. */
function earlyClock(early: number, wakeups = 1, start = 0) {
  const fake = createFakeClock({ now: start });
  let left = wakeups;
  let timersSet = 0;
  const clock: TimerSource = {
    now: () => fake.now(),
    setTimer(callback, ms) {
      timersSet++;
      return fake.setTimer(callback, left-- > 0 ? Math.max(0, ms - early) : ms);
    },
    clearTimer: (handle) => {
      fake.clearTimer(handle);
    },
  };
  return {
    fake,
    clock,
    get timersSet() {
      return timersSet;
    },
  };
}

describe("browser clock: a timeout that wakes early", () => {
  it.each(EARLY)("waits for the rest when woken %d ms early", (early) => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host });
    const seen: number[] = [];
    clock.setTimer(() => seen.push(clock.now()), 220);
    hand.wakeAt(1220 - early);
    expect(seen).toEqual([]);
    expect(hand.delays).toEqual([220, 1]);
    hand.wakeAt(1220);
    expect(seen).toEqual([1220]);
    expect(hand.pending).toBe(0);
  });

  it("waits again as often as it is woken early, by whole milliseconds", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host });
    const callback = vi.fn();
    clock.setTimer(callback, 100);
    hand.wakeAt(1097.5);
    hand.wakeAt(1099.75);
    hand.wakeAt(1099.99);
    expect(callback).not.toHaveBeenCalled();
    expect(hand.delays).toEqual([100, 3, 1, 1]);
    hand.wakeAt(1100.4);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(hand.pending).toBe(0);
  });

  it("clearTimer with the first handle cancels the rest of the wait", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host });
    const callback = vi.fn();
    const id = clock.setTimer(callback, 100);
    hand.wakeAt(1099.5);
    hand.wakeAt(1099.9);
    expect(hand.pending).toBe(1);
    clock.clearTimer(id);
    expect(hand.pending).toBe(0);
    expect(callback).not.toHaveBeenCalled();
  });

  it("ignores a wakeup the host delivers after clearTimer", () => {
    const wakeups: (() => void)[] = [];
    const clock = createBrowserClock({
      host: { performance: { now: () => 0 }, setTimeout: (callback) => wakeups.push(callback), clearTimeout: () => {} },
    });
    const callback = vi.fn();
    clock.clearTimer(clock.setTimer(callback, 0));
    for (const wake of wakeups) wake();
    expect(callback).not.toHaveBeenCalled();
    expect(wakeups).toHaveLength(1);
  });

  it("never asks the host for more than its longest delay, which it would run at once", () => {
    const hand = handHost(0);
    const clock = createBrowserClock({ host: hand.host });
    const callback = vi.fn();
    const longest = 2 ** 31 - 1;
    clock.setTimer(callback, longest + 500);
    hand.wakeAt(longest);
    expect(hand.delays).toEqual([longest, 500]);
    expect(callback).not.toHaveBeenCalled();
    hand.wakeAt(longest + 500);
    expect(callback).toHaveBeenCalledTimes(1);
    clock.setTimer(callback, Number.POSITIVE_INFINITY);
    hand.wakeAt(2 * longest + 500);
    expect(hand.delays.slice(2)).toEqual([longest, longest]);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("without requestAnimationFrame, a frame woken early waits for the rest too", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host, fallbackFrameInterval: 16 });
    const seen: number[] = [];
    clock.requestFrame(() => seen.push(clock.now()));
    hand.wakeAt(1015.5);
    expect(seen).toEqual([]);
    expect(hand.delays).toEqual([16, 1]);
    hand.wakeAt(1016);
    expect(seen).toEqual([1016]);
    expect(hand.pending).toBe(0);
  });

  it("without requestAnimationFrame, cancelFrame cancels a frame before and after an early wakeup", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host, fallbackFrameInterval: 16 });
    const callback = vi.fn();
    clock.cancelFrame(clock.requestFrame(callback));
    expect(hand.pending).toBe(0);
    const handle = clock.requestFrame(callback);
    hand.wakeAt(1015.5);
    expect(hand.pending).toBe(1);
    clock.cancelFrame(handle);
    expect(hand.pending).toBe(0);
    expect(callback).not.toHaveBeenCalled();
  });

  it("a callback may clear its own timer and set another: only the new one is left", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host });
    const second = vi.fn();
    const first = vi.fn(() => {
      clock.clearTimer(id);
      const next = clock.setTimer(second, 50);
      expect(next).not.toBe(id);
      clock.clearTimer(id);
    });
    const id = clock.setTimer(first, 100);
    hand.wakeAt(1099.5);
    hand.wakeAt(1100);
    expect(first).toHaveBeenCalledTimes(1);
    expect(hand.delays).toEqual([100, 1, 50]);
    expect(hand.pending).toBe(1);
    hand.wakeAt(1149.5);
    expect(second).not.toHaveBeenCalled();
    hand.wakeAt(1150);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    expect(hand.pending).toBe(0);
  });

  it("a callback may clear another timer whose wakeup the host already has on its way", () => {
    const wakeups: (() => void)[] = [];
    const clock = createBrowserClock({
      host: { performance: { now: () => 0 }, setTimeout: (callback) => wakeups.push(callback), clearTimeout: () => {} },
    });
    const other = vi.fn();
    const callback = vi.fn(() => {
      clock.clearTimer(id);
    });
    clock.setTimer(callback, 0);
    const id = clock.setTimer(other, 0);
    for (const wake of wakeups) wake();
    expect(callback).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it("clearTimer works on a host whose setTimeout returns undefined", () => {
    const wakeups: (() => void)[] = [];
    const clearTimeout = vi.fn();
    const clock = createBrowserClock({
      host: {
        performance: { now: () => 0 },
        setTimeout: (callback) => {
          wakeups.push(callback);
          return undefined;
        },
        clearTimeout,
      },
    });
    const callback = vi.fn();
    const id = clock.setTimer(callback, 0);
    clock.clearTimer(id);
    clock.clearTimer(id);
    expect(clearTimeout.mock.calls).toEqual([[undefined]]);
    for (const wake of wakeups) wake();
    expect(callback).not.toHaveBeenCalled();
  });
});

describe("machines: a clock that wakes the deadline early", () => {
  type Phase = "waiting" | "done";
  type Tick = { readonly t: number };
  /** Waits until `at`; before that a tick changes nothing. */
  const waitFor = (clock: TimerSource, at: number) =>
    createMachine<Phase, Tick>({
      reducer: (state, { t }) => (state === "waiting" && t >= at ? "done" : state),
      initial: "waiting",
      clock,
      deadline: (state) => (state === "waiting" ? { at, event: (t) => ({ t }) } : null),
    });

  it.each(EARLY)("createMachine arms again when woken %d ms early", (early) => {
    const { fake, clock } = earlyClock(early);
    const machine = waitFor(clock, 100);
    fake.tick(100 - early);
    expect(machine.peek()).toBe("waiting");
    expect(fake.pendingTimers).toBe(1);
    fake.tick(early + 0.001);
    expect(machine.peek()).toBe("done");
    expect(fake.pendingTimers).toBe(0);
  });

  it("createMachine arms again after each early wakeup", () => {
    const early = earlyClock(0.25, 3);
    const machine = waitFor(early.clock, 100);
    early.fake.tick(101);
    expect(machine.peek()).toBe("done");
    expect(early.fake.pendingTimers).toBe(0);
  });

  it("createMachine arms again when the clock passes the deadline while the early event is handled", () => {
    const early = earlyClock(0.5);
    const seen: number[] = [];
    const machine = createMachine<Phase, Tick>({
      reducer: (state, { t }) => {
        seen.push(t);
        // Handling the event takes 1 ms, so `now()` is past the deadline once it returns.
        early.fake.spend(1);
        return state === "waiting" && t >= 100 ? "done" : state;
      },
      initial: "waiting",
      clock: early.clock,
      deadline: (state) => (state === "waiting" ? { at: 100, event: (t) => ({ t }) } : null),
    });
    early.fake.tick(1000);
    expect(seen).toEqual([99.5, 100.5]);
    expect(machine.peek()).toBe("done");
    expect(early.timersSet).toBe(2);
    expect(early.fake.pendingTimers).toBe(0);
  });

  it("does not arm again after a listener disposed the machine, or for a state without a deadline", () => {
    const { fake, clock } = earlyClock(0.5);
    // Leaves on any tick, so the early one already changes the state.
    const machine = createMachine<Phase, Tick>({
      reducer: () => "done",
      initial: "waiting",
      clock,
      deadline: (state) => (state === "waiting" ? { at: 100, event: (t) => ({ t }) } : null),
    });
    fake.tick(200);
    expect(machine.peek()).toBe("done");
    expect(fake.pendingTimers).toBe(0);

    const second = earlyClock(0.5);
    const disposed = createMachine<number, Tick>({
      reducer: (n) => n + 1,
      initial: 0,
      clock: second.clock,
      deadline: () => ({ at: 100, event: (t) => ({ t }) }),
    });
    disposed.subscribe(() => {
      disposed.dispose();
    });
    second.fake.tick(200);
    expect(disposed.peek()).toBe(1);
    expect(second.fake.pendingTimers).toBe(0);
  });

  it.each([0, 0.5])("does not spin when the reducer ignores a deadline that has passed (%d ms late)", (late) => {
    const early = earlyClock(-late);
    const reducer = vi.fn((state: Phase, _event: Tick): Phase => state);
    createMachine<Phase, Tick>({
      reducer,
      initial: "waiting",
      clock: early.clock,
      deadline: () => ({ at: 100, event: (t) => ({ t }) }),
    });
    early.fake.tick(1000);
    expect(reducer.mock.calls.map(([, event]) => event.t)).toEqual([100 + late]);
    expect(early.timersSet).toBe(1);
    expect(early.fake.pendingTimers).toBe(0);
  });

  it("after an early wakeup, an ignored on-time event ends it: two timers, no spin", () => {
    const early = earlyClock(0.5);
    const reducer = vi.fn((state: Phase, _event: Tick): Phase => state);
    createMachine<Phase, Tick>({
      reducer,
      initial: "waiting",
      clock: early.clock,
      deadline: () => ({ at: 100, event: (t) => ({ t }) }),
    });
    early.fake.tick(1000);
    expect(reducer.mock.calls.map(([, event]) => event.t)).toEqual([99.5, 100]);
    expect(early.timersSet).toBe(2);
    expect(early.fake.pendingTimers).toBe(0);
  });

  it.each(EARLY)("createTouchPress still lifts when woken %d ms early", (early) => {
    const { fake, clock } = earlyClock(early);
    const touch = createTouchPress({ clock });
    touch.send({ type: "press", t: clock.now(), point: { x: 5, y: 5 } });
    fake.tick(220 - early);
    expect(touch.peek().phase).toBe("pressed");
    fake.tick(early + 0.001);
    expect(touch.peek()).toEqual({ phase: "lifted", from: { x: 5, y: 5 }, at: { x: 5, y: 5 } });
    expect(fake.pendingTimers).toBe(0);
  });

  it("createTouchPress: a release after the early wakeup clears the timer", () => {
    const { fake, clock } = earlyClock(0.5);
    const touch = createTouchPress({ clock });
    touch.send({ type: "press", t: clock.now(), point: { x: 5, y: 5 } });
    fake.tick(219.5);
    expect(fake.pendingTimers).toBe(1);
    touch.send({ type: "release" });
    expect(fake.pendingTimers).toBe(0);
    fake.tick(1000);
    expect(touch.peek().phase).toBe("idle");
  });

  it.each(EARLY)("createDwellMachine still fires, once, when woken %d ms early", (early) => {
    const { fake, clock } = earlyClock(early);
    const dwell = createDwellMachine({ clock });
    const fired = vi.fn();
    dwell.subscribe((next) => {
      if (next.phase === "fired") fired(next.key);
    });
    dwell.send({ type: "hover", t: clock.now(), key: "a" });
    fake.tick(500 - early);
    expect(dwell.peek().phase).toBe("dwelling");
    fake.tick(1000);
    expect(fired.mock.calls).toEqual([["a"]]);
    expect(fake.pendingTimers).toBe(0);
  });

  const wheel = (t: number, dx: number): PagedSwipeInput => ({ type: "wheel", dx, dy: 0, t, modifiers: { alt: false, ctrl: false, meta: false, shift: false } });

  it.each(EARLY)("createPagedSwipe still ends an idle wheel run when woken %d ms early", (early) => {
    // 5 px stays armed and gives up; 400 px tracks half a page and commits.
    for (const [dx, during, after] of [
      [5, "armed", "idle"],
      [400, "tracking", "settling"],
    ] as const) {
      const { fake, clock } = earlyClock(early);
      const swipe = createPagedSwipe({ clock });
      swipe.send({ type: "context", hasPrev: true, hasNext: true });
      swipe.send(wheel(clock.now(), dx));
      fake.tick(120 - early);
      expect(swipe.peek().phase).toBe(during);
      expect(fake.pendingTimers).toBe(1);
      fake.tick(early + 0.001);
      expect(swipe.peek().phase).toBe(after);
      expect(fake.pendingTimers).toBe(0);
    }
  });

  it.each(EARLY)("createPagedSwipe still leaves its lockout when woken %d ms early", (early) => {
    const { fake, clock } = earlyClock(early);
    const swipe = createPagedSwipe({ clock });
    swipe.send({ type: "context", hasPrev: true, hasNext: true });
    swipe.send({ type: "touch-start", x: 500, y: 0, t: 0 });
    swipe.send({ type: "touch-move", x: 100, y: 0, t: 0 });
    swipe.send({ type: "touch-end", t: 0 });
    swipe.send({ type: "settled" });
    fake.tick(350 - early);
    expect(swipe.peek().phase).toBe("lockout");
    fake.tick(early + 0.001);
    expect(swipe.peek().phase).toBe("idle");
    expect(fake.pendingTimers).toBe(0);
  });

  // In floating point 1002.1 + 220 - 1002.1 is just under 220 (and the same for 500 and 120), so a reducer that compares
  // the time held would ignore a tick at exactly its deadline, and nothing would send another.
  describe("a tick at exactly the deadline, where the time held rounds down", () => {
    const start = 1002.1;

    it("the start is one where it does", () => {
      for (const wait of [TOUCH_PRESS_DEFAULTS.hold, DWELL_DEFAULTS.dwell, PAGED_SWIPE_DEFAULTS.idle]) {
        expect(start + wait - start).toBeLessThan(wait);
      }
    });

    it("createTouchPress lifts", () => {
      const { fake, clock } = earlyClock(0, 1, start);
      const touch = createTouchPress({ clock });
      const pressed = touch.send({ type: "press", t: start, point: { x: 5, y: 5 } });
      expect(touchPressReducer(pressed, { type: "tick", t: touchPressDeadline(pressed)?.at ?? 0 }).phase).toBe("lifted");
      fake.tick(5000);
      expect(touch.peek()).toEqual({ phase: "lifted", from: { x: 5, y: 5 }, at: { x: 5, y: 5 } });
      expect(fake.pendingTimers).toBe(0);
    });

    it("createDwellMachine fires", () => {
      const { fake, clock } = earlyClock(0, 1, start);
      const dwell = createDwellMachine({ clock });
      const dwelling = dwell.send({ type: "hover", t: start, key: "a" });
      expect(dwellReducer(dwelling, { type: "tick", t: dwellDeadline(dwelling)?.at ?? 0 }).phase).toBe("fired");
      fake.tick(5000);
      expect(dwell.peek()).toMatchObject({ phase: "fired", key: "a", firedAt: start + 500 });
      expect(fake.pendingTimers).toBe(0);
    });

    it.each([
      [5, "armed", "idle"],
      [400, "tracking", "settling"],
    ] as const)("createPagedSwipe ends a wheel run of %d px (%s to %s)", (dx, during, after) => {
      const { fake, clock } = earlyClock(0, 1, start);
      const swipe = createPagedSwipe({ clock });
      swipe.send({ type: "context", hasPrev: true, hasNext: true });
      const running = swipe.send(wheel(start, dx));
      expect(running.phase).toBe(during);
      expect(pagedSwipeReducer(running, { type: "tick", t: pagedSwipeDeadline(running)?.at ?? 0 }).phase).toBe(after);
      fake.tick(5000);
      expect(swipe.peek().phase).toBe(after);
      expect(fake.pendingTimers).toBe(0);
    });
  });

  it("a touch press on a browser clock lifts through an early timeout", () => {
    const hand = handHost();
    const clock = createBrowserClock({ host: hand.host });
    const touch = createTouchPress({ clock });
    touch.send({ type: "press", t: clock.now(), point: { x: 0, y: 0 } });
    hand.wakeAt(1219.6);
    expect(touch.peek().phase).toBe("pressed");
    hand.wakeAt(1220.6);
    expect(touch.peek().phase).toBe("lifted");
    expect(hand.pending).toBe(0);
  });
});

describe("real timers", () => {
  it("30 holds in a row all lift", async () => {
    const clock = createBrowserClock();
    let lifts = 0;
    for (let i = 0; i < 30; i++) {
      const touch = createTouchPress({ clock, config: { hold: 20 } });
      const lifted = await new Promise<boolean>((resolve) => {
        const limit = setTimeout(() => {
          resolve(false);
        }, 1000);
        touch.subscribe((next) => {
          if (next.phase !== "lifted") return;
          clearTimeout(limit);
          resolve(true);
        });
        touch.send({ type: "press", t: clock.now(), point: { x: i, y: i } });
      });
      touch.dispose();
      // One stuck hold is the failure; waiting a second for each of the rest would only run into the test's time limit.
      if (!lifted) break;
      lifts++;
    }
    expect(lifts).toBe(30);
  });
});
