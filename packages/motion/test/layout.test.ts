import { describe, expect, it } from "vitest";
import { createFakeClock, createFrameLoop } from "../src/clock";
import { previewPlan, type DragTarget, type PreviewMode } from "../src/drag";
import { domDrawable, drawBox, flip, type StyleLike } from "../browser";
import { createLayoutMotion, holdItem, type Drawable, type DrawEntry, type DrawFrame, type LayoutMotionOptions } from "../src/layout";
import type { Rect } from "../src/shapes";
import { checkMonotonic, checkNoJumps, checkNoOvershoot, type TargetSample } from "../src/testing";
import { SETTLE_TEMPO } from "../src/values";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const OMEGA = SETTLE_TEMPO.default;

/** A layout motion on the fake clock (with `extra` options), and a drawable that records what it was asked to lay out and draw. */
function layout(extra: Partial<Omit<LayoutMotionOptions, "loop">> = {}) {
  const clock = createFakeClock();
  const loop = createFrameLoop({ clock });
  // Whether frames run, as `onActiveChange` tells it (the one way to learn it).
  let active = false;
  const motion = createLayoutMotion({
    loop,
    omega: OMEGA,
    ...extra,
    onActiveChange: (on) => {
      active = on;
      extra.onActiveChange?.(on);
    },
  });
  const running = (): boolean => active;
  const layOuts: Rect[] = [];
  const frames: { t: number; frame: DrawFrame }[] = [];
  const drawable: Drawable = {
    layOut: (box) => void layOuts.push({ ...box }),
    draw: (frame) => void frames.push({ t: clock.now(), frame }),
  };
  /** Run frames until nothing moves (at most `max`). */
  const settle = (max = 400): void => {
    for (let i = 0; i < max && active; i++) clock.frame();
  };
  const samples = (from = 0): TargetSample[] => frames.slice(from).map(({ t, frame }) => ({ t, rect: frame.drawn, target: frame.box }));
  return { clock, loop, motion, drawable, layOuts, frames, settle, samples, running };
}

