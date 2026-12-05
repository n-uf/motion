/**
 * ./tiling, a painted strip in the frame on screen. On the base basis the frame follows the hold (the base with nothing
 * held, the lift at home, `after(held)` for a place) while the open panes are tested against the base; a strip is read
 * from the frame on screen, and moves nothing:
 * 1. the read at (S, p) names the pane `paintedSpines(F, offsets)` paints at p, F the frame drawn for S, null in a gap;
 * 2. the hold after the read draws F again, a second step at p equals the first, and a second read, stepped again at a
 *    point 0.5 px along the same strip (a read at the same point answers the step already taken), holds the same and
 *    draws F;
 * 3. a release at p gives what F shows: the lift tree from nothing or home, `after(X)` from a place X; on the lift
 *    basis, nothing;
 * 4. no hold changes to a place at p;
 * 5. off every strip painted in F the hold is the basis's map: with nothing held, a point of an open pane of the basis
 *    (off its rails and home) takes a place there or names the refused one.
 * By example on a four-column layout whose first column holds a tab stack over a folded pane (the pane held from that
 * column frees it, so the base opens the pane its strip stood for), and as properties over seeded folding trees, with
 * the two-step check: every sequence that starts on home or a place keeps its hold over a painted strip.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../index";
import {
  paintedSpines,
  panesOf,
  splitTreeOps,
  tilingDrag,
  type RailOffset,
  type Split,
  type SplitFold,
  type StackedSplit,
  type TilingDrag,
  type TilingDragOptions,
  type TilingHit,
  type TilingHold,
  type TilingLaidOut,
  type TilingStack,
  type TilingSubject,
} from "../src/tiling";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded } from "./tiling-fixture";

const inRect = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
const mid = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const name = (s: TilingHold | null): string => s?.place ?? "nothing";
const railsOf = <T, K>(f: TilingLaidOut<T, K>): Rect[] => f.folds.flatMap((g, i) => (g.railOf === i ? [g.rail] : []));
const onRails = <T, K>(f: TilingLaidOut<T, K>, p: Point): boolean => railsOf(f).some((r) => inRect(r, p));

/** The frame drawn for `s` on `basis`. */
function frameFor<T, K>(drag: TilingDrag<T, K>, hit: TilingHit<T, K>, s: TilingHold | null): TilingLaidOut<T, K> {
  if (hit.basis === "lift" || s?.place === "home") return drag.lift;
  return s === null ? drag.base : drag.after(hit.heldOf(s.place)!);
}

/** The stateful hit brought to `s` (nothing held, then the point `s` was taken at); false when it does not hold `s`. */
function enter<T, K>(hit: TilingHit<T, K>, s: TilingHold | null): boolean {
  hit.read({ shown: null }, { x: -1e5, y: -1e5 });
  if (s === null) return true;
  const r = hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, s.from) !== null) ?? null }, s.from);
  return s.place === "home" ? r.held?.kind === "home" : r.held !== null && JSON.stringify(r.held) === JSON.stringify(hit.heldOf(s.place));
}

// ---- The example: four columns, the first a tab stack (intro, proof, scenarios) over a pane folded under it.

