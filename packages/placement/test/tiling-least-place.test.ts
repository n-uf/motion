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

/** A `min` by the place rule that records every ask: by tree, then pane, how many times. */
function recording(box: ReadonlyMap<K, Size>) {
  const asked = new Map<Split<K>, Map<K, number>>();
  const min = (pane: K, tree: Split<K>): Size => {
    let byPane = asked.get(tree);
    if (!byPane) asked.set(tree, (byPane = new Map()));
    byPane.set(pane, (byPane.get(pane) ?? 0) + 1);
    return leastAt(box, pane, tree);
  };
  return { min, asked };
}

const placesOf = (tree: Tree, subject: K): TilingHeld<K>[] =>
  panesOf(tree.split)
    .filter((k) => k !== subject)
    .flatMap((at): TilingHeld<K>[] => [{ kind: "swap", at }, ...SIDES.map((side): TilingHeld<K> => ({ kind: "beside", at, side }))]);

describe("A least size that depends on place", () => {
  it("over seeded drags: every pane is owed its least size in the changed tree, the refusal names that, and min is asked for the tree being laid out, each pane once per tree", () => {
    let changes = 0;
    let moved = 0;
    let movedJudged = 0;
    for (const s of scenes(14611, 90)) {
      for (const subject of panesOf(s.tree.split)) {
        const { min, asked } = recording(s.box);
        const drag = tilingDrag(s.tree, { kind: "pane", pane: subject }, s.options(min));
        const liftTree = s.tree.split!;
        for (const held of placesOf(s.tree, subject)) {
          const a = drag.after(held);
          if (a.refusal && a.refusal.code !== "fit") continue;
          const sub = { kind: "pane", pane: subject } as const;
          if (held.kind !== "swap" && held.kind !== "beside") continue;
          const changed = ops.normalize!(held.kind === "swap" ? ops.swap(s.tree, sub, held.at) : ops.beside(drag.base.tree, sub, held.at, held.side, { kind: "half" })).split!;
          changes++;
          // What each pane is owed: its least size in the changed tree, or its size at the lift where that is smaller.
          const owed = (k: K): Size => {
            const least = leastAt(s.box, k, changed);
            const r = drag.lift.layout.get(k);
            return r ? { width: Math.min(least.width, r.width), height: Math.min(least.height, r.height) } : least;
          };
          const movesLeast = panesOf(changed).some((k) => {
            const before = leastAt(s.box, k, liftTree);
            const after = leastAt(s.box, k, changed);
            return before.width !== after.width;
          });
          if (movesLeast) moved++;
          if (a.refusal) {
            expect(a.refusal.needs, "a least size by place: the refusal names what the pane is owed in the changed tree").toBeCloseTo(owed(a.refusal.pane)[a.refusal.dimension], 9);
            continue;
          }
          if (movesLeast) movedJudged++;
          for (const [k, r] of a.layout) {
            const o = owed(k);
            expect(under(r.width, o.width) || under(r.height, o.height), `a least size by place: pane ${k} keeps what it is owed in the changed tree`).toBe(false);
          }
        }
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
    // An expand reads `min` the same way, through the same options.
    const e = layOutExpand<Tree, K>({ split: swapped }, new Map(), host);
    expect(e.refused, "a least size by place: an expand with nothing to open refuses nothing").toBeNull();
  });
});