describe("layout motion: settle to every new target", () => {
  it("retargets from the drawn rect: the redraw at the retarget is where it was drawn, then no jump", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 100, 50));
    // A frame shows it where it was added; from there a new target glides.
    s.clock.frame();
    item.moveTo(rect(300, 0, 100, 50));
    for (let i = 0; i < 5; i++) s.clock.frame();
    const mid = { ...item.drawn };
    expect(mid.x).toBeGreaterThan(0);
    expect(mid.x).toBeLessThan(300);
    const at = s.frames.length;
    item.moveTo(rect(100, 200, 160, 80));
    // The immediate redraw: drawn exactly where it was, laid out in the new box.
    expect(s.frames[at]!.frame.drawn).toEqual(mid);
    expect(s.frames[at]!.frame.box).toEqual(rect(100, 200, 160, 80));
    // The next frame is on the settle from there: what is left of the way shrinks by e^(−omega·dt), every component.
    s.clock.frame();
    const goal = rect(100, 200, 160, 80);
    const k = Math.exp((-OMEGA * s.clock.frameInterval) / 1000);
    for (const key of ["x", "y", "width", "height"] as const) expect(item.drawn[key]).toBeCloseTo(goal[key] + (mid[key] - goal[key]) * k, 6);
    s.settle();
    expect(item.drawn).toEqual(rect(100, 200, 160, 80));
    const after = s.samples(at);
    expect(checkNoJumps(after, OMEGA).failures).toEqual([]);
    expect(checkNoOvershoot(after, mid, rect(100, 200, 160, 80)).failures).toEqual([]);
  });

  it("never overshoots or jumps, however often it is retargeted", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 100, 100));
    const goals = [rect(400, 0, 100, 100), rect(380, 300, 220, 60), rect(-50, 120, 90, 300), rect(10, 10, 100, 100)];
    for (const g of goals) {
      const from = { ...item.drawn };
      const at = s.frames.length;
      item.moveTo(g);
      for (let i = 0; i < 6; i++) s.clock.frame();
      const part = s.samples(at);
      expect(checkNoOvershoot(part, from, g).failures).toEqual([]);
      expect(checkNoJumps(part, OMEGA).failures).toEqual([]);
    }
    const from = { ...item.drawn };
    const at = s.frames.length;
    s.settle();
    expect(checkMonotonic(s.samples(at), rect(10, 10, 100, 100)).failures).toEqual([]);
    expect(checkNoOvershoot(s.samples(at), from, rect(10, 10, 100, 100)).failures).toEqual([]);
    expect(s.running()).toBe(false);
  });

  it("reveals a size change: the content is laid out once at the target size, the frame clipped, never scaled", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 100, 100));
    const before = s.layOuts.length;
    const at = s.frames.length;
    item.moveTo(rect(0, 0, 300, 40));
    s.settle();
    // One layout for the new box, none per frame.
    expect(s.layOuts.slice(before)).toEqual([rect(0, 0, 300, 40)]);
    for (const { frame } of s.frames.slice(at)) {
      expect(frame.box).toEqual(rect(0, 0, 300, 40));
      expect(frame.reveal.width).toBeCloseTo(frame.drawn.width, 9);
      expect(frame.reveal.height).toBeCloseTo(frame.drawn.height, 9);
      expect(frame.reveal.clipRight).toBeCloseTo(Math.max(0, 300 - frame.drawn.width), 9);
      expect(frame.reveal.clipBottom).toBeCloseTo(Math.max(0, 40 - frame.drawn.height), 9);
      expect(frame.pop.scale).toBe(1);
    }
  });

  it("draws a DOM box with one move, the frame at the drawn size and the content clipped: no non-uniform scale", () => {
    const style = (): StyleLike => ({ left: "", top: "", width: "", height: "", transform: "", opacity: "", clipPath: "", visibility: "" });
    const nodes = { node: { style: style() }, frame: { style: style() }, content: { style: style() } };
    const s = layout();
    const item = s.motion.add("a", domDrawable(nodes), rect(10, 20, 200, 100));
    expect([nodes.node.style.left, nodes.node.style.width]).toEqual(["10px", "200px"]);
    // A frame shows it where it was added; from there a new target glides.
    s.clock.frame();
    item.moveTo(rect(10, 20, 400, 100));
    s.clock.frame();
    const d = item.drawn;
    expect(nodes.node.style.width).toBe("400px");
    expect(nodes.frame.style.width).toBe(`${d.width}px`);
    expect(nodes.content.style.clipPath).toBe(`inset(0 ${400 - d.width}px 0px 0)`);
    expect(nodes.node.style.transform).not.toMatch(/scale\([^,)]*,/);
    // Appearing: a uniform scale about the centre.
    item.show(false, { now: true });
    item.show(true);
    s.clock.frame();
    expect(nodes.node.style.transform).toMatch(/scale\([0-9.]+\)/);
    // Gone: hidden.
    drawBox(nodes, { ...{ drawn: d, box: d, reveal: { dx: 0, dy: 0, width: d.width, height: d.height, clipRight: 0, clipBottom: 0 }, pop: { scale: 0.87, opacity: 0 }, shown: 0 }, gone: true });
    expect(nodes.node.style.visibility).toBe("hidden");
  });
});

