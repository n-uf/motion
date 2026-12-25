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
 *
 * And a pane you see folded takes no drop (clause 7, base basis): for each hold S and each pane P that is a strip at the
 * lift and in the frame drawn for S, with S not a place of P, at every point of the stage the hold from S is not a place
 * of P, and a second read equals the first; with nothing held, and for every other pane, the hold is the measures' and
 * the map's as before. On the example's first screen at 844 x 390, a 1 px path from home to the strip in the held
 * pane's column changes nothing.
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
import { tilingSubjects } from "../src/testing";
import { shuffle } from "./stack-fixture";
import { liftable } from "../src/tiling/conformance";
import { hitStartCheck, randomTree, seeded, uniform } from "./tiling-fixture";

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
  return { ops: demoOps, area: { x: 0, y: 0, width, height }, gap: 14, handle: 8, min: uniform(180), fold };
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
    yield { tree, options: { ops, area, gap: Math.floor(rnd() * 8), min: uniform(40), fold, railOffset }, offsets };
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
              // `placeAt` is the map with nothing held, whose frame's strips take no drop. On a rail of the basis that F
              // does not paint, the rail plays no part: the place is the one whose zone lies under it (home, or a place
              // on the pane under the point).
              const under = (id: string): boolean => (id === "home" ? !!drag.home && inRect(drag.home, p) : hit.targets.some((t) => !t.home && inRect(t.hit, p) && t.at === paneOfPlace(hit, id)));
              const mapHere = (id: string): boolean => id === map || (onRails(laid, p) && under(id));
              if (next !== null && next.place !== name(s) && !mapHere(next.place)) fail(`clause 5, ${label}: off the strips the hold went to ${next.place}, the map says ${map}`);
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

// ---- A pane you see folded takes no drop (base basis): the hold does not change to a place of a pane that is a strip
// both at the lift and in the frame drawn for the hold, unless the hold is already a place of that pane.

/** The pane a place names; null for home. */
const paneOfPlace = <T, K>(hit: TilingHit<T, K>, id: string): K | null => {
  const h = hit.heldOf(id);
  return h === null || h.kind === "home" ? null : h.at;
};
const r1 = (r: Rect): number[] => [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);