type Key = string;
const demoOps = splitTreeOps<Key>();
/** The layout: the first column 0.26 (the stack over discoverability, 0.675), then features, install, usecases. */
const DEMO_SPLIT: Split<Key> = {
  axis: "x",
  ratio: 0.26,
  id: "root",
  a: { axis: "y", ratio: 0.675, id: "first-column", a: { pane: "intro" }, b: { pane: "discoverability" } },
  b: {
    axis: "x",
    ratio: 0.365,
    id: "rest",
    a: { pane: "features" },
    b: { axis: "x", ratio: 0.585, id: "last-two", a: { pane: "install" }, b: { pane: "usecases" } },
  },
};
const HERO: TilingStack<Key> = { id: "hero", members: ["intro", "proof", "scenarios"], active: "intro" };
const ORDER: readonly Key[] = ["intro", "proof", "scenarios", "features", "install", "usecases", "discoverability"];
/** A wide layout's options: a 14 px gap, an 8 px handle, a 180 px floor, a 20 px spine. */
const demoOptions = (width: number, height: number): TilingDragOptions<StackedSplit<Key>, Key> => {
  const fold: SplitFold<Key> = { floor: () => 180, spine: 20, order: ORDER };
  return { ops: demoOps, area: { x: 0, y: 0, width, height }, gap: 14, handle: 8, min: 180, fold };
};
const demoDrag = (subject: TilingSubject<Key>, stacked: boolean, width = 820, height = 274) =>
  tilingDrag<StackedSplit<Key>, Key>(stacked ? { split: DEMO_SPLIT, stacks: [HERO] } : { split: DEMO_SPLIT }, subject, demoOptions(width, height));

describe("the example: a strip in the held pane's own column, at 820 x 274", () => {
  for (const [label, stacked, subject] of [
    ["the stack held", true, { kind: "stack", stack: HERO }],
    ["a plain pane held", false, { kind: "pane", pane: "intro" }],
  ] as const) {
    it(`${label}: over the strip painted at home, home stays held, the strip is read and a release puts the pane back`, () => {
      const drag = demoDrag(subject, stacked);
      const strip = drag.lift.spines.get("discoverability");
      expect(strip, "the example: discoverability on a strip under the held pane at the lift").toBeDefined();
      expect(drag.base.layout.has("discoverability"), "the example: the base opens it").toBe(true);
      expect(railsOf(drag.base), "the example: no rail in the base").toEqual([]);
      const hit = drag.hit("base");
      const home: TilingHold = { place: "home", from: mid(drag.home!) };
      const r = strip!;
      for (const p of [mid(r), { x: r.x + r.width / 2, y: r.y + 2 }, { x: r.x + r.width / 2, y: r.y + r.height - 2 }, { x: r.x + 1, y: r.y + 1 }]) {
        // With nothing held the base is drawn and the map is the base's: the pane opened there takes a drop.
        expect(hit.placeAt(p) ?? "nothing", "the pair: with nothing held the base's map offers a place there").toMatch(/discoverability$/);
        // From home the lift is drawn: the strip holds home, and keeps it at the next step too.
        let s: TilingHold | null = home;
        for (let n = 0; n < 3; n++) s = hit.hold(s, p);
        expect(name(s), "the two-step check: home stays home over the strip").toBe("home");
        expect(enter(hit, home), "the example: home taken").toBe(true);
        const read = hit.read({ shown: null }, p);
        expect([read.held?.kind, read.refused, read.folded?.pane], "the read over the strip: home held, the strip named").toEqual(["home", null, "discoverability"]);
        expect(hit.drawn(read), "the frame stays the lift").toBe(drag.lift);
        expect(hit.release(read).tree, "a release over the strip puts the pane back").toBe(drag.lift.tree);
      }
    });
  }

  it("held from another column: the same strip, the base keeps it folded, and it reads the same", () => {
    const drag = demoDrag({ kind: "pane", pane: "features" }, true);
    const hit = drag.hit("base");
    const r = drag.lift.spines.get("discoverability")!;
    expect(drag.base.spines.has("discoverability")).toBe(true);
    expect(name(hit.hold({ place: "home", from: mid(drag.home!) }, mid(r))), "from home over a strip the base keeps").toBe("home");
    expect(hit.placeAt(mid(r)), "with nothing held, the base's strip: no place").toBeNull();
    expect(hit.foldedAt(mid(r))?.pane, "with nothing held, the base's strip is read").toBe("discoverability");
  });

  it("from a place held over the strip it paints: the place stays, and a release commits it as previewed", () => {
    const drag = demoDrag({ kind: "stack", stack: HERO }, true);
    const hit = drag.hit("base");
    let checked = 0;
    for (const t of hit.targets) {
      const id = hit.placeAt(mid(t.hit));
      if (id === null || id === "home") continue;
      const s: TilingHold = { place: id, from: mid(t.hit) };
      const frame = drag.after(hit.heldOf(id)!);
      for (const [pane, r] of paintedSpines(frame)) {
        expect([pane, name(hit.hold(s, mid(r)))], "a place stays over its own preview's strip").toEqual([pane, id]);
        if (!enter(hit, s)) continue;
        const read = hit.read({ shown: null }, mid(r));
        expect(hit.release(read), "a release commits the place as previewed").toBe(frame);
        expect(read.folded?.pane, "the strip is read from the preview").toBe(pane);
        checked++;
      }
    }
    expect(checked, "places whose preview paints a strip").toBeGreaterThan(0);
  });

  it("at 390 x 844 every strip painted at home holds home", () => {
    const drag = demoDrag({ kind: "stack", stack: HERO }, true, 390, 844);
    const hit = drag.hit("base");
    expect(drag.lift.spines.size).toBeGreaterThan(0);
    for (const [pane, r] of paintedSpines(drag.lift)) {
      expect([pane, name(hit.hold({ place: "home", from: mid(drag.home!) }, mid(r)))]).toEqual([pane, "home"]);
    }
  });
});