describe("held drag", () => {
  it("holds the real item 1:1 from the grab offset, and lands from the release rect (exactly)", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(50, 50, 120, 40));
    const held = holdItem(item, { x: 20, y: 10 });
    for (const p of [{ x: 90, y: 70 }, { x: 160, y: 140 }, { x: 241.5, y: 233.25 }]) {
      held.move(p);
      s.clock.frame();
      expect(item.drawn).toEqual(rect(p.x - 20, p.y - 10, 120, 40));
    }
    const at = s.frames.length;
    const release = held.land(rect(400, 300, 120, 40));
    expect(release).toEqual(rect(221.5, 223.25, 120, 40));
    // The landing's first frame is the release rect (±0), then it settles into the slot.
    expect(s.frames[at]!.frame.drawn).toEqual(release);
    s.settle();
    expect(item.drawn).toEqual(rect(400, 300, 120, 40));
    expect(checkNoOvershoot(s.samples(at), release, rect(400, 300, 120, 40)).failures).toEqual([]);
  });

  it("cancels back home from the release rect", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 80, 30));
    const held = holdItem(item, { x: 5, y: 5 });
    held.move({ x: 305, y: 205 });
    const at = s.frames.length;
    const release = held.cancel(rect(0, 0, 80, 30));
    expect(s.frames[at]!.frame.drawn).toEqual(release);
    expect(release).toEqual(rect(300, 200, 80, 30));
    s.settle();
    expect(item.drawn).toEqual(rect(0, 0, 80, 30));
  });

  it("snaps into a slot, glides back to the pointer when it leaves, and a release in the slot finishes that glide", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 80, 30));
    const held = holdItem(item, { x: 0, y: 0 });
    held.move({ x: 100, y: 100 });
    expect(held.snapTo(rect(200, 100, 160, 30))).toBe("snapped");
    expect(held.snapTo(rect(200, 100, 160, 30))).toBe(null);
    s.settle();
    expect(item.drawn).toEqual(rect(200, 100, 160, 30));
    // Out of the slot: it glides back to the pointer (moving meanwhile) and is held again once there.
    expect(held.snapTo(null)).toBe("left");
    held.move({ x: 120, y: 140 });
    let caught = false;
    for (let i = 0; i < 400 && !caught; i++) {
      s.clock.frame();
      caught = held.follow();
    }
    expect(caught).toBe(true);
    expect(item.drawn).toEqual(rect(120, 140, 80, 30));
    held.move({ x: 130, y: 150 });
    expect(item.drawn).toEqual(rect(130, 150, 80, 30));
    // Snapped again, then let go there: already in the slot, nothing more moves.
    held.snapTo(rect(200, 100, 160, 30));
    s.settle();
    const release = held.land(rect(200, 100, 160, 30));
    expect(release).toEqual(rect(200, 100, 160, 30));
    expect(s.running()).toBe(false);
  });
});

describe("held drag: the three drop previews", () => {
  /**
   * A held item over a slot whose room the caller makes by moving a neighbour aside (when the plan says so), with the
   * drag model's frame aiming at that slot and the room made.
   */
  function over(preview: PreviewMode) {
    const s = layout();
    const item = s.motion.add("held", s.drawable, rect(0, 0, 100, 40));
    const neighbour = s.motion.add("next", s.drawable, rect(300, 0, 100, 40));
    const held = holdItem(item, { x: 10, y: 10 });
    const slot = rect(300, 0, 100, 40);
    const target: DragTarget = { id: "slot", priority: 2, hit: slot };
    held.move({ x: 160, y: 110 });
    const plan = previewPlan({ shown: target, room: true }, preview);
    if (plan.makeRoom) neighbour.moveTo(rect(410, 0, 100, 40));
    held.preview(plan, slot);
    s.settle();
    return { s, item, neighbour, held, slot, plan };
  }

  it("outline: nothing moves, the item stays under the pointer", () => {
    const { item, neighbour, plan } = over("outline");
    expect(plan).toMatchObject({ showIndicator: true, makeRoom: false, snapItem: false });
    expect(item.drawn).toEqual(rect(150, 100, 100, 40));
    expect(neighbour.drawn).toEqual(rect(300, 0, 100, 40));
  });

  it("placeholder: the room opens, the item stays under the pointer (held 1:1 as it moves)", () => {
    const { s, item, neighbour, held, plan } = over("placeholder");
    expect(plan).toMatchObject({ makeRoom: true, snapItem: false });
    expect(neighbour.drawn).toEqual(rect(410, 0, 100, 40));
    expect(item.drawn).toEqual(rect(150, 100, 100, 40));
    held.move({ x: 200, y: 140 });
    held.preview(plan, rect(300, 0, 100, 40));
    s.clock.frame();
    expect(item.drawn).toEqual(rect(190, 130, 100, 40));
  });

  it("glide: the room opens and the item glides into the slot; a release there finishes that settle, no second motion", () => {
    const { s, item, held, slot, plan } = over("glide");
    expect(plan).toMatchObject({ showIndicator: false, makeRoom: true, snapItem: true });
    expect(item.drawn).toEqual(slot);
    const at = s.frames.length;
    const release = held.land(slot);
    expect(release).toEqual(slot);
    expect(s.running()).toBe(false);
    expect(s.frames.slice(at).every(({ frame }) => frame.drawn.x === slot.x && frame.drawn.y === slot.y)).toBe(true);
  });

  it("glide, then leaving the slot: the item glides back to the pointer and is held there again", () => {
    const { s, item, held } = over("glide");
    held.move({ x: 60, y: 260 });
    const leave = previewPlan({ shown: null, room: false }, "glide");
    expect(held.preview(leave, null)).toBe("left");
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.preview(leave, null);
    }
    expect(held.returning).toBe(false);
    expect(item.drawn).toEqual(rect(50, 250, 100, 40));
  });
});