describe("a pane you see folded takes no drop: the first screen at 844 x 390", () => {
  // The page's stage at an 844 x 390 viewport: 820 x 274 at (12, 63), so points are the viewport's.
  const liveDrag = (stacked: boolean) => {
    const options = { ...demoOptions(820, 274), area: { x: 12, y: 63, width: 820, height: 274 } };
    const subject: TilingSubject<Key> = stacked ? { kind: "stack", stack: HERO } : { kind: "pane", pane: "intro" };
    return tilingDrag<StackedSplit<Key>, Key>(stacked ? { split: DEMO_SPLIT, stacks: [HERO] } : { split: DEMO_SPLIT }, subject, options);
  };
  /** Points from `a` through each of `rest` in 1 px steps, every point sampled. */
  const pathOf = (a: Point, ...rest: Point[]): Point[] => {
    const out: Point[] = [a];
    let from = a;
    for (const b of rest) {
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - from.x, b.y - from.y)));
      for (let i = 1; i <= n; i++) out.push({ x: from.x + ((b.x - from.x) * i) / n, y: from.y + ((b.y - from.y) * i) / n });
      from = b;
    }
    return out;
  };
  const PICKUP = { x: 81.1, y: 118.5 };
  for (const [label, stacked] of [
    ["the stack held", true],
    ["a plain pane held", false],
  ] as const) {
    for (const [approach, path] of [
      ["straight to the strip's middle", pathOf(PICKUP, { x: 113, y: 327 })],
      ["to the strip's bottom edge", pathOf(PICKUP, { x: 113, y: 335 })],
      ["over home, then straight down", pathOf(PICKUP, { x: 113, y: 197 }, { x: 113, y: 327 })],
    ] as const) {
      it(`${label}, ${approach}, 1 px steps: home is held at every sample, the strip stays put and is named on arrival`, () => {
        const drag = liveDrag(stacked);
        const hit = drag.hit("base");
        expect(r1(drag.lift.spines.get("discoverability")!), "the strip at the lift").toEqual([12, 317, 202.2, 20]);
        expect(drag.base.layout.has("discoverability"), "the base opens it").toBe(true);
        enter(hit, null);
        const changes: string[] = [];
        let s: TilingHold | null = null;
        for (const p of path) {
          const read = hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
          const drawn = hit.drawn(read);
          const strip = paintedSpines(drawn).get("discoverability");
          const pure = hit.hold(s, p);
          s = pure;
          if (read.held?.kind !== "home" || name(pure) !== "home" || !strip || r1(strip).join() !== "12,317,202.2,20") {
            changes.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}: ${read.held ? JSON.stringify(read.held) : "nothing"}, strip ${strip ? r1(strip).join() : "gone"}`);
          }
        }
        expect(changes, "the first screen: no sample changes the hold or moves the strip").toEqual([]);
        const end = path[path.length - 1]!;
        const last = hit.read({ shown: null }, { x: end.x, y: end.y + 0.25 });
        expect(last.folded?.pane, "the strip is named on arrival").toBe("discoverability");
        expect(hit.read({ shown: null }, { x: 113, y: 335 }).folded?.pane, "the read at the strip's bottom names it").toBe("discoverability");
      });
    }
    it(`${label}: without the rule the gap above the strip took the drop below it; now a release there puts the pane back`, () => {
      const drag = liveDrag(stacked);
      const hit = drag.hit("base");
      const home: TilingHold = { place: "home", from: mid(drag.home!) };
      // With nothing held the base is drawn, discoverability is open there and its place below is offered.
      const below = { x: 113, y: 312 };
      expect(hit.placeAt(below), "the base's map there").toBe("beside:bottom:discoverability");
      expect(name(hit.hold(null, below)), "with nothing held it is taken").toBe("beside:bottom:discoverability");
      expect(name(hit.hold(home, below)), "from home it is refused, and home stays").toBe("home");
      enter(hit, home);
      const read = hit.read({ shown: null }, below);
      expect([read.held?.kind, read.folded], "home held, no strip named off the strip").toEqual(["home", null]);
      expect(hit.release(read).tree, "a release in the gap puts the pane back").toBe(drag.lift.tree);
    });
  }
});

describe("a pane you see folded takes no drop: properties over seeded folding trees", () => {
  it("clause 7: a strip's own pane does not move it, two reads per point; elsewhere the hold is the measures' and the map's", () => {
    const rnd = seeded(707);
    const tally = { states: 0, points: 0, refusedPoints: 0, bites: 0, nothingHeld: 0, keptChecked: 0, ownPlaceStates: 0 };
    // Each part of the clause on its own, so a failure names the part that broke.
    const parts = { noPlace: [] as string[], twoReads: [] as string[], nothingHeld: [] as string[], elsewhere: [] as string[], read: [] as string[] };
    const fail = (part: keyof typeof parts, why: string): void => void (parts[part].length < 6 && parts[part].push(why));
    const edge = 6;
    const travel = 24;
    for (const c of population(93, 160)) {
      for (const subject of subjectsOf(c)) {
        const drag = tilingDrag(c.tree, subject, c.options);
        if (drag.lift.folds.length === 0) continue;
        const hit = drag.hit("base");
        const states: (TilingHold | null)[] = [null];
        if (drag.home) states.push({ place: "home", from: mid(drag.home) });
        const seen = new Set<string>();
        for (const t of hit.targets) {
          const id = hit.placeAt(mid(t.hit));
          if (id === null || id === "home" || seen.has(id)) continue;
          seen.add(id);
          states.push({ place: id, from: mid(t.hit) });
        }
        const a = c.options.area;
        for (const s of states) {
          const F = frameFor(drag, hit, s);
          setOffsets(rnd, F, c.offsets);
          const own = s === null ? null : paneOfPlace(hit, s.place);
          // The panes the rule refuses from s: a strip at the lift and in F, not the pane s already holds a place of.
          const refused = [...drag.lift.spines.keys()].filter((k) => F.spines.has(k) && k !== own);
          if (own !== null && drag.lift.spines.has(own) && F.spines.has(own)) tally.ownPlaceStates++;
          tally.states++;
          const label = `${JSON.stringify(subject)} from ${name(s)}`;
          // The stage on a grid, the base rect of each refused pane (where its places lie on the map), and around F's strips.
          const points: Point[] = [];
          for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) points.push({ x: a.x + (a.width * i) / 14, y: a.y + (a.height * j) / 14 });
          for (const k of refused) {
            const r = drag.base.layout.get(k);
            if (!r) continue;
            for (let n = 0; n < 30; n++) points.push({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height });
          }
          for (const [, r] of paintedSpines(F, c.options.railOffset)) {
            for (let n = 0; n < 8; n++) points.push({ x: r.x - 12 + rnd() * (r.width + 24), y: r.y - 12 + rnd() * (r.height + 24) });
          }
          for (const p of points) {
            tally.points++;
            const step = hit.hold(s, p);
            const again = hit.hold(step, p);
            if (name(again) !== name(step)) fail("twoReads", `two reads, ${label} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${name(step)} then ${name(again)}`);
            const map = hit.placeAt(p);
            const mapPane = map === null ? null : paneOfPlace(hit, map);
            const onRefused = mapPane !== null && refused.includes(mapPane);
            if (onRefused) tally.refusedPoints++;
            if (step !== null && step.place !== name(s)) {
              const q = paneOfPlace(hit, step.place);
              if (q !== null && refused.includes(q)) fail("noPlace", `clause 7, ${label} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: the hold went to ${step.place}, a place of ${String(q)}, a strip at the lift and in the frame`);
            }
            if (s === null) {
              // With nothing held the base is drawn: every pane it draws open takes its drop, as the map says.
              tally.nothingHeld++;
              if (!onRails(F, p) && name(step) !== (map ?? "nothing")) fail("nothingHeld", `nothing held, ${label} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: ${name(step)}, the map ${map}`);
              continue;
            }
            // Kept off F's strips, past both measures, where the map names another place: only the rule keeps it, and only
            // for a refused pane.
            if (name(step) !== s.place || map === null || map === s.place || onRails(F, p)) continue;
            if (Math.abs(p.x - s.from.x) < travel && Math.abs(p.y - s.from.y) < travel) continue;
            // Home's edge measure runs from its rect, also where a rail of the base covers it on the map.
            const h = drag.home;
            if (s.place === "home" && h && inRect({ x: h.x - edge, y: h.y - edge, width: h.width + 2 * edge, height: h.height + 2 * edge }, p)) continue;
            let shows = false;
            for (let dx = -edge; dx <= edge && !shows; dx += 0.5) for (let dy = -edge; dy <= edge && !shows; dy += 0.5) if (hit.placeAt({ x: p.x + dx, y: p.y + dy }) === s.place) shows = true;
            if (shows) continue;
            tally.keptChecked++;
            if (onRefused) tally.bites++;
            else fail("elsewhere", `clause 7 (as 26.12.9 elsewhere), ${label} at ${p.x.toFixed(1)},${p.y.toFixed(1)}: kept past both measures, the map reads ${map} (${String(mapPane)} is not refused)`);
          }
          // The stateful read, two reads per point at a refused pane's places: the hold stays and no strip is named off it.
          for (const k of refused.slice(0, 2)) {
            const r = drag.base.layout.get(k);
            if (!r) continue;
            const p = mid(r);
            if (onRails(F, p) || !enter(hit, s)) continue;
            // As an intent shows it: the target the held place is on.
            const shownAt = () => ({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null });
            const first = hit.read(shownAt(), p);
            const second = hit.read(shownAt(), p);
            const shownS = s === null ? null : s.place === "home" ? "home" : JSON.stringify(hit.heldOf(s.place));
            const got = first.held === null ? null : first.held.kind === "home" ? "home" : JSON.stringify(first.held);
            if (JSON.stringify(first) !== JSON.stringify(second)) fail("twoReads", `two reads, ${label} at ${String(k)}'s middle: ${JSON.stringify(first)} then ${JSON.stringify(second)}`);
            const mapPaneHere = hit.placeAt(p) === null ? null : paneOfPlace(hit, hit.placeAt(p)!);
            if (mapPaneHere === k && got !== shownS) fail("read", `clause 7 (the read), ${label} at ${String(k)}'s middle: held ${got}, the hold was ${shownS}`);
            if (mapPaneHere === k && first.folded !== null) fail("read", `clause 7 (the read), ${label}: a strip named off the strip`);
          }
        }
      }
    }
    expect(parts.noPlace, "clause 7 (no place of the pane): the hold never changes to a place of a strip's own pane").toEqual([]);
    expect(parts.twoReads, "clause 7 (two reads): a second read at the point equals the first").toEqual([]);
    expect(parts.nothingHeld, "clause 7 (as before, nothing held): with nothing held the hold is the map's").toEqual([]);
    expect(parts.elsewhere, "clause 7 (as before, elsewhere): only a strip's own pane is refused, past the measures").toEqual([]);
    expect(parts.read, "clause 7 (the read): the read holds what the hold kept and names no strip off it").toEqual([]);
    expect(tally.states, "hold states").toBeGreaterThan(300);
    expect(tally.refusedPoints, "points on a refused pane's places").toBeGreaterThan(1000);
    expect(tally.bites, "points the rule alone keeps").toBeGreaterThan(200);
    expect(tally.nothingHeld, "points with nothing held").toBeGreaterThan(5000);
    expect(tally.ownPlaceStates, "states that hold a place of a pane the frame draws as a strip").toBeGreaterThan(0);
  });
});

