/** `pagedSwipeOn` on a stand-in DOM: what it feeds the machine, and which of two nested swipes takes a gesture. */
import { describe, expect, it } from "vitest";
import { pagedSwipeOn, SWIPE_KEEP_ATTRIBUTE, SWIPE_LIFT_WAIT_MS, SWIPE_PAGES_ATTRIBUTE, type SwipeElement, type SwipeHost } from "../browser";
import { createFakeClock } from "../src/clock";
import type { PagedSwipeState } from "../src/gestures";

type Listener = (event: never) => void;

/** An element with the browser's shape: attributes, a parent, scroll metrics, listeners (events bubble by hand). */
class FakeElement implements SwipeElement {
  parentElement: FakeElement | null = null;
  scrollLeft = 0;
  scrollTop = 0;
  scrollWidth = 400;
  scrollHeight = 800;
  clientWidth = 400;
  clientHeight = 800;
  overflowX = "visible";
  overflowY = "visible";
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Array<{ fn: Listener; passive: boolean }>>();
  constructor(parent: FakeElement | null = null) {
    this.parentElement = parent;
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  contains(other: unknown): boolean {
    for (let node = other instanceof FakeElement ? other : null; node !== null; node = node.parentElement) if (node === this) return true;
    return false;
  }
  addEventListener(type: string, fn: Listener, options?: { passive?: boolean }): void {
    const list = this.listeners.get(type) ?? [];
    list.push({ fn, passive: options?.passive ?? false });
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: Listener): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l.fn !== fn));
  }
}

function fakeHost(): SwipeHost & { fire(type: string, event: unknown): void; listenerCount(type: string): number } {
  const listeners = new Map<string, Listener[]>();
  return {
    innerWidth: 400,
    innerHeight: 800,
    getComputedStyle: (element) => ({ overflowX: (element as FakeElement).overflowX, overflowY: (element as FakeElement).overflowY, direction: "ltr" }),
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== fn)),
    fire: (type, event) => {
      for (const fn of listeners.get(type) ?? []) (fn as (e: unknown) => void)(event);
    },
    listenerCount: (type) => (listeners.get(type) ?? []).length,
  };
}

/** Dispatch a touch event at `target`, bubbling to every ancestor's listeners. */
function touch(target: FakeElement, type: string, points: Array<{ id?: number; x: number; y: number }>, fingers = 1): void {
  const changedTouches = points.map((p) => ({ identifier: p.id ?? 1, clientX: p.x, clientY: p.y }));
  const event = { target, touches: { length: fingers }, changedTouches: Object.assign([...changedTouches], { length: changedTouches.length }) };
  for (let node: FakeElement | null = target; node !== null; node = node.parentElement) for (const l of node.listeners.get(type) ?? []) (l.fn as (e: unknown) => void)(event);
}

