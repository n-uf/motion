/** ./tiling, a drag's layout half: `tilingDrag` over the reference adapter, its refusals, and `tilingConformance`. */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import {
  panesOf,
  splitTreeOps,
  type Split,
  tilingDrag,
  type StackedSplit,
  type TilingDragOptions,
  type TilingStack,
  type TilingSubject,
  type TilingTree,
} from "../src/tiling";
import { tilingConformance } from "../src/testing";
import { randomTree, seeded, uniform } from "./tiling-fixture";
import { shuffle } from "./stack-fixture";

const ops = splitTreeOps<string>();
const AREA: Rect = { x: 0, y: 0, width: 800, height: 500 };
const opts = (more: Partial<TilingDragOptions<StackedSplit<string>, string>> = {}): TilingDragOptions<StackedSplit<string>, string> => ({ ops, area: AREA, min: uniform(40), ...more });

/** A column of a over b on the left (40 %), c on the right: the sketch's three panes. */
const three: StackedSplit<string> = { split: { axis: "x", ratio: 0.4, a: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, b: { pane: "c" } } };
const A: Rect = { x: 0, y: 0, width: 320, height: 250 };
const B: Rect = { x: 0, y: 250, width: 320, height: 250 };
const C: Rect = { x: 320, y: 0, width: 480, height: 500 };
const pane = (p: string): TilingSubject<string> => ({ kind: "pane", pane: p });

/** b and x stacked on the left (b drawn), c on the right. */
const stacked: StackedSplit<string> = { split: { axis: "x", ratio: 0.5, a: { pane: "b" }, b: { pane: "c" } }, stacks: [{ id: "s", members: ["b", "x"], active: "b" }] };
const stackS = stacked.stacks![0]!;

describe("tilingDrag: home and base", () => {
  it("the base is the tree with the subject released; home is the gap it leaves", () => {
    const d = tilingDrag(three, pane("a"), opts());
    expect(d.lift.layout.get("a")).toEqual(A);
    expect([...d.base.layout.keys()].sort()).toEqual(["b", "c"]);
    expect(d.base.layout.get("b")).toEqual({ x: 0, y: 0, width: 320, height: 500 });
    expect(d.home).toEqual(A);
  });

  it("home commits the lift tree itself, never normalized, and is remembered", () => {
    const d = tilingDrag(three, pane("a"), opts());
    const h = d.after({ kind: "home" });
    expect(h.tree).toBe(three);
    expect(h.layout).toEqual(d.lift.layout);
    expect(h.landing).toEqual(A);
    expect(h.moved).toEqual([]);
    expect(d.after({ kind: "home" })).toBe(h);
  });

  it("a member torn out of a stack that stays drawn leaves no gap: home is null", () => {
    const d = tilingDrag(stacked, pane("x"), opts());
    expect(d.home).toBeNull();
    expect(d.base.layout).toEqual(d.lift.layout);
    // The drawn member torn out: the stack is drawn as the next one, in the same place.
    const e = tilingDrag(stacked, pane("b"), opts());
    expect(e.home).toBeNull();
    expect(e.base.layout.get("x")).toEqual(e.lift.layout.get("b"));
  });

  it("a whole stack leaves a gap", () => {
    const d = tilingDrag(stacked, { kind: "stack", stack: stackS }, opts());
    expect(d.home).toEqual({ x: 0, y: 0, width: 400, height: 500 });
    expect([...d.base.layout.keys()]).toEqual(["c"]);
  });

  it("with no drag nothing changes: the tree given is never changed", () => {
    const frozen = JSON.parse(JSON.stringify(three)) as StackedSplit<string>;
    const deepFreeze = (o: object): void => {
      Object.freeze(o);
      for (const v of Object.values(o) as unknown[]) if (v && typeof v === "object") deepFreeze(v);
    };
    deepFreeze(frozen);
    const d = tilingDrag(frozen, pane("a"), opts());
    for (const at of ["b", "c"]) {
      d.after({ kind: "swap", at });
      d.after({ kind: "beside", at, side: "left" });
      d.after({ kind: "join", at });
    }
    expect(frozen).toEqual(three);
    expect(d.after({ kind: "home" }).tree).toBe(frozen);
  });
});

