/**
 * ./tiling, a change's write (`layOutChange`): a split laid out with no extent (its whole room taken by a kept
 * sibling) reads no ratio, so the change never writes one there: a ratio a person set stays as set.
 * docs/placement.md, *A change that fits*.
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import { layOutChange, layoutSplitTree, splitTreeOps, type FixedLength, type MinLength, type Split, type SplitFold, type StackedSplit } from "../src/tiling";

type K = number;
const ops = splitTreeOps<K>();

/**
 * 400 x 400. The top row is S (panes 0 | 1, ratio 0.3) beside pane 2, kept at 400 px: S is laid out at 0 px wide.
 * Pane 3 below is owed 200 px high; the change sets the root to 0.8, which leaves it 80, so the change solves. With
 * `fold`, under a fold.
 */
function noExtent(fold?: SplitFold<K>) {
  {
    const box = new Map<K, Size>([
      [0, { width: 28, height: 28 }],
      [1, { width: 28, height: 28 }],
      [2, { width: 400, height: 28 }],
      [3, { width: 400, height: 200 }],
    ]);
    const S: Split<K> = { id: "S", axis: "x", ratio: 0.3, a: { pane: 0 }, b: { pane: 1 } };
    const at = (root: number): Split<K> => ({ id: "root", axis: "y", ratio: root, a: { id: "top", axis: "x", ratio: 0.5, a: S, b: { pane: 2 } }, b: { pane: 3 } });
    const area: Rect = { x: 0, y: 0, width: 400, height: 400 };
    const host = {
      ops,
      area,
      gap: 0,
      handle: 0,
      min: (k: K): Size => box.get(k)!,
      floor: (): MinLength => ({ min: 28, net: false }),
      fixed: (child: Split<K>, axis: "x" | "y"): FixedLength | undefined => ("pane" in child && child.pane === 2 && axis === "x" ? { length: 400, keep: true } : undefined),
      ...(fold ? { fold } : {}),
    };
    const laidBefore = layoutSplitTree(at(0.5), area, host);
    const before = laidBefore.panes;
    expect(laidBefore.folds, "no extent: nothing folds").toEqual([]);
    expect(before.get(0)!.width, "no extent: S is laid out at 0 px wide").toBe(0);
    expect(before.get(3)!.height, "no extent: pane 3 before the change").toBeCloseTo(200, 9);
    const r = layOutChange<StackedSplit<K>, K>({ split: at(0.8) }, before, host);
    expect(r.short, "no extent: the change fits").toBeNull();
    expect(r.panes.get(3)!.height, "no extent: pane 3 keeps what it is owed").toBeGreaterThanOrEqual(200 - 1e-6);
    const written = r.tree.split as Split<K> & { a: { a: Split<K> & { ratio?: number } } };
    expect(written.a.a.ratio, "no extent: a split laid out at no extent keeps the ratio set by hand").toBe(0.3);
  }
}

describe("A split with no extent keeps its ratio", () => {
  it("a change that solves leaves the ratio of a split laid out at no extent as it was set", () => noExtent());
  it("under a fold where nothing folds, the same: a kept split laid out at no extent keeps its ratio", () => noExtent({ floor: () => 0, spine: 14, order: [0, 1, 2, 3] }));
});
