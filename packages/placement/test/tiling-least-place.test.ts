/**
 * ./tiling, a least size that depends on place (`LeastSize`): "`min` is asked for the tree being laid out, each pane
 * once per tree. A pane is owed its least size in that tree, or its size before the change where that is smaller."
 * docs/placement.md, *One least size*.
 *
 * Scenes: seeded trees of 3 to 7 panes with boxes from 40 to 180 px, under two floor regimes ("chrome": every floor
 * 40 px, no net; "body": the floor is the box), some pinned. The place rule: the pane in the tree's first place (its
 * first pane, left or top) asks 40 px more in each dimension than its box. A swap or a side drop that moves a pane into
 * or out of the first place moves its least size.
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import { under } from "../src/geometry";
import { layOutChange, layOutExpand, layoutSplitTree, panesOf, splitTreeOps, tilingDrag, type MinLength, type Split, type StackedSplit, type TilingDragOptions, type TilingHeld } from "../src/tiling";
import { randomTree, seeded } from "./tiling-fixture";

type K = number;
type Tree = StackedSplit<K>;
const ops = splitTreeOps<K>();
const SIDES = ["left", "right", "top", "bottom"] as const;
const FIRST_MORE = 40;
const dim = (axis: "x" | "y"): "width" | "height" => (axis === "x" ? "width" : "height");

/** The place rule: the first pane of `tree` asks `FIRST_MORE` px more in each dimension. */
const leastAt = (box: ReadonlyMap<K, Size>, pane: K, tree: Split<K>): Size => {
  const b = box.get(pane)!;
  return panesOf(tree)[0] === pane ? { width: b.width + FIRST_MORE, height: b.height + FIRST_MORE } : b;
};

interface Scene {
  readonly tree: Tree;
  readonly box: ReadonlyMap<K, Size>;
  readonly options: (min: TilingDragOptions<Tree, K>["min"]) => TilingDragOptions<Tree, K>;
}

function scene(rnd: () => number, regime: "chrome" | "body", scale: number): Scene {
  const n = 3 + Math.floor(rnd() * 5);
  const split = randomTree(rnd, n, { axis: 1, noRatio: 0.1 });
  const box = new Map<K, Size>();
  const pins = new Map<K, { axis: "x" | "y"; length: number }>();
  const u = (a: number, b: number): number => Math.round(a + rnd() * (b - a));
  for (const pane of panesOf(split)) {
    box.set(pane, { width: u(40, 180), height: u(40, 180) });
    if (rnd() < 0.1) pins.set(pane, { axis: rnd() < 0.5 ? "x" : "y", length: u(60, 220) });
  }
  const floor =
    regime === "chrome"
      ? (): MinLength => ({ min: 40, net: false })
      : (child: Split<K>, axis: "x" | "y"): MinLength => ({ min: "pane" in child ? box.get(child.pane)![dim(axis)] : 0 });
  const fixed = (child: Split<K>, axis: "x" | "y") => {
    const pin = "pane" in child ? pins.get(child.pane) : undefined;
    return pin && pin.axis === axis ? { length: pin.length, keep: false } : undefined;
  };
  let w = 0;
  let h = 0;
  for (const b of box.values()) {
    w += b.width;
    h += b.height;
  }
  const area: Rect = { x: 0, y: 0, width: Math.max(200, Math.round((w / 2) * scale)), height: Math.max(160, Math.round((h / 2) * scale)) };
  return { tree: { split }, box, options: (min) => ({ ops, area, gap: 6, handle: 2, min, floor, fixed }) };
}

function* scenes(seed: number, count: number): Generator<Scene> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) yield scene(rnd, i % 2 === 0 ? "chrome" : "body", [1.2, 0.9, 0.7][i % 3]!);
}

/**
 * The join rule, neutral: a joined key (a stack's drawn pane) answers the larger of its members' least sizes by the
 * place rule, in each dimension. `t`: the stacked tree `tree` came from, where known.
 */