describe("held drag: a new size mid-drag", () => {
  /** A 120 × 30 item held 12, 15 in, the pointer at 200, 200. */
  function lifted() {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 120, 30));
    const held = holdItem(item, { x: 12, y: 15 });
    held.move({ x: 200, y: 200 });
    s.settle();
    return { s, item, held };
  }

  it("settles from where it is drawn to the new size under the pointer, revealed, never stretched, no jump", () => {
    const { s, item, held } = lifted();
    expect(item.drawn).toEqual(rect(188, 185, 120, 30));
    const before = { ...item.drawn };
    const at = s.frames.length;
    expect(held.resize({ width: 30, height: 110 })).toBe(true);
    expect(held.returning).toBe(true);
    // The grab point keeps its share: 12 / 120 of the width, 15 / 30 of the height.
    expect(held.held).toEqual(rect(197, 145, 30, 110));
    expect(s.frames[at]!.frame.drawn).toEqual(before);
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.follow();
    }
    expect(held.returning).toBe(false);
    expect(item.drawn).toEqual(rect(197, 145, 30, 110));
    const after = s.frames.slice(at);
    expect(after.every(({ frame }) => frame.pop.scale === 1 && frame.box.width === 30 && frame.box.height === 110)).toBe(true);
    expect(checkNoJumps(s.samples(at), OMEGA).failures).toEqual([]);
    // Held 1:1 again at the new size.
    held.move({ x: 260, y: 220 });
    expect(item.drawn).toEqual(rect(257, 165, 30, 110));
  });

  it("with a grab, held there in the new size; the held point moves with the size on one settle", () => {
    const { s, item, held } = lifted();
    expect(held.grab).toEqual({ x: 12, y: 15 });
    // The caller's new form puts the pressed spot 15 px in and 6 down (its grip moved to the top).
    expect(held.resize({ width: 30, height: 110 }, { x: 15, y: 6 })).toBe(true);
    expect(held.grab).toEqual({ x: 15, y: 6 });
    expect(held.held).toEqual(rect(185, 194, 30, 110));
    const from = rect(188, 185, 120, 30);
    const to = rect(185, 194, 30, 110);
    const at = s.frames.length;
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.follow();
      // A still pointer: the held point (the pointer less the drawn corner) and the size share one progress.
      const d = item.drawn;
      const p = (d.width - from.width) / (to.width - from.width);
      expect((d.x - from.x) / (to.x - from.x)).toBeCloseTo(p, 6);
      expect((d.y - from.y) / (to.y - from.y)).toBeCloseTo(p, 6);
      expect((d.height - from.height) / (to.height - from.height)).toBeCloseTo(p, 6);
    }
    expect(item.drawn).toEqual(to);
    expect(checkNoJumps(s.samples(at), OMEGA).failures).toEqual([]);
  });

  it("the same size with another grab glides to it; the same size and grab do nothing", () => {
    const { s, item, held } = lifted();
    expect(held.resize({ width: 120, height: 30 }, { x: 12, y: 15 })).toBe(false);
    expect(held.resize({ width: 120, height: 30 }, { x: 40, y: 15 })).toBe(true);
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.follow();
    }
    expect(item.drawn).toEqual(rect(160, 185, 120, 30));
  });

  it("the same size again does nothing", () => {
    const { s, item, held } = lifted();
    const at = s.frames.length;
    expect(held.resize({ width: 120, height: 30 })).toBe(false);
    expect(held.returning).toBe(false);
    expect(s.running()).toBe(false);
    expect(s.frames.length).toBe(at);
    expect(item.drawn).toEqual(rect(188, 185, 120, 30));
  });

  it("in a slot it stays put; leaving the slot, it glides back to the pointer at its new size", () => {
    const { s, item, held } = lifted();
    const slot = rect(400, 0, 160, 30);
    held.snapTo(slot);
    s.settle();
    held.resize({ width: 30, height: 110 });
    expect(held.returning).toBe(false);
    s.settle();
    expect(item.drawn).toEqual(slot);
    expect(held.snapTo(null)).toBe("left");
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.follow();
    }
    expect(item.drawn).toEqual(rect(197, 145, 30, 110));
  });

  it("let go mid-resize, the landing starts where it is drawn", () => {
    const { s, item, held } = lifted();
    held.resize({ width: 30, height: 110 });
    for (let i = 0; i < 4; i++) {
      s.clock.frame();
      held.follow();
    }
    const drawn = { ...item.drawn };
    const at = s.frames.length;
    const release = held.land(rect(10, 60, 30, 110));
    expect(release).toEqual(drawn);
    expect(s.frames[at]!.frame.drawn).toEqual(drawn);
    s.settle();
    expect(item.drawn).toEqual(rect(10, 60, 30, 110));
    expect(checkNoJumps(s.samples(at), OMEGA).failures).toEqual([]);
  });
});

