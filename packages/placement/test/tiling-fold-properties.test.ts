/**
 * ./tiling, `layoutSplitTree` with a fold, as properties over seeded trees and by example: the same answer for the same
 * input; every rect inside the area, none overlapping; every pane once, open or on a spine; folds indexed outermost
 * first; where nothing folds, the layout without the fold; and the functions that take `SplitOptions` refuse a fold.
 * The examples name the planner's rules: a tie is broken at the middle, a split is judged at the length counted for it,
 * a kept split is drawn from its ratio on the needs its sides chose, and each kept split with an id is reported.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import type { Axis } from "../src/side";
import {
  canDropOnPane,
  canSplitPane,
  dropFits,
  layoutSplit,
  layoutSplitTree,
  panesOf,
  splitNeed,
  splitTreeOps,
  tilingConformance,
  tilingDrag,
  tilingHitConformance,
  type FixedLength,
  type StackedSplit,
  type TilingDragOptions,
  type FoldingSplitOptions,
  type MinLength,
  type Split,
  type SplitFold,
  type SplitLayout,
  type SplitOptions,
} from "../src/tiling";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded, unsound } from "./tiling-fixture";

type Node = Split<number>;
const pane = (key: number): Node => ({ pane: key });

/** A host for the examples: fold floors by pane key, as `[x, y]`; pins by node; spine 14, no gap. */
interface Host {
  readonly floors: readonly (readonly [number, number])[];
  readonly pins?: ReadonlyMap<Node, Partial<Record<Axis, number>>>;
  readonly net?: ReadonlyMap<Node, boolean>;
  readonly order: readonly number[];
  readonly targetOrder?: readonly number[];
  readonly empty?: readonly number[];
}

function optionsOf(host: Host): FoldingSplitOptions<number> {
  const fold: SplitFold<number> = {
    floor: (node, axis) => ("pane" in node ? host.floors[node.pane]![axis === "x" ? 0 : 1] : 50),
    spine: 14,
    order: host.order,
    ...(host.targetOrder ? { targetOrder: host.targetOrder } : {}),
    weight: (key) => (host.empty?.includes(key) ? 0 : 1),
  };
  const net = host.net;
  return {
    gap: 0,
    fixed: (child, axis): FixedLength | undefined => {
      const length = host.pins?.get(child)?.[axis];
      return length === undefined ? undefined : { length };
    },
    ...(net ? { floor: (child: Node): MinLength => ({ min: 0, net: net.get(child) !== false }) } : {}),
    fold,
  };
}

const lay = (tree: Node, width: number, height: number, host: Host): SplitLayout<number> =>
  layoutSplitTree(tree, { x: 0, y: 0, width, height }, optionsOf(host));

const box = (r: Rect | undefined): number[] | undefined => (r ? [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 1000) / 1000) : undefined);

/** A seeded folding host for `tree`: floors 40–220 px by pane and axis, a gap, a spine, an order and a few empty panes. */
function seededHost(rnd: () => number, tree: Node): { options: SplitOptions<number>; fold: SplitFold<number> } {
  const panes = panesOf(tree);
  const floors = new Map(panes.map((key) => [key, { x: 40 + Math.floor(rnd() * 180), y: 40 + Math.floor(rnd() * 180) }]));
  const empty = new Set(panes.filter(() => rnd() < 0.1));
  const order = shuffle(rnd, panes);
  return {
    options: { gap: Math.floor(rnd() * 10), handle: rnd() < 0.3 ? 4 : 0 },
    fold: {
      floor: (node, axis) => ("pane" in node ? floors.get(node.pane)![axis] : 60),
      spine: 10 + Math.floor(rnd() * 10),
      order,
      ...(rnd() < 0.5 ? { targetOrder: shuffle(rnd, panes) } : {}),
      weight: (key) => (empty.has(key) ? 0 : 1),
    },
  };
}

