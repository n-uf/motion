/**
 * ./tiling, one net policy (`SplitOptions.net`) with a fold and without: `fold-identity-when-unfolded`, a fold that folds
 * nothing changes nothing; the policy's three values; and `fold: undefined` is no fold wherever a fold is refused.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import { dropFits, layOutChange, layOutExpand, layoutSplitTree, panesOf, splitLeast, splitNeed, splitTreeOps, type FoldingSplitOptions, type MinLength, type Split, type SplitFold, type SplitLayout, type SplitOptions } from "../src/tiling";
import { randomTree, seeded, uniform } from "./tiling-fixture";

type Node = Split<number>;

/** What a host sees of a layout but `needs`, which under a fold are the pair the fold chose. */
const drawn = (l: SplitLayout<number>) => ({ panes: [...l.panes], splits: [...l.splits].map(([id, { needs: _needs, ...rest }]) => [id, rest]) });

interface Case {
  readonly tree: Node;
  readonly area: Rect;
  readonly options: SplitOptions<number>;
  readonly fold: SplitFold<number>;
}

/** Seeded trees with an axis on every split, laid out under each policy, with floors or none; fold floors at the floors, or 1 px. */
function* cases(seed: number, count: number): Generator<Case> {
  const rnd = seeded(seed);
  const nets = [undefined, "floors", "always", "off"] as const;
  for (let i = 0; i < count; i++) {
    const tree = randomTree(rnd, 1 + Math.floor(rnd() * 7), { axis: 1, id: 1, gap: 0.2, master: 0.1 });
    const floors = new Map(panesOf(tree).map((k) => [k, { x: 20 + rnd() * 120, y: 20 + rnd() * 120 }]));
    const floored = rnd() < 0.5;
    const net = nets[i % 4];
    const floor = (node: Node, axis: "x" | "y"): MinLength => ({ min: "pane" in node ? floors.get(node.pane)![axis] : 0, ...(i % 5 === 0 ? { net: false } : {}) });
    yield {
      tree,
      area: { x: 3, y: 4, width: 150 + rnd() * 1800, height: 120 + rnd() * 1200 },
      options: { gap: Math.floor(rnd() * 9), handle: rnd() < 0.3 ? 4 : 0, ...(net ? { net } : {}), ...(floored ? { floor } : {}) },
      fold: { floor: (node, axis) => (floored ? floor(node, axis).min : 1), spine: 14, order: panesOf(tree) },
    };
  }
}

describe("fold-identity-when-unfolded", () => {
  it("where nothing folds and every pane already has its fold floor, the layout is the one without the fold, to the bit", () => {
    let same = 0;
    let bare = 0;
    let hairline = 0;
    for (const { tree, area, options, fold } of cases(5, 4000)) {
      const folding = layoutSplitTree(tree, area, { ...options, fold });
      if (folding.folds.length > 0) continue;
      const plain = layoutSplitTree(tree, area, { ...options, fold: undefined });
      // A pane under its fold floor is what the fold moves: it holds the floors, folding or not.
      if (![...plain.panes].every(([k, r]) => r.width >= fold.floor({ pane: k }, "x", null) && r.height >= fold.floor({ pane: k }, "y", null))) continue;
      expect(drawn(folding), "fold-identity-when-unfolded: the panes and splits").toEqual(drawn(plain));
      expect([...folding.spines], "fold-identity-when-unfolded: no spines").toEqual([]);
      same++;
      if (!options.floor) bare++;
      if (!options.floor && options.net !== "always" && [...plain.splits.values()].some((s) => s.ratio < 0.05 || s.ratio > 0.95)) hairline++;
    }
    expect(same, "fold-identity-when-unfolded: layouts compared").toBeGreaterThan(2500);
    expect(bare, "fold-identity-when-unfolded: with no floor").toBeGreaterThan(1200);
    // The case the net used to move under a fold: a ratio past 5 % with no floor.
    expect(hairline, "fold-identity-when-unfolded: with a hairline ratio and no floor").toBeGreaterThan(100);
  });

  it("the needs and the least of a tree are the same with `fold: undefined` spread in, and refuse a fold", () => {
    for (const { tree, options, fold } of cases(6, 300)) {
      const spread: FoldingSplitOptions<number> = { ...options, fold: undefined };
      for (const axis of ["x", "y"] as const) {
        expect(splitNeed(tree, axis, spread), "fold-identity-when-unfolded: splitNeed").toBe(splitNeed(tree, axis, options));
        expect(splitLeast(tree, axis, { ...spread, min: uniform(30) }), "fold-identity-when-unfolded: splitLeast").toBe(splitLeast(tree, axis, { ...options, min: uniform(30) }));
      }
      const folding: FoldingSplitOptions<number> = { ...options, fold };
      expect(() => splitNeed(tree, "x", folding)).toThrow(/splitNeed does not fold a split tree/);
      expect(() => splitLeast(tree, "x", { ...folding, min: uniform(30) })).toThrow(/splitLeast does not fold a split tree/);
    }
    const area: Rect = { x: 0, y: 0, width: 400, height: 300 };
    const rules = { min: uniform(10), side: "left", fold: undefined } as const;
    expect(dropFits(new Map([[1, area], [2, area]]), 1, 2, area, rules).ok, "dropFits takes `fold: undefined`").toBe(true);
  });
});

