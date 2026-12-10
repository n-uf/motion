/** ./tiling, minimum floors and fixed lengths: the options of `layoutSplit` and `layoutSplitTree` read per split. */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import { layoutSplit, layoutSplitTree, type Split } from "../src/tiling";
import { fitExtentBySearch, randomTree, seeded, unsound } from "./tiling-fixture";

const AREA: Rect = { x: 0, y: 0, width: 1000, height: 600 };
const leaf = <K>(pane: K): Split<K> => ({ pane });
const pair = (extra: object = {}): Split<string> => ({ id: "s", a: leaf("a"), b: leaf("b"), axis: "x", ...extra });
/** The length a pane is fixed to, by name. */
const fixedBy = (lengths: Record<string, { length: number; keep?: boolean }>) => (child: Split<string>) => ("pane" in child ? lengths[child.pane] : undefined);

describe("minimum floors", () => {
  it("a ratio under the floor is raised to it: 0.02 of 1000 with a floor of 40, the net off, a gutter of 10", () => {
    const l = layoutSplit(pair({ ratio: 0.02 }), AREA, { gap: 10, floor: () => ({ min: 40, net: false }) });
    // A floor is a landed length: the side lands at 40, the gutter after it.
    expect(l.get("a")!.width).toBeCloseTo(40, 9);
    expect(l.get("b")!.x).toBeCloseTo(50, 9);
  });

  it("the net keeps a ratio within 0.05..0.95 unless a side says net: false", () => {
    const floor = (net: boolean) => () => ({ min: 40, net });
    expect(layoutSplit(pair({ ratio: 0.02 }), AREA, { gap: 10, floor: floor(true) }).get("a")!.width).toBeCloseTo(45, 9);
    expect(layoutSplit(pair({ ratio: 0.02 }), AREA, { gap: 10, floor: () => ({ min: 40 }) }).get("a")!.width).toBeCloseTo(45, 9);
    expect(layoutSplit(pair({ ratio: 0.99 }), AREA, { gap: 10, floor: floor(true) }).get("b")!.width).toBeCloseTo(45, 9);
    // One side off turns the net off for the split: the floor of 40 lands.
    const mixed = layoutSplit(pair({ ratio: 0.02 }), AREA, { gap: 10, floor: (child) => ("pane" in child && child.pane === "b" ? { min: 40, net: false } : { min: 40 }) });
    expect(mixed.get("a")!.width).toBeCloseTo(40, 9);
  });

  it("each side has its own floor", () => {
    const l = layoutSplit(pair({ ratio: 0.1 }), AREA, { gap: 10, floor: (child) => ({ min: "pane" in child && child.pane === "a" ? 300 : 100, net: false }) });
    expect(l.get("a")!.width).toBeCloseTo(300, 9);
    const high = layoutSplit(pair({ ratio: 0.95 }), AREA, { gap: 10, floor: (child) => ({ min: "pane" in child && child.pane === "a" ? 300 : 100, net: false }) });
    expect(high.get("b")!.width).toBeCloseTo(100, 9);
  });

  it("floors that cannot both fit (a short room): the ratio decides between what each floor leaves the other", () => {
    // Floors of 60 in 90 px: each side between 30 and 60; ratio 0.9 puts the first at 85, held at 60.
    const l = layoutSplit(pair({ ratio: 0.9 }), { x: 0, y: 0, width: 100, height: 50 }, { gap: 10, floor: () => ({ min: 60, net: false }) });
    expect([l.get("a")!.width, l.get("b")!.x]).toEqual([60, 70]);
    // With the net on, the same: ratio 0.2 puts the first at 15, held at 30.
    expect(layoutSplit(pair({ ratio: 0.2 }), { x: 0, y: 0, width: 100, height: 50 }, { gap: 10, floor: () => ({ min: 60 }) }).get("a")!.width).toBe(30);
    // Unequal floors: the ratio's 85 lies between 90 − 40 and 180.
    const unequal = layoutSplit(pair({ ratio: 0.9 }), { x: 0, y: 0, width: 100, height: 50 }, { gap: 10, floor: (c) => ({ min: "pane" in c && c.pane === "a" ? 180 : 40, net: false }) });
    expect(unequal.get("a")!.width).toBeCloseTo(85, 9);
  });

  it("a split shorter than its gutter lays both sides at no size, the second at its end", () => {
    const l = layoutSplit(pair({ ratio: 0.3 }), { x: 0, y: 0, width: 4, height: 50 }, { gap: 10, floor: () => ({ min: 0.4, net: false }) });
    expect([l.get("a")!.width, l.get("b")!.width, l.get("b")!.x]).toEqual([0, 0, 4]);
  });

  it("is asked of each split's two direct children, with the axis in effect and the split", () => {
    const seen: string[] = [];
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c") } };
    layoutSplit(tree, { x: 0, y: 0, width: 1000, height: 400 }, {
      floor: (child, axis, split) => {
        seen.push(`${"pane" in child ? child.pane : "split"}:${axis}:${split === tree ? "root" : "inner"}`);
        return { min: 0 };
      },
    });
    expect(seen).toEqual(["a:x:root", "split:x:root", "b:x:inner", "c:x:inner"]);
  });

  it("with no floor option the ratio is only clamped to 0..1: no net", () => {
    expect(layoutSplit(pair({ ratio: 0.02 }), AREA, { gap: 10 }).get("a")!.width).toBeCloseTo(15, 9);
  });

  it("a split's own gap and the handle count in the room the floors are measured against", () => {
    const l = layoutSplit(pair({ ratio: 0.02, gap: 16 }), AREA, { gap: 10, handle: 4, floor: () => ({ min: 40, net: false }) });
    // gutter 20: the side lands at its floor and the second starts a whole gutter after it.
    expect(l.get("a")!.width).toBeCloseTo(40, 9);
    expect(l.get("b")!.x).toBeCloseTo(60, 9);
  });
});

