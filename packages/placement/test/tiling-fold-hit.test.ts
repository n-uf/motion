/**
 * ./tiling, the hit over a folding split tree and the strip option, as properties over seeded trees and by example:
 * both conformance runs take a fold (a spine offers no place, a pane the base folds is refused, one layout per place);
 * a rail's painted segments (`paintedSpines`) are its content positions moved by the host's offset and cut to its box,
 * and the hit reads the same (`read.folded`, `foldedAt`), the offset read at every read; with a segment floor every
 * segment reaches the floor used (the floor, at most the rail's box), and where the shares already reach it the layout
 * is the one without it; a floor and an offset move no open pane, no fold and no order. Also: the hit of a 30-pane
 * folding tree is built in budget, and a fold needs no change to how a run's axis is read (every split has an axis).
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../index";
import {
  layoutSplitTree,
  paintedSpines,
  panesOf,
  splitTreeOps,
  tilingDrag,
  type RailOffset,
  type Split,
  type SplitFold,
  type SplitFoldGeometry,
  type SplitLayout,
  type SplitOptions,
  type StackedSplit,
  type TilingStack,
  type TilingDragOptions,
  type TilingFolded,
} from "../src/tiling";
import { TILING_HIT_PROPERTIES, TILING_PROPERTIES, tilingConformance, tilingHitConformance } from "../src/testing";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded, uniform } from "./tiling-fixture";

type Node = Split<number>;
type Tree = StackedSplit<number>;

const ops = splitTreeOps<number>();
const MIN = 40;
const EPS = 1e-6;

interface Case {
  readonly tree: Node;
  readonly options: TilingDragOptions<Tree, number>;
  /** The host's offsets by rail index, changed by a test between reads; a missing rail reads 0. */
  readonly offsets: Map<number, unknown>;
  readonly railOffset: RailOffset<number>;
}

/**
 * Seeded cases: a tree of 3–14 panes with an axis on every split in a small area (so rails are short and split by many
 * folds), a folding host with a segment floor or none, and offsets: in range, negative, past the content, not numbers.
 */
function* population(seed: number, count: number, floors = true): Generator<Case> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const tree = randomTree(rnd, 3 + Math.floor(rnd() * 12), { axis: 1, id: 0.4, gap: 0.2 });
    const area: Rect = { x: rnd() * 20, y: rnd() * 20, width: 140 + rnd() * 600, height: 100 + rnd() * 400 };
    const panes = panesOf(tree);
    const sizes = new Map(panes.map((key) => [key, { x: 40 + Math.floor(rnd() * 160), y: 40 + Math.floor(rnd() * 160) }]));
    const empty = new Set(panes.filter(() => rnd() < 0.1));
    const split: SplitOptions<number> = { gap: Math.floor(rnd() * 8), handle: rnd() < 0.3 ? 4 : 0 };
    const pick = rnd();
    // Some floors longer than a rail's box (the floor used is then the box).
    const segmentFloor = !floors || pick < 0.2 ? undefined : pick < 0.3 ? 0 : pick < 0.85 ? 6 + Math.floor(rnd() * 90) : 150 + Math.floor(rnd() * 400);
    const fold: SplitFold<number> = {
      // A stack's hidden member, shown after a tear, takes 60 px.
      floor: (node, axis) => ("pane" in node ? (sizes.get(node.pane)?.[axis] ?? 60) : 60),
      spine: 10 + Math.floor(rnd() * 10),
      order: shuffle(rnd, panes),
      weight: (key) => (empty.has(key) ? 0 : 1),
      ...(segmentFloor === undefined ? {} : { segmentFloor }),
    };
    const offsets = new Map<number, unknown>();
    const railOffset: RailOffset<number> = (_rail, index) => offsets.get(index) as number;
    yield { tree, options: { ...split, ops, area, min: uniform(MIN), fold }, offsets, railOffset };
  }
}

const along = (f: SplitFoldGeometry<number>): "height" | "width" => (f.axis === "x" ? "height" : "width");
const heads = (l: Pick<SplitLayout<number>, "folds">): number[] => l.folds.flatMap((f, i) => (f.railOf === i ? [i] : []));
/** The lengths on a rail, the folds `members`: each segment, and the share of a fold that shows nothing. */
const segmentsOf = (l: SplitLayout<number>, members: readonly number[]): number[] =>
  members.flatMap((n) => {
    const f = l.folds[n]!;
    const shown = f.panes.filter((k) => l.spines.has(k));
    return shown.length ? shown.map((k) => l.spines.get(k)![along(f)]) : [f.spine[along(f)]];
  });

