import { describe, expect, it } from "vitest";
import { createFakeClock, createFrameLoop } from "../src/clock";
import { createLayoutMotion, type DrawEntry, type DrawFrame, type Drawable, type LayoutItem, type LayoutMotionOptions } from "../src/layout";
import type { Rect } from "../src/shapes";

/**
 * `LayoutMotion.rebase(dx, dy)`: the frame the rects are measured in moved by (dx, dy) on screen, and nothing moved on
 * screen. Pinned by one property, "a rebase changes no pixel": any sequence of calls and frames, run once as it is and
 * once with rebases put in anywhere (every later rect given in the moved frame), draws the same on screen at every
 * frame and takes the same targets as jumps. Red controls: scripts/rebase-mutants.mjs.
 */

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const at = (r: Rect, ox: number, oy: number): Rect => ({ x: r.x + ox, y: r.y + oy, width: r.width, height: r.height });
const EPS = 1e-6;
const close = (a: number, b: number): boolean => Math.abs(a - b) <= EPS;
const closeRect = (a: Rect, b: Rect): boolean => close(a.x, b.x) && close(a.y, b.y) && close(a.width, b.width) && close(a.height, b.height);

/** A seeded generator (mulberry32), so every run walks the same paths. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (next: () => number, n: number): number => Math.floor(next() * n);
const randomRect = (next: () => number): Rect => rect(pick(next, 40) * 10, pick(next, 30) * 10, 60 + pick(next, 8) * 20, 40 + pick(next, 6) * 20);

/** A layout motion on a fake clock, with a drawable per id that keeps what it last laid out and drew. */
function world(options: { batched?: boolean; reduced?: boolean } = {}) {
  const clock = createFakeClock();
  const loop = createFrameLoop({ clock });
  const active: boolean[] = [];
  const batches: DrawEntry[][] = [];
  const extra: Partial<LayoutMotionOptions> = options.batched ? { onDraw: (batch: readonly DrawEntry[]) => void batches.push([...batch]) } : {};
  const motion = createLayoutMotion({ loop, reducedMotion: options.reduced === true, onActiveChange: (on) => void active.push(on), ...extra });
  const lastDraw = new Map<string, DrawFrame>();
  const lastLayOut = new Map<string, Rect>();
  const layOuts: { id: string; box: Rect }[] = [];
  const draws: { id: string; frame: DrawFrame }[] = [];
  const drawable = (id: string): Drawable => ({
    layOut: (box) => {
      lastLayOut.set(id, { ...box });
      layOuts.push({ id, box: { ...box } });
    },
    draw: (frame) => {
      lastDraw.set(id, frame);
      draws.push({ id, frame });
    },
  });
  return { clock, loop, motion, active, batches, lastDraw, lastLayOut, layOuts, draws, drawable };
}

const IDS = ["a", "b", "c"] as const;
type Id = (typeof IDS)[number];
type Op =
  | { readonly k: "add"; readonly id: Id; readonly at: Rect; readonly shown: boolean }
  | { readonly k: "jumpTo" | "moveTo" | "hold"; readonly id: Id; readonly to: Rect }
  | { readonly k: "retarget"; readonly id: Id; readonly to: Rect; readonly keepSize: boolean }
  | { readonly k: "glideFrom"; readonly id: Id; readonly from: Rect; readonly to: Rect }
  | { readonly k: "show"; readonly id: Id; readonly on: boolean; readonly now: boolean }
  | { readonly k: "frames"; readonly n: number }
  | { readonly k: "flush" }
  | { readonly k: "rebase"; readonly dx: number; readonly dy: number };