/** One finger from `from` (x or y) to `to` in `steps` moves of `dt` ms, lifted at the end, and the lift judged. */
function drag(clock: ReturnType<typeof createFakeClock>, target: FakeElement, from: { x: number; y: number }, to: { x: number; y: number }, steps = 8, dt = 16): void {
  touch(target, "touchstart", [from]);
  for (let i = 1; i <= steps; i += 1) {
    clock.tick(dt);
    touch(target, "touchmove", [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
  }
  touch(target, "touchend", [to]);
  clock.tick(SWIPE_LIFT_WAIT_MS);
}

const committed = (s: PagedSwipeState): boolean => s.phase === "settling" && s.outcome === "commit";
const BOTH = { type: "context", hasPrev: true, hasNext: true } as const;

describe("pagedSwipeOn", () => {
  it("a finger moving left pages to next; the element keeps its ways to page current, and loses them on dispose", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host });
    expect(page.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("");
    on.swipe.send(BOTH);
    expect(page.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x-");
    on.swipe.send({ type: "context", hasPrev: false, hasNext: true });
    expect(page.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+");
    drag(clock, page, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    on.dispose();
    expect(page.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBeNull();
    expect([...page.listeners.values()].flat()).toHaveLength(0);
    expect(host.listenerCount("scroll")).toBe(0);
  });

  it("a blocked inner swipe announces no pages, so the outer one takes the gesture; unblocked, it takes them back", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const outerElement = new FakeElement();
    const innerElement = new FakeElement(outerElement);
    const target = new FakeElement(innerElement);
    const outer = pagedSwipeOn(outerElement, { clock, host, wheel: true });
    const inner = pagedSwipeOn(innerElement, { clock, host, wheel: true, config: { band: true } });
    outer.swipe.send(BOTH);
    inner.swipe.send(BOTH);
    expect(innerElement.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x- wx+ wx-");
    inner.swipe.send({ type: "block", on: true });
    expect(innerElement.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("");
    drag(clock, target, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(outer.swipe.peek())).toBe(true);
    expect(inner.swipe.peek().phase).toBe("idle");
    outer.swipe.send({ type: "settled" });
    clock.tick(1000);
    inner.swipe.send({ type: "block", on: false });
    expect(innerElement.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x- wx+ wx-");
    drag(clock, target, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(inner.swipe.peek())).toBe(true);
    expect(outer.swipe.peek().phase).toBe("idle");
  });

  it("a start in the viewport's edge zone, or on content that keeps its gestures, never pages", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const child = new FakeElement(page);
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);
    drag(clock, child, { x: 10, y: 400 }, { x: 300, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    drag(clock, child, { x: 395, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    child.setAttribute(SWIPE_KEEP_ATTRIBUTE, "");
    drag(clock, child, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    // Keeping the other axis only doesn't keep this one.
    child.setAttribute(SWIPE_KEEP_ATTRIBUTE, "y");
    drag(clock, child, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(on.swipe.peek())).toBe(true);
  });

  it("a scroller that can still scroll that way takes the swipe; at its end the swipe pages", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const code = new FakeElement(page);
    code.overflowX = "auto";
    code.scrollWidth = 900;
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);
    drag(clock, code, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    code.scrollLeft = 500;
    clock.tick(500);
    drag(clock, code, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(on.swipe.peek())).toBe(true);
  });

  it("a scroll inside it or of the page takes a finger's swipe and rests; a scroll elsewhere doesn't", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const body = new FakeElement(page);
    const elsewhere = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);
    touch(body, "touchstart", [{ x: 300, y: 400 }]);
    clock.tick(16);
    touch(body, "touchmove", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek().phase).toBe("tracking");
    host.fire("scroll", { target: body });
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
    on.swipe.send({ type: "settled" });
    // The page itself (its target is the document) counts; then the rest holds the next start.
    clock.tick(500);
    host.fire("scroll", { target: { nodeType: 9 } });
    clock.tick(50);
    drag(clock, body, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    clock.tick(500);
    host.fire("scroll", { target: elsewhere });
    clock.tick(10);
    drag(clock, body, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(on.swipe.peek())).toBe(true);
  });

  it("a second finger cancels the swipe", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);
    touch(page, "touchstart", [{ x: 300, y: 400 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 150, y: 400 }]);
    expect(on.swipe.peek().phase).toBe("tracking");
    touch(page, "touchstart", [{ id: 2, x: 100, y: 500 }], 2);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
  });

  it("the browser taking the touch cancels it; a cancel drawn away from rest waits for settled, one at rest ends at once", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host, config: { band: true } });
    on.swipe.send(BOTH);
    touch(page, "touchstart", [{ x: 300, y: 400 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 150, y: 400 }]);
    touch(page, "touchcancel", [{ x: 150, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
    on.swipe.send({ type: "settled" });
    // Towards a side with no page (a band), progress is 0: nothing to animate back, so it ends by itself.
    on.swipe.send({ type: "context", hasPrev: false, hasNext: true });
    touch(page, "touchstart", [{ x: 100, y: 400 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 250, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", progress: 0 });
    touch(page, "touchcancel", [{ x: 250, y: 400 }]);
    expect(on.swipe.peek().phase).toBe("idle");
  });

  it("touchcancel while armed returns to idle", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);
    touch(page, "touchstart", [{ x: 300, y: 400 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 292, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "armed", input: "touch" });
    touch(page, "touchcancel", [{ x: 292, y: 400 }]);
    expect(on.swipe.peek().phase).toBe("idle");
  });

  it("touchstart then touchcancel, second finger, or touchend during settling leaves settling intact until settled", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host });
    on.swipe.send(BOTH);

    // Commit settle: a fresh press that cancels, gets a second finger, or lifts must not jump to lockout early.
    drag(clock, page, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    touch(page, "touchcancel", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    touch(page, "touchstart", [{ id: 2, x: 240, y: 400 }], 2);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    touch(page, "touchend", [{ x: 200, y: 400 }]);
    clock.tick(SWIPE_LIFT_WAIT_MS);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
    on.swipe.send({ type: "settled" });
    expect(on.swipe.peek().phase).toBe("lockout");

    clock.tick(1000);
    expect(on.swipe.peek().phase).toBe("idle");

    // Cancel settle: a short rested drag (no flick, < 35% of page) stays settling until settled.
    touch(page, "touchstart", [{ x: 300, y: 400 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 250, y: 400 }]);
    clock.tick(200);
    touch(page, "touchend", [{ x: 250, y: 400 }]);
    clock.tick(SWIPE_LIFT_WAIT_MS);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    touch(page, "touchcancel", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
    touch(page, "touchstart", [{ id: 2, x: 220, y: 400 }], 2);
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "cancel" });
    on.swipe.send({ type: "settled" });
    expect(on.swipe.peek().phase).toBe("idle");
  });

  it("touchcancel on an ignored press or abandoned touch never cancels an active wheel or settling swipe", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const keptChild = new FakeElement(page);
    keptChild.setAttribute(SWIPE_KEEP_ATTRIBUTE, "");
    const on = pagedSwipeOn(page, { clock, host, wheel: true });
    on.swipe.send(BOTH);
    const wheel = (dx: number): void => {
      for (const l of page.listeners.get("wheel") ?? [])
        (l.fn as (e: unknown) => void)({ target: page, deltaX: dx, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: (): void => undefined });
    };

    // Edge-zone, data-swipe-keep, blocked, and post-scroll presses never record touch; wheel tracking stays untouched.
    touch(page, "touchstart", [{ x: 10, y: 400 }]);
    wheel(10);
    wheel(30);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    touch(page, "touchcancel", [{ x: 10, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    clock.tick(200);
    on.swipe.send({ type: "settled" });
    clock.tick(1000);

    touch(keptChild, "touchstart", [{ x: 200, y: 400 }]);
    wheel(40);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    touch(keptChild, "touchcancel", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    clock.tick(200);
    on.swipe.send({ type: "settled" });
    clock.tick(1000);

    on.swipe.send({ type: "block", on: true });
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    on.swipe.send({ type: "block", on: false });
    wheel(40);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    touch(page, "touchcancel", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    clock.tick(200);
    on.swipe.send({ type: "settled" });
    clock.tick(1000);

    host.fire("scroll", { target: page });
    clock.tick(20);
    touch(page, "touchstart", [{ x: 200, y: 400 }]);
    wheel(40);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    touch(page, "touchcancel", [{ x: 200, y: 400 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    clock.tick(200);
    on.swipe.send({ type: "settled" });
    clock.tick(1000);

    // Touch that gave way vertically to scrolling: a late touchcancel does not cancel a subsequent wheel run.
    touch(page, "touchstart", [{ x: 200, y: 200 }]);
    clock.tick(16);
    touch(page, "touchmove", [{ x: 200, y: 260 }]);
    expect(on.swipe.peek().phase).toBe("idle");
    wheel(40);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
    touch(page, "touchcancel", [{ x: 200, y: 260 }]);
    expect(on.swipe.peek()).toMatchObject({ phase: "tracking", input: "wheel" });
  });

  it("a scroll in the frame the finger lifted in still takes the swipe: generated flicks with a scroll right after the lift commit nothing", () => {
    let committedWithout = 0;
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = rng(seed);
      for (const scrollAfter of [false, true]) {
        const clock = createFakeClock();
        const host = fakeHost();
        const page = new FakeElement();
        const on = pagedSwipeOn(page, { clock, host });
        on.swipe.send(BOTH);
        const start = 150 + random() * 100;
        const end = start + (random() < 0.5 ? -1 : 1) * (60 + random() * 200);
        touch(page, "touchstart", [{ x: start, y: 400 }]);
        for (let i = 1; i <= 6; i += 1) {
          clock.tick(8);
          touch(page, "touchmove", [{ x: start + ((end - start) * i) / 6, y: 400 }]);
        }
        touch(page, "touchend", [{ x: end, y: 400 }]);
        if (scrollAfter) {
          clock.tick(Math.floor(random() * (SWIPE_LIFT_WAIT_MS - 1)));
          host.fire("scroll", { target: page });
        }
        clock.tick(SWIPE_LIFT_WAIT_MS);
        const outcome = on.swipe.peek();
        if (scrollAfter) expect(committed(outcome), `seed ${seed}`).toBe(false);
        else if (committed(outcome)) committedWithout += 1;
        on.dispose();
      }
    }
    expect(committedWithout).toBeGreaterThan(50);
  });

  it("on y: a finger moving up pages to next, and the top and bottom edges are the system's", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host, config: { along: "y" } });
    on.swipe.send(BOTH);
    expect(page.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("y+ y-");
    drag(clock, page, { x: 200, y: 795 }, { x: 200, y: 400 });
    expect(on.swipe.peek().phase).toBe("idle");
    drag(clock, page, { x: 200, y: 600 }, { x: 200, y: 300 });
    expect(on.swipe.peek()).toMatchObject({ phase: "settling", outcome: "commit", target: "next" });
  });

  it("a nested swipe yields only for the input it pages with: a wheel-only inner one leaves a finger to the outer, and the reverse", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const outerElement = new FakeElement();
    const innerElement = new FakeElement(outerElement);
    const target = new FakeElement(innerElement);
    const outer = pagedSwipeOn(outerElement, { clock, host, wheel: true });
    const inner = pagedSwipeOn(innerElement, { clock, host, touch: false, wheel: true });
    outer.swipe.send(BOTH);
    inner.swipe.send(BOTH);
    expect(innerElement.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("wx+ wx-");
    expect(outerElement.getAttribute(SWIPE_PAGES_ATTRIBUTE)).toBe("x+ x- wx+ wx-");
    // A finger: the inner pages only wheel runs, so the outer takes it.
    drag(clock, target, { x: 300, y: 400 }, { x: 100, y: 400 });
    expect(committed(outer.swipe.peek())).toBe(true);
    expect(inner.swipe.peek().phase).toBe("idle");
    outer.swipe.send({ type: "settled" });
    clock.tick(1000);
    // A wheel run: the inner pages that way, so it takes it and the outer doesn't arm.
    const wheel = (dx: number): void => {
      const event = { target, deltaX: dx, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: (): void => undefined };
      for (const element of [innerElement, outerElement]) for (const l of element.listeners.get("wheel") ?? []) (l.fn as (e: unknown) => void)(event);
    };
    wheel(40);
    wheel(40);
    expect(inner.swipe.peek().phase).toBe("tracking");
    expect(outer.swipe.peek().phase).toBe("idle");
  });

  it("a wheel run holds the page still only while it tracks", () => {
    const clock = createFakeClock();
    const host = fakeHost();
    const page = new FakeElement();
    const on = pagedSwipeOn(page, { clock, host, touch: false, wheel: true });
    on.swipe.send(BOTH);
    const passive = (): boolean | undefined => page.listeners.get("wheel")?.[0]?.passive;
    expect(passive()).toBe(true);
    let prevented = 0;
    const wheel = (dx: number): void => {
      for (const l of page.listeners.get("wheel") ?? [])
        (l.fn as (e: unknown) => void)({ target: page, deltaX: dx, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => (prevented += 1) });
    };
    wheel(10);
    expect(on.swipe.peek().phase).toBe("armed");
    wheel(30);
    expect(on.swipe.peek().phase).toBe("tracking");
    expect(passive()).toBe(false);
    // The sample that started tracking came on the passive listener: holding the page there would do nothing.
    expect(prevented).toBe(0);
    wheel(30);
    expect(prevented).toBeGreaterThan(0);
    clock.tick(200);
    expect(on.swipe.peek().phase).toBe("settling");
    expect(passive()).toBe(true);
  });
});

/** A small seeded generator. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Driver = typeof pagedSwipeOn;

/** Generated paths over an inner swipe inside an outer one: at most one arms; the inner when it has a page that way. */
function nestedOwners(outerDriver: Driver, innerDriver: Driver, runs: number): { inner: number; outer: number } {
  const seen = { inner: 0, outer: 0 };
  for (let seed = 1; seed <= runs; seed += 1) {
    const random = rng(seed);
    const clock = createFakeClock();
    const host = fakeHost();
    const outerElement = new FakeElement();
    const innerElement = new FakeElement(outerElement);
    const target = new FakeElement(innerElement);
    const outer = outerDriver(outerElement, { clock, host });
    const inner = innerDriver(innerElement, { clock, host });
    const innerPages = { hasPrev: random() < 0.5, hasNext: random() < 0.5 };
    outer.swipe.send({ type: "context", hasPrev: random() < 0.7, hasNext: random() < 0.7 });
    inner.swipe.send({ type: "context", ...innerPages });
    let x = 60 + random() * 280;
    let y = 100 + random() * 600;
    touch(target, "touchstart", [{ x, y }]);
    // The way each one armed towards (the target at its first tracking sample).
    let innerArmed: PagedSwipeState["target"] | undefined;
    let outerArmed: PagedSwipeState["target"] | undefined;
    const moves = 2 + Math.floor(random() * 15);
    for (let i = 0; i < moves; i += 1) {
      clock.tick(4 + random() * 30);
      x += (random() - 0.5) * 120;
      y += (random() - 0.5) * 50;
      touch(target, "touchmove", [{ x, y }]);
      if (innerArmed === undefined && inner.swipe.peek().phase === "tracking") innerArmed = inner.swipe.peek().target;
      if (outerArmed === undefined && outer.swipe.peek().phase === "tracking") outerArmed = outer.swipe.peek().target;
    }
    touch(target, "touchend", [{ x, y }]);
    expect(innerArmed === undefined || outerArmed === undefined, `seed ${seed}: both armed`).toBe(true);
    if (innerArmed !== undefined) seen.inner += 1;
    if (outerArmed !== undefined) {
      seen.outer += 1;
      // The outer arms only towards a way the inner has no page.
      if (outerArmed !== null) expect(outerArmed === "next" ? innerPages.hasNext : innerPages.hasPrev, `seed ${seed}: outer took the inner's way`).toBe(false);
    }
    // The inner arms when it can: with a page each way it takes every sideways swipe, so the outer never arms.
    if (innerPages.hasPrev && innerPages.hasNext) expect(outerArmed, `seed ${seed}: the inner could take it`).toBeUndefined();
    outer.dispose();
    inner.dispose();
  }
  return seen;
}

describe("the paged swipe's words", () => {
  it("name nothing of a host above it: no workspace, tile, leaf, pane or fold", async () => {
    const { readFileSync } = await import("node:fs");
    const files = [
      "../src/gestures/paged-swipe.ts",
      "../src/gestures/paged-swipe-types.ts",
      "../src/gestures/paged-swipe-helpers.ts",
      "../src/browser/paged-swipe-on.ts",
      "../src/browser/paged-swipe-on-dom.ts",
      "../browser.ts",
    ];
    for (const file of files) {
      const text = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(text.match(/\b(workspaces?|tiles?|tiling|leaf|leaves|panes?|folds?)\b/gi), file).toBeNull();
    }
  });
});

describe("pagedSwipeOn, nested", () => {
  it("of an inner and an outer swipe at most one arms, the inner when it has a page that way, else the outer", () => {
    const seen = nestedOwners(pagedSwipeOn, pagedSwipeOn, 500);
    expect(seen.inner).toBeGreaterThan(0);
    expect(seen.outer).toBeGreaterThan(0);
  });

  it("two copies of the driver module still yield to each other: the DOM attribute carries it, not module memory", async () => {
    // The same file under another id: a second, separate instance of the module, as two bundled copies would be. Only this
    // file is doubled: what it imports is one instance for both copies. So `paged-swipe-on-dom` must hold no mutable state
    // (its attributes and constants, and functions of what they are given): a driver that remembered something there would
    // share it here and not between two real bundles, and this test could not tell.
    const specifier: string = "../src/browser/paged-swipe-on?second-copy";
    const copy = (await import(/* @vite-ignore */ specifier)) as { pagedSwipeOn: Driver };
    expect(copy.pagedSwipeOn).not.toBe(pagedSwipeOn);
    const a = nestedOwners(pagedSwipeOn, copy.pagedSwipeOn, 300);
    const b = nestedOwners(copy.pagedSwipeOn, pagedSwipeOn, 300);
    expect(a.inner + b.inner).toBeGreaterThan(0);
  });
});
