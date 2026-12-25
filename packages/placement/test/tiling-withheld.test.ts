/**
 * ./tiling, host-withheld drag places (`ops.swap` / `beside` / `join` returning `null` → refusal `{ code: "withheld" }`):
 * precedence, tight-area `withheld`-over-`fit`, `tilingConformance` and `tilingHitConformance` `"withheld-refused"`,
 * both bases and folds, `join` fall-through vs refused, `home` non-stickiness, and all run-neighbor withholding cases.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect, Side } from "../index";
import {
  panesOf,
  splitTreeOps,
  tilingDrag,
  type Split,
  type SplitFold,
  type StackedSplit,
  type TilingDragOptions,
  type TilingHeld,
  type TilingHit,
  type TilingHold,
  type TilingStack,
  type TilingSubject,
  type TilingTree,
} from "../src/tiling";
import { tilingConformance, tilingHitConformance, tilingSubjects } from "../src/testing";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded, uniform } from "./tiling-fixture";

type Tree = StackedSplit<string>;
type Ops = TilingTree<Tree, string>;

const AREA: Rect = { x: 0, y: 0, width: 800, height: 500 };
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const pane = (p: string): TilingSubject<string> => ({ kind: "pane", pane: p });

/** Drive a hit as a drag intent with its tuning does. */
function readAt(hit: TilingHit<Tree, string>, p: Point) {
  const shown = hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null;
  return hit.read({ shown }, p);
}

/** Generate seeded trees of string pane keys, some with 2–3 member stacks. */
function seededTrees(seed: number, count: number, withStacks: boolean): Tree[] {
  const rnd = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const raw = randomTree(rnd, 2 + (i % 4), { axis: 1, gap: 0.25, id: 0.3 });
    const rename = (s: Split<number>): Split<string> => ("pane" in s ? { pane: `p${s.pane}` } : { ...s, a: rename(s.a), b: rename(s.b) });
    const split = rename(raw);
    if (!withStacks) return { split };
    const stacks: TilingStack<string>[] = [];
    let extra = 0;
    for (const k of panesOf(split)) {
      if (rnd() >= 0.45) continue;
      const more = Array.from({ length: 1 + Math.floor(rnd() * 2) }, () => `${k}t${extra++}`);
      stacks.push({ id: `st:${k}`, members: shuffle(rnd, [k, ...more]), active: k });
    }
    return stacks.length ? { split, stacks } : { split };
  });
}

/** Wrap `base` so selected places return `null` (withheld). */
function withholding(
  base: Ops,
  rule: {
    readonly swap?: (t: Tree, s: TilingSubject<string>, at: string) => boolean;
    readonly beside?: (released: Tree, s: TilingSubject<string>, at: string, side: Side) => boolean;
    readonly join?: (released: Tree, s: TilingSubject<string>, at: string, index?: number) => boolean;
  },
): Ops {
  return {
    ...base,
    swap: (t, s, at) => (rule.swap?.(t, s, at) ? null : base.swap(t, s, at)),
    beside: (r, s, at, side, size) => (rule.beside?.(r, s, at, side) ? null : base.beside(r, s, at, side, size)),
    ...(base.join ? { join: (r, s, at, index) => (rule.join?.(r, s, at, index) ? null : base.join!(r, s, at, index)) } : {}),
  };
}

/** a over b on the left (40 %), c on the right. */
const three: Tree = { split: { axis: "x", ratio: 0.4, a: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, b: { pane: "c" } } };
/** a over b on the left, stack [c, d, e] on the right. */
const stacked: Tree = { ...three, stacks: [{ id: "g", members: ["c", "d", "e"], active: "c" }] };