// ---- The property, over seeded folding trees.

type Tree = StackedSplit<number>;
const ops = splitTreeOps<number>();

interface Case {
  readonly tree: Tree;
  readonly options: TilingDragOptions<Tree, number>;
  readonly offsets: Map<number, number>;
}

/** Seeded folding cases: 3–10 panes, every split with an axis, small areas, a third of them with a stack on a pane. */
function* population(seed: number, count: number): Generator<Case> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const split = randomTree(rnd, 3 + Math.floor(rnd() * 8), { axis: 1, id: 0.4, gap: 0.2 });
    const panes = panesOf(split);
    const area: Rect = { x: rnd() * 20, y: rnd() * 20, width: 160 + rnd() * 600, height: 120 + rnd() * 400 };
    const sizes = new Map(panes.map((key) => [key, { x: 50 + Math.floor(rnd() * 150), y: 50 + Math.floor(rnd() * 150) }]));
    const pick = rnd();
    const fold: SplitFold<number> = {
      floor: (node, axis) => ("pane" in node ? (sizes.get(node.pane)?.[axis] ?? 60) : 60),
      spine: 10 + Math.floor(rnd() * 10),
      order: shuffle(rnd, panes),
      ...(pick < 0.4 ? { segmentFloor: 20 + Math.floor(rnd() * 80) } : {}),
    };
    const offsets = new Map<number, number>();
    const railOffset: RailOffset<number> = (_rail, index) => offsets.get(index) ?? 0;
    const stacked = rnd() < 0.33 ? panes[Math.floor(rnd() * panes.length)]! : null;
    const tree: Tree = stacked === null ? { split } : { split, stacks: [{ id: "s", members: [stacked, 100, 101], active: stacked }] };
    yield { tree, options: { ops, area, gap: Math.floor(rnd() * 8), min: 40, fold, railOffset }, offsets };
  }
}

/** Offsets in range for every rail of `f` (by its index in `f.folds`), from `rnd`. */
function setOffsets(rnd: () => number, f: TilingLaidOut<Tree, number>, offsets: Map<number, number>): void {
  offsets.clear();
  f.folds.forEach((g, i) => {
    if (g.railOf !== i) return;
    const room = g.railContentLength - (g.axis === "x" ? g.rail.height : g.rail.width);
    offsets.set(i, room > 0 ? rnd() * room : 0);
  });
}

