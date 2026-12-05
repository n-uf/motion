/**
 * ./tiling, the fold's steps and count rule by example and as properties: the count rule keeps the pair with the most
 * panes and folds only for strictly more; the middle chooses between equal pairs; a step list is a frontier whose
 * last step is the all-open need; pins are read through `fixed` along and `fixedAcross` across, at 1 px or more; a
 * rail is reached as drawn; a pane that shows nothing counts 0; the memo is keyed by what the steps read and never by
 * the order. Key-based trees, the steps' own module (src/tiling/fold-steps.ts).
 */
import { describe, expect, it } from "vitest";
import type { Axis, Side } from "../src/side";
import type { FixedLength, Split, SplitOptions } from "../src/tiling";
import type { SplitFold } from "../src/tiling/fold";
import { bestKeptPair, countRule, FoldSteps, leastKeeping, type FoldStep } from "../src/tiling/fold-steps";
import { randomTree, seeded } from "./tiling-fixture";

type Node = Split<number>;
const step = (length: number, panes: number): FoldStep => ({ length, panes });
const pane = (key: number): Node => ({ pane: key });
const x = (a: Node, b: Node, extra: object = {}): Node => ({ a, b, axis: "x", ratio: 0.5, ...extra });
const y = (a: Node, b: Node, extra: object = {}): Node => ({ a, b, axis: "y", ratio: 0.5, ...extra });
const NONE: ReadonlySet<Side> = new Set<Side>();

/** A host: floors by pane key (a split node, a master split, by 180), pins by node, gap 14, handle 8, spine 20. */
function host(
  tree: Node,
  {
    floors = new Map<number, number>(),
    pins = new Map<Node, Partial<Record<Axis, number>>>(),
    across = new Map<Node, Partial<Record<Axis, number>>>(),
    empty = new Set<number>(),
    spine = 20,
    floor,
  }: {
    floors?: Map<number, number>;
    pins?: Map<Node, Partial<Record<Axis, number>>>;
    across?: Map<Node, Partial<Record<Axis, number>>>;
    empty?: Set<number>;
    spine?: number;
    floor?: SplitFold<number>["floor"];
  } = {},
): FoldSteps<number> {
  const options: SplitOptions<number> = {
    gap: 14,
    handle: 8,
    fixed: (child, axis): FixedLength | undefined => {
      const length = pins.get(child)?.[axis];
      return length === undefined ? undefined : { length };
    },
    fixedAcross: (child, axis) => across.get(child)?.[axis],
  };
  const fold: SplitFold<number> = {
    floor: floor ?? ((node) => ("pane" in node ? (floors.get(node.pane) ?? 180) : 180)),
    spine,
    order: [],
    weight: (key) => (empty.has(key) ? 0 : 1),
  };
  return new FoldSteps(tree, options, fold);
}

describe("the count rule", () => {
  it("keeps the pair of side steps with the most panes that fits", () => {
    const kept = bestKeptPair([step(100, 1), step(300, 2)], [step(100, 1)], 420, 10, 205);
    expect(kept, "the pair with the most panes").toEqual({ panes: 3, a: 300, b: 100 });
    expect(bestKeptPair([step(300, 1)], [step(200, 1)], 400, 10, 195), "no pair fits").toBeNull();
  });

  it("the middle chooses between pairs that keep as many panes", () => {
    const a = [step(100, 1), step(200, 2)];
    const b = [step(100, 1), step(200, 2)];
    expect(bestKeptPair(a, b, 350, 0, 210)?.a, "the middle chooses: the range that holds 210").toBe(200);
    expect(bestKeptPair(a, b, 350, 0, 140)?.a, "the middle chooses: the range that holds 140").toBe(100);
  });

  it("folds only where folding keeps strictly more panes, or no pair fits", () => {
    const a = [step(180, 1)];
    const b = [step(180, 1)];
    expect(countRule(a, b, [step(214, 2)], 400, 22, 189), "a tie stays open").toEqual({ panes: 2, a: 180, b: 180 });
    expect(countRule(a, b, [step(214, 3)], 400, 22, 189), "strictly more folds").toBe("fold");
    expect(countRule(a, b, [step(214, 1)], 300, 22, 139), "no pair fits: it folds").toBe("fold");
    expect(countRule(a, b, [step(500, 3)], 400, 22, 189), "a folded step longer than the extent does not count").toEqual({ panes: 2, a: 180, b: 180 });
  });

  it("leastKeeping: the least length that keeps as many panes as the steps no longer than a length", () => {
    const steps = [step(100, 1), step(250, 2), step(400, 3)];
    expect(leastKeeping(steps, 300), "the least length that keeps them").toBe(250);
    expect(leastKeeping(steps, 400), "at a step's own length").toBe(400);
    expect(leastKeeping(steps, 50), "no step fits: the length itself").toBe(50);
  });
});