/** A random script in screen numbers: every item added first, then calls, frames and rebases in any order. */
function script(next: () => number, length: number): Op[] {
  const ops: Op[] = [];
  const added = new Set<Id>();
  const rebase = (): Op => {
    const dx = pick(next, 5) === 0 ? 0 : pick(next, 121) - 60;
    const dy = pick(next, 5) === 0 ? 0 : pick(next, 121) - 60;
    return { k: "rebase", dx: pick(next, 6) === 0 ? dx + 0.5 : dx, dy };
  };
  for (let i = 0; i < length; i++) {
    if (pick(next, 4) === 0) ops.push(rebase());
    const missing = IDS.filter((id) => !added.has(id));
    if (missing.length > 0 && (added.size === 0 || pick(next, 4) === 0)) {
      const id = missing[pick(next, missing.length)]!;
      added.add(id);
      ops.push({ k: "add", id, at: randomRect(next), shown: pick(next, 4) !== 0 });
      continue;
    }
    const ids = [...added];
    const id = ids[pick(next, ids.length)]!;
    const r = pick(next, 10);
    if (r === 0) ops.push({ k: "jumpTo", id, to: randomRect(next) });
    else if (r <= 2) ops.push({ k: "moveTo", id, to: randomRect(next) });
    else if (r === 3) ops.push({ k: "retarget", id, to: randomRect(next), keepSize: pick(next, 3) !== 0 });
    else if (r === 4) ops.push({ k: "hold", id, to: randomRect(next) });
    else if (r === 5) ops.push({ k: "glideFrom", id, from: randomRect(next), to: randomRect(next) });
    else if (r === 6) ops.push({ k: "show", id, on: pick(next, 2) === 0, now: pick(next, 5) === 0 });
    else if (r === 7) ops.push({ k: "flush" });
    else ops.push({ k: "frames", n: 1 + pick(next, 4) });
  }
  ops.push({ k: "frames", n: 30 });
  return ops;
}

/** What one run shows: per item, in screen numbers. */
interface Seen {
  readonly where: string;
  readonly aspect: string;
  readonly values: readonly number[];
}

/**
 * Run `ops`, with the rebases or without. Rects are given in the frame as it stands (screen less the frame's offset);
 * everything read back is put back on screen by adding the offset at the time it is read. Returns what is on screen at
 * every frame, what the items hold after every call, and whether each target was taken as a jump.
 */
function play(ops: readonly Op[], options: { batched: boolean; reduced: boolean; rebases: boolean }): Seen[] {
  const w = world(options);
  let ox = 0;
  let oy = 0;
  const items = new Map<Id, LayoutItem>();
  const out: Seen[] = [];
  const inFrame = (r: Rect): Rect => at(r, -ox, -oy);
  const onScreen = (r: Rect): number[] => [r.x + ox, r.y + oy, r.width, r.height];
  /** What a paint shows: each item's last draw and last layout, where the frame is now. */
  const screen = (where: string): void => {
    for (const id of IDS) {
      const frame = w.lastDraw.get(id);
      if (frame) {
        out.push({ where, aspect: `drawn rect on screen (${id})`, values: onScreen(frame.drawn) });
        out.push({ where, aspect: `fade (${id})`, values: [frame.shown, frame.gone ? 1 : 0, frame.pop.scale, frame.pop.opacity] });
        out.push({ where, aspect: `drawn box on screen (${id})`, values: onScreen(frame.box) });
      }
      const box = w.lastLayOut.get(id);
      if (box) out.push({ where, aspect: `box laid out on screen (${id})`, values: onScreen(box) });
    }
  };
  /** What the items hold, on screen. */
  const model = (where: string): void => {
    for (const [id, item] of items) {
      out.push({ where, aspect: `drawn rect on screen (${id})`, values: onScreen(item.drawn) });
      out.push({ where, aspect: `target on screen (${id})`, values: [...onScreen(item.target), item.settled ? 1 : 0] });
      out.push({ where, aspect: `box on screen (${id})`, values: onScreen(item.box) });
      out.push({ where, aspect: `fade (${id})`, values: [item.shown, item.showing ? 1 : 0, item.shownSettled ? 1 : 0] });
    }
  };
  ops.forEach((op, i) => {
    const where = `op ${i} (${op.k})`;
    if (op.k === "rebase") {
      if (!options.rebases) return;
      w.motion.rebase(op.dx, op.dy);
      ox += op.dx;
      oy += op.dy;
      return;
    }
    if (op.k === "frames") {
      for (let f = 0; f < op.n; f++) {
        w.clock.frame(16);
        screen(`${where}, frame ${f}`);
        model(`${where}, frame ${f}`);
      }
      return;
    }
    if (op.k === "flush") {
      w.motion.flush();
      model(where);
      return;
    }
    if (op.k === "add") {
      items.set(op.id, w.motion.add(op.id, w.drawable(op.id), inFrame(op.at), { shown: op.shown }));
      model(where);
      return;
    }
    const item = items.get(op.id)!;
    if (op.k === "jumpTo") item.jumpTo(inFrame(op.to));
    else if (op.k === "hold") item.hold(inFrame(op.to));
    else if (op.k === "glideFrom") item.glideFrom(inFrame(op.from), inFrame(op.to));
    else if (op.k === "show") item.show(op.on, { now: op.now });
    else {
      const to = op.k === "retarget" && op.keepSize ? rect(op.to.x, op.to.y, item.box.width, item.box.height) : op.to;
      const targetBefore = at(item.target, ox, oy);
      const drawnBefore = at(item.drawn, ox, oy);
      if (op.k === "moveTo") item.moveTo(inFrame(to));
      else item.retarget!(inFrame(to));
      // Taken as a jump: a new target, and the item is at rest on it at once, though it was drawn elsewhere.
      const jumped = item.settled && closeRect(at(item.drawn, ox, oy), to) && !closeRect(targetBefore, to) && !closeRect(drawnBefore, to);
      out.push({ where, aspect: `the same targets are taken as jumps (${op.id})`, values: [jumped ? 1 : 0] });
    }
    model(where);
  });
  return out;
}