describe("tilingDrag: after(held)", () => {
  it("a swap reopens the subject's old place for the partner: the neighbor gives the room back", () => {
    const d = tilingDrag(three, pane("a"), opts());
    const s = d.after({ kind: "swap", at: "c" });
    expect(s.refusal).toBeNull();
    expect(s.layout.get("c")).toEqual(A);
    expect(s.layout.get("a")).toEqual(C);
    expect(s.layout.get("b")).toEqual(B);
    expect(s.landing).toEqual(C);
    // Only the partner moves from where it was at the lift; b grew in the base, and is back at its lift rect.
    expect(s.moved).toEqual([{ pane: "c", from: C, to: A }]);
    expect(d.base.layout.get("b")).not.toEqual(B);
    expect(d.after({ kind: "swap", at: "c" })).toBe(s);
  });

  it("a side drop places the subject in the released tree, half and half", () => {
    const d = tilingDrag(three, pane("a"), opts());
    const s = d.after({ kind: "beside", at: "c", side: "bottom" });
    expect(s.refusal).toBeNull();
    expect(s.layout.get("c")).toEqual({ x: 320, y: 0, width: 480, height: 250 });
    expect(s.landing).toEqual({ x: 320, y: 250, width: 480, height: 250 });
    // b fills the column the release left.
    expect(s.layout.get("b")).toEqual({ x: 0, y: 0, width: 320, height: 500 });
    expect(s.tree).toEqual({ split: { axis: "x", ratio: 0.4, a: { pane: "b" }, b: { a: { pane: "c" }, b: { pane: "a" }, axis: "y", ratio: 0.5 } } });
  });

  it("beside and join take the released tree, swap the lift tree", () => {
    const calls: string[] = [];
    const spy: TilingTree<StackedSplit<string>, string> = {
      ...ops,
      release: (t, s) => {
        calls.push(t === three ? "release(lift)" : "release(?)");
        return ops.release(t, s);
      },
      beside: (t, s, at, side, size) => {
        calls.push(panesOf(t.split).includes("a") ? "beside(with subject)" : "beside(released)");
        return ops.beside(t, s, at, side, size);
      },
      swap: (t, s, at) => {
        calls.push(t === three ? "swap(lift)" : "swap(?)");
        return ops.swap(t, s, at);
      },
      join: (t, s, at, index) => {
        calls.push(panesOf(t.split).includes("a") ? "join(with subject)" : "join(released)");
        return ops.join!(t, s, at, index);
      },
    };
    const d = tilingDrag(three, pane("a"), opts({ ops: spy }));
    d.after({ kind: "beside", at: "c", side: "left" });
    d.after({ kind: "join", at: "c" });
    d.after({ kind: "swap", at: "c" });
    expect(calls).toEqual(["release(lift)", "beside(released)", "join(released)", "swap(lift)"]);
  });

  it("a whole stack moves as one: beside, swap and join keep its members together", () => {
    const d = tilingDrag(stacked, { kind: "stack", stack: stackS }, opts());
    const side = d.after({ kind: "beside", at: "c", side: "top" });
    expect(side.tree.stacks).toEqual([stackS]);
    expect(side.landing).toEqual({ x: 0, y: 0, width: 800, height: 250 });
    const swap = d.after({ kind: "swap", at: "c" });
    expect(swap.layout.get("b")).toEqual({ x: 400, y: 0, width: 400, height: 500 });
    expect(swap.layout.get("c")).toEqual({ x: 0, y: 0, width: 400, height: 500 });
    const join = d.after({ kind: "join", at: "c" });
    expect(join.tree.stacks).toEqual([{ id: "stack:c", members: ["c", "b", "x"], active: "b" }]);
    expect(join.landing).toEqual({ x: 0, y: 0, width: 800, height: 500 });
  });

  it("a lone pane swapped with a stack swaps with its drawn member: the other members stay", () => {
    const d = tilingDrag(stacked, pane("c"), opts());
    const s = d.after({ kind: "swap", at: "b" });
    expect(s.refusal).toBeNull();
    expect(s.tree.stacks).toEqual([{ id: "s", members: ["c", "x"], active: "c" }]);
    expect(s.tree.split).toEqual({ axis: "x", ratio: 0.5, a: { pane: "c" }, b: { pane: "b" } });
    expect(s.layout.get("b")).toEqual(d.lift.layout.get("c"));
    expect(s.landing).toEqual(d.lift.layout.get("b"));
  });

  it("a member torn out of a stack, swapped with a lone pane, leaves the partner in its place in the stack", () => {
    const s = tilingDrag(stacked, pane("x"), opts()).after({ kind: "swap", at: "c" });
    expect(s.tree.stacks).toEqual([{ id: "s", members: ["b", "c"], active: "b" }]);
    expect(s.tree.split).toEqual({ axis: "x", ratio: 0.5, a: { pane: "b" }, b: { pane: "x" } });
  });

  it("a member torn out and joined back at its index commits the lift tree's shape", () => {
    const d = tilingDrag(stacked, pane("x"), opts());
    const back = d.after({ kind: "join", at: "b", index: 1 });
    expect(back.refusal).toBeNull();
    expect(back.tree.stacks).toEqual([{ id: "s", members: ["b", "x"], active: "x" }]);
    expect(back.landing).toEqual(d.lift.layout.get("b"));
  });

  it("normalize is part of every after but home: a stack left with one member becomes its pane", () => {
    const d = tilingDrag(stacked, pane("x"), opts());
    const out = d.after({ kind: "beside", at: "c", side: "right" });
    expect(out.tree.stacks).toBeUndefined();
    expect(panesOf(out.tree.split)).toEqual(["b", "c", "x"]);
    expect(d.base.tree.stacks).toEqual([{ id: "s", members: ["b"], active: "b" }]);
  });
});