describe('where the hold starts: start: "home" over seeded folding trees, both bases', () => {
  it('a hit made with start: "home" reads from home; with no home, or without it, from nothing held, as before', () => {
    // A hit made with `start: "home"` reads from home: its first read equals the pure read from home at every point.
    // With no home it equals a hit made without the option. A hit made without it reads from nothing held, as before.
    // Every subject the lift draws: a pane, a stack, a torn tab (no home), a pane folded at the lift (no home).
    const cases = [...population(93, 60)].map((c) => ({ ...c, subjects: tilingSubjects(c.tree, c.options).filter((s) => liftable(c.tree, s, c.options)) }));
    const r = hitStartCheck(cases, 707);
    expect(r.fromHome, "start (from home): the first read is the pure read from home").toEqual([]);
    expect(r.later, "start (once): a later read steps from the hold, not from home again").toEqual([]);
    expect(r.homeless, "start (no home): the hit reads as one made without the option").toEqual([]);
    expect(r.fromNothing, "start (left out): the hit reads from nothing held").toEqual([]);
    expect(r.counts.withHome, "first reads with a home").toBeGreaterThan(1000);
    expect(r.counts.homeless, "first reads with no home (torn tabs, panes folded at the lift)").toBeGreaterThan(100);
    expect(r.counts.entered, "first reads compared in whole with a hit brought to home").toBeGreaterThan(1000);
    // The case the start is for: a press inside home that reads otherwise from nothing held (a strip of the base there).
    expect(r.rows.filter((row) => row.inside && row.nothing !== row.home).length, "presses inside home that read otherwise from nothing held").toBeGreaterThan(0);
  });
});