describe("fixed lengths along a split", () => {
  it("a fixed first child takes its length, the gutter is reserved, the sibling fills the rest", () => {
    const l = layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 6, handle: 4, fixed: fixedBy({ a: { length: 200 } }) });
    expect(l.get("a")).toEqual({ x: 0, y: 0, width: 200, height: 600 });
    expect(l.get("b")).toEqual({ x: 210, y: 0, width: 790, height: 600 });
  });

  it("a fixed second child sits at the end", () => {
    const l = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ b: { length: 150 } }) });
    expect(l.get("a")).toEqual({ x: 0, y: 0, width: 840, height: 600 });
    expect(l.get("b")).toEqual({ x: 850, y: 0, width: 150, height: 600 });
  });

  it("a length that is not positive falls back to the ratio; one past the room takes the room", () => {
    for (const length of [0, -5, Number.NaN]) {
      const l = layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 10, fixed: fixedBy({ a: { length } }) });
      expect(l.get("a")!.width).toBeCloseTo(295, 9);
    }
    for (const length of [990, 1200]) {
      const l = layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 10, fixed: fixedBy({ a: { length } }) });
      expect([l.get("a")!.width, l.get("b")!.width]).toEqual([990, 0]);
    }
    expect(layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 10, fixed: fixedBy({ a: { length: 989 } }) }).get("a")!.width).toBe(989);
  });

  it("with two fixed children the first wins and the second fills; an unusable first lets the second decide; a kept one decides", () => {
    const both = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200 }, b: { length: 300 } }) });
    expect([both.get("a")!.width, both.get("b")!.width]).toEqual([200, 790]);
    const first = layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 10, fixed: fixedBy({ a: { length: 0 }, b: { length: 300 } }) });
    expect([first.get("a")!.width, first.get("b")!.width]).toEqual([690, 300]);
    const keepOne = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200, keep: true }, b: { length: 300 } }) });
    expect(keepOne.get("b")!.width).toBe(790);
    const keepSecond = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200 }, b: { length: 300, keep: true } }) });
    expect([keepSecond.get("a")!.width, keepSecond.get("b")!.width]).toEqual([690, 300]);
  });

  it("with two fixed children that both keep, each keeps its own length and the rest stays empty", () => {
    const l = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200, keep: true }, b: { length: 300, keep: true } }) });
    expect(l.get("a")).toEqual({ x: 0, y: 0, width: 200, height: 600 });
    expect(l.get("b")).toEqual({ x: 210, y: 0, width: 300, height: 600 });
    // A keep without a usable length is a fixed child like any other: the first wins.
    const unusable = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200, keep: true }, b: { length: 0, keep: true } }) });
    expect(unusable.get("b")).toEqual({ x: 210, y: 0, width: 790, height: 600 });
  });

  it("works down y, and is asked with the axis in effect", () => {
    const axes: string[] = [];
    const l = layoutSplit({ a: leaf("a"), b: leaf("b") }, { x: 0, y: 0, width: 300, height: 500 }, {
      gap: 8,
      fixed: (child, axis) => {
        axes.push(axis);
        return "pane" in child && child.pane === "a" ? { length: 120 } : undefined;
      },
    });
    expect(axes).toEqual(["y", "y"]);
    expect(l.get("b")).toEqual({ x: 0, y: 128, width: 300, height: 372 });
  });

  it("reports the boundary as a ratio, the middle of the gutter over the extent, and no divider", () => {
    const { splits } = layoutSplitTree(pair({ ratio: 0.3 }), AREA, { gap: 6, handle: 4, fixed: fixedBy({ a: { length: 200 } }) });
    expect(splits.get("s")).toEqual({ rect: AREA, axis: "x", ratio: 0.205, divider: null, step: "fixed", needs: null, caps: null });
    const keep = layoutSplitTree(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200, keep: true }, b: { length: 300, keep: true } }) }).splits.get("s")!;
    expect([keep.ratio, keep.divider, keep.step]).toEqual([0.205, null, "kept"]);
    // A length that did not apply leaves the ratio's divider.
    const fell = layoutSplitTree(pair({ ratio: 0.3 }), AREA, { gap: 10, fixed: fixedBy({ a: { length: 0 } }) }).splits.get("s")!;
    expect([fell.ratio, fell.divider, fell.step]).toEqual([0.3, { x: 295, y: 0, width: 10, height: 600 }, "ratio"]);
  });

  it("a fixed length under its pane's floor is raised to the floor; a host that wants it kept reports a floor no larger", () => {
    const raised = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 20 } }), floor: () => ({ min: 300 }) });
    expect(raised.get("a")!.width, "raised to its floor").toBe(300);
    const kept = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 20 } }), floor: (c) => ({ min: "pane" in c && c.pane === "a" ? 20 : 300 }) });
    expect(kept.get("a")!.width, "the host's floor at most its length").toBe(20);
  });
});