describe("tilingDrag: refusals", () => {
  it("names each refusal with a code, and a refused place is the lift", () => {
    const d = tilingDrag(three, pane("a"), opts({ still: (p) => p === "b" }));
    expect(d.after({ kind: "swap", at: "a" }).refusal).toEqual({ code: "self" });
    expect(d.after({ kind: "swap", at: "b" }).refusal).toEqual({ code: "still" });
    expect(d.after({ kind: "swap", at: "zz" }).refusal).toEqual({ code: "missing" });
    const r = d.after({ kind: "beside", at: "b", side: "left" });
    expect(r.refusal).toEqual({ code: "still" });
    expect(r.tree).toBe(three);
    expect(r.landing).toBeNull();
    expect(r.moved).toEqual([]);
  });

  it("a swap with the stack a member is torn from is its own place", () => {
    const d = tilingDrag(stacked, pane("x"), opts());
    expect(d.after({ kind: "swap", at: "b" }).refusal).toEqual({ code: "self" });
    expect(d.after({ kind: "join", at: "b" }).refusal).toBeNull();
  });

  it("an adapter with no join refuses every join", () => {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- only to leave `join` out of the copy; it is never called
    const { join: _join, ...noJoin } = ops;
    void _join;
    const d = tilingDrag(three, pane("a"), opts({ ops: noJoin }));
    expect(d.after({ kind: "join", at: "c" }).refusal).toEqual({ code: "join" });
  });

  it("no room rule on the target's rect: the neighbours give way two dividers off, and the moved ratio is committed", () => {
    const d = tilingDrag(three, pane("a"), opts({ gap: 8, min: uniform(200) }));
    // b is 316 wide in the base, short of 2 * 200 + 8: c gives way at the root.
    const a = d.after({ kind: "beside", at: "b", side: "left" });
    expect(a.refusal).toBeNull();
    for (const p of ["a", "b", "c"]) expect(a.layout.get(p)!.width, p).toBeGreaterThanOrEqual(200 - 1e-6);
    const root = a.tree.split as Extract<Split<string>, { a: unknown }>;
    expect(root.ratio, "the root's ratio, written").not.toBe(0.4);
    // A window lower than every pane's least height refuses no drop that leaves no pane lower than it is now.
    const flat: StackedSplit<string> = { split: { axis: "x", a: { pane: "p" }, b: { a: { pane: "q" }, b: { pane: "r" }, axis: "x" } } };
    const f = tilingDrag(flat, pane("p"), { ops, area: { x: 0, y: 0, width: 800, height: 100 }, min: uniform(120) });
    expect(f.after({ kind: "beside", at: "q", side: "right" }).refusal).toBeNull();
  });

  it("fit: where the room is not there, the refusal names the pane, the dimension and the shortfall", () => {
    const pq: StackedSplit<string> = { split: { axis: "x", ratio: 0.5, a: { pane: "p" }, b: { pane: "q" } } };
    const d = tilingDrag(pq, pane("p"), { ops, area: { x: 0, y: 0, width: 300, height: 200 }, min: uniform(140) });
    // q alone is 200 high: q and p need 140 each under it. The subject is named first.
    expect(d.after({ kind: "beside", at: "q", side: "bottom" }).refusal).toEqual({ code: "fit", pane: "p", dimension: "height", needs: 140, gets: 100 });
  });

  it("give-way repairs a change the adapter makes too thin, and writes the ratio it gave way to", () => {
    // An adapter that places the subject in a sliver: the room is there, so the split gives way.
    const sliver: TilingTree<StackedSplit<string>, string> = {
      ...ops,
      beside: (t, s, at, side, size) => {
        const placed = ops.beside(t, s, at, side, size);
        if (!placed) return null;
        const thin = (n: StackedSplit<string>["split"]): StackedSplit<string>["split"] =>
          !n || "pane" in n ? n : n.ratio === 0.5 && "pane" in n.b && n.b.pane === "a" ? { ...n, ratio: 0.95 } : { ...n, a: thin(n.a)!, b: thin(n.b)! };
        return { ...placed, split: thin(placed.split) };
      },
    };
    const d = tilingDrag(three, pane("a"), opts({ ops: sliver, min: uniform(40) }));
    const a = d.after({ kind: "beside", at: "c", side: "right" });
    expect(a.refusal).toBeNull();
    expect(a.layout.get("a")!.width).toBeCloseTo(40, 6);
  });

  /** p narrow (80 px) on the left, q and r beside it. */
  const narrow: StackedSplit<string> = { split: { axis: "x", ratio: 0.1, a: { pane: "p" }, b: { axis: "x", ratio: 0.5, a: { pane: "q" }, b: { pane: "r" } } } };
  it("a swap gives way: each pane takes the other's slot, and a slot too narrow for its new pane widens", () => {
    // q lifted onto p: q takes p's 80 px slot, which widens to q's 100.
    const a = tilingDrag(narrow, pane("q"), opts({ min: uniform(100) })).after({ kind: "swap", at: "p" });
    expect(a.refusal).toBeNull();
    expect(a.layout.get("q")!.width).toBeCloseTo(100, 6);
    // p lifted onto q: q takes p's 80 px and widens too; p, which was 80 wide, is owed only its 80.
    expect(tilingDrag(narrow, pane("p"), opts({ min: uniform(100) })).after({ kind: "swap", at: "q" }).refusal).toBeNull();
  });

  it("a join is judged on the stack's rect, which gives way like a pane", () => {
    // r joined to p: the stack, drawn as r, takes p's 80 px slot and widens it to r's 100.
    const a = tilingDrag(narrow, pane("r"), opts({ min: uniform(100) })).after({ kind: "join", at: "p" });
    expect(a.refusal).toBeNull();
    expect(a.layout.get("r")!.width).toBeCloseTo(100, 6);
  });

  it("a subject not in the tree is an error", () => {
    expect(() => tilingDrag(three, pane("zz"), opts())).toThrow(/pane zz\) is not in the tree/);
    expect(() => tilingDrag(three, { kind: "stack", stack: { id: "gone", members: ["y", "z"], active: "y" } }, opts())).toThrow(/stack gone\) is not in the tree/);
  });
});