/** The subjects of a case: the stack (when there is one) and up to two panes drawn open at the lift. */
function subjectsOf(c: Case): TilingSubject<number>[] {
  const lift = tilingDrag(c.tree, { kind: "pane", pane: panesOf(c.tree.split)[0]! }, c.options).lift;
  const open = panesOf(c.tree.split).filter((k) => lift.layout.has(k));
  const out: TilingSubject<number>[] = open.slice(0, 2).map((pane) => ({ kind: "pane", pane }));
  const stack = c.tree.stacks?.[0];
  if (stack && lift.layout.has(stack.active)) out.push({ kind: "stack", stack });
  return out;
}

describe("a painted strip is read as painted and moves nothing: properties over seeded folding trees", () => {
  it("per basis, hold, drawn frame and random offsets: the five clauses, and the two-step check", () => {
    const rnd = seeded(77);
    const tally = { strips: 0, offStrip: 0, mapPoints: 0, sequences: 0, kept: 0, fromHomeOrPlace: 0, secondReads: 0 };
    const failures: string[] = [];
    const fail = (why: string): void => void (failures.length < 12 && failures.push(why));
    // Clause 2 on its own, so a failure there is named whatever else fails first.
    const clause2 = { frame: { count: 0, first: "" }, secondRead: { count: 0, first: "" } };
    const fail2 = (which: keyof typeof clause2, why: string): void => {
      if (clause2[which].count++ === 0) clause2[which].first = why;
      fail(why);
    };
    for (const c of population(91, 140)) {
      for (const subject of subjectsOf(c)) {
        const drag = tilingDrag(c.tree, subject, c.options);
        if (drag.lift.folds.length === 0 && drag.base.folds.length === 0) continue;
        for (const basis of ["lift", "base"] as const) {
          const hit = drag.hit(basis);
          const states: (TilingHold | null)[] = [null];
          if (drag.home) states.push({ place: "home", from: mid(drag.home) });
          const seen = new Set<string>();
          for (const t of hit.targets) {
            const id = hit.placeAt(mid(t.hit));
            if (id === null || id === "home" || seen.has(id)) continue;
            seen.add(id);
            states.push({ place: id, from: mid(t.hit) });
          }
          for (const s of states) {
            const F = frameFor(drag, hit, s);
            setOffsets(rnd, F, c.offsets);
            const painted = paintedSpines(F, c.options.railOffset);
            const keeps = basis === "lift" ? null : s;
            const label = `${basis}, ${JSON.stringify(subject)} from ${name(s)}`;
            // Clauses 1–4 on every rail of F.
            F.folds.forEach((g, i) => {
              if (g.railOf !== i) return;
              const points = [mid(g.rail), { x: g.rail.x, y: g.rail.y }, { x: g.rail.x + g.rail.width, y: g.rail.y + g.rail.height }];
              for (let k = 0; k < 6; k++) points.push({ x: g.rail.x + rnd() * g.rail.width, y: g.rail.y + rnd() * g.rail.height });
              for (const p of points) {
                tally.strips++;
                // Where two rails' boxes meet, the point is the first one's (the rails in `folds` order).
                const rail = F.folds.findIndex((h, j) => h.railOf === j && inRect(h.rail, p));
                const want = [...painted].find(([pane, r]) => F.folds.some((h) => h.railOf === rail && h.panes.includes(pane)) && inRect(r, p))?.[0] ?? null;
                // Two-step check: read, take the hold, draw its frame, read again; three steps.
                const seq: (TilingHold | null)[] = [s];
                for (let n = 0; n < 3; n++) seq.push(hit.hold(seq[n]!, p));
                tally.sequences++;
                if (s !== null) tally.fromHomeOrPlace++;
                if (seq.slice(1).every((q) => name(q) === name(keeps))) tally.kept++;
                else fail(`clauses 2 and 4, ${label}, rail ${i} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${seq.map(name).join(" -> ")}`);
                if (s === null && hit.placeAt(p) !== null) fail(`clause 4, ${label}: with nothing held the strip offers ${hit.placeAt(p)}`);
                if (!enter(hit, s)) continue;
                const read = hit.read({ shown: null }, p);
                if (read.folded?.rail !== rail || read.folded.pane !== want) fail(`clause 1, ${label}, rail ${rail}: reads ${JSON.stringify(read.folded)}, painted ${String(want)}`);
                if (hit.drawn(read) !== F) fail2("frame", `clause 2 (the frame), ${label}, rail ${i}: the read draws another frame`);
                // A second read that steps again: 0.5 px along the same strip (its long side), kept on that rail.
                const box = F.folds[rail]!.rail;
                const along = box.width >= box.height ? { x: 0.5, y: 0 } : { x: 0, y: 0.5 };
                const fwd = { x: p.x + along.x, y: p.y + along.y };
                const q = inRect(box, fwd) ? fwd : { x: p.x - along.x, y: p.y - along.y };
                if (F.folds.findIndex((h, j) => h.railOf === j && inRect(h.rail, q)) === rail) {
                  tally.secondReads++;
                  const again = hit.read({ shown: null }, q);
                  const same = (r: typeof read) => JSON.stringify([r.held, r.refused, r.mark, r.folded?.rail]);
                  if (hit.drawn(again) !== F || same(again) !== same(read)) fail2("secondRead", `clause 2 (a second read), ${label}, rail ${i}: ${same(read)} then ${same(again)}`);
                  // Back at p for the release: one more real step, on the same strip.
                  hit.read({ shown: null }, p);
                }
                const rel = hit.release(read);
                const wantRelease = keeps === null || keeps.place === "home" ? rel.tree === drag.lift.tree : rel === drag.after(hit.heldOf(keeps.place)!);
                if (!wantRelease || read.refused !== null) fail(`clause 3, ${label}, rail ${i}: a release commits ${JSON.stringify(rel.held)}, refused ${JSON.stringify(read.refused)}`);
              }
            });
            // Clause 5: off F's strips, the map. With nothing held, a point of an open pane of the basis, off its rails
            // and home, takes a place or names the refused one; from any hold the new hold is the old one or the map's.
            const laid = basis === "lift" ? drag.lift : drag.base;
            for (let k = 0; k < 12; k++) {
              const a = c.options.area;
              const p = { x: a.x + rnd() * a.width, y: a.y + rnd() * a.height };
              if (onRails(F, p)) continue;
              tally.offStrip++;
              const next = hit.hold(s, p);
              const map = hit.placeAt(p);
              if (next !== null && next.place !== name(s) && next.place !== map) fail(`clause 5, ${label}: off the strips the hold went to ${next.place}, the map says ${map}`);
              if (s !== null || onRails(laid, p) || (drag.home && inRect(drag.home, p))) continue;
              if (![...laid.layout.values()].some((r) => inRect(r, p))) continue;
              tally.mapPoints++;
              enter(hit, null);
              const read = hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
              if (map === null && read.refused === null) fail(`clause 5, ${label}: an open pane of the basis at ${p.x.toFixed(1)},${p.y.toFixed(1)} answers nothing`);
            }
          }
        }
      }
    }
    expect(clause2.frame, "clause 2 (the frame): the read over a strip draws the frame the hold was over").toEqual({ count: 0, first: "" });
    expect(clause2.secondRead, "clause 2 (a second read): a read stepped 0.5 px along the strip holds the same").toEqual({ count: 0, first: "" });
    expect(failures, "a painted strip is read as painted and moves nothing").toEqual([]);
    expect(tally.strips, "strip points checked").toBeGreaterThan(2000);
    expect(tally.secondReads, "clause 2: second reads stepped along the strip").toBeGreaterThan(1000);
    expect(tally.fromHomeOrPlace, "two-step sequences from home or a place").toBeGreaterThan(1000);
    expect(tally.kept, "two-step check: every sequence keeps its hold").toBe(tally.sequences);
    expect(tally.mapPoints, "clause 5: open-pane points with nothing held").toBeGreaterThan(500);
  });
});