describe("withheld drag places: layout half, precedence and tilingConformance", () => {
  it("withheld-refused holds across swap, beside and join in tilingConformance, and home is never withheld", () => {
    const base = splitTreeOps<string>();
    const trees = [three, stacked, ...seededTrees(101, 14, true)];
    let normalizedCalls = 0;
    const countNormalize = (ops: Ops): Ops => ({
      ...ops,
      normalize: (t) => {
        normalizedCalls++;
        return ops.normalize!(t);
      },
    });
    const tornTabOutsideSwap = (t: Tree, s: TilingSubject<string>, at: string): boolean => {
      if (s.kind !== "pane") return false;
      const from = base.stackOf?.(t, s.pane);
      if (!from) return false;
      const to = base.stackOf?.(t, at);
      return to == null || to.id !== from.id;
    };
    const adapters: readonly Ops[] = [
      withholding(base, { swap: tornTabOutsideSwap }),
      withholding(base, { swap: (_t, _s, at) => at.endsWith("0") || at === "c" }),
      withholding(base, { beside: (_r, _s, _at, side) => side === "left" || side === "bottom" }),
      withholding(base, { join: (_r, _s, _at, index) => index === 0 || index === undefined }),
      withholding(base, {
        swap: (_t, _s, at) => at === "b" || at === "p1",
        beside: (_r, _s, at, side) => (at === "c" || at === "p0") && side === "top",
        join: (_r, _s, at) => at === "c" || at === "p2",
      }),
    ];

    const floors = { swap: 0, beside: 0, join: 0, home: 0, checked: 0 };
    for (const ops of adapters) {
      const run = tilingConformance(trees, { ops, area: AREA, min: uniform(30), gap: 6 });
      expect(run.counts["withheld-refused"].failed, "withheld-refused: tilingConformance failed").toBe(0);
      expect(run.failures, "withheld-refused: conformance failures").toEqual([]);
      expect(run.ok, "withheld-refused: conformance ok").toBe(true);
      floors.checked += run.counts["withheld-refused"].checked;

      for (const tree of trees.slice(0, 6)) {
        for (const subject of tilingSubjects(tree, { ops })) {
          const spy = countNormalize(ops);
          const drag = tilingDrag(tree, subject, { ops: spy, area: AREA, min: uniform(30), gap: 6 });
          const home = drag.after({ kind: "home" });
          expect(home.refusal, "home is never withheld").toBeNull();
          expect(home.tree, "home commits lift").toBe(tree);
          floors.home++;

          for (const at of drag.base.layout.keys()) {
            const places: TilingHeld<string>[] = [
              { kind: "swap", at },
              ...SIDES.map((side): TilingHeld<string> => ({ kind: "beside", at, side })),
              { kind: "join", at },
              { kind: "join", at, index: 0 },
            ];
            for (const h of places) {
              const beforeNorm = normalizedCalls;
              const a = drag.after(h);
              if (a.refusal?.code !== "withheld") continue;
              expect(a.tree, "withheld returns lift tree").toBe(tree);
              expect(a.landing, "withheld has null landing").toBeNull();
              expect(a.moved, "withheld moves nothing").toEqual([]);
              expect(a.opened, "withheld opens nothing").toEqual([]);
              expect(a.closed, "withheld closes nothing").toEqual([]);
              expect(normalizedCalls, "withheld skips normalize").toBe(beforeNorm);
              if (h.kind === "swap") floors.swap++;
              else if (h.kind === "beside") floors.beside++;
              else floors.join++;
            }
          }
        }
      }
    }

    // Even when every mutation returns null, home still succeeds and never calls ops.swap/beside/join.
    let homeCalls = 0;
    const allNull: Ops = {
      ...base,
      swap: () => (homeCalls++, null),
      beside: () => (homeCalls++, null),
      join: () => (homeCalls++, null),
    };
    const dHome = tilingDrag(three, pane("a"), { ops: allNull, area: AREA, min: uniform(30) });
    expect(dHome.after({ kind: "home" }).refusal, "home never withheld even when all ops return null").toBeNull();
    expect(homeCalls, "home never calls swap/beside/join").toBe(0);

    expect(floors.swap, "floor: withheld swap").toBeGreaterThan(20);
    expect(floors.beside, "floor: withheld beside").toBeGreaterThan(20);
    expect(floors.join, "floor: withheld join").toBeGreaterThan(20);
    expect(floors.home, "floor: home never withheld").toBeGreaterThan(20);
    expect(floors.checked, "floor: tilingConformance withheld-refused checked").toBeGreaterThan(200);
  });

  it("withheld beats fit on tight areas where the unwrapped adapter refuses fit", () => {
    const base = splitTreeOps<string>();
    const tightArea: Rect = { x: 0, y: 0, width: 300, height: 200 };
    const tightTrees: Tree[] = [
      { split: { axis: "x", ratio: 0.5, a: { pane: "p" }, b: { pane: "q" } } },
      { split: { axis: "y", ratio: 0.5, a: { pane: "p" }, b: { pane: "q" } } },
      three,
      stacked,
      ...seededTrees(202, 8, true),
    ];
    const withholdAll = withholding(base, {
      swap: () => true,
      beside: () => true,
      join: () => true,
    });
    const withholdBeside = withholding(base, { beside: () => true });

    // Conformance catches fit-before-withheld directly (checks raw ops.* !== null whenever refusal.code === "fit").
    for (const ops of [withholdAll, withholdBeside]) {
      const run = tilingConformance(tightTrees, { ops, area: tightArea, min: uniform(140) });
      expect(run.counts["withheld-refused"].failed, "withheld beats fit: conformance failed").toBe(0);
      expect(run.failures, "withheld beats fit: conformance failures").toEqual([]);
      expect(run.ok, "withheld beats fit: conformance ok").toBe(true);
    }

    let withheldOverFit = 0;
    for (const tree of tightTrees) {
      for (const subject of tilingSubjects(tree, { ops: base })) {
        const plainDrag = tilingDrag(tree, subject, { ops: base, area: tightArea, min: uniform(140) });
        const withheldDrag = tilingDrag(tree, subject, { ops: withholdAll, area: tightArea, min: uniform(140) });
        for (const at of plainDrag.base.layout.keys()) {
          const places: TilingHeld<string>[] = [
            { kind: "swap", at },
            ...SIDES.map((side): TilingHeld<string> => ({ kind: "beside", at, side })),
            { kind: "join", at },
          ];
          for (const h of places) {
            const plain = plainDrag.after(h);
            if (plain.refusal?.code !== "fit") continue;
            const held = withheldDrag.after(h);
            expect(held.refusal, "withheld beats fit: refusal code is withheld, not fit").toEqual({ code: "withheld" });
            withheldOverFit++;
          }
        }
      }
    }
    expect(withheldOverFit, "floor: tight-area withheld-over-fit cases").toBeGreaterThan(30);
  });

  it("higher-precedence refusals (self, folded, missing, still, join) beat withheld without invoking ops", () => {
    const base = splitTreeOps<string>();
    const counts = { self: 0, selfOwnStack: 0, folded: 0, missing: 0, still: 0, join: 0 };

    // 1. self, missing, still, and torn-tab own-stack self on stacked + seeded trees
    const trees = [three, stacked, ...seededTrees(303, 10, true)];
    for (const tree of trees) {
      for (const subject of tilingSubjects(tree, { ops: base })) {
        const called: string[] = [];
        const spyAllNull: Ops = {
          ...base,
          swap: (_t, _s, at) => (called.push(`swap:${at}`), null),
          beside: (_r, _s, at, side) => (called.push(`beside:${at}:${side}`), null),
          join: (_r, _s, at) => (called.push(`join:${at}`), null),
        };
        const baseKeys = panesOf(base.split(base.release(tree, subject)));
        const stillPane = baseKeys[0];
        const drag = tilingDrag(tree, subject, {
          ops: spyAllNull,
          area: AREA,
          min: uniform(30),
          still: (p) => p === stillPane,
        });

        // self: subject itself
        const selfKey = subject.kind === "pane" ? subject.pane : subject.stack.active;
        for (const h of [{ kind: "swap", at: selfKey }, { kind: "beside", at: selfKey, side: "left" }, { kind: "join", at: selfKey }] as const) {
          const before = called.length;
          expect(drag.after(h).refusal, "precedence: self beats withheld").toEqual({ code: "self" });
          expect(called.length, "precedence: self skips ops").toBe(before);
          counts.self++;
        }

        // self: torn tab swapped with its own stack
        if (subject.kind === "pane") {
          const ownStack = base.stackOf?.(tree, subject.pane);
          if (ownStack) {
            for (const at of drag.base.layout.keys()) {
              if (base.stackOf?.(tree, at)?.id !== ownStack.id) continue;
              const before = called.length;
              expect(drag.after({ kind: "swap", at }).refusal, "precedence: own-stack swap is self, not withheld").toEqual({ code: "self" });
              expect(called.length, "precedence: own-stack self skips ops").toBe(before);
              counts.selfOwnStack++;
            }
          }
        }

        // missing: key absent from base
        for (const h of [{ kind: "swap", at: "__absent__" }, { kind: "beside", at: "__absent__", side: "right" }, { kind: "join", at: "__absent__" }] as const) {
          const before = called.length;
          expect(drag.after(h).refusal, "precedence: missing beats withheld").toEqual({ code: "missing" });
          expect(called.length, "precedence: missing skips ops").toBe(before);
          counts.missing++;
        }

        // still: pane matched by options.still
        if (stillPane && drag.base.layout.has(stillPane)) {
          const ownStack = subject.kind === "pane" ? base.stackOf?.(tree, subject.pane) : null;
          const isOwn = ownStack && base.stackOf?.(tree, stillPane)?.id === ownStack.id;
          for (const h of [
            ...(isOwn ? [] : ([{ kind: "swap", at: stillPane }] as const)),
            { kind: "beside", at: stillPane, side: "top" } as const,
            { kind: "join", at: stillPane } as const,
          ]) {
            const before = called.length;
            expect(drag.after(h).refusal, "precedence: still beats withheld").toEqual({ code: "still" });
            expect(called.length, "precedence: still skips ops").toBe(before);
            counts.still++;
          }
        }
      }
    }

    // 2. join: adapter without ops.join beats withheld
    // eslint-disable-next-line @typescript-eslint/unbound-method -- omitting join intentionally
    const { join: _omitted, ...noJoinBase } = base;
    void _omitted;
    const noJoinNull: Ops = {
      ...noJoinBase,
      swap: () => null,
      beside: () => null,
    };
    const dNoJoin = tilingDrag(three, pane("a"), { ops: noJoinNull, area: AREA, min: uniform(30) });
    for (const at of ["b", "c"]) {
      expect(dNoJoin.after({ kind: "join", at }).refusal, "precedence: missing join beats withheld").toEqual({ code: "join" });
      counts.join++;
    }

    // 3. folded: base-folded pane beats withheld, and changeOf skips ops on folded/still/self panes
    const foldTree: Tree = {
      split: {
        axis: "x",
        ratio: 0.5,
        a: { pane: "a" },
        b: { axis: "x", ratio: 0.5, a: { pane: "b" }, b: { pane: "c" } },
      },
    };
    const foldArea: Rect = { x: 0, y: 0, width: 380, height: 300 };
    const fold: SplitFold<string> = { floor: () => 240, spine: 14, order: ["a", "b", "c"] };
    const invokedOn: string[] = [];
    const foldSpy: Ops = {
      ...base,
      swap: (t, s, at) => (invokedOn.push(`swap:${at}`), base.swap(t, s, at)),
      beside: (r, s, at, side, size) => (invokedOn.push(`beside:${at}:${side}`), base.beside(r, s, at, side, size)),
    };
    const foldAllNull: Ops = {
      ...base,
      swap: (_t, _s, at) => (invokedOn.push(`null-swap:${at}`), null),
      beside: (_r, _s, at, side) => (invokedOn.push(`null-beside:${at}:${side}`), null),
      join: (_r, _s, at) => (invokedOn.push(`null-join:${at}`), null),
    };
    const dFold = tilingDrag(foldTree, pane("a"), { ops: foldAllNull, area: foldArea, min: uniform(30), fold });
    const foldedInBase = new Set(dFold.base.folds.flatMap((f) => f.panes));
    expect(foldedInBase.size, "fold setup has folded panes in base").toBeGreaterThan(0);
    for (const at of foldedInBase) {
      for (const h of [{ kind: "swap", at }, { kind: "beside", at, side: "left" }, { kind: "join", at }] as const) {
        const before = invokedOn.length;
        expect(dFold.after(h).refusal, "precedence: folded beats withheld").toEqual({ code: "folded" });
        expect(invokedOn.length, "precedence: folded skips ops").toBe(before);
        counts.folded++;
      }
    }

    // Verify changeOf (called during hit creation's goneSides) never invokes ops on a still or base-folded run neighbor.
    invokedOn.length = 0;
    const stillNeighbor = tilingDrag(three, pane("a"), { ops: foldSpy, area: AREA, min: uniform(30), still: (p) => p === "b" });
    stillNeighbor.hit("lift");
    stillNeighbor.hit("base");
    expect(
      invokedOn.filter((entry) => entry.startsWith("swap:b") || entry.startsWith("beside:b:")),
      "changeOf guard: ops never called on still run neighbor",
    ).toEqual([]);

    // Named-case fold: pane open at lift and folded in base (run neighbor next to subject) must not invoke ops in changeOf.
    const namedTree: Tree = { split: { axis: "x", ratio: 0.45, a: { pane: "a" }, b: { axis: "x", ratio: 0.5, a: { pane: "b" }, b: { pane: "c" } } } };
    // Lift opens a and b, folds c; or pick a tree where releasing a causes b to fold in base:
    // Use floor: a=100, b=300, c=300 on 500 px with order [a, c, b]: lift opens a and c, folds b; instead order [a, b, c] where
    // b is open at lift (floor 200) and c is open (floor 200) in 500 px, then test still & folded guard on changeOf.
    invokedOn.length = 0;
    const namedFold: SplitFold<string> = {
      floor: (node) => ("pane" in node && node.pane === "b" ? 260 : 200),
      spine: 14,
      order: ["c", "a", "b"],
    };
    // At lift: a (200) + c (200) fit in 440, b (260) is folded. In base (a released): c (200) + b (260) > 440, b stays folded.
    const dNamed = tilingDrag(namedTree, pane("a"), { ops: foldSpy, area: { x: 0, y: 0, width: 440, height: 300 }, min: uniform(30), fold: namedFold });
    dNamed.hit("lift");
    dNamed.hit("base");
    for (const at of new Set(dNamed.base.folds.flatMap((f) => f.panes))) {
      expect(
        invokedOn.filter((entry) => entry.startsWith(`swap:${at}`) || entry.startsWith(`beside:${at}:`)),
        "changeOf guard: ops never called on base-folded pane",
      ).toEqual([]);
    }

    expect(counts.self, "floor: self > withheld").toBeGreaterThan(20);
    expect(counts.selfOwnStack, "floor: own-stack self > withheld").toBeGreaterThan(5);
    expect(counts.folded, "floor: folded > withheld").toBeGreaterThan(2);
    expect(counts.missing, "floor: missing > withheld").toBeGreaterThan(20);
    expect(counts.still, "floor: still > withheld").toBeGreaterThan(20);
    expect(counts.join, "floor: join > withheld").toBeGreaterThan(0);
  });
});