/** Offsets for every rail of `l`: in range, negative, past the content, not finite (read as 0), or not a number. */
function setOffsets(rnd: () => number, l: Pick<SplitLayout<number>, "folds">, offsets: Map<number, unknown>): void {
  offsets.clear();
  for (const i of heads(l)) {
    const f = l.folds[i]!;
    const room = f.railContentLength - f.rail[along(f)];
    const pick = rnd();
    const wild = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, "12", undefined];
    offsets.set(i, pick < 0.45 ? rnd() * room : pick < 0.6 ? -rnd() * 80 : pick < 0.75 ? room + rnd() * 80 : wild[Math.floor(rnd() * wild.length)]);
  }
}

/** The host's own drawing: each content segment moved back by its rail's offset (a number, else 0), cut to the rail box. */
function drawnBy(l: Pick<SplitLayout<number>, "folds" | "spines">, offsets: Map<number, unknown>): Map<number, Rect> {
  const out = new Map<number, Rect>();
  for (const f of l.folds) {
    const head = l.folds[f.railOf]!;
    const raw = offsets.get(f.railOf);
    const offset = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    const box = head.rail;
    for (const pane of f.panes) {
      const s = l.spines.get(pane);
      if (!s) continue;
      if (head.axis === "x") {
        const top = Math.max(box.y, s.y - offset);
        const bottom = Math.min(box.y + box.height, s.y + s.height - offset);
        if (bottom > top) out.set(pane, { x: s.x, y: top, width: s.width, height: bottom - top });
      } else {
        const left = Math.max(box.x, s.x - offset);
        const right = Math.min(box.x + box.width, s.x + s.width - offset);
        if (right > left) out.set(pane, { x: left, y: s.y, width: right - left, height: s.height });
      }
    }
  }
  return out;
}

/** Rects to 1e-6 px: the host's arithmetic and the painted function's may differ in the last bit. */
const rounded = (m: Map<number, Rect>): [number, number[]][] => [...m].map(([k, r]) => [k, [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 1e6) / 1e6)]);

const inRect =(r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** What a point over a rail answers, from the host's drawing: the rail and the pane drawn there, or null. */
function expectedAt(l: Pick<SplitLayout<number>, "folds">, drawn: Map<number, Rect>, p: Point): TilingFolded<number> | null {
  const rail = l.folds.findIndex((f, i) => f.railOf === i && inRect(f.rail, p));
  if (rail < 0) return null;
  const pane = [...drawn].find(([key, r]) => l.folds.some((f) => f.railOf === rail && f.panes.includes(key)) && inRect(r, p));
  return { rail, pane: pane ? pane[0] : null };
}

/** Points on each rail: its corners, the middle of its edges, every drawn segment's middle and ends, and some at random. */
function railPoints(rnd: () => number, l: Pick<SplitLayout<number>, "folds">, drawn: Map<number, Rect>): Point[] {
  const out: Point[] = [];
  for (const i of heads(l)) {
    const r = l.folds[i]!.rail;
    out.push({ x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height }, { x: r.x + r.width / 2, y: r.y }, { x: r.x, y: r.y + r.height / 2 });
    for (let n = 0; n < 12; n++) out.push({ x: r.x + rnd() * r.width, y: r.y + rnd() * r.height });
  }
  for (const r of drawn.values()) out.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, { x: r.x + 0.25, y: r.y + 0.25 }, { x: r.x + r.width - 0.25, y: r.y + r.height - 0.25 });
  return out;
}

/** Each case's subjects the drag can lift: drawn open or on a spine at the lift. */
const subjectsOf = (c: Case, lift: SplitLayout<number>): number[] => panesOf(c.tree).filter((k) => lift.panes.has(k) || lift.spines.has(k));