describe("enter, exit and fold", () => {
  it("appears and disappears with a uniform fade; gone at rest", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 100, 100), { shown: false });
    expect(s.frames.at(-1)!.frame.gone).toBe(true);
    item.show(true);
    s.settle();
    expect(item.shown).toBe(1);
    expect(s.frames.at(-1)!.frame.gone).toBe(false);
    item.show(false);
    const at = s.frames.length;
    s.settle();
    const pops = s.frames.slice(at).map(({ frame }) => frame.pop);
    expect(pops.every((p, i) => i === 0 || (p.scale <= pops[i - 1]!.scale && p.opacity <= pops[i - 1]!.opacity))).toBe(true);
    expect(s.frames.at(-1)!.frame.gone).toBe(true);
  });

  it("folds through reveal: the content laid out at the folded size, never squashed", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 200, 160));
    const at = s.frames.length;
    item.moveTo(rect(0, 0, 200, 22));
    s.settle();
    for (const { frame } of s.frames.slice(at)) {
      expect(frame.box.height).toBe(22);
      expect(frame.reveal.height).toBeCloseTo(frame.drawn.height, 9);
    }
    expect(item.drawn).toEqual(rect(0, 0, 200, 22));
  });
});

describe("FLIP for DOM groups", () => {
  it("records where each node is drawn, changes the DOM, and glides each item from its old rect", () => {
    const s = layout();
    // Two containers; moving a node from the first to the second changes its page rect and its local coordinates.
    const origins = { a: { x: 0, y: 0 }, b: { x: 500, y: 300 } };
    let parent: keyof typeof origins = "a";
    const local = rect(10, 4, 90, 26);
    const item = s.motion.add("g", s.drawable, local);
    const node = {
      getBoundingClientRect: () => {
        const d = item.drawn;
        const o = origins[parent];
        return { left: o.x + d.x, top: o.y + d.y, width: d.width, height: d.height };
      },
    };
    const at = s.frames.length;
    flip([{ item, node, place: (before) => ({ from: rect(before.x - origins.b.x, before.y - origins.b.y, before.width, before.height), to: rect(20, 6, 120, 26) }) }], () => {
      parent = "b";
    });
    // Its first frame in the new container is exactly where it was drawn on the page before.
    const first = s.frames[at]!.frame.drawn;
    expect([first.x + origins.b.x, first.y + origins.b.y, first.width]).toEqual([10, 4, 90]);
    s.settle();
    expect(item.drawn).toEqual(rect(20, 6, 120, 26));
    expect(checkNoJumps(s.samples(at), OMEGA).failures).toEqual([]);
  });
});

describe("one shared frame loop", () => {
  it("runs tasks before the items step, listeners after, and stops (idle) once nothing moves", async () => {
    let idled = 0;
    const s = layout({ onActiveChange: (on) => void (on || idled++) });
    const a = s.motion.add("a", s.drawable, rect(0, 0, 10, 10));
    const b = s.motion.add("b", s.drawable, rect(0, 0, 10, 10));
    const order: string[] = [];
    let left = 3;
    s.motion.task(() => {
      order.push("task");
      return --left > 0;
    });
    s.motion.onFrame(() => order.push("frame"));
    a.moveTo(rect(100, 0, 10, 10));
    b.moveTo(rect(0, 100, 10, 10));
    const done = s.motion.idle();
    s.settle();
    await done;
    expect(order.slice(0, 2)).toEqual(["task", "frame"]);
    expect(idled).toBe(1);
    expect(a.drawn.x).toBe(100);
    expect(b.drawn.y).toBe(100);
    expect(s.running()).toBe(false);
  });
});