const joinedAt = (box: ReadonlyMap<K, Size>, pane: K, tree: Split<K>, t: Tree | undefined): Size => {
  const members = (t && ops.stackOf!(t, pane)?.members) ?? [pane];
  return members.reduce<Size>(
    (m, k) => {
      const l = leastAt(box, k, tree);
      return { width: Math.max(m.width, l.width), height: Math.max(m.height, l.height) };
    },
    { width: 0, height: 0 },
  );
};

/**
 * A `min` by the place and join rules that records every ask: by tree, then pane, how many times. `treeOf`: the
 * stacked tree each split tree came from (the drag's ops record it), for the join rule; without it, the place rule.
 */
function recording(box: ReadonlyMap<K, Size>, treeOf?: ReadonlyMap<Split<K>, Tree>) {
  const asked = new Map<Split<K>, Map<K, number>>();
  const min = (pane: K, tree: Split<K>): Size => {
    let byPane = asked.get(tree);
    if (!byPane) asked.set(tree, (byPane = new Map<K, number>()));
    byPane.set(pane, (byPane.get(pane) ?? 0) + 1);
    return treeOf ? joinedAt(box, pane, tree, treeOf.get(tree)) : leastAt(box, pane, tree);
  };
  return { min, asked };
}

/** The tree ops, recording every split tree their `split` hands out, by the stacked tree it came from: the trees the host has seen. */
function seeing() {
  const treeOf = new Map<Split<K>, Tree>();
  const seen: typeof ops = {
    ...ops,
    split: (t: Tree) => {
      const s = ops.split(t);
      if (s) treeOf.set(s, t);
      return s;
    },
  };
  return { ops: seen, treeOf };
}

const placesOf = (tree: Tree, subject: K): TilingHeld<K>[] =>
  panesOf(tree.split)
    .filter((k) => k !== subject)
    .flatMap((at): TilingHeld<K>[] => [{ kind: "swap", at }, ...SIDES.map((side): TilingHeld<K> => ({ kind: "beside", at, side })), { kind: "join", at }]);