describe("fixed lengths across a split", () => {
  it("a child with a fixed cross length takes it at the start of the cross axis", () => {
    const l = layoutSplit(pair({ ratio: 0.3 }), AREA, { gap: 10, fixedAcross: (child) => ("pane" in child && child.pane === "a" ? 100 : undefined) });
    expect(l.get("a")).toEqual({ x: 0, y: 0, width: 295, height: 100 });
    expect(l.get("b")).toEqual({ x: 305, y: 0, width: 695, height: 600 });
    const tall = layoutSplit({ a: leaf("a"), b: leaf("b"), axis: "y" }, AREA, { fixedAcross: (child) => ("pane" in child && child.pane === "b" ? 250 : undefined) });
    expect(tall.get("b")).toEqual({ x: 0, y: 300, width: 250, height: 300 });
  });

  it("an unusable length is ignored, and it combines with a fixed length along", () => {
    for (const across of [0, -4, Number.NaN, Number.POSITIVE_INFINITY]) expect(layoutSplit(pair(), AREA, { fixedAcross: () => across }).get("a")!.height).toBe(600);
    const l = layoutSplit(pair(), AREA, { gap: 10, fixed: fixedBy({ a: { length: 200 } }), fixedAcross: () => 90 });
    expect([l.get("a")!, l.get("b")!]).toEqual([{ x: 0, y: 0, width: 200, height: 90 }, { x: 210, y: 0, width: 790, height: 90 }]);
  });

  it("a cross length given to a split narrows what it lays its sides out in", () => {
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "y" }, axis: "x" };
    const l = layoutSplit(tree, AREA, { fixedAcross: (child) => ("pane" in child ? undefined : 200) });
    expect(l.get("b")).toEqual({ x: 500, y: 0, width: 500, height: 100 });
  });
});

/**
 * The ratio step and the squeeze, written out again from the rule, apart from the layout's code: the net raises each
 * need to 5 % of the extent less half the gutter; needs that fit clamp the ratio so each side lands at its need; in a
 * short room (needs that don't fit) the ratio still decides, between what each need leaves the other; an extent under
 * the gutter gives both sides 0. Returns the first side's length and the ratio in effect.
 */
function ruled(ratio: number | undefined, extent: number, gutter: number, needA: number, needB: number, net: boolean): { a: number; ratio: number } {
  if (extent < gutter) return { a: 0, ratio: 0.5 };
  const r0 = ratio === undefined || !Number.isFinite(ratio) ? 0.5 : Math.min(1, Math.max(0, ratio));
  const raise = net ? Math.max(0, 0.05 * extent - gutter / 2) : 0;
  const [nA, nB] = [Math.max(needA, raise), Math.max(needB, raise)];
  const room = extent - gutter;
  if (nA + nB > room + 1e-9 * extent) {
    const a = Math.min(room, Math.max(0, room - nB, Math.min(nA, extent * r0 - gutter / 2)));
    return { a, ratio: (a + gutter / 2) / extent };
  }
  const r = Math.min(Math.max(r0, (nA + gutter / 2) / extent), Math.max((nA + gutter / 2) / extent, 1 - (nB + gutter / 2) / extent));
  return { a: Math.max(0, extent * r - gutter / 2), ratio: r };
}