describe("the net policy", () => {
  const tree: Node = { id: "s", a: { pane: 0 }, b: { pane: 1 }, axis: "x", ratio: 0.02 };
  const area: Rect = { x: 0, y: 0, width: 1000, height: 200 };
  const fold: SplitFold<number> = { floor: () => 1, spine: 14, order: [0] };
  const width = (options: FoldingSplitOptions<number>): number => layoutSplitTree(tree, area, options).panes.get(0)!.width;
  const floor = (): MinLength => ({ min: 10 });

  it.each([
    ["no floor", {}, 20],
    ["no floor, floors", { net: "floors" }, 20],
    ["no floor, always", { net: "always" }, 50],
    ["no floor, off", { net: "off" }, 20],
    ["a floor", { floor }, 50],
    ["a floor, floors", { floor, net: "floors" }, 50],
    ["a floor, always", { floor, net: "always" }, 50],
    ["a floor, off", { floor, net: "off" }, 20],
    ["a floor that says no, always", { floor: () => ({ min: 10, net: false }), net: "always" }, 20],
  ] as const satisfies readonly (readonly [string, SplitOptions<number>, number])[])("%s: the same with a fold and without", (_name, options, want) => {
    expect(width(options), "the policy without a fold").toBe(want);
    expect(width({ ...options, fold }), "the policy with a fold").toBe(want);
  });

  it("a split off the net needs no room for it", () => {
    const uneven = (child: Node): MinLength => ({ min: "pane" in child && child.pane === 0 ? 1 : 500 });
    expect(splitNeed(tree, "x", { floor: uneven }), "with the net, 500 is 95 %").toBeCloseTo(500 / 0.95, 9);
    expect(splitNeed(tree, "x", { floor: uneven, net: "off" })).toBe(501);
  });

  it("a split with no axis still throws under a fold: its floors are counted before its box is known", () => {
    const loose: Node = { a: { pane: 0 }, b: { pane: 1 } };
    expect(() => layoutSplitTree(loose, area, { fold })).toThrow(/needs an axis on every split/);
    expect(layoutSplitTree(loose, area, { fold: undefined }).panes.size).toBe(2);
  });
});

describe("a change's solve holds the net its next layout holds", () => {
  const ops = splitTreeOps<string>();
  const owes = (owed: Readonly<Record<string, number>>) => (pane: string) => ({ width: owed[pane] ?? 0, height: 0 });
  const widths = (panes: ReadonlyMap<string, Rect>): Record<string, number> => Object.fromEntries([...panes].map(([k, r]) => [k, r.width]));

  describe("`net: \"always\"` with no floor: ((A | B) | C) owed 10, 850 and 100 of 1000", () => {
    // A is drawn at the net's 5 % whatever it is owed, so A | B needs 850 / 0.95 px: with C's 100 it still fits.
    const split: Split<string> = { a: { a: { pane: "A" }, b: { pane: "B" }, axis: "x", ratio: 0.5 }, b: { pane: "C" }, axis: "x", ratio: 0.5 };
    const options = { ops, area: { x: 0, y: 0, width: 1000, height: 400 }, gap: 0, net: "always", min: owes({ A: 10, B: 850, C: 100 }) } as const;

    it("a change that fits is not refused", () => {
      const change = layOutChange({ split }, new Map(), options);
      expect(change.short, "the net's 5 % is counted in the solve").toBeNull();
      const { A, B, C } = widths(change.panes);
      expect(A! / (A! + B!), "A is drawn at the net").toBeCloseTo(0.05, 9);
      expect(B, "B has what it is owed").toBeGreaterThanOrEqual(850 - 1e-6);
      expect(C, "C has what it is owed").toBeGreaterThanOrEqual(100 - 1e-6);
      expect(widths(layoutSplitTree(change.tree.split, options.area, options).panes), "the committed tree holds still").toEqual(widths(change.panes));
    });

    it("an expand that fits is not refused", () => {
      const expand = layOutExpand({ split }, new Map([["B", { axis: "x" as const, length: 250 }]]), options);
      expect(expand.refused, "the net's 5 % is counted in the solve").toBeNull();
      expect(expand.short).toBeNull();
      expect(expand.panes.get("B")!.width).toBeGreaterThanOrEqual(850 - 1e-6);
    });
  });

  it.each([
    ["left out", {}, 20],
    ["floors", { net: "floors" }, 20],
    ["off", { net: "off" }, 20],
    ["always", { net: "always" }, 50],
  ] as const satisfies readonly (readonly [string, SplitOptions<string>, number])[])("two master splits side by side, no floor, net %s: a change elsewhere keeps their hairline ratio as laid out", (_name, net, want) => {
    const master = (a: string, b: string): Split<string> => ({ a: { pane: a }, b: { pane: b }, axis: "x", ratio: 0.5, master: {} });
    // Below, L is short of what it is owed, so the change is solved; above, nothing is short.
    const split: Split<string> = {
      a: { a: master("m", "n"), b: master("p", "q"), axis: "x", ratio: 0.02 },
      b: { a: { pane: "L" }, b: { pane: "R" }, axis: "x", ratio: 0.2 },
      axis: "y",
      ratio: 0.5,
    };
    const options = { ops, area: { x: 0, y: 0, width: 1000, height: 400 }, gap: 0, min: owes({ L: 300 }), ...net };
    const hairline = (panes: ReadonlyMap<string, Rect>): number => panes.get("m")!.width + panes.get("n")!.width;
    expect(hairline(layoutSplitTree(split, options.area, options).panes), "as stored").toBeCloseTo(want, 9);
    const change = layOutChange({ split }, new Map(), options);
    expect(change.short).toBeNull();
    expect(change.panes.get("L")!.width, "the change was solved").toBeCloseTo(300, 9);
    expect(hairline(change.panes), "the master splits stay where they were").toBeCloseTo(want, 9);
  });
});