describe("withheld drag places: hit half, both bases, folds, join fall-through and home non-stickiness", () => {
  it("tilingHitConformance passes across both bases and folds with non-zero withheld-refused floors", () => {
    const base = splitTreeOps<string>({ bar: 26 });
    const trees = [three, stacked, ...seededTrees(404, 10, true)];
    const ops = withholding(base, {
      swap: (t, s, at) => {
        if (s.kind === "pane" && base.stackOf?.(t, s.pane)) {
          const to = base.stackOf(t, at);
          return to == null || to.id !== base.stackOf(t, s.pane)!.id;
        }
        return at === "c" || at === "p1";
      },
      beside: (_r, _s, at, side) => (at === "c" || at === "p0") && side === "right",
      join: (_r, _s, at, index) => (at === "b" || at === "p2") && (index === undefined || index === 0),
    });

    const r = tilingHitConformance(trees, { ops, area: AREA, gap: 8, min: uniform(40) });
    expect(r.counts["withheld-refused"].failed, "withheld-refused: tilingHitConformance failed").toBe(0);
    expect(r.failures, "withheld-refused: hit conformance failures").toEqual([]);
    expect(r.ok, "withheld-refused: hit conformance ok").toBe(true);
    expect(r.counts["withheld-refused"].checked, "floor: hit conformance withheld-refused checked").toBeGreaterThan(100);

    // Folding trees with withholding on both bases + railOffset.
    const foldTrees: Tree[] = [
      { split: { axis: "x", ratio: 0.4, a: { pane: "a" }, b: { axis: "x", ratio: 0.5, a: { pane: "b" }, b: { axis: "y", ratio: 0.5, a: { pane: "c" }, b: { pane: "d" } } } } },
      {
        split: { axis: "x", ratio: 0.5, a: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, b: { axis: "y", ratio: 0.5, a: { pane: "c" }, b: { pane: "d" } } },
        stacks: [{ id: "st", members: ["b", "b2"], active: "b" }],
      },
    ];
    const foldArea: Rect = { x: 0, y: 0, width: 420, height: 320 };
    const fold: SplitFold<string> = { floor: () => 180, spine: 14, order: ["a", "b", "c", "d"], segmentFloor: 24 };
    const foldOps = withholding(splitTreeOps<string>({ bar: 24 }), {
      swap: (_t, _s, at) => at === "b" || at === "c",
      beside: (_r, _s, at, side) => at === "b" && side === "bottom",
    });
    const rf = tilingHitConformance(foldTrees, { ops: foldOps, area: foldArea, gap: 6, min: uniform(30), fold, railOffset: () => 4 });
    expect(rf.counts["withheld-refused"].failed, "withheld-refused under fold: failed").toBe(0);
    expect(rf.failures, "withheld-refused under fold: failures").toEqual([]);
    expect(rf.ok, "withheld-refused under fold: ok").toBe(true);
    expect(rf.counts["withheld-refused"].checked, "floor: withheld-refused checked under fold").toBeGreaterThan(10);
    expect(rf.counts["spine-no-place"].checked, "floor: spine-no-place under fold with withholding").toBeGreaterThan(0);
  });

  it("withheld join falls through to live body or homeBand, and reports refused join over a refused body, on both bases", () => {
    const base = splitTreeOps<string>({ bar: 26 });
    const floors = { liftFallToBody: 0, baseFallToBody: 0, liftFallToBand: 0, baseFallToBand: 0, liftRefusedJoin: 0, baseRefusedJoin: 0 };

    // 1. Withheld join over live body (c) and over run neighbor's homeBand (b in three, where b's top bar sits over homeBand).
    const withholdJoinOnly = withholding(base, { join: () => true });
    for (const tree of [three, stacked]) {
      const drag = tilingDrag(tree, pane("a"), { ops: withholdJoinOnly, area: AREA, gap: 8, min: uniform(40) });
      for (const basis of ["lift", "base"] as const) {
        const hit = drag.hit(basis);
        // Over c's title bar (or tab slot in stacked): top strip of c is live beside(c, top) → falls through!
        const C = drag[basis].layout.get("c")!;
        const pOnC: Point = { x: C.x + 20, y: C.y + 10 };
        const placeC = hit.placeAt(pOnC);
        expect(placeC, "withheld join over live body: falls through to live place").not.toBeNull();
        expect(hit.heldOf(placeC!)?.kind, "withheld join over live body: not join").not.toBe("join");
        readAt(hit, { x: -500, y: -500 });
        const rC = readAt(hit, pOnC);
        expect(rC.refused, "withheld join over live body: no refusal").toBeNull();
        if (basis === "lift") floors.liftFallToBody++;
        else floors.baseFallToBody++;

        // Over b's title bar (b is run neighbor below a in three/stacked): b's facing top band is home!
        const B = drag[basis].layout.get("b")!;
        // On base basis, b grew up into home (a's lift rect); pick a point on b's bar outside home (or on lift, b's bar at B.y + 10).
        // On lift basis, B.y + 10 is inside b's bar AND inside b's homeBand; on base basis, B.y is 0 (inside home), so use a bottom-up column where b is above a!
        if (basis === "lift") {
          const pOnB: Point = { x: B.x + B.width / 2, y: B.y + 10 };
          expect(hit.placeAt(pOnB), "withheld join over homeBand: falls through to home").toBe("home");
          floors.liftFallToBand++;
        }
      }
    }
    // Base basis check for withheld join falling through to homeBand:
    // Narrow left pane a (ratio 0.1) beside b: on base b expands to the full width, and its left homeBand (0..200)
    // extends past home (0..76), so a bar at x=100..140 sits over b's homeBand outside home.
    const narrowLeftRow: Tree = { split: { axis: "x", ratio: 0.1, a: { pane: "a" }, b: { pane: "b" } } };
    const bandBarOps: Ops = {
      ...withholding(base, { join: () => true }),
      parts: (_t, _pane, r) => [{ key: "bar", rect: { x: r.x + 100, y: r.y, width: 40, height: r.height } }],
    };
    const dBand = tilingDrag(narrowLeftRow, pane("a"), { ops: bandBarOps, area: AREA, gap: 8, min: uniform(40) });
    const bBase = dBand.base.layout.get("b")!;
    const pBandBase: Point = { x: bBase.x + 120, y: bBase.y + bBase.height / 2 };
    expect(pBandBase.x, "base probe is outside home rect").toBeGreaterThan(dBand.home!.x + dBand.home!.width);
    expect(dBand.hit("base").placeAt(pBandBase), "withheld join over base homeBand: falls through to home").toBe("home");
    floors.baseFallToBand++;

    // 2. Withheld join over a refused body (all body places on c also withheld) → reports refused join on both bases!
    const withholdAllOnC = withholding(base, {
      swap: (_t, _s, at) => at === "c",
      beside: (_r, _s, at) => at === "c",
      join: (_r, _s, at) => at === "c",
    });
    for (const tree of [three, stacked]) {
      const drag = tilingDrag(tree, pane("a"), { ops: withholdAllOnC, area: AREA, gap: 8, min: uniform(40) });
      for (const basis of ["lift", "base"] as const) {
        const hit = drag.hit(basis);
        const C = drag[basis].layout.get("c")!;
        const pOnBar: Point = { x: C.x + 20, y: C.y + 10 };
        expect(hit.placeAt(pOnBar), "withheld join over refused body: placeAt is null").toBeNull();
        expect(hit.hold(null, pOnBar), "withheld join over refused body: hold(null) is null").toBeNull();
        readAt(hit, { x: -500, y: -500 });
        const r = hit.read({ shown: null }, pOnBar);
        expect(r.held, "withheld join over refused body: held is null").toBeNull();
        expect(r.refused?.kind, "withheld join over refused body: refused is join").toBe("join");
        expect(r.refused && r.refused.kind === "join" ? r.refused.at : null, "withheld join over refused body: refused at c").toBe("c");
        expect(r.mark, "withheld join over refused body: mark is null").toBeNull();
        expect(hit.drawn(r), "withheld join over refused body: drawn is rest").toBe(basis === "base" ? drag.base : drag.lift);
        expect(hit.release(r).tree, "withheld join over refused body: release commits lift").toBe(tree);
        if (basis === "lift") floors.liftRefusedJoin++;
        else floors.baseRefusedJoin++;
      }
    }

    expect(floors.liftFallToBody, "floor: lift join fall-through to body").toBeGreaterThan(0);
    expect(floors.baseFallToBody, "floor: base join fall-through to body").toBeGreaterThan(0);
    expect(floors.liftFallToBand, "floor: lift join fall-through to homeBand").toBeGreaterThan(0);
    expect(floors.baseFallToBand, "floor: base join fall-through to homeBand").toBeGreaterThan(0);
    expect(floors.liftRefusedJoin, "floor: lift refused join over refused body").toBeGreaterThan(0);
    expect(floors.baseRefusedJoin, "floor: base refused join over refused body").toBeGreaterThan(0);
  });

  it("withheld places are excluded from homePieces: holding home does not stick over a withheld zone", () => {
    const base = splitTreeOps<string>({ bar: 26 });
    const withholdC = withholding(base, {
      swap: (_t, _s, at) => at === "c",
      beside: (_r, _s, at, side) => at === "c" && side === "right",
    });
    const drag = tilingDrag(three, pane("a"), { ops: withholdC, area: AREA, gap: 8, min: uniform(40) });
    const home = drag.home!;
    const fromHome: TilingHold = { place: "home", from: { x: home.x + home.width / 2, y: home.y + home.height / 2 } };
    let checked = 0;
    for (const basis of ["lift", "base"] as const) {
      const hit = drag.hit(basis);
      const C = drag[basis].layout.get("c")!;
      // Center of c (withheld swap) and right edge of c (withheld beside right), both far from home (x=0..316).
      const probes: readonly [Point, string][] = [
        [{ x: C.x + C.width / 2, y: C.y + C.height / 2 }, "swap"],
        [{ x: C.x + C.width - 8, y: C.y + C.height / 2 }, "beside"],
      ];
      for (const [p, kind] of probes) {
        expect(hit.placeAt(p), "withheld zone has null placeAt").toBeNull();
        expect(hit.hold(fromHome, p), "home hold must not stick over withheld zone").toBeNull();
        // Stateful walk: enter home, then jump into the withheld zone.
        readAt(hit, fromHome.from);
        const r = readAt(hit, p);
        expect(r.held, "from home into withheld zone: held is null").toBeNull();
        expect(r.refused?.kind, "from home into withheld zone: refused kind matches").toBe(kind);
        expect(r.mark, "from home into withheld zone: mark is null").toBeNull();
        checked++;
      }
    }
    expect(checked, "floor: home non-stickiness checks across both bases").toBeGreaterThanOrEqual(4);
  });
});