describe("floors and fixed lengths, seeded sweeps", () => {
  it("every split lands each side at its need, its ratio clamped between them, or in a short room between what each need leaves: against the rule written apart", () => {
    const rnd = seeded(71);
    let squeezed = 0;
    for (let i = 0; i < 300; i++) {
      const n = 2 + Math.floor(rnd() * 8);
      const tree = randomTree(rnd, n, { id: 1, gap: 0.3 });
      const floors = new WeakMap<object, { min: number; net: boolean }>();
      const floor = (child: Split<number>) => {
        let f = floors.get(child);
        if (!f) floors.set(child, (f = { min: Math.floor(rnd() * 120), net: rnd() < 0.5 }));
        return f;
      };
      const gap = Math.floor(rnd() * 12);
      const handle = Math.floor(rnd() * 5);
      const area: Rect = { x: 3, y: 7, width: 150 + rnd() * 1500, height: 100 + rnd() * 900 };
      const { panes, splits } = layoutSplitTree(tree, area, { gap, handle, floor });
      expect(unsound([...panes.values()], area)).toEqual([]);
      const gutterOf = (s: Exclude<Split<number>, { pane: number }>) => (s.gap ?? gap) + handle;
      // The need of a node along `axis` as a split that runs along it measures it: its floor, and a nested split's sides.
      const need = (node: Split<number>, axis: "x" | "y"): number => {
        const own = floor(node).min;
        if ("pane" in node || node.axis === undefined) return own;
        // Along its axis a nested split needs its sides and gutter, and with its net on room for the net's 5 % as well.
        if (node.axis === axis) return Math.max(own, fitExtentBySearch(need(node.a, axis), need(node.b, axis), gutterOf(node), floor(node.a).net && floor(node.b).net));
        return Math.max(own, need(node.a, axis), need(node.b, axis));
      };
      const lengthOf = (node: Split<number>, axis: "x" | "y") => {
        const r = "pane" in node ? panes.get(node.pane)! : splits.get(node.id!)!.rect;
        return axis === "x" ? r.width : r.height;
      };
      const walk = (node: Split<number>): void => {
        if ("pane" in node) return;
        const s = splits.get(node.id!)!;
        const extent = s.axis === "x" ? s.rect.width : s.rect.height;
        const [needA, needB] = [need(node.a, s.axis), need(node.b, s.axis)];
        expect(s.needs, "the needs it reports").toEqual([expect.closeTo(needA, 6), expect.closeTo(needB, 6)]);
        const want = ruled(node.ratio, extent, gutterOf(node), needA, needB, floor(node.a).net && floor(node.b).net);
        if (s.step === "squeezed") squeezed++;
        expect(s.ratio, "the ratio in effect").toBeCloseTo(want.ratio, 9);
        expect(lengthOf(node.a, s.axis), "the first side's length").toBeCloseTo(want.a, 6);
        walk(node.a);
        walk(node.b);
      };
      walk(tree);
    }
    expect(squeezed, "the sweep reaches the squeeze").toBeGreaterThan(20);
  });

  it("with fixed lengths along and across the layout stays sound, and a fixed child that leaves its sibling its need has its length", () => {
    const rnd = seeded(73);
    for (let i = 0; i < 300; i++) {
      const n = 2 + Math.floor(rnd() * 7);
      const tree = randomTree(rnd, n, { id: 1 });
      const lengths = new WeakMap<object, number>();
      const along = (child: Split<number>) => {
        if (!lengths.has(child)) lengths.set(child, rnd() < 0.3 ? 20 + Math.floor(rnd() * 300) : 0);
        const length = lengths.get(child)!;
        return length > 0 ? { length } : undefined;
      };
      const area: Rect = { x: 0, y: 0, width: 300 + rnd() * 1200, height: 300 + rnd() * 700 };
      const gap = Math.floor(rnd() * 10);
      const { panes: l, splits } = layoutSplitTree(tree, area, { gap, fixed: along, floor: () => ({ min: 20 }) });
      expect(unsound([...l.values()], area)).toEqual([]);
      // The root: when its first child is fixed and leaves the second its need, that child spans exactly its length.
      if (!("pane" in tree) && "pane" in tree.a) {
        const length = along(tree.a)?.length;
        const root = splits.get(tree.id!)!;
        const x = root.axis === "x";
        if (length && length + gap + root.needs![1] <= (x ? area.width : area.height)) expect(x ? l.get(tree.a.pane)!.width : l.get(tree.a.pane)!.height).toBe(length);
      }
    }
  });
});