describe("the steps of a split tree", () => {
  it("a pane: one step, its floor (at least 1 px) and its weight", () => {
    const tree = x(pane(0), pane(1));
    const steps = host(tree, { floors: new Map([[0, 0.25]]), empty: new Set([1]) });
    expect(steps.steps(pane(0), "x", tree, NONE), "a floor under 1 px: at least 1 px").toEqual([step(1, 1)]);
    expect(steps.steps({ pane: 1 }, "x", tree, NONE), "a pane that shows nothing counts 0").toEqual([step(180, 0)]);
  });

  it("a row of two: kept at both floors and a gutter, folded at the larger floor and a spine", () => {
    const tree = x(pane(0), pane(1));
    // Kept: 180 + 22 + 180. Folded: either side open with the other's spine and the gap, 180 + 20 + 14.
    expect(host(tree).steps(tree, "x", null, NONE), "a row of two").toEqual([step(214, 1), step(382, 2)]);
    expect(host(tree).steps(tree, "y", null, NONE), "a row of two, across").toEqual([step(180, 2)]);
  });

  it("a spine on a rail costs nothing", () => {
    const tree = x(pane(0), pane(1));
    // Both edges rails: either spine joins one, so a fold takes no room.
    expect(host(tree).steps(tree, "x", null, new Set<Side>(["left", "right"]), "folded"), "a spine on a rail costs nothing").toEqual([step(180, 1)]);
  });

  it("a master split is one pane: its floor and the weight of its panes", () => {
    const master: Node = { a: pane(0), b: x(pane(1), pane(2)), axis: "x", ratio: 0.5, master: { count: 1 } };
    const tree = y(master, pane(3));
    const steps = host(tree, { empty: new Set([2]) });
    expect(steps.steps(master, "y", tree, NONE), "a master split is one pane").toEqual([step(180, 2)]);
  });

  it("a split pinned along keeps its steps up to the pin, read through fixed", () => {
    const inner = x(pane(1), pane(2));
    const tree = x(inner, pane(3));
    const floors = new Map([[1, 100]]);
    // Free: folded 214 (pane 2 open, 180 + 34), kept 100 + 22 + 180.
    expect(host(tree, { floors }).steps(inner, "x", tree, NONE), "a free split").toEqual([step(214, 1), step(302, 2)]);
    const pinned = host(tree, { floors, pins: new Map([[inner, { x: 250 }]]) });
    expect(pinned.steps(inner, "x", tree, NONE), "a split pinned along keeps its steps up to the pin").toEqual([step(214, 1)]);
    const short = host(tree, { floors, pins: new Map([[inner, { x: 100 }]]) });
    expect(short.steps(inner, "x", tree, NONE), "pinned shorter than its least step: that step").toEqual([step(214, 1)]);
    // The same length given as a length across its parent is not a pin along: its parent runs along x.
    const wrong = host(tree, { floors, across: new Map([[inner, { x: 250 }]]) });
    expect(wrong.steps(inner, "x", tree, NONE), "a pin along is read through fixed").toEqual([step(214, 1), step(302, 2)]);
  });

  it("rails as drawn: a node pinned across shorter than the box reaches no rail, read through fixedAcross", () => {
    // Pane 1 at 100 and pane 2 at 180, in a split against a left rail: folded with pane 2 open, its spine joins the
    // rail (180), unless the split, pinned across shorter than the box (800), is drawn short of the rail (180 + 34).
    const inner = x(pane(1), pane(2));
    const tree = y(x(pane(0), inner), pane(3));
    const outer = (tree as { a: Node }).a;
    const floors = new Map([[1, 100]]);
    const left = new Set<Side>(["left"]);
    const at = (across?: number): readonly FoldStep[] =>
      host(tree, { floors, across: across === undefined ? new Map() : new Map([[inner, { x: across }]]) }).steps(inner, "x", outer, left, "any", 800);
    expect(at(), "rails as drawn: no pin").toEqual([step(180, 1), step(302, 2)]);
    expect(at(300), "rails as drawn: a pin across shorter than the box").toEqual([step(214, 1), step(302, 2)]);
    expect(at(900), "rails as drawn: a pin across no shorter than the box").toEqual([step(180, 1), step(302, 2)]);
    expect(at(0.5), "a pin under 1 px is no pin").toEqual([step(180, 1), step(302, 2)]);
  });

  it("the steps are keyed by the bound across", () => {
    // A split against a left rail holds, on that edge, a split pinned across at 300 px: within a box up to 300 px across
    // it reaches the rail (folded at 180), in a longer box it does not (180 + 34), and the split's kept steps follow.
    const inner = x(pane(1), pane(2));
    const tree = x(inner, pane(3));
    const left = new Set<Side>(["left"]);
    const once = host(tree, { floors: new Map([[1, 100]]), across: new Map([[inner, { x: 300 }]]) });
    const long = once.steps(tree, "x", null, left, "any", 800);
    const short = once.steps(tree, "x", null, left, "any", 200);
    expect(long, "the bound across: a box longer than the pin").toEqual([step(214, 1), step(416, 2), step(504, 3)]);
    expect(short, "steps keyed by the bound across").toEqual([step(214, 1), step(382, 2), step(504, 3)]);
  });

  it("counted across: at Infinity every split across is kept, a side's shorter pin notwithstanding; at a length, the pin counts", () => {
    // Pane 0 over a row of panes 1 and 2, the row 80 px long across (its length along x, read through fixedAcross).
    const row = x(pane(1), pane(2));
    const tree = y(pane(0), row);
    const across = new Map([[row, { y: 80 }]]);
    expect(host(tree, { across }).steps(tree, "y", null, NONE).at(-1), "counted across at Infinity: every split across kept").toEqual(step(382, 3));
    expect(host(tree, { across }).steps(tree, "y", null, NONE, "any", Infinity, 1000).at(-1), "counted across at a length: the row at its pin").toEqual(step(382, 2));
  });

  it("the steps are keyed by the length across", () => {
    const row = x(pane(1), pane(2));
    const tree = y(pane(0), row);
    const once = host(tree, { across: new Map([[row, { y: 80 }]]) });
    expect(once.steps(tree, "y", null, NONE, "any", Infinity, 1000).at(-1), "the length across: the row at its pin").toEqual(step(382, 2));
    // Asked again at Infinity, on the warm memo.
    expect(once.steps(tree, "y", null, NONE).at(-1), "steps keyed by the length across").toEqual(step(382, 3));
  });

  it("a side pinned along the axis, inside a split across, reaches no rail on the edge it touches", () => {
    // Along y, at 200 px across: the root folds; shown, `left` has the root's spine on its right, a rail. Pinned 150
    // px along y, short of the 300 px box, `left` is drawn short of that rail, so its own spine pays its thickness.
    const left = x(y(pane(0), pane(1)), x(pane(2), pane(3)));
    const tree = x(left, y(pane(4), pane(5)));
    const floors: Record<number, number> = { 1: 40, 2: 150, 3: 40 };
    const fold: SplitFold<number> = { floor: (node, axis) => ("pane" in node && axis === "x" ? (floors[node.pane] ?? 30) : 30), spine: 14, order: [] };
    const options: SplitOptions<number> = { gap: 0, handle: 0, fixedAcross: (child, axis) => (child === left && axis === "x" ? 150 : undefined) };
    const steps = new FoldSteps(tree, options, fold).steps(tree, "y", null, new Set<Side>(["right"]), "any", 300, 200);
    expect(steps, "a side pinned along reaches no rail").toEqual([step(44, 1)]);
  });

  it("a split pinned across, no shorter than its box, against a left rail: folded, its spine joins the rail (20 + 14 + 180 = 214 px), as without the pin", () => {
    const inner = x(pane(1), x(pane(2), pane(3)));
    const tree = y(inner, pane(4));
    const folded = (pin?: number): readonly FoldStep[] =>
      host(tree, { pins: pin === undefined ? new Map() : new Map([[inner, { y: pin }]]) }).steps(inner, "x", null, new Set<Side>(["left"]), "folded");
    expect(folded(), "folded against a left rail").toEqual([step(214, 1)]);
    expect(folded(900), "folded against a left rail, pinned across").toEqual(folded());
  });

  it("every split outside a master split needs an axis", () => {
    expect(() => host({ a: pane(0), b: pane(1) }), "a folding split tree needs an axis").toThrow(/axis/);
    expect(() => host(x({ a: pane(0), b: pane(1), master: {} }, pane(2))), "a master split needs none").not.toThrow();
  });

  it("over seeded trees: a frontier, and its last step is the all-open need with every pane", () => {
    let checked = 0;
    for (let seed = 0; seed < 300; seed += 1) {
      const rnd = seeded(5_100 + seed);
      const n = 1 + Math.floor(rnd() * 7);
      const tree = randomTree(rnd, n, { axis: 1, gap: 0.3, master: 0.1 });
      const floors = new Map(Array.from({ length: n }, (_, i): [number, number] => [i, Math.round(40 + rnd() * 300)]));
      const steps = host(tree, { floors, spine: Math.round(rnd() * 30) });
      for (const axis of ["x", "y"] as const) {
        const list = steps.steps(tree, axis, null, NONE);
        for (let i = 1; i < list.length; i += 1) {
          expect(list[i]!.length, "a frontier: lengths increase").toBeGreaterThan(list[i - 1]!.length);
          expect(list[i]!.panes, "a frontier: panes increase").toBeGreaterThan(list[i - 1]!.panes);
        }
        const need = (node: Node, boundary: Node | null): number => {
          if ("pane" in node || node.master) return steps.floor(node, axis, boundary);
          if (node.axis !== axis) return Math.max(need(node.a, boundary), need(node.b, boundary));
          return need(node.a, node) + steps.gutter(node) + need(node.b, node);
        };
        const last = list[list.length - 1]!;
        expect(last.length, "the last step is the all-open need").toBeCloseTo(need(tree, null), 6);
        expect(last.panes, "the last step keeps every pane").toBe(n);
        checked += 1;
      }
    }
    expect(checked).toBe(600);
  });
});