/** A random tree over panes 0..n-1, some drawn panes standing for a stack of 2..4 members. */
function randomStacked(rnd: () => number, n: number): StackedSplit<number> {
  const split = randomTree(rnd, n, { gap: 0.3, id: 0.3 });
  const stacks: TilingStack<number>[] = [];
  let extra = 100;
  for (const p of panesOf(split)) {
    if (rnd() >= 0.35) continue;
    const more = Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => extra++);
    stacks.push({ id: `s${p}`, members: shuffle(rnd, [p, ...more]), active: p });
  }
  return stacks.length ? { split, stacks } : { split };
}

describe("tilingConformance", () => {
  const numOps = splitTreeOps<number>();
  const trees = (seed: number, count: number): StackedSplit<number>[] => {
    const rnd = seeded(seed);
    return Array.from({ length: count }, (_, i) => randomStacked(rnd, 1 + (i % 6)));
  };

  it("the reference adapter holds every property over a sweep of trees, subjects and places", () => {
    const run = tilingConformance(trees(7, 60), { ops: numOps, area: AREA, min: uniform(30), gap: 6, handle: 2 });
    expect(run.failures).toEqual([]);
    expect(run.ok).toBe(true);
    // `folded-refused` checks only under a fold (test/tiling-fold-hit.test.ts runs it).
    for (const [p, c] of Object.entries(run.counts)) if (p !== "folded-refused") expect(c.checked, p).toBeGreaterThan(0);
    expect(run.counts["folded-refused"].checked, "nothing folds without a fold").toBe(0);
  });

  it("and under per-child floors (the swap's exchange is then the floors' to say, and not checked)", () => {
    const run = tilingConformance(trees(11, 40), {
      ops: numOps,
      area: { x: 0, y: 0, width: 1200, height: 700 },
      min: uniform(20),
      gap: 4,
      floor: (child) => ({ min: "pane" in child && child.pane % 2 === 0 ? 120 : 40 }),
    });
    expect(run.failures).toEqual([]);
    expect(run.counts["swap-exchanges"].checked).toBe(0);
    expect(run.counts["release-first"].checked).toBeGreaterThan(0);
    // The weaker swap property still runs: the partner lands in the subject's old slot of the split.
    expect(run.counts["swap-trades-slots"].checked).toBeGreaterThan(0);
    expect(run.counts["swap-keeps-stack-mates"].checked).toBeGreaterThan(0);
  });

  it("catches an adapter that does not release: the subject is then in the tree twice", () => {
    const keeps: TilingTree<StackedSplit<string>, string> = { ...ops, release: (t) => t };
    const run = tilingConformance([three, stacked], { ops: keeps, area: AREA, min: uniform(10) });
    expect(run.ok).toBe(false);
    expect(run.counts["subject-once"].failed).toBeGreaterThan(0);
  });

  it("catches a swap that drops a stack partner's mates", () => {
    // A swap with a stack's drawn member that takes the subject into the split and drops the stack's other members.
    const loses: TilingTree<StackedSplit<string>, string> = {
      ...ops,
      swap: (t, s, at) => {
        const swapped = ops.swap(t, s, at);
        if (!swapped) return null;
        return s.kind === "pane" && ops.stackOf!(t, at) ? { split: swapped.split } : swapped;
      },
    };
    const run = tilingConformance([stacked], { ops: loses, area: AREA, min: uniform(10) });
    expect(run.ok).toBe(false);
    expect(run.counts["swap-keeps-stack-mates"].failed).toBeGreaterThan(0);
  });

  it("catches an adapter that breaks a property", () => {
    // A swap that moves only the subject, and a normalize that is not idempotent.
    let n = 0;
    const broken: TilingTree<StackedSplit<string>, string> = {
      ...ops,
      swap: (t, s, at) => ops.beside(ops.release(t, s), s, at, "left", { kind: "half" }),
      normalize: (t) => ({ ...t, split: t.split && !("pane" in t.split) ? { ...t.split, ratio: 0.5 + (n++ % 2) * 0.1 } : t.split }),
    };
    const run = tilingConformance([three], { ops: broken, area: AREA, min: uniform(10) });
    expect(run.ok).toBe(false);
    expect(run.counts["swap-exchanges"].failed).toBeGreaterThan(0);
    expect(run.counts["normalize-idempotent"].failed).toBeGreaterThan(0);
  });
});