/** The first place two runs differ, or null. */
function firstDifference(a: readonly Seen[], b: readonly Seen[]): string | null {
  if (a.length !== b.length) return `a rebase changes no pixel: the runs saw ${a.length} and ${b.length} values`;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.where !== y.where || x.aspect !== y.aspect) return `a rebase changes no pixel: the runs differ in shape at ${x.where} / ${y.where}`;
    if (x.values.some((v, k) => !close(v, y.values[k]!))) {
      return `a rebase changes no pixel: ${x.aspect} at ${x.where}: [${x.values.join(", ")}] without, [${y.values.join(", ")}] with`;
    }
  }
  return null;
}

describe("a rebase changes no pixel", () => {
  for (const batched of [false, true]) {
    for (const reduced of [false, true]) {
      it(`generated calls and frames, with rebases put in anywhere, are the same on screen (batched ${batched}, reduced ${reduced})`, () => {
        let jumps = 0;
        let glides = 0;
        for (let seed = 1; seed <= 250; seed++) {
          const ops = script(seeded(seed * 31 + (batched ? 7 : 0) + (reduced ? 3 : 0)), 40);
          const without = play(ops, { batched, reduced, rebases: false });
          const withRebases = play(ops, { batched, reduced, rebases: true });
          const diff = firstDifference(without, withRebases);
          expect(diff, `seed ${seed}: ${diff ?? ""}`).toBeNull();
          for (const s of without) {
            if (!s.aspect.startsWith("the same targets are taken as jumps")) continue;
            if (s.values[0] === 1) jumps++;
            else glides++;
          }
        }
        // The jump row must see both kinds, or it pins nothing (under reduced motion every new target is a jump).
        expect(jumps, "the generated targets include jumps").toBeGreaterThan(0);
        if (!reduced) expect(glides, "the generated targets include glides").toBeGreaterThan(0);
      });
    }
  }
});