/** Seeded cases: a tree with an axis on every split, a host, an area. */
function* population(seed: number, count: number): Generator<{ tree: Node; area: Rect; options: SplitOptions<number>; fold: SplitFold<number> }> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const tree = randomTree(rnd, 1 + Math.floor(rnd() * 8), { axis: 1, id: 0.6, gap: 0.2, master: 0.1 });
    const area: Rect = { x: rnd() * 30, y: rnd() * 30, width: 120 + rnd() * 1200, height: 100 + rnd() * 800 };
    yield { tree, area, ...seededHost(rnd, tree) };
  }
}

describe("layoutSplitTree with a fold: properties over seeded trees", () => {
  it("the same answer for the same input, with the memo warm or cold", () => {
    let folded = 0;
    for (const { tree, area, options, fold } of population(11, 400)) {
      const first = layoutSplitTree(tree, area, { ...options, fold });
      const again = layoutSplitTree(tree, area, { ...options, fold });
      // A fresh host: answers the same, other objects, so nothing is read from the memo.
      const cold = layoutSplitTree(tree, area, { ...options, fold: { ...fold, floor: (n, a, s) => fold.floor(n, a, s) } });
      expect(again, "same input: the same layout").toEqual(first);
      expect(cold, "same input, a cold memo: the same layout").toEqual(first);
      if (first.folds.length > 0) folded += 1;
    }
    expect(folded, "cases that fold").toBeGreaterThan(100);
  });

  it("every open rect and spine inside the area, none overlapping; every pane once: open, on a spine, or folded showing nothing", () => {
    let hidden = 0;
    for (const { tree, area, options, fold } of population(12, 600)) {
      const { panes, spines, folds } = layoutSplitTree(tree, area, { ...options, fold });
      expect(unsound([...panes.values(), ...spines.values()], area), "rects inside the area, not overlapping").toEqual([]);
      const byKey = (a: number, b: number): number => a - b;
      const open = [...panes.keys()];
      const shut = [...spines.keys()];
      const folded = folds.flatMap((f) => f.panes);
      // A folded pane that shows nothing (weight 0) has no spine segment, as the rail gives it no share.
      const nothing = folded.filter((key) => fold.weight!(key) === 0);
      hidden += nothing.length;
      expect(open.filter((key) => spines.has(key)), "every pane once: none both open and on a spine").toEqual([]);
      expect([...open, ...shut, ...nothing].sort(byKey), "every pane once").toEqual(panesOf(tree).sort(byKey));
      expect(folded.filter((key) => fold.weight!(key) === 1).sort(byKey), "spines: the folds' panes that show").toEqual(shut.sort(byKey));
    }
    expect(hidden, "folded panes that show nothing").toBeGreaterThan(10);
  });

  it("folds outermost first: a fold's parent and rail come before it, a rail on one edge, a target that shows", () => {
    for (const { tree, area, options, fold } of population(13, 600)) {
      const { folds, spines } = layoutSplitTree(tree, area, { ...options, fold });
      const targetOrder = fold.targetOrder ?? fold.order;
      folds.forEach((f, i) => {
        if (f.parent !== null) expect(f.parent, "fold indices: the parent comes first").toBeLessThan(i);
        expect(f.railOf, "fold indices: the rail's head comes first, or is the fold").toBeLessThanOrEqual(i);
        expect(folds[f.railOf]!.edge, "fold indices: one rail, one edge").toBe(f.edge);
        for (const key of f.panes) expect(spines.has(key), "fold panes that show are on a spine").toBe(fold.weight!(key) === 1);
        const shown = f.panes.filter((key) => fold.weight!(key) === 1);
        expect(f.target, "target: the first of targetOrder that shows").toBe(targetOrder.find((key) => shown.includes(key)) ?? shown[0] ?? null);
      });
    }
  });

  it("where floors are 1 px nothing folds: the layout without the fold, on the same floors", () => {
    for (const { tree, area, options: seededOptions, fold } of population(14, 300)) {
      // A kept split is drawn as the layout draws a split with floors (the net on unless a floor says no), so the
      // layout it equals is the one on the same 1 px floors.
      const options: SplitOptions<number> = { ...seededOptions, floor: () => ({ min: 1 }) };
      const roomy: Rect = { ...area, width: area.width + 2000, height: area.height + 2000 };
      const plain = layoutSplitTree(tree, roomy, options);
      const folding = layoutSplitTree(tree, roomy, { ...options, fold: { ...fold, floor: () => 1 } });
      expect(folding.folds, "no fold: nothing folds").toEqual([]);
      expect(folding.panes, "no fold equals the layout without it").toEqual(plain.panes);
      for (const [id, geometry] of plain.splits) {
        const { needs: _drawn, ...rest } = folding.splits.get(id)!;
        const { needs: _plain, ...want } = geometry;
        expect(rest, "no fold equals the layout without it: splits").toEqual(want);
      }
    }
  });

  it("the functions that take SplitOptions give the same panes, and refuse a fold", () => {
    const area: Rect = { x: 0, y: 0, width: 800, height: 600 };
    for (const { tree, options, fold } of population(15, 100)) {
      expect(layoutSplit(tree, area, options), "the same panes for the same options").toEqual(layoutSplitTree(tree, area, options).panes);
      const withFold = { ...options, fold } as SplitOptions<number>;
      expect(() => layoutSplit(tree, area, withFold), "layoutSplit refuses a fold").toThrow(/layoutSplit does not fold a split tree: use layoutSplitTree/);
      expect(() => splitNeed(tree, "x", withFold), "splitNeed refuses a fold").toThrow(/splitNeed does not fold a split tree: use layoutSplitTree/);
      const [a, b] = panesOf(tree);
      if (a === undefined || b === undefined) continue;
      expect(() => canDropOnPane(tree, a, b, "left", area, { ...withFold, min: 10 }), "canDropOnPane refuses a fold").toThrow(
        /canDropOnPane does not fold a split tree: use layoutSplitTree/,
      );
    }
  });

  it("the conformance runs refuse a fold; the drag and its rules take one", () => {
    const area: Rect = { x: 0, y: 0, width: 800, height: 600 };
    const tree: StackedSplit<string> = { split: { axis: "x", a: { pane: "a" }, b: { pane: "b" } } };
    const fold: SplitFold<string> = { floor: () => 100, spine: 14, order: ["a"] };
    const options: TilingDragOptions<StackedSplit<string>, string> = { ops: splitTreeOps<string>(), area, min: 10, fold };
    const refused = (name: string): RegExp => new RegExp(`${name} does not fold a split tree: use layoutSplitTree`);
    expect(() => tilingConformance([tree], options), "the conformance runs refuse a fold: tilingConformance").toThrow(refused("tilingConformance"));
    expect(() => tilingHitConformance([tree], options), "the conformance runs refuse a fold: tilingHitConformance").toThrow(refused("tilingHitConformance"));
    expect(() => tilingDrag(tree, { kind: "pane", pane: "a" }, options), "the drag takes a fold: tilingDrag").not.toThrow();
    // The rules read no fold (under a fold the drag has no room rule, and passes `dropFits` the folded panes): a fold
    // key is refused, never ignored.
    const rules = { min: 10, fold } as { min: number };
    expect(() => canSplitPane(area, "left", rules), "the room rule refuses a fold: canSplitPane").toThrow(/canSplitPane does not fold a split tree/);
    expect(() => dropFits(new Map(), "a", "b", area, { ...rules, side: "left" }), "the fit rule refuses a fold: dropFits").toThrow(/dropFits does not fold a split tree/);
    expect(dropFits(new Map([["a", area]]), "a", "b", area, { min: 10, side: "left", folded: new Set(["b"]) }).ok, "the fit rule takes folded").toBe(true);
  });
});