describe("the strip option and the hit over a fold: properties over seeded trees", () => {
  it("the conformance runs hold over folding trees, floors and offsets", () => {
    const rnd = seeded(5);
    const drag = Object.fromEntries(TILING_PROPERTIES.map((p) => [p, 0])) as Record<string, number>;
    const hit = Object.fromEntries(TILING_HIT_PROPERTIES.map((p) => [p, 0])) as Record<string, number>;
    // The fold's own properties first, so a red control is named by the one it breaks.
    const first = ["spine-no-place", "named-case-refused", "folded-refused", "one-layout", "home-is-the-gap"];
    const holds = (counts: Record<string, { failed: number }>, failures: readonly string[]): void => {
      for (const p of [...first, ...Object.keys(counts)]) if (counts[p]) expect(counts[p].failed, `${p} holds over a fold: ${failures.find((f) => f.startsWith(p)) ?? ""}`).toBe(0);
    };
    let stacked = 0;
    for (const c of population(31, 40)) {
      // Up to 8 panes: the hit run walks every subject and place of each tree.
      if (panesOf(c.tree).length > 8) continue;
      setOffsets(rnd, layoutSplitTree(c.tree, c.options.area, c.options), c.offsets);
      const options = { ...c.options, railOffset: c.railOffset };
      // The tree, and the tree with a stack on some panes (hidden members from 100).
      let next = 100;
      const stacks: TilingStack<number>[] = panesOf(c.tree)
        .filter(() => rnd() < 0.3)
        .map((p) => ({ id: `s${p}`, members: rnd() < 0.5 ? [p, next++] : [next++, p], active: p }));
      const trees: Tree[] = stacks.length ? [{ split: c.tree }, { split: c.tree, stacks }] : [{ split: c.tree }];
      stacked += trees.length - 1;
      const run = tilingConformance(trees, options);
      holds(run.counts, run.failures);
      expect(run.failures, "the conformance runs hold over a fold: tilingConformance").toEqual([]);
      const hits = tilingHitConformance(trees, options);
      holds(hits.counts, hits.failures);
      expect(hits.failures, "the conformance runs hold over a fold: tilingHitConformance").toEqual([]);
      for (const [p, n] of Object.entries(run.counts)) drag[p]! += n.checked;
      for (const [p, n] of Object.entries(hits.counts)) hit[p]! += n.checked;
    }
    expect(stacked, "trees with stacks").toBeGreaterThan(10);
    expect(drag["folded-refused"], "folded-refused is checked").toBeGreaterThan(0);
    expect(drag["one-layout"], "one-layout is checked").toBeGreaterThan(0);
    expect(drag["swap-exchanges"], "swap-exchanges is skipped under a fold").toBe(0);
    expect(hit["spine-no-place"], "spine-no-place is checked").toBeGreaterThan(0);
    expect(hit["named-case-refused"], "named-case-refused is checked").toBeGreaterThan(0);
  });

  it("strip (1): the hit answers the painted segment at a point, and the host draws it there, the offset read at every read", () => {
    const rnd = seeded(9);
    let read = 0;
    for (const c of population(41, 60)) {
      const lift = layoutSplitTree(c.tree, c.options.area, c.options);
      if (lift.folds.length === 0) continue;
      for (const subject of subjectsOf(c, lift).slice(0, 2)) {
        setOffsets(rnd, lift, c.offsets);
        const hit = tilingDrag<Tree, number>({ split: c.tree }, { kind: "pane", pane: subject }, { ...c.options, railOffset: c.railOffset }).hit("lift");
        // Twice: the offsets change between the two reads of the one hit.
        for (let pass = 0; pass < 2; pass++) {
          if (pass === 1) setOffsets(rnd, lift, c.offsets);
          const drawn = drawnBy(lift, c.offsets);
          const painted = paintedSpines(lift, c.railOffset);
          expect(rounded(painted), "strip (1): the host's drawn rects are the painted function's").toEqual(rounded(drawn));
          for (const p of railPoints(rnd, lift, drawn)) {
            const want = expectedAt(lift, drawn, p);
            expect(hit.foldedAt(p), "strip (1): the hit's segment is the painted one").toEqual(want);
            expect(hit.read({ shown: null }, p).folded, "strip (1): the hit's segment is the painted one").toEqual(want);
            read++;
          }
        }
      }
    }
    expect(read).toBeGreaterThan(1000);
  });

  it("strip (1): the offset is asked with the fold heading the rail and its index, by the paint and the hit", () => {
    let asked = 0;
    for (const c of population(42, 60)) {
      const lift = layoutSplitTree(c.tree, c.options.area, c.options);
      if (lift.folds.length < 2) continue;
      const calls: [SplitFoldGeometry<number>, number][] = [];
      const railOffset: RailOffset<number> = (rail, index) => (calls.push([rail, index]), 3);
      paintedSpines(lift, railOffset);
      const hit = tilingDrag<Tree, number>({ split: c.tree }, { kind: "pane", pane: subjectsOf(c, lift)[0]! }, { ...c.options, railOffset }).hit("lift");
      for (const i of heads(lift)) hit.foldedAt({ x: lift.folds[i]!.rail.x + 1, y: lift.folds[i]!.rail.y + 1 });
      for (const [rail, index] of calls) {
        expect([lift.folds[index]?.railOf, rail], "strip (1): the offset is asked with the rail's head fold and its index").toEqual([index, lift.folds[index]]);
        asked++;
      }
    }
    expect(asked, "offsets asked").toBeGreaterThan(50);
  });

  it("strip (2): a segment wholly off answers nothing, and every point of a rail's box is refused folded", () => {
    const rnd = seeded(13);
    let off = 0;
    for (const c of population(43, 60)) {
      const lift = layoutSplitTree(c.tree, c.options.area, c.options);
      if (lift.folds.length === 0) continue;
      setOffsets(rnd, lift, c.offsets);
      const drawn = drawnBy(lift, c.offsets);
      const gone = [...lift.spines.keys()].filter((k) => !drawn.has(k));
      off += gone.length;
      const subject = subjectsOf(c, lift)[0]!;
      const hit = tilingDrag<Tree, number>({ split: c.tree }, { kind: "pane", pane: subject }, { ...c.options, railOffset: c.railOffset }).hit("lift");
      for (const p of railPoints(rnd, lift, drawn)) {
        const r = hit.read({ shown: null }, p);
        expect(gone.includes(r.folded?.pane as number), "strip (2): a segment wholly off answers nothing").toBe(false);
        expect([hit.placeAt(p), hit.hold(null, p), r.held, r.refused, r.folded === null], "strip (2): every rail point is refused folded").toEqual([null, null, null, null, false]);
      }
    }
    expect(off, "some segments are wholly off").toBeGreaterThan(0);
  });

  it("strip (3): with a floor every segment reaches the floor used, and where the shares already reach it the layout is the one without", () => {
    let floored = 0;
    let reached = 0;
    for (const c of population(47, 160)) {
      const fold = c.options.fold!;
      if (!fold.segmentFloor) continue;
      const { segmentFloor, ...rest } = fold;
      const l = layoutSplitTree(c.tree, c.options.area, c.options);
      const l0 = layoutSplitTree(c.tree, c.options.area, { ...c.options, fold: rest });
      let all = true;
      for (const i of heads(l)) {
        const head = l.folds[i]!;
        const used = Math.min(segmentFloor, head.rail[along(head)]);
        const members = l.folds.flatMap((f, n) => (f.railOf === i ? [n] : []));
        // What the rail would be without the floor: each pane's segment, and the share of a fold that shows nothing.
        const lengths0 = members.flatMap((n) => {
          const f = l0.folds[n]!;
          const shown = f.panes.filter((k) => l0.spines.has(k));
          return shown.length ? shown.map((k) => l0.spines.get(k)![along(f)]) : [f.spine[along(f)]];
        });
        const lengths = members.flatMap((n) => l.folds[n]!.panes.filter((k) => l.spines.has(k)).map((k) => l.spines.get(k)![along(head)]));
        for (const len of lengths) expect(len, "strip (3): every segment reaches the floor used").toBeGreaterThanOrEqual(used - EPS);
        expect(members.map((n) => l.folds[n]!.railContentLength), "strip (3): one content length per rail").toEqual(members.map(() => l.folds[i]!.railContentLength));
        if (Math.min(...lengths0) >= used - EPS) {
          reached++;
          const spines = (x: SplitLayout<number>) => members.flatMap((n) => x.folds[n]!.panes.map((k) => x.spines.get(k) ?? null));
          expect([spines(l), members.map((n) => l.folds[n]!.spine), head.railContentLength], "strip (3): shares that reach the floor are kept").toEqual([
            spines(l0),
            members.map((n) => l0.folds[n]!.spine),
            head.rail[along(head)],
          ]);
        } else {
          floored++;
          all = false;
        }
      }
      if (all) expect(l, "strip (3): shares that reach the floor are kept").toEqual(l0);
    }
    expect([floored, reached].every((n) => n > 0), "both kinds of rail are met").toBe(true);
  });

  it("strip (3): a fold whose panes all show nothing takes one floor length on a rail the floor applies to", () => {
    const rnd = seeded(61);
    let hiddenFolds = 0;
    for (const c of population(67, 400, false)) {
      // Nearly half the panes show nothing, so rails are shared by folds that show none.
      const hidden = new Set(panesOf(c.tree).filter(() => rnd() < 0.45));
      const base: SplitFold<number> = { ...c.options.fold!, weight: (k) => (hidden.has(k) ? 0 : 1) };
      const l0 = layoutSplitTree(c.tree, c.options.area, { ...c.options, fold: base });
      // A floor above the share of a fold that shows nothing, on a rail it shares.
      const candidates = l0.folds.filter((f, i) => f.panes.every((k) => hidden.has(k)) && l0.folds.some((g, j) => j !== i && g.railOf === f.railOf));
      if (!candidates.length) continue;
      const pick = candidates[Math.floor(rnd() * candidates.length)]!;
      const segmentFloor = pick.spine[along(pick)] + 1 + rnd() * 30;
      const l = layoutSplitTree(c.tree, c.options.area, { ...c.options, fold: { ...base, segmentFloor } });
      for (const i of heads(l0)) {
        const head = l0.folds[i]!;
        const used = Math.min(segmentFloor, head.rail[along(head)]);
        const members = l0.folds.flatMap((f, n) => (f.railOf === i ? [n] : []));
        const lengths0 = segmentsOf(l0, members);
        if (Math.min(...lengths0) >= used - EPS) continue;
        for (const n of members) {
          const f = l.folds[n]!;
          if (!f.panes.every((k) => hidden.has(k))) continue;
          hiddenFolds++;
          const start = f.spine[head.axis === "x" ? "y" : "x"] - head.rail[head.axis === "x" ? "y" : "x"];
          expect(
            [Math.abs(f.spine[along(f)] - used) < EPS, start + f.spine[along(f)] <= f.railContentLength + EPS, f.panes.some((k) => l.spines.has(k))],
            "strip (3): a fold showing nothing is one floor length, inside the content, with no segment",
          ).toEqual([true, true, false]);
        }
      }
    }
    expect(hiddenFolds, "folds showing nothing on floored rails").toBeGreaterThan(30);
  });

  it("strip (3): a floor just above the shortest segment lays every segment at least that long", () => {
    // The floor is the shortest segment of the layout without it, rounded up and a hair more: the rule reads the
    // shortest segment, never an average.
    let rails = 0;
    for (const c of population(71, 300, false)) {
      const l0 = layoutSplitTree(c.tree, c.options.area, c.options);
      const shared = heads(l0).filter((i) => l0.folds.filter((f) => f.railOf === i).length > 1);
      if (!shared.length) continue;
      const members = l0.folds.flatMap((f, n) => (f.railOf === shared[0] ? [n] : []));
      const segmentFloor = Math.ceil(Math.min(...segmentsOf(l0, members))) + 0.01;
      const l = layoutSplitTree(c.tree, c.options.area, { ...c.options, fold: { ...c.options.fold!, segmentFloor } });
      for (const i of heads(l)) {
        const head = l.folds[i]!;
        const used = Math.min(segmentFloor, head.rail[along(head)]);
        const lengths = l.folds.flatMap((f) => (f.railOf === i ? f.panes.filter((k) => l.spines.has(k)).map((k) => l.spines.get(k)![along(head)]) : []));
        for (const len of lengths) expect(len, "strip (3): a floor above the shortest segment lifts every segment to it").toBeGreaterThanOrEqual(used - EPS);
        rails++;
      }
    }
    expect(rails, "rails checked").toBeGreaterThan(100);
  });

  it("strip (4): a floor and any offset move no open pane, no fold and no order", () => {
    const rnd = seeded(17);
    for (const c of population(53, 80)) {
      const { segmentFloor: _floor, ...rest } = c.options.fold!;
      const plain = { ...c.options, fold: rest };
      const l = layoutSplitTree(c.tree, c.options.area, c.options);
      const l0 = layoutSplitTree(c.tree, c.options.area, plain);
      const bare = (x: SplitLayout<number>) => ({ ...x, spines: null, folds: x.folds.map((f) => ({ ...f, spine: null, railContentLength: null })) });
      expect(bare(l), "strip (4): a floor moves nothing but segments").toEqual(bare(l0));
      setOffsets(rnd, l, c.offsets);
      for (const subject of subjectsOf(c, l).slice(0, 2)) {
        const a = tilingDrag<Tree, number>({ split: c.tree }, { kind: "pane", pane: subject }, { ...c.options, railOffset: c.railOffset });
        const b = tilingDrag<Tree, number>({ split: c.tree }, { kind: "pane", pane: subject }, plain);
        const of = (d: typeof a) => [d.lift, d.base].map((x) => ({ layout: x.layout, order: x.order, folds: x.folds.map((f) => ({ ...f, spine: null, railContentLength: null })) }));
        expect(of(a), "strip (4): a floor and an offset move no open pane, fold or order").toEqual(of(b));
      }
    }
  });
});