describe("batched drawing, flush, retain, reduced motion, active changes", () => {
  /** A batched layout motion: each batch recorded with the frame time. */
  function batched(extra: Partial<Omit<LayoutMotionOptions, "loop" | "onDraw">> = {}) {
    const batches: { t: number; ids: string[]; entries: readonly DrawEntry[] }[] = [];
    let now = (): number => 0;
    const s = layout({ ...extra, onDraw: (batch) => void batches.push({ t: now(), ids: batch.map((e) => e.id), entries: batch }) });
    now = () => s.clock.now();
    return { ...s, batches };
  }

  it("draws every item that moved in one batch per frame, and an item at rest not at all", () => {
    const s = batched();
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    const b = s.motion.add("b", s.drawable, rect(0, 100, 50, 50));
    s.motion.add("c", s.drawable, rect(0, 200, 50, 50));
    s.settle();
    s.batches.length = 0;
    const drawnBefore = s.frames.length;
    a.moveTo(rect(300, 0, 50, 50));
    b.moveTo(rect(300, 100, 50, 50));
    s.settle();
    // One call per frame: no two batches share a frame time; each holds a and b (the moving ones), never c.
    const times = s.batches.map((x) => x.t);
    expect(new Set(times).size).toBe(times.length);
    expect(s.batches.length).toBeGreaterThan(5);
    expect(s.batches.every((x) => x.ids.includes("a") && x.ids.includes("b") && !x.ids.includes("c"))).toBe(true);
    // Each drawable drew exactly what the batches carried, and the last batch is the rest.
    expect(s.frames.length - drawnBefore).toBe(s.batches.reduce((n, x) => n + x.ids.length, 0));
    expect(s.batches.at(-1)!.entries.find((e) => e.id === "a")!.frame.drawn).toEqual(rect(300, 0, 50, 50));
    expect(a.drawn).toEqual(rect(300, 0, 50, 50));
  });

  it("flush draws a change made between frames now, once, at the drawn rect with the content in its new box", () => {
    const s = batched();
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    s.settle();
    s.batches.length = 0;
    a.moveTo(rect(200, 0, 80, 50));
    // Between frames: laid out at the new box, not drawn yet.
    expect(s.batches).toEqual([]);
    s.motion.flush();
    expect(s.batches.length).toBe(1);
    const f = s.batches[0]!.entries[0]!.frame;
    expect(f.drawn).toEqual(rect(0, 0, 50, 50));
    expect(f.box).toEqual(rect(200, 0, 80, 50));
    s.motion.flush();
    expect(s.batches.length).toBe(1);
  });

  it("without batching flush does nothing, and every item is drawn as it changes", () => {
    const s = layout();
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    const at = s.frames.length;
    a.moveTo(rect(200, 0, 50, 50));
    expect(s.frames.length).toBe(at + 1);
    s.motion.flush();
    expect(s.frames.length).toBe(at + 1);
  });

  it("retain removes every item not listed; the rest keep moving, the removed are never drawn again", () => {
    const s = batched();
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    const b = s.motion.add("b", s.drawable, rect(0, 100, 50, 50));
    s.motion.add("c", s.drawable, rect(0, 200, 50, 50));
    a.moveTo(rect(300, 0, 50, 50));
    b.moveTo(rect(300, 100, 50, 50));
    s.clock.frame();
    s.motion.retain(new Set(["a"]));
    expect([...s.motion.items.keys()]).toEqual(["a"]);
    expect(s.motion.get("b")).toBeUndefined();
    s.batches.length = 0;
    s.settle();
    expect(s.batches.every((x) => x.ids.every((id) => id === "a"))).toBe(true);
    expect(a.drawn).toEqual(rect(300, 0, 50, 50));
  });

  it("reduced motion, read on every new target: placed at once, shown and hidden at once; off again, it glides", () => {
    let reduce = true;
    const s = layout({ reducedMotion: () => reduce });
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    a.moveTo(rect(300, 0, 80, 50));
    expect(a.drawn).toEqual(rect(300, 0, 80, 50));
    expect(a.settled).toBe(true);
    expect(s.frames.at(-1)!.frame.drawn).toEqual(rect(300, 0, 80, 50));
    a.glideFrom(rect(0, 0, 80, 50), rect(100, 0, 80, 50));
    expect(a.drawn).toEqual(rect(100, 0, 80, 50));
    a.show(false);
    expect(a.shown).toBe(0);
    expect(a.shownSettled).toBe(true);
    s.settle();
    expect(s.frames.at(-1)!.frame.gone).toBe(true);
    reduce = false;
    a.show(true, { now: true });
    a.moveTo(rect(0, 0, 80, 50));
    expect(a.drawn.x).toBe(100);
    s.clock.frame();
    expect(a.drawn.x).toBeGreaterThan(0);
    expect(a.drawn.x).toBeLessThan(100);
  });

  it("reduced motion as a plain option", () => {
    const s = layout({ reducedMotion: true });
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    a.moveTo(rect(300, 0, 50, 50));
    expect(a.drawn).toEqual(rect(300, 0, 50, 50));
    expect(s.running()).toBe(false);
  });

  it("calls the active change once when the frames start and once when they stop, and on dispose while running", () => {
    const changes: boolean[] = [];
    const s = layout({ onActiveChange: (on) => void changes.push(on) });
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    expect(changes).toEqual([]);
    a.moveTo(rect(300, 0, 50, 50));
    s.clock.frame();
    a.moveTo(rect(300, 200, 50, 50));
    s.settle();
    expect(changes).toEqual([true, false]);
    a.moveTo(rect(0, 0, 50, 50));
    s.clock.frame();
    s.motion.dispose();
    expect(changes).toEqual([true, false, true, false]);
    // Disposing an idle layout motion changes nothing, so it fires nothing.
    const idleChanges: boolean[] = [];
    const idle = layout({ onActiveChange: (on) => void idleChanges.push(on) });
    idle.motion.add("a", idle.drawable, rect(0, 0, 50, 50));
    idle.motion.dispose();
    expect(idleChanges).toEqual([]);
  });

  it("retarget chases a moving point without laying the content out again; a new size lays it out once", () => {
    const s = layout();
    const a = s.motion.add("a", s.drawable, rect(0, 0, 50, 50));
    const laid = s.layOuts.length;
    for (let i = 1; i <= 20; i++) {
      a.retarget!(rect(10 * i, 5 * i, 50, 50));
      s.clock.frame();
    }
    expect(s.layOuts.length).toBe(laid);
    expect(a.box).toEqual(rect(0, 0, 50, 50));
    s.settle();
    expect(a.drawn).toEqual(rect(200, 100, 50, 50));
    a.retarget!(rect(200, 100, 30, 90));
    expect(s.layOuts.length).toBe(laid + 1);
    expect(s.layOuts.at(-1)).toEqual(rect(200, 100, 30, 90));
  });

  it("the held drag's glide back to the pointer lays nothing out while the pointer moves", () => {
    const s = layout();
    const item = s.motion.add("a", s.drawable, rect(0, 0, 80, 30));
    const held = holdItem(item, { x: 0, y: 0 });
    held.move({ x: 100, y: 100 });
    held.snapTo(rect(300, 100, 80, 30));
    s.settle();
    const laid = s.layOuts.length;
    held.snapTo(null);
    for (let i = 0; i < 400 && held.returning; i++) {
      // The pointer moves for 30 frames, then stays.
      if (i < 30) held.move({ x: 100 + i, y: 100 + i / 2 });
      s.clock.frame();
      held.follow();
    }
    expect(held.returning).toBe(false);
    expect(s.layOuts.length).toBe(laid);
  });

  it("the held drag works on an item without retarget (one from 26.11.4, or a test double): it glides back by moveTo", () => {
    const s = layout();
    const real = s.motion.add("a", s.drawable, rect(0, 0, 80, 30));
    const older = new Proxy(real, { get: (t, k) => (k === "retarget" ? undefined : Reflect.get(t, k)) });
    const held = holdItem(older, { x: 0, y: 0 });
    held.move({ x: 100, y: 100 });
    held.snapTo(rect(300, 100, 80, 30));
    s.settle();
    held.snapTo(null);
    for (let i = 0; i < 400 && held.returning; i++) {
      s.clock.frame();
      held.follow();
    }
    expect(held.returning).toBe(false);
    expect(real.drawn).toEqual(rect(100, 100, 80, 30));
  });
});