describe("the memo", () => {
  const tree = x(pane(0), pane(1));

  it("is never keyed by the order: the same answer, the same object", () => {
    const floor: SplitFold<number>["floor"] = () => 180;
    const one = new FoldSteps(tree, { gap: 14, handle: 8 }, { floor, spine: 20, order: [0] });
    const two = new FoldSteps(tree, { gap: 14, handle: 8 }, { floor, spine: 20, order: [1, 0] });
    expect(two.steps(tree, "x", null, NONE), "another order reads the memo").toBe(one.steps(tree, "x", null, NONE));
  });

  // Two step counts sharing the host's floor, apart in one other part each: the second is counted afresh.
  const floor: SplitFold<number>["floor"] = (node) => ("pane" in node && node.pane === 1 ? 100 : 180);
  const fixed: SplitOptions<number>["fixed"] = () => undefined;
  const fixedAcross: SplitOptions<number>["fixedAcross"] = () => undefined;
  const weight: NonNullable<SplitFold<number>["weight"]> = () => 1;
  const inner = x(pane(1), pane(2));
  const parts: readonly [string, Node, Partial<SplitOptions<number>>, Partial<SplitFold<number>>, readonly FoldStep[], readonly FoldStep[]][] = [
    ["weight", tree, {}, { weight: (key) => (key === 0 ? 0 : 1) }, [step(214, 1), step(302, 2)], [step(214, 0), step(302, 1)]],
    ["fixed", x(inner, pane(3)), { fixed: (child) => (child === inner ? { length: 250 } : undefined) }, {}, [step(214, 1), step(302, 2)], [step(214, 1)]],
    ["fixedAcross", y(inner, pane(3)), { fixedAcross: (child) => (child === inner ? 250 : undefined) }, {}, [step(214, 1), step(302, 2)], [step(214, 1)]],
    ["gap", tree, { gap: 30 }, {}, [step(214, 1), step(302, 2)], [step(230, 1), step(318, 2)]],
    ["handle", tree, { handle: 20 }, {}, [step(214, 1), step(302, 2)], [step(214, 1), step(314, 2)]],
  ];
  it.each(parts)("another %s is counted afresh", (part, root, options, foldPart, first, second) => {
    const node = root === tree ? tree : inner;
    const base = { gap: 14, handle: 8, fixed, fixedAcross };
    const baseFold: SplitFold<number> = { floor, spine: 20, order: [], weight };
    const boundary = node === root ? null : root;
    const one = new FoldSteps(root, base, baseFold).steps(node, "x", boundary, NONE);
    const two = new FoldSteps(root, { ...base, ...options }, { ...baseFold, ...foldPart }).steps(node, "x", boundary, NONE);
    expect(one, `the memo: ${part} as it was`).toEqual(first);
    expect(two, `the memo: another ${part} is counted afresh`).toEqual(second);
  });

  it("another spine is counted afresh", () => {
    const floor: SplitFold<number>["floor"] = () => 180;
    const thin = new FoldSteps(tree, { gap: 14, handle: 8 }, { floor, spine: 20, order: [] });
    const thick = new FoldSteps(tree, { gap: 14, handle: 8 }, { floor, spine: 40, order: [] });
    expect(thin.steps(tree, "x", null, NONE)[0], "the memo: a 20 px spine").toEqual(step(214, 1));
    expect(thick.steps(tree, "x", null, NONE)[0], "the memo: another spine is counted afresh").toEqual(step(234, 1));
  });

  it("another floor is counted afresh", () => {
    const low = host(tree, { floor: () => 100 });
    const high = host(tree, { floor: () => 200 });
    expect(low.steps(tree, "x", null, NONE)[0], "the memo: a floor of 100").toEqual(step(134, 1));
    expect(high.steps(tree, "x", null, NONE)[0], "the memo: another floor is counted afresh").toEqual(step(234, 1));
  });

  it("a subtree shared by two trees is counted with its own parent in each", () => {
    // One node in two trees, asked with the same arguments. The host gives it a fixed length along x and no length
    // across, so it is pinned under a parent along x and free under a parent along y.
    const inner = x(pane(1), pane(2));
    const floor: SplitFold<number>["floor"] = (node) => ("pane" in node && node.pane === 1 ? 100 : 180);
    const fold: SplitFold<number> = { floor, spine: 20, order: [] };
    const options: SplitOptions<number> = { gap: 14, handle: 8, fixed: (child, axis) => (child === inner && axis === "x" ? { length: 250 } : undefined) };
    const along = x(inner, pane(3));
    const across = y(inner, pane(3));
    const first = new FoldSteps(along, options, fold).steps(inner, "x", along, NONE);
    const second = new FoldSteps(across, options, fold).steps(inner, "x", along, NONE);
    expect(first, "a shared subtree under a parent along: pinned").toEqual([step(214, 1)]);
    expect(second, "a shared subtree under a parent across: counted with its own parent").toEqual([step(214, 1), step(302, 2)]);
  });
});