describe("rebase: its own rows", () => {
  it("a (0, 0) rebase lays out and draws nothing, and asks for no frame", () => {
    for (const batched of [false, true]) {
      const w = world({ batched });
      const item = w.motion.add("a", w.drawable("a"), rect(10, 20, 100, 50));
      w.clock.runUntilIdle();
      item.moveTo(rect(200, 20, 100, 50));
      w.clock.frame(16);
      const layOuts = w.layOuts.length;
      const draws = w.draws.length;
      const batches = w.batches.length;
      const frames = w.clock.pendingFrames;
      const before = { drawn: { ...item.drawn }, target: { ...item.target }, box: { ...item.box } };
      w.motion.rebase(0, 0);
      w.motion.rebase(-0, 0);
      w.motion.flush();
      expect(w.layOuts.length, `a zero rebase lays out nothing (batched ${batched})`).toBe(layOuts);
      expect(w.draws.length, `a zero rebase draws nothing (batched ${batched})`).toBe(draws);
      expect(w.batches.length, `a zero rebase writes no batch (batched ${batched})`).toBe(batches);
      expect(w.clock.pendingFrames, `a zero rebase asks for no frame (batched ${batched})`).toBe(frames);
      expect({ drawn: item.drawn, target: item.target, box: item.box }, "a zero rebase moves no number").toEqual(before);
    }
  });

  it("a number that is not finite reads as 0", () => {
    for (const batched of [false, true]) {
      const w = world({ batched });
      const item = w.motion.add("a", w.drawable("a"), rect(10, 20, 100, 50));
      w.clock.runUntilIdle();
      const draws = w.draws.length;
      w.motion.rebase(Number.NaN, Number.POSITIVE_INFINITY);
      w.motion.rebase(Number.NEGATIVE_INFINITY, Number.NaN);
      w.motion.flush();
      expect(w.draws.length, `not finite on both: nothing at all (batched ${batched})`).toBe(draws);
      w.motion.rebase(Number.NaN, 30);
      expect(item.drawn, "NaN reads as 0, the other number still counts").toEqual(rect(10, -10, 100, 50));
      expect(item.box, "the box moves the same").toEqual(rect(10, -10, 100, 50));
      w.motion.rebase(40, Number.POSITIVE_INFINITY);
      expect(item.drawn, "Infinity reads as 0").toEqual(rect(-30, -10, 100, 50));
    }
  });

  it("except leaves those items untouched; unknown ids are ignored", () => {
    for (const batched of [false, true]) {
      const w = world({ batched });
      const a = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
      const b = w.motion.add("b", w.drawable("b"), rect(200, 0, 100, 50));
      w.clock.runUntilIdle();
      b.moveTo(rect(400, 100, 100, 50));
      w.clock.frame(16);
      const before = { drawn: { ...b.drawn }, target: { ...b.target }, box: { ...b.box } };
      const layOuts = w.layOuts.length;
      const draws = w.draws.length;
      const batches = w.batches.length;
      w.motion.rebase(0, 34, { except: ["b", "nobody"] });
      expect(a.drawn, `the others are rebased (batched ${batched})`).toEqual(rect(0, -34, 100, 50));
      expect({ drawn: b.drawn, target: b.target, box: b.box }, `except leaves the item's numbers untouched (batched ${batched})`).toEqual(before);
      expect(
        w.layOuts.slice(layOuts).map((l) => l.id),
        `except: only the others are laid out (batched ${batched})`,
      ).toEqual(["a"]);
      if (!batched) expect(w.draws.slice(draws).map((d) => d.id), "except: only the others are drawn").toEqual(["a"]);
      else {
        w.motion.flush();
        expect(w.batches.slice(batches).flat().map((e) => e.id), "except: only the others are written").toEqual(["a"]);
      }
    }
  });

  it("batched, with an idle loop and no flush: the rebased rects are written by the one frame rebase asks for", () => {
    const w = world({ batched: true });
    const a = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.motion.add("b", w.drawable("b"), rect(200, 0, 100, 50));
    w.clock.runUntilIdle();
    expect(w.loop.active, "the loop is idle").toBe(false);
    const batches = w.batches.length;
    w.motion.rebase(10, 34);
    expect(w.batches.length, "nothing is written until the frame").toBe(batches);
    expect(w.clock.pendingFrames, "a batched rebase asks for a frame to write it").toBeGreaterThan(0);
    w.clock.frame(16);
    const written = w.batches.slice(batches);
    expect(written.length, "the one frame rebase asks for writes the rebased rects, in one batch").toBe(1);
    expect(
      written[0]!.map((e) => [e.id, e.frame.drawn, e.frame.box]),
      "the one frame rebase asks for writes the rebased rects",
    ).toEqual([
      ["a", rect(-10, -34, 100, 50), rect(-10, -34, 100, 50)],
      ["b", rect(190, -34, 100, 50), rect(190, -34, 100, 50)],
    ]);
    expect(a.settled, "still at rest").toBe(true);
    w.clock.runUntilIdle();
    expect(w.batches.length, "and nothing more").toBe(batches + 1);
  });

  it("batched: a burst of rebases queues one write, and dispose cancels it", () => {
    const w = world({ batched: true });
    w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.clock.runUntilIdle();
    const queued = w.loop.stats().queued;
    w.motion.rebase(0, 10);
    w.motion.rebase(5, 0);
    w.motion.rebase(-3, 7);
    expect(w.loop.stats().queued, "a burst of rebases queues one write").toBe(queued + 1);
    w.motion.dispose();
    expect(w.loop.stats().queued, "dispose cancels a pending rebase write").toBe(queued);
    expect(w.loop.active, "dispose cancels a pending rebase write: the loop asks for no frame").toBe(false);
  });

  it("unbatched: every rebased item is laid out at the moved box, the same size, and drawn at once", () => {
    const w = world();
    w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
    w.motion.add("b", w.drawable("b"), rect(200, 0, 80, 40));
    w.clock.runUntilIdle();
    const layOuts = w.layOuts.length;
    const draws = w.draws.length;
    w.motion.rebase(-5, 20);
    expect(w.layOuts.slice(layOuts), "the moved box reaches the drawable: the same size, a new place").toEqual([
      { id: "a", box: rect(5, -20, 100, 50) },
      { id: "b", box: rect(205, -20, 80, 40) },
    ]);
    expect(
      w.draws.slice(draws).map((d) => [d.id, d.frame.drawn]),
      "unbatched: drawn at once",
    ).toEqual([
      ["a", rect(5, -20, 100, 50)],
      ["b", rect(205, -20, 80, 40)],
    ]);
    expect(w.clock.pendingFrames, "unbatched: no frame asked for").toBe(0);
  });

  it("idle() and onActiveChange are not fired as movement", async () => {
    for (const batched of [false, true]) {
      const w = world({ batched });
      w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
      w.clock.runUntilIdle();
      const changes = w.active.length;
      w.motion.rebase(0, 34);
      expect(w.active.length, `a rebase is not a movement: onActiveChange is not called (batched ${batched})`).toBe(changes);
      let resolved = false;
      void w.motion.idle().then(() => {
        resolved = true;
      });
      await Promise.resolve();
      expect(resolved, `a rebase is not a movement: idle() resolves at once (batched ${batched})`).toBe(true);
      w.clock.runUntilIdle();
      expect(w.active.length, `nor after its frame (batched ${batched})`).toBe(changes);
    }
  });

  it("seen-ness is kept both ways: a jumped rect stays unseen, a seen one stays seen", () => {
    for (const batched of [false, true]) {
      const w = world({ batched });
      const item = w.motion.add("a", w.drawable("a"), rect(0, 0, 100, 50));
      w.motion.rebase(0, 34);
      item.moveTo(rect(300, 0, 100, 50));
      expect(item.settled, `a jumped rect stays unseen: the target is a jump (batched ${batched})`).toBe(true);
      w.clock.runUntilIdle();
      w.motion.rebase(0, -34);
      item.moveTo(rect(0, 0, 100, 50));
      expect(item.settled, `a seen rect stays seen: the target glides (batched ${batched})`).toBe(false);
    }
  });

  it("mid-glide: the velocity is kept, the path goes on as if the frame had not moved", () => {
    const plain = world();
    const moved = world();
    const p = plain.motion.add("a", plain.drawable("a"), rect(0, 0, 100, 50));
    const m = moved.motion.add("a", moved.drawable("a"), rect(0, 0, 100, 50));
    plain.clock.runUntilIdle();
    moved.clock.runUntilIdle();
    p.moveTo(rect(300, 100, 100, 50));
    m.moveTo(rect(300, 100, 100, 50));
    plain.clock.frame(16);
    moved.clock.frame(16);
    moved.motion.rebase(-20, 50);
    for (let f = 0; f < 20; f++) {
      plain.clock.frame(16);
      moved.clock.frame(16);
      expect(closeRect(at(m.drawn, -20, 50), p.drawn), `the velocity is kept: frame ${f}`).toBe(true);
    }
  });
});