describe("A least size that depends on place", () => {
  it("over seeded drags: every pane is owed its least size in the changed tree, the refusal names that, and min is asked for the tree being laid out, each pane once per tree", () => {
    let changes = 0;
    let moved = 0;
    let movedJudged = 0;
    const joins = { judged: 0, moved: 0, movedDrawn: 0 };
    for (const s of scenes(14611, 90)) {
      for (const subject of panesOf(s.tree.split)) {
        const host = seeing();
        const { min, asked } = recording(s.box, host.treeOf);
        const drag = tilingDrag(s.tree, { kind: "pane", pane: subject }, { ...s.options(min), ops: host.ops });
        const liftTree = s.tree.split!;
        for (const held of placesOf(s.tree, subject)) {
          const a = drag.after(held);
          if (a.refusal && a.refusal.code !== "fit") continue;
          const sub = { kind: "pane", pane: subject } as const;
          if (held.kind !== "swap" && held.kind !== "beside" && held.kind !== "join") continue;
          const raw =
            held.kind === "swap" ? ops.swap(s.tree, sub, held.at) : held.kind === "beside" ? ops.beside(drag.base.tree, sub, held.at, held.side, { kind: "half" }) : ops.join!(drag.base.tree, sub, held.at);
          const changedTree = ops.normalize!(raw!);
          const changed = changedTree.split!;
          const join = held.kind === "join";
          if (join) joins.judged++;
          else changes++;
          // What each pane is owed: its least size in the changed tree (a joined key, the larger of its members'), or its
          // size at the lift where that is smaller.
          const owed = (k: K): Size => {
            const least = joinedAt(s.box, k, changed, changedTree);
            const r = drag.lift.layout.get(k);
            return r ? { width: Math.min(least.width, r.width), height: Math.min(least.height, r.height) } : least;
          };
          const movesLeast = panesOf(changed).some((k) => {
            const before = joinedAt(s.box, k, liftTree, s.tree);
            const after = joinedAt(s.box, k, changed, changedTree);
            return before.width !== after.width || (join && before.height !== after.height);
          });
          if (movesLeast) {
            if (join) joins.moved++;
            else moved++;
          }
          if (a.refusal) {
            expect(a.refusal.needs, "a least size by place: the refusal names what the pane is owed in the changed tree").toBeCloseTo(owed(a.refusal.pane)[a.refusal.dimension], 9);
            continue;
          }
          if (movesLeast) {
            if (join) joins.movedDrawn++;
            else movedJudged++;
          }
          for (const [k, r] of a.layout) {
            const o = owed(k);
            expect(under(r.width, o.width) || under(r.height, o.height), `a least size by place: pane ${k} keeps what it is owed in the changed tree`).toBe(false);
          }
        }
        // Asked about a tree the host has seen: the root it passed in, or one its own `split` returned.
        for (const tree of asked.keys()) expect(host.treeOf.has(tree), "a least size by place: min is asked only about a tree the host passed in or its split returned").toBe(true);
        // Asked for the tree being laid out: every tree asked holds the pane, and each pane once per tree.
        for (const [tree, byPane] of asked) {
          const holds = new Set(panesOf(tree));
          for (const [pane, times] of byPane) {
            expect(holds.has(pane), "a least size by place: min is asked only for a pane of the tree being laid out").toBe(true);
            expect(times, "a least size by place: min is asked each pane once per tree").toBe(1);
          }
        }
      }
    }
    // Measured at the time of the change: 10,130 changes judged, 2,732 move a pane's least size, 1,277 of them drawn.
    expect(changes, "a least size by place: the changes judged").toBeGreaterThan(5000);
    expect(moved, "a least size by place: changes that move a pane's least size").toBeGreaterThan(1300);
    expect(movedJudged, "a least size by place: changes that move a pane's least size and are drawn").toBeGreaterThan(600);
    // Joins, measured at the time of the change: 2,026 judged, 1,641 move a least size, 1,147 of them drawn.
    expect(joins.judged, "a least size by join: joins judged").toBeGreaterThan(1000);
    expect(joins.moved, "a least size by join: joins that move a least size").toBeGreaterThan(800);
    expect(joins.movedDrawn, "a least size by join: joins that move a least size and are drawn").toBeGreaterThan(570);
  });

  it("a fixed case: a pane swapped into the first place is owed its least size there, read from the changed tree", () => {
    // 400 px wide, every box 100 wide, chrome floors (40). At the lift pane 0 is first at 120 (ratio 0.3) and pane 1
    // second at 140, owed 100 there. Swapped, pane 1 is first: its least size there is 140, the stored ratio gives it
    // 120, and the change raises it to 140, its size at the lift. Read from the tree before the change, it would be
    // owed 100 and left at 120.
    const box = new Map<K, Size>([
      [0, { width: 100, height: 60 }],
      [1, { width: 100, height: 60 }],
      [2, { width: 100, height: 60 }],
    ]);
    const split: Split<K> = { axis: "x", ratio: 0.3, a: { pane: 0 }, b: { axis: "x", ratio: 0.5, a: { pane: 1 }, b: { pane: 2 } } };
    const area = { x: 0, y: 0, width: 400, height: 200 };
    const host = { ops, area, gap: 0, handle: 0, min: (k: K, t: Split<K>) => leastAt(box, k, t), floor: (): MinLength => ({ min: 40, net: false }) };
    const before = layoutSplitTree(split, area, host).panes;
    expect(before.get(1)!.width, "a least size by place: pane 1 at the lift").toBeCloseTo(140, 9);
    const swapped: Split<K> = { axis: "x", ratio: 0.3, a: { pane: 1 }, b: { axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 2 } } };
    expect(layoutSplitTree(swapped, area, host).panes.get(1)!.width, "a least size by place: the stored ratio gives pane 1, first, 120").toBeCloseTo(120, 9);
    const r = layOutChange<Tree, K>({ split: swapped }, before, host);
    expect(r.short, "a least size by place: the swap fits").toBeNull();
    expect(r.panes.get(1)!.width, "a least size by place: pane 1, first, is owed its least size there (140), read from the changed tree").toBeCloseTo(140, 9);
    expect(r.panes.get(0)!.width, "a least size by place: pane 0, second, keeps its least size there").toBeGreaterThanOrEqual(100 - 1e-6);
  });

  it("an expand: the opening pane in the first place opens to its least size there, and min is asked for the tree as it came, each pane once per tree", () => {
    // 200 x 400: (pane 0 over pane 1) over pane 2, the root at 0.1; chrome floors (28), no gap. Pane 0 has a 200 px
    // pin along y and box 56 high; in the first place it asks 40 more, 96. The root gives the top only its floors, 28
    // each: pane 0 is stored at its bar. It opens to 96, its least size in the first place (its box alone would be 56).
    const box = new Map<K, Size>([
      [0, { width: 40, height: 56 }],
      [1, { width: 40, height: 40 }],
      [2, { width: 40, height: 60 }],
    ]);
    const split: Split<K> = { axis: "y", ratio: 0.1, a: { axis: "y", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
    const area = { x: 0, y: 0, width: 200, height: 400 };
    const { min, asked } = recording(box);
    const host = {
      ops,
      area,
      gap: 0,
      handle: 0,
      min,
      floor: (): MinLength => ({ min: 28, net: false }),
      fixed: (child: Split<K>, axis: "x" | "y") => ("pane" in child && child.pane === 0 && axis === "y" ? { length: 200, keep: false } : undefined),
    };
    const stored = layoutSplitTree(split, area, host).panes;
    expect(stored.get(0)!.height, "an expand by place: pane 0 stored at its bar").toBeCloseTo(28, 9);
    asked.clear();
    const given: Tree = { split };
    const e = layOutExpand<Tree, K>(given, new Map([[0, { axis: "y" as const, length: stored.get(0)!.height }]]), host);
    expect(e.refused, "an expand by place: it opens").toBeNull();
    expect(e.panes.get(0)!.height, "an expand by place: pane 0 opens to its least size in the first place (96), never above it").toBeCloseTo(96, 9);
    expect(e.panes.get(1)!.height, "an expand by place: pane 1 keeps its least size").toBeGreaterThanOrEqual(40 - 1e-6);
    expect(e.panes.get(2)!.height, "an expand by place: pane 2 keeps its least size").toBeGreaterThanOrEqual(60 - 1e-6);
    // Asked for the tree as it came (and the one the written tree's split returns), each pane once per tree.
    expect(asked.has(split), "an expand by place: min is asked for the tree as it came").toBe(true);
    for (const [tree, byPane] of asked) {
      expect(tree === split || tree === ops.split(e.tree), "an expand by place: min is asked only for the tree as it came or the written one").toBe(true);
      for (const [pane, times] of byPane) expect(times, `an expand by place: min is asked pane ${pane} once per tree`).toBe(1);
    }
  });
});

describe("Once per tree under a fold", () => {
  it("layoutSplitTree under a fold, given a raw min: each pane is asked once per tree, across every layout the fold makes", () => {
    // The seeded scenes, each laid out on its own under a fold whose floors fold some splits, with a pin here and there
    // (a pin reads least sizes). A raw `min`, not wrapped by the caller.
    let layouts = 0;
    let asks = 0;
    for (const s of scenes(14612, 60)) {
      const { min, asked } = recording(s.box);
      const o = s.options(min);
      const order = panesOf(s.tree.split);
      layoutSplitTree(s.tree.split, o.area, { ...o, fold: { floor: () => 120, spine: 14, order } });
      layouts++;
      for (const byPane of asked.values()) {
        for (const [pane, times] of byPane) {
          asks++;
          expect(times, `once per tree under a fold: pane ${pane} asked once`).toBe(1);
        }
      }
    }
    expect(layouts, "once per tree under a fold: layouts").toBe(60);
    // Measured at the time of the change: 44 panes asked.
    expect(asks, "once per tree under a fold: panes asked").toBeGreaterThan(22);
  });
});