describe("withheld drag places: run-neighbor goneSides and homeBand across all withholding masks", () => {
  interface NeighborCase {
    readonly name: string;
    readonly tree: Tree;
    readonly subject: string;
    readonly neighbor: string;
    readonly facing: Side;
    readonly far: Side;
  }

  const neighborCases: readonly NeighborCase[] = [
    { name: "column: a over b", tree: three, subject: "a", neighbor: "b", facing: "top", far: "bottom" },
    { name: "column: b under a", tree: three, subject: "b", neighbor: "a", facing: "bottom", far: "top" },
    { name: "row: a left of b", tree: { split: { axis: "x", ratio: 0.45, a: { pane: "a" }, b: { pane: "b" } } }, subject: "a", neighbor: "b", facing: "left", far: "right" },
    { name: "row: b right of a", tree: { split: { axis: "x", ratio: 0.55, a: { pane: "a" }, b: { pane: "b" } } }, subject: "b", neighbor: "a", facing: "right", far: "left" },
    {
      name: "3-pane column: s in middle, above b",
      tree: { split: { axis: "y", ratio: 0.3, a: { pane: "a" }, b: { axis: "y", ratio: 0.45, a: { pane: "s" }, b: { pane: "b" } } } },
      subject: "s",
      neighbor: "b",
      facing: "top",
      far: "bottom",
    },
    {
      name: "3-pane row: s in middle, right of a",
      tree: { split: { axis: "x", ratio: 0.35, a: { pane: "a" }, b: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "b" } } } },
      subject: "s",
      neighbor: "a",
      facing: "right",
      far: "left",
    },
  ];

  const edgePoint = (r: Rect, side: Side, inset = 4): Point =>
    side === "top"
      ? { x: r.x + r.width / 2, y: r.y + inset }
      : side === "bottom"
        ? { x: r.x + r.width / 2, y: r.y + r.height - inset }
        : side === "left"
          ? { x: r.x + inset, y: r.y + r.height / 2 }
          : { x: r.x + r.width - inset, y: r.y + r.height / 2 };

  it("all 3 run-neighbor withholding cases (swap, beside facing, beside far) and swap+facing pass conformance and keep exact zones on both bases", () => {
    const base = splitTreeOps<string>();
    const floors = {
      swapOnlyLift: 0,
      swapOnlyBase: 0,
      facingOnlyLift: 0,
      facingOnlyBase: 0,
      farOnlyLift: 0,
      farOnlyBase: 0,
      swapAndFacingLift: 0,
      swapAndFacingBase: 0,
    };

    for (const nc of neighborCases) {
      const optionsFor = (ops: Ops): TilingDragOptions<Tree, string> => ({ ops, area: AREA, gap: 8, min: uniform(40) });

      // Mask 1: swap withheld only → keeps homeBand, center reports refused swap, far stays live beside(far)!
      const swapOnlyOps = withholding(base, { swap: (_t, _s, at) => at === nc.neighbor });
      const r1 = tilingHitConformance([nc.tree], optionsFor(swapOnlyOps));
      expect(r1.failures, `run-neighbor swap-only conformance (${nc.name})`).toEqual([]);
      expect(r1.counts["withheld-refused"].checked, `run-neighbor swap-only checked (${nc.name})`).toBeGreaterThan(0);

      const d1 = tilingDrag(nc.tree, pane(nc.subject), optionsFor(swapOnlyOps));
      for (const basis of ["lift", "base"] as const) {
        const hit = d1.hit(basis);
        const N = d1[basis].layout.get(nc.neighbor)!;
        expect(hit.heldOf(`beside:${nc.far}:${nc.neighbor}`), "run-neighbor swap-only: far side stays on map").not.toBeNull();
        expect(hit.heldOf(`beside:${nc.facing}:${nc.neighbor}`), "run-neighbor swap-only: facing side still replaced by homeBand").toBeNull();
        // Far edge reads live beside(far) (uncovered by home on both bases).
        const pFar = edgePoint(N, nc.far);
        expect(hit.placeAt(pFar), "run-neighbor swap-only: far edge is live beside(far)").toBe(`beside:${nc.far}:${nc.neighbor}`);
        // Facing band (on lift, guaranteed outside home rect) reads home; center reads refused swap.
        const pCenter: Point = { x: N.x + N.width / 2, y: N.y + N.height / 2 };
        if (basis === "lift") {
          expect(hit.placeAt(edgePoint(N, nc.facing)), "run-neighbor swap-only: facing band stays home").toBe("home");
          expect(hit.placeAt(pCenter), "run-neighbor swap-only: center is null (withheld swap)").toBeNull();
          readAt(hit, { x: -500, y: -500 });
          expect(hit.read({ shown: null }, pCenter).refused, "run-neighbor swap-only: center refuses swap").toEqual({ kind: "swap", at: nc.neighbor });
          floors.swapOnlyLift++;
        } else {
          floors.swapOnlyBase++;
        }
      }

      // Mask 2: beside(facing) withheld only → facing stays as refused side strip with NO homeBand; far merges into swap!
      const facingOnlyOps = withholding(base, { beside: (_r, _s, at, side) => at === nc.neighbor && side === nc.facing });
      const r2 = tilingHitConformance([nc.tree], optionsFor(facingOnlyOps));
      expect(r2.failures, `run-neighbor facing-only conformance (${nc.name})`).toEqual([]);
      expect(r2.counts["withheld-refused"].checked, `run-neighbor facing-only checked (${nc.name})`).toBeGreaterThan(0);

      const d2 = tilingDrag(nc.tree, pane(nc.subject), optionsFor(facingOnlyOps));
      for (const basis of ["lift", "base"] as const) {
        const hit = d2.hit(basis);
        const N = d2[basis].layout.get(nc.neighbor)!;
        expect(hit.heldOf(`beside:${nc.facing}:${nc.neighbor}`), "run-neighbor facing-only: facing side stays on map").not.toBeNull();
        expect(hit.heldOf(`beside:${nc.far}:${nc.neighbor}`), "run-neighbor facing-only: far side still merges into swap").toBeNull();
        expect(hit.placeAt(edgePoint(N, nc.far)), "run-neighbor facing-only: far edge reads swap").toBe(`swap:${nc.neighbor}`);
        if (basis === "lift") {
          const pFace = edgePoint(N, nc.facing);
          expect(hit.placeAt(pFace), "run-neighbor facing-only: facing strip is null (no homeBand)").toBeNull();
          readAt(hit, { x: -500, y: -500 });
          expect(hit.read({ shown: null }, pFace).refused, "run-neighbor facing-only: facing strip refuses beside(facing)").toEqual({
            kind: "beside",
            at: nc.neighbor,
            side: nc.facing,
          });
          floors.facingOnlyLift++;
        } else {
          floors.facingOnlyBase++;
        }
      }

      // Mask 3: beside(far) withheld only → far stays as refused side strip (not merged into swap), facing keeps homeBand!
      const farOnlyOps = withholding(base, { beside: (_r, _s, at, side) => at === nc.neighbor && side === nc.far });
      const r3 = tilingHitConformance([nc.tree], optionsFor(farOnlyOps));
      expect(r3.failures, `run-neighbor far-only conformance (${nc.name})`).toEqual([]);
      expect(r3.counts["withheld-refused"].checked, `run-neighbor far-only checked (${nc.name})`).toBeGreaterThan(0);

      const d3 = tilingDrag(nc.tree, pane(nc.subject), optionsFor(farOnlyOps));
      for (const basis of ["lift", "base"] as const) {
        const hit = d3.hit(basis);
        const N = d3[basis].layout.get(nc.neighbor)!;
        expect(hit.heldOf(`beside:${nc.far}:${nc.neighbor}`), "run-neighbor far-only: far side stays on map").not.toBeNull();
        expect(hit.heldOf(`beside:${nc.facing}:${nc.neighbor}`), "run-neighbor far-only: facing side replaced by homeBand").toBeNull();
        const pFar = edgePoint(N, nc.far);
        expect(hit.placeAt(pFar), "run-neighbor far-only: far strip is null (withheld)").toBeNull();
        readAt(hit, { x: -500, y: -500 });
        expect(hit.read({ shown: null }, pFar).refused, "run-neighbor far-only: far strip refuses beside(far)").toEqual({
          kind: "beside",
          at: nc.neighbor,
          side: nc.far,
        });
        if (basis === "lift") {
          expect(hit.placeAt(edgePoint(N, nc.facing)), "run-neighbor far-only: facing band stays home").toBe("home");
          expect(hit.placeAt({ x: N.x + N.width / 2, y: N.y + N.height / 2 }), "run-neighbor far-only: center is live swap").toBe(`swap:${nc.neighbor}`);
          floors.farOnlyLift++;
        } else {
          floors.farOnlyBase++;
        }
      }

      // Mask 4: swap + beside(facing) both withheld → facing refused strip, no homeBand, center refused swap, far live beside(far)!
      const swapAndFacingOps = withholding(base, {
        swap: (_t, _s, at) => at === nc.neighbor,
        beside: (_r, _s, at, side) => at === nc.neighbor && side === nc.facing,
      });
      const r4 = tilingHitConformance([nc.tree], optionsFor(swapAndFacingOps));
      expect(r4.failures, `run-neighbor swap+facing conformance (${nc.name})`).toEqual([]);
      expect(r4.counts["withheld-refused"].checked, `run-neighbor swap+facing checked (${nc.name})`).toBeGreaterThan(0);

      const d4 = tilingDrag(nc.tree, pane(nc.subject), optionsFor(swapAndFacingOps));
      for (const basis of ["lift", "base"] as const) {
        const hit = d4.hit(basis);
        const N = d4[basis].layout.get(nc.neighbor)!;
        expect(hit.heldOf(`beside:${nc.facing}:${nc.neighbor}`), "run-neighbor swap+facing: facing stays on map").not.toBeNull();
        expect(hit.heldOf(`beside:${nc.far}:${nc.neighbor}`), "run-neighbor swap+facing: far stays on map").not.toBeNull();
        expect(hit.placeAt(edgePoint(N, nc.far)), "run-neighbor swap+facing: far edge is live beside(far)").toBe(`beside:${nc.far}:${nc.neighbor}`);
        if (basis === "lift") {
          expect(hit.placeAt(edgePoint(N, nc.facing)), "run-neighbor swap+facing: facing is null (refused)").toBeNull();
          expect(hit.placeAt({ x: N.x + N.width / 2, y: N.y + N.height / 2 }), "run-neighbor swap+facing: center is null (refused)").toBeNull();
          floors.swapAndFacingLift++;
        } else {
          floors.swapAndFacingBase++;
        }
      }
    }

    for (const [k, v] of Object.entries(floors)) expect(v, `floor: run-neighbor ${k}`).toBeGreaterThanOrEqual(neighborCases.length);
  });
});