describe("the strip option and the hit over a fold: by example", () => {
  // Two columns side by side; the right one folds to a rail of 6 panes on a 100 px high area.
  const six: Node = {
    axis: "x",
    ratio: 0.9,
    a: { pane: 0 },
    b: { axis: "y", a: { axis: "y", a: { pane: 1 }, b: { axis: "y", a: { pane: 2 }, b: { pane: 3 } } }, b: { axis: "y", a: { pane: 4 }, b: { axis: "y", a: { pane: 5 }, b: { pane: 6 } } } },
  };
  const area: Rect = { x: 0, y: 0, width: 300, height: 100 };
  const fold = (more: Partial<SplitFold<number>> = {}): SplitFold<number> => ({ floor: (node, axis) => ("pane" in node && node.pane === 0 ? 260 : axis === "x" ? 200 : 20), spine: 12, order: [0, 1, 2, 3, 4, 5, 6], ...more });

  it("a floor lays every segment of a short rail at its length, 2 px apart; the content runs past the box", () => {
    const l = layoutSplitTree(six, area, { fold: fold({ segmentFloor: 30 }) });
    expect(l.folds.length, "one fold").toBe(1);
    const f = l.folds[0]!;
    expect([1, 2, 3, 4, 5, 6].map((k) => [l.spines.get(k)!.y, l.spines.get(k)!.height]), "segments: 30 px, 2 px apart").toEqual([
      [0, 30],
      [32, 30],
      [64, 30],
      [96, 30],
      [128, 30],
      [160, 30],
    ]);
    expect([f.railContentLength, f.rail.height], "content 190 px in a 100 px box").toEqual([190, 100]);
    const painted = paintedSpines(l, () => 90);
    expect([...painted.keys()], "at offset 90 (the largest), panes 3 to 6 are painted").toEqual([3, 4, 5, 6]);
    expect(painted.get(3), "pane 3 cut at the box's top").toEqual({ ...l.spines.get(3)!, y: 0, height: 4 });
  });

  it("a floor longer than the rail's box is the box: one pane alone never runs past it", () => {
    const one: Node = { axis: "x", ratio: 0.9, a: { pane: 0 }, b: { pane: 1 } };
    const l = layoutSplitTree(one, area, { fold: fold({ segmentFloor: 500 }) });
    expect([l.spines.get(1)!.height, l.folds[0]!.railContentLength], "the box's length").toEqual([100, 100]);
  });

  it("a fold whose panes all show nothing takes one floor length on a floored rail, and has no segment", () => {
    // Alone on its rail, a fold showing nothing has the whole rail: its share reaches the floor.
    const alone = layoutSplitTree(six, area, { fold: fold({ segmentFloor: 30, weight: () => 0 }) });
    expect([alone.spines.size, alone.folds[0]!.spine.height, alone.folds[0]!.railContentLength], "alone, its share reaches the floor: the whole rail").toEqual([0, 100, 100]);
    // Three columns of 300 px floors in 400 × 300: the outer split folds 2 and the inner one folds 1, both on the right
    // rail. 1 shows nothing; the rail's two shares are about 149 px, under a floor of 200.
    const columns: Node = { axis: "x", a: { axis: "x", a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
    const host = (segmentFloor?: number): SplitFold<number> => ({ floor: () => 300, spine: 14, order: [0, 1, 2], weight: (k) => (k === 1 ? 0 : 1), ...(segmentFloor ? { segmentFloor } : {}) });
    const box: Rect = { x: 0, y: 0, width: 400, height: 300 };
    const l0 = layoutSplitTree(columns, box, { fold: host() });
    expect([l0.folds.length, l0.folds[1]!.railOf, l0.folds.map((f) => f.spine.height < 200)], "two folds share one rail, each share under 200").toEqual([2, 0, [true, true]]);
    const l = layoutSplitTree(columns, box, { fold: host(200) });
    const empty = l.folds.find((f) => f.panes.includes(1))!;
    expect([empty.spine.height, l.spines.has(1), l.spines.get(2)!.height, empty.railContentLength], "a fold showing nothing: one floor length, no segment, in the content").toEqual([200, false, 200, 402]);
  });

  it("a point on a rail is refused folded: the pane painted there, null in a gap", () => {
    const options: TilingDragOptions<Tree, number> = { ops, area, min: uniform(10), fold: fold({ segmentFloor: 30 }), railOffset: () => 10 };
    const hit = tilingDrag<Tree, number>({ split: six }, { kind: "pane", pane: 0 }, options).hit("lift");
    const x = 295;
    // Content 32..62 (pane 2) is painted at 22..52; 62..64 is the gap at 52..54.
    expect(hit.foldedAt({ x, y: 40 }), "the pane painted there").toEqual({ rail: 0, pane: 2 });
    expect(hit.foldedAt({ x, y: 53 }), "null in a gap").toEqual({ rail: 0, pane: null });
    expect([hit.placeAt({ x, y: 40 }), hit.read({ shown: null }, { x, y: 40 }).refused], "no place on a rail").toEqual([null, null]);
    expect(hit.foldedAt({ x: 10, y: 40 }), "off the rails: nothing").toBeNull();
  });

  it("the hit of a 30-pane folding tree is built in budget", () => {
    // Measured (an M1 laptop, 4 folds, 23 panes open): the first build 13 ms, then 1–4.6 ms (median 1.3 ms) on the
    // base basis, 0.9–6.9 ms on the lift. Budget: the median of 7 builds under 25 ms, ten times the warm worst.
    const rnd = seeded(3);
    const tree = randomTree(rnd, 30, { axis: 1 });
    const keys = panesOf(tree);
    const options: TilingDragOptions<Tree, number> = {
      ops,
      area: { x: 0, y: 0, width: 1400, height: 900 },
      min: uniform(40),
      fold: { floor: () => 120, spine: 14, order: keys, segmentFloor: 24 },
    };
    const lift = layoutSplitTree(tree, options.area, options);
    expect(lift.folds.length, "the tree folds").toBeGreaterThan(0);
    const subject = keys.find((k) => lift.panes.has(k))!;
    const times: number[] = [];
    for (let n = 0; n < 7; n++) {
      const t0 = performance.now();
      tilingDrag<Tree, number>({ split: tree }, { kind: "pane", pane: subject }, options).hit("base");
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    expect(times[3], "the 30-pane hit build is in budget (ms)").toBeLessThan(25);
  });

  it("a fold needs every split's axis, so a run's axis is never read off rects a folded half lacks", () => {
    const loose: Node = { axis: "x", a: { pane: 0 }, b: { a: { pane: 1 }, b: { pane: 2 } } };
    const options: TilingDragOptions<Tree, number> = { ops, area, min: uniform(10), fold: fold() };
    expect(() => tilingDrag<Tree, number>({ split: loose }, { kind: "pane", pane: 0 }, options), "a split without an axis is refused").toThrow(/axis/);
    // A fully folded half next to the subject: home is still the lift's arrangement (read from the split's own axis).
    const hit = tilingDrag<Tree, number>({ split: six }, { kind: "pane", pane: 0 }, { ...options, fold: fold() }).hit("base");
    expect(hit.home, "home over a fold").not.toBeNull();
  });
});