describe("layoutSplitTree with a fold: by example", () => {
  it("a tie between pairs that keep as many panes is broken at the middle, not at the ratio", () => {
    // Two rows of two, at 290 px: the left keeps both at 200 (its folded form 114), the right at 120 (74). Three panes
    // fit two ways, 200 + 74 and 114 + 120; the middle (145) lies in the second's range, the ratio (232) in the first's.
    const tree: Node = { id: "root", a: { id: "left", a: pane(0), b: pane(1), axis: "x" }, b: { id: "right", a: pane(2), b: pane(3), axis: "x" }, axis: "x", ratio: 0.8 };
    const l = lay(tree, 290, 200, { floors: [[100, 40], [100, 40], [60, 40], [60, 40]], order: [0, 1, 2, 3] });
    expect(l.folds.map((f) => f.id), "tie at the middle: the left folds").toEqual(["left"]);
    expect(l.splits.get("root")!.needs, "tie at the middle: the pair 114 + 120").toEqual([114, 120]);
    expect([...l.panes.keys()], "tie at the middle: open panes").toEqual([0, 2, 3]);
  });

  // `pair` is pinned along at 30 px, short of its least step: its parent counts it at that step (114, folded), and
  // draws it at 114 px. Judged there it would fold; it is judged at what its sibling leaves (400 − 40), and stays.
  const pair: Node = { id: "pair", a: pane(0), b: pane(1), axis: "x", ratio: 0.65 };
  const pinned: Node = { id: "root", a: pair, b: pane(2), axis: "x", ratio: 0.8 };
  const pinnedHost: Host = { floors: [[100, 100], [40, 150], [40, 100]], pins: new Map([[pair, { x: 30 }]]), order: [0, 1, 2] };

  it("a split is judged at the length counted for it, not at the box its parent draws it in", () => {
    const l = lay(pinned, 400, 400, pinnedHost);
    expect(l.folds, "judged at the counted length: nothing folds").toEqual([]);
    expect([0, 1, 2].map((key) => box(l.panes.get(key))), "judged at the counted length: the panes").toEqual([
      [0, 0, 100, 400],
      [100, 0, 40, 400],
      [140, 0, 260, 400],
    ]);
  });

  it("a kept split is drawn on the needs its sides chose, not on the pair its count kept", () => {
    // The root's count kept the pair at 114 + 40; it is drawn on what its sides chose: the pair open at 140.
    const l = lay(pinned, 400, 400, pinnedHost);
    expect(l.splits.get("root")!.needs, "needs are the chosen pair: the sides' chosen needs").toEqual([140, 40]);
    expect(l.splits.get("pair")!.needs, "needs are the chosen pair: a pair of panes").toEqual([100, 40]);
  });

  it("rails as drawn: a split is bounded across by the most its box can measure, not by the box a pin draws", () => {
    // `outer` is drawn 300 px high (its length across, a pin) in an 800 px area, and folds pane 8 onto a right rail;
    // `inner`, also 300 px high, sits on that rail in the open side. A split's bound across is the most its box can
    // measure (800), so `inner`, pinned shorter than that, reaches no rail: its spine would pay its thickness, and the
    // open side folds it whole, onto the same rail.
    const inner: Node = { a: pane(1), b: pane(2), axis: "x" };
    const outer: Node = { a: { a: pane(0), b: inner, axis: "x" }, b: pane(8), axis: "x" };
    const tree: Node = { a: outer, b: pane(9), axis: "x" };
    const floors: Record<number, number> = { 0: 120, 1: 120, 2: 40, 8: 150, 9: 40 };
    const l = layoutSplitTree(tree, { x: 0, y: 0, width: 300, height: 800 }, {
      gap: 0,
      fixedAcross: (child, axis) => ((child === outer || child === inner) && axis === "x" ? 300 : undefined),
      fold: { floor: (node, axis) => ("pane" in node && axis === "x" ? floors[node.pane]! : 30), spine: 14, order: [0, 1, 2, 8, 9] },
    });
    expect(l.folds.map((f) => [f.panes, f.railOf]), "rails as drawn: the bound across").toEqual([
      [[8], 0],
      [[1, 2], 0],
    ]);
    expect([...l.panes.keys()], "rails as drawn: the bound across, open panes").toEqual([0, 9]);
  });

  it("every kept split with an id has its geometry, where it moved from its ratio too", () => {
    const tree: Node = { id: "s", a: pane(0), b: pane(1), axis: "y", ratio: 0.8 };
    const l = lay(tree, 500, 300, { floors: [[60, 100], [60, 150]], order: [0, 1] });
    const s = l.splits.get("s");
    expect(s, "every kept split has its geometry").toBeDefined();
    expect([s!.ratio, s!.needs], "every kept split has its geometry: moved to 0.5 by the floor of 150").toEqual([0.5, [100, 150]]);
  });

  it("a kept split is drawn from its ratio, moved only as far as a side's need asks", () => {
    const tree: Node = { id: "s", a: pane(0), b: pane(1), axis: "x", ratio: 0.8 };
    const l = lay(tree, 400, 400, { floors: [[150, 100], [60, 150]], order: [1, 0] });
    expect(box(l.panes.get(0)), "kept split drawn from the ratio").toEqual([0, 0, 320, 400]);
    expect(l.splits.get("s")!.ratio, "kept split drawn from the ratio: 0.8").toBe(0.8);
  });

  it("a kept split's sides read net from the host's floor; with no floor, net is on", () => {
    const tree: Node = { id: "s", a: pane(0), b: pane(1), axis: "x", ratio: 0.02 };
    const floors = [[10, 10], [10, 10]] as const;
    expect(box(lay(tree, 1000, 200, { floors, order: [0] }).panes.get(0)), "net on without a floor: raised to 5% of 1000").toEqual([0, 0, 50, 200]);
    const off = lay(tree, 1000, 200, { floors, order: [0], net: new Map([[tree.a, false]]) });
    expect(box(off.panes.get(0)), "net off by the host's floor: the ratio's 20 px").toEqual([0, 0, 20, 200]);
  });

  it("a fold's panes, its target by targetOrder among those that show, and its spine's segments", () => {
    const tree: Node = { id: "root", a: pane(0), b: { id: "side", a: pane(1), b: pane(2), axis: "y" }, axis: "x" };
    const floors = [[300, 40], [300, 40], [300, 40]] as const;
    const l = lay(tree, 400, 300, { floors, order: [0], targetOrder: [2, 1] });
    expect(l.folds.map((f) => [f.id, f.open, f.edge, f.panes, f.target]), "targetOrder: its first that shows").toEqual([["root", "a", "right", [1, 2], 2]]);
    expect([box(l.spines.get(1)), box(l.spines.get(2))], "a spine's segments: equal, 2 px apart").toEqual([
      [386, 0, 14, 149],
      [386, 151, 14, 149],
    ]);
    const empty = lay(tree, 400, 300, { floors, order: [0], targetOrder: [2, 1], empty: [2] });
    expect(empty.folds[0]!.target, "weight 0: a pane that shows nothing is no target").toBe(1);
    expect(empty.folds[0]!.panes, "weight 0: still one of the fold's panes").toEqual([1, 2]);
    expect([...empty.spines].map(([key, r]) => [key, box(r)]), "weight 0: no spine segment, the pane that shows takes the spine").toEqual([[1, [386, 0, 14, 300]]]);
    expect(lay(tree, 400, 300, { floors, order: [0, 1, 2] }).folds[0]!.target, "targetOrder defaults to the order").toBe(1);
    expect(lay(tree, 400, 300, { floors, order: [0], empty: [1, 2] }).folds[0]!.target, "no pane shows: no target").toBeNull();
  });

  it("nested folds on one edge share one rail: indices outermost first, parent and railOf", () => {
    const tree: Node = { id: "root", a: { id: "inner", a: pane(0), b: pane(1), axis: "x" }, b: pane(2), axis: "x" };
    const l = lay(tree, 300, 200, { floors: [[200, 40], [200, 40], [200, 40]], order: [0] });
    expect(l.folds.map((f) => [f.id, f.edge, f.parent, f.railOf]), "fold indices").toEqual([
      ["root", "right", null, 0],
      ["inner", "right", 0, 0],
    ]);
    expect(box(l.panes.get(0)), "fold indices: the open pane less one spine").toEqual([0, 0, 286, 200]);
    expect([box(l.spines.get(2)), box(l.spines.get(1))], "fold indices: the rail in two segments, outermost first").toEqual([
      [286, 0, 14, 99],
      [286, 101, 14, 99],
    ]);
  });
});