// ---- A strip is a strip only where it is painted: strips are read from the frame on screen, places from the basis's map.

describe("a strip is a strip only where it is painted: properties over seeded folding trees, both bases", () => {
  it("a read names a strip only where the frame drawn for the hold paints one, and there the hold stays; elsewhere the basis's rails play no part", () => {
    // A strip is a strip only where it is painted. Whatever the hold, a read names a strip only at a point where the
    // frame drawn for the hold paints one, and there the hold stays. At every other point the basis's rails play no
    // part: a hold inside its own keep stays, and the read is the basis's map. With nothing held, every point on a
    // painted strip refuses, as before.
    const rnd = seeded(117);
    const parts = { named: [] as string[], stays: [] as string[], keep: [] as string[], map: [] as string[], nothing: [] as string[] };
    const fail = (part: keyof typeof parts, why: string): void => void (parts[part].length < 6 && parts[part].push(why));
    const tally = { points: 0, unseen: 0, unseenInHome: 0, keepPlaces: 0, painted: 0, nothingOnStrip: 0 };
    for (const c of population(93, 120)) {
      for (const subject of subjectsOf(c)) {
        const drag = tilingDrag(c.tree, subject, c.options);
        if (drag.lift.folds.length === 0 && drag.base.folds.length === 0) continue;
        for (const basis of ["lift", "base"] as const) {
          const hit = drag.hit(basis);
          const laid = basis === "lift" ? drag.lift : drag.base;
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
            const label = `${basis}, ${JSON.stringify(subject)} from ${name(s)}`;
            // Points on the rails of the basis and of F, and where a rail of the basis meets home.
            const points: Point[] = [];
            for (const r of [...railsOf(laid), ...railsOf(F)]) {
              points.push(mid(r), { x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height });
              for (let k = 0; k < 4; k++) points.push({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height });
              const h = drag.home;
              if (h) {
                const x0 = Math.max(r.x, h.x), x1 = Math.min(r.x + r.width, h.x + h.width), y0 = Math.max(r.y, h.y), y1 = Math.min(r.y + r.height, h.y + h.height);
                if (x0 <= x1 && y0 <= y1) points.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, { x: x0 + rnd() * (x1 - x0), y: y0 + rnd() * (y1 - y0) });
              }
            }
            for (const p of points) {
              if (!enter(hit, s)) continue;
              tally.points++;
              const read = hit.read({ shown: hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null }, p);
              const next = hit.hold(s, p);
              const where = `${label} at ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
              if (onRails(F, p)) {
                tally.painted++;
                if (read.folded === null) fail("named", `${where}: on a strip of the frame drawn for the hold, the read names none`);
                // There the hold stays (on the lift basis the lift is drawn whatever is held, and nothing is held).
                const want = basis === "lift" ? null : s;
                if (name(next) !== name(want)) fail("stays", `${where}: on a painted strip the hold went to ${name(next)}`);
                if (s === null) {
                  tally.nothingOnStrip++;
                  if (next !== null || hit.placeAt(p) !== null) fail("nothing", `${where}: with nothing held a painted strip offers ${name(next)} / ${hit.placeAt(p)}`);
                }
                continue;
              }
              if (read.folded !== null) fail("named", `${where}: off the strips of the frame drawn for the hold, the read names ${JSON.stringify(read.folded)}`);
              if (!onRails(laid, p)) continue;
              // A rail of the basis the frame does not paint: it plays no part.
              tally.unseen++;
              if (s !== null && s.place === "home" && drag.home && inRect(drag.home, p)) {
                tally.unseenInHome++;
                if (name(next) !== "home") fail("keep", `${where}: inside home, home went to ${name(next)}`);
              }
              const under = (id: string): boolean => (id === "home" ? !!drag.home && inRect(drag.home, p) : hit.targets.some((t) => !t.home && inRect(t.hit, p) && t.at === paneOfPlace(hit, id)));
              if (next !== null && next.place !== name(s) && !under(next.place)) fail("map", `${where}: the hold went to ${next.place}, whose zone is not under the point`);
              if (next === null && drag.home && inRect(drag.home, p)) fail("map", `${where}: inside home the hold let go`);
              const got = read.held === null ? "nothing" : read.held.kind === "home" ? "home" : JSON.stringify(read.held);
              const want = next === null ? "nothing" : next.place === "home" ? "home" : JSON.stringify(hit.heldOf(next.place));
              if (got !== want && read.held !== null) fail("map", `${where}: the read holds ${got}, the hold is ${want}`);
            }
          }
          // A held place inside its own keep stays at a rail of the basis its frame does not paint. The place is taken
          // 0.25 px inside the middle of a pane's side; its zone's depth from that side is found on the map, and the hold
          // is read straight out from the side within the edge measure (`edge`, at most `cap` of that depth), where the
          // point lies on a rail of the basis.
          if (basis !== "base") continue;
          const edgeMeasure = hit.intent.tuning.band;
          for (const r of laid.layout.values()) {
            const sides: [Point, Point][] = [
              [{ x: r.x + r.width / 2, y: r.y }, { x: 0, y: -1 }],
              [{ x: r.x + r.width / 2, y: r.y + r.height }, { x: 0, y: 1 }],
              [{ x: r.x, y: r.y + r.height / 2 }, { x: -1, y: 0 }],
              [{ x: r.x + r.width, y: r.y + r.height / 2 }, { x: 1, y: 0 }],
            ];
            for (const [at, out] of sides) {
              const along = (d: number): Point => ({ x: at.x + out.x * d, y: at.y + out.y * d });
              const inner = along(-0.25);
              const id = hit.placeAt(inner);
              if (id === null || id === "home") continue;
              // The zone's depth from the side, on the map (no deeper than it reaches without a break).
              let depth = 0.25;
              while (depth + 0.5 < Math.max(r.width, r.height) && hit.placeAt(along(-(depth + 0.5))) === id) depth += 0.5;
              const keep = Math.min(edgeMeasure, hit.cap * depth) - 0.3;
              const s: TilingHold = { place: id, from: inner };
              const F = frameFor(drag, hit, s);
              for (const d of [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6]) {
                if (d > keep) break;
                const p = along(d);
                if (!onRails(laid, p) || onRails(F, p)) continue;
                tally.keepPlaces++;
                const next = hit.hold(s, p);
                if (name(next) !== id) fail("keep", `base, ${JSON.stringify(subject)} from ${id} at ${p.x.toFixed(2)},${p.y.toFixed(2)}: inside its keep, the hold went to ${name(next)}`);
              }
            }
          }
        }
      }
    }
    expect(parts.named, "strips (named): a read names a strip only where the frame drawn for the hold paints one").toEqual([]);
    expect(parts.stays, "strips (stays): on a painted strip the hold stays").toEqual([]);
    expect(parts.keep, "strips (keep): off the painted strips a hold inside its own keep stays").toEqual([]);
    expect(parts.map, "strips (map): off the painted strips the read is the basis's map").toEqual([]);
    expect(parts.nothing, "strips (nothing held): every point on a painted strip refuses").toEqual([]);
    expect(tally.painted, "points on a painted strip").toBeGreaterThan(5000);
    expect(tally.nothingOnStrip, "points on a painted strip with nothing held").toBeGreaterThan(1000);
    expect(tally.unseen, "points on a rail of the basis the frame does not paint").toBeGreaterThan(1000);
    expect(tally.unseenInHome, "of them inside home, from home").toBeGreaterThan(0);
    expect(tally.keepPlaces, "held places read inside their keep at a rail of the basis the frame does not paint").toBeGreaterThan(100);
  });
});
