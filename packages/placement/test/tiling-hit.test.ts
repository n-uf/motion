/** ./tiling, a drag's hit half: `tilingDrag(...).hit(basis)` over the reference adapter, and the properties of `tilingHitConformance`. */
import { describe, expect, it } from "vitest";
import type { DragFrame, DragIntentOptions, DragTarget } from "../../motion/src/drag/intent";
import type { Point, Rect } from "../index";
import {
  splitTreeOps,
  tilingDrag,
  type Split,
  type StackedSplit,
  type TilingDragOptions,
  type TilingHit,
  type TilingHitFrame,
  type TilingHitIntent,
  type TilingHitTarget,
  type TilingSubject,
} from "../src/tiling";
import { tilingHitConformance, tilingSubjects } from "../src/testing";
import { tilingHitConformanceRun } from "../src/tiling/conformance";
import { hitStartCheck, randomTree, seeded, uniform } from "./tiling-fixture";

const ops = splitTreeOps<string>({ bar: 26 });
const AREA: Rect = { x: 0, y: 0, width: 800, height: 500 };
const opts = (more: Partial<TilingDragOptions<StackedSplit<string>, string>> = {}): TilingDragOptions<StackedSplit<string>, string> => ({ ops, area: AREA, gap: 8, min: uniform(40), ...more });
const pane = (p: string): TilingSubject<string> => ({ kind: "pane", pane: p });

/** a over b on the left (40 %), c on the right. */
const three: StackedSplit<string> = { split: { axis: "x", ratio: 0.4, a: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, b: { pane: "c" } } };
/** a over b on the left, a stack of c, d, e on the right. */
const stacked: StackedSplit<string> = { ...three, stacks: [{ id: "s", members: ["c", "d", "e"], active: "c" }] };

/** Drive the hit as an intent with its tuning does: the target the held place is on shows. */
function at<T>(hit: TilingHit<T, string>, p: Point) {
  const shown = hit.targets.find((t) => hit.placeOf(t, p) !== null) ?? null;
  return hit.read({ shown }, p);
}
const show = (h: { kind: string; at?: string; side?: string; index?: number } | null): string =>
  h === null ? "nothing" : h.kind === "home" ? "home" : `${h.kind} ${h.at}${h.side ? ` ${h.side}` : ""}${h.index !== undefined ? ` @${h.index}` : ""}`;

describe("the hit's shapes fit @n-uf/motion/drag's intent (a type check: placement imports nothing of motion)", () => {
  it("targets are drag targets, the intent options are intent options, the frame is read as given", () => {
    /** A fits B (one way: A is assignable to B). */
    type Fits<A, B> = [A] extends [B] ? true : false;
    /** A and B are the same (both ways). */
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
    const target: Fits<TilingHitTarget<string>, DragTarget> = true;
    // The intent's options are exactly `tuning` and `placeOf`, both ways: a `home` (or any other key) coming back fails here.
    const keys: Same<keyof TilingHitIntent<string>, "tuning" | "placeOf"> = true;
    const tuning: Fits<TilingHitIntent<string>["tuning"], NonNullable<DragIntentOptions<TilingHitTarget<string>>["tuning"]>> = true;
    const placeOf: Same<TilingHitIntent<string>["placeOf"], NonNullable<DragIntentOptions<TilingHitTarget<string>>["placeOf"]>> = true;
    // The intent's options in whole: no home is needed (it is optional), so `{ ...hit.intent }` is all of them.
    const whole: Fits<TilingHitIntent<string>, DragIntentOptions<TilingHitTarget<string>>> = true;
    const frame: Fits<DragFrame<TilingHitTarget<string>>, TilingHitFrame<TilingHitTarget<string>>> = true;
    expect([target, keys, tuning, placeOf, whole, frame]).toEqual([true, true, true, true, true, true]);
  });
});

describe("drag.hit(basis) is remembered per drag and basis", () => {
  it("the same hit, with its one hold, on every call; the first call's options stand", () => {
    const d = tilingDrag(three, pane("a"), opts());
    const first = d.hit("lift", { edge: 4 });
    expect(d.hit("lift")).toBe(first);
    expect(d.hit("lift", { edge: 20 })).toBe(first);
    expect(d.hit("base")).not.toBe(first);
    expect(d.hit("base")).toBe(d.hit("base"));
  });
});

describe("hit on the lift (marks over the lift layout)", () => {
  const d = tilingDrag(three, pane("a"), opts());
  const hit = d.hit("lift");
  const B = d.lift.layout.get("b")!;

  it("a straight drag down from home over its run neighbor below: home, its title bar, its facing band (home), then swap down to its bottom", () => {
    const seen: string[] = [];
    for (let y = 100; y <= 495; y += 2) {
      const r = at(hit, { x: B.x + B.width / 2, y });
      const s = show(r.held);
      if (seen[seen.length - 1] !== s) seen.push(s);
      if (r.mark) expect(r.mark.rect.y >= B.y - 1e-6 && r.mark.rect.y + r.mark.rect.height <= B.y + B.height + 1e-6).toBe(true);
    }
    expect(seen).toEqual(["home", "join b", "home", "swap b"]);
  });

  it("across the neighbor its side bands stay sides: a sweep from left to right reads left, swap, right", () => {
    const seen: string[] = [];
    at(hit, { x: -500, y: -500 });
    for (let x = B.x + 1; x <= B.x + B.width - 1; x += 2) {
      const s = show(at(hit, { x, y: B.y + B.height / 2 + 20 }).held);
      if (seen[seen.length - 1] !== s) seen.push(s);
    }
    expect(seen).toEqual(["beside b left", "swap b", "beside b right"]);
  });

  it("the mark is a region of the lift layout: a side's half, a swap's outline and the wash in home", () => {
    at(hit, { x: -500, y: -500 });
    const r = at(hit, { x: B.x + B.width / 2, y: B.y + B.height / 2 });
    expect(r.mark).toEqual({ kind: "swap", at: "b", rect: B, wash: d.home });
    at(hit, { x: -500, y: -500 });
    const s = at(hit, { x: B.x + 4, y: B.y + B.height / 2 });
    expect(s.mark).toEqual({ kind: "beside", at: "b", side: "left", rect: { x: B.x, y: B.y, width: B.width / 2, height: B.height } });
    expect(hit.drawn(s)).toBe(d.lift);
    expect(hit.release(s)).toBe(d.after({ kind: "beside", at: "b", side: "left" }));
  });

  it("every pane is a target on the lift, also one the base would cover with home", () => {
    expect(hit.targets.map((t) => t.id).sort()).toEqual(["home", "pane:b", "pane:c", "part:b:bar", "part:c:bar"]);
  });

  it("a still pointer and a ±3 px wobble at each switch point change nothing", () => {
    const x = B.x + B.width / 2;
    let prev = show(at(hit, { x, y: 100 }).held);
    for (let y = 100; y <= 495; y += 1) {
      const now = show(at(hit, { x, y }).held);
      // The gutter left past home's 6 px edge is 2 px here (gap 8): a ±3 px wobble can't stay in it, so it is not one.
      if (now !== prev && now === "nothing") prev = now;
      if (now !== prev) {
        for (const dy of [0, 3, -3, 2, -2, 1, 0]) expect(show(at(hit, { x, y: y + dy }).held)).toBe(now);
        prev = now;
      }
    }
  });
});

describe("run neighbors swap along their run; other panes keep their sides", () => {
  const bottomOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height - 3 });
  const topOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + 30 });

  /** The place at a point, as nothing held gives it. */
  const placeAt = (hit: TilingHit<StackedSplit<string>, string>, p: Point): string => show(hit.heldOf(hit.placeAt(p)!));

  it("a run neighbor (a over b in one column): b's bottom band is the swap, on both maps", () => {
    const d = tilingDrag(three, pane("a"), opts());
    for (const basis of ["lift", "base"] as const) {
      expect(placeAt(d.hit(basis), bottomOf(d[basis].layout.get("b")!))).toBe("swap b");
    }
  });

  it("the neighbor's swap share is an option: a wider swap leaves narrower side strips", () => {
    const d = tilingDrag(three, pane("a"), opts());
    const B = d.lift.layout.get("b")!;
    const at = (x: number): Point => ({ x, y: B.y + B.height / 2 });
    // 0.56 by default: each side strip is 22 % of the width, so 20 % in is the left strip and 30 % in the swap.
    expect(placeAt(d.hit("lift"), at(B.x + B.width * 0.2))).toBe("beside b left");
    expect(placeAt(d.hit("lift"), at(B.x + B.width * 0.3))).toBe("swap b");
    const wide = tilingDrag(three, pane("a"), opts()).hit("lift", { neighborSwap: 0.8 });
    expect(placeAt(wide, at(B.x + B.width * 0.15))).toBe("swap b");
    expect(placeAt(wide, at(B.x + B.width * 0.05))).toBe("beside b left");
  });

  it("a row next to the subject (a over b and c side by side): no run neighbor, b's bands stay sides", () => {
    const t: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { axis: "x", ratio: 0.5, a: { pane: "b" }, b: { pane: "c" } } } };
    const d = tilingDrag(t, pane("a"), opts());
    const B = d.lift.layout.get("b")!;
    expect(placeAt(d.hit("lift"), bottomOf(B))).toBe("beside b bottom");
    expect(placeAt(d.hit("lift"), topOf(B))).toBe("beside b top");
  });

  it("2×2 grids: built as two columns the pane below is swap-only; built as two rows it keeps its five regions", () => {
    const columns: StackedSplit<string> = { split: { axis: "x", ratio: 0.5, a: { axis: "y", ratio: 0.5, a: { pane: "s" }, b: { pane: "n" } }, b: { axis: "y", ratio: 0.5, a: { pane: "t" }, b: { pane: "u" } } } };
    const rows: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "t" } }, b: { axis: "x", ratio: 0.5, a: { pane: "n" }, b: { pane: "u" } } } };
    const [dc, dr] = [tilingDrag(columns, pane("s"), opts()), tilingDrag(rows, pane("s"), opts())];
    expect(dc.lift.layout.get("n")).toEqual(dr.lift.layout.get("n"));
    const N = dc.lift.layout.get("n")!;
    expect(placeAt(dc.hit("lift"), bottomOf(N))).toBe("swap n");
    expect(placeAt(dr.hit("lift"), bottomOf(N))).toBe("beside n bottom");
    expect(placeAt(dr.hit("lift"), topOf(N))).toBe("beside n top");
  });

  it("a stack as the neighbor reads home on the side facing the subject: its far side puts the subject beyond the stack", () => {
    const t: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, stacks: [{ id: "g", members: ["b", "x"], active: "b" }] };
    const d = tilingDrag(t, pane("a"), opts());
    const B = d.lift.layout.get("b")!;
    expect(placeAt(d.hit("lift"), topOf(B))).toBe("home");
    expect(placeAt(d.hit("lift"), { x: B.x + B.width / 2, y: B.y + B.height * 0.4 })).toBe("swap b");
    expect(placeAt(d.hit("lift"), bottomOf(B))).toBe("beside b bottom");
  });

  it("a torn tab has no run neighbor: the pane below keeps its five regions", () => {
    const t: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } }, stacks: [{ id: "g", members: ["a", "x"], active: "a" }] };
    const d = tilingDrag(t, pane("x"), opts());
    expect(placeAt(d.hit("lift"), bottomOf(d.lift.layout.get("b")!))).toBe("beside b bottom");
  });

  it("not adjacent (a over b over c, a dragged over c): above c is a side, not a swap", () => {
    const t: StackedSplit<string> = { split: { axis: "y", ratio: 0.34, a: { pane: "a" }, b: { axis: "y", ratio: 0.5, a: { pane: "b" }, b: { pane: "c" } } } };
    const d = tilingDrag(t, pane("a"), opts());
    expect(placeAt(d.hit("lift"), topOf(d.lift.layout.get("c")!))).toBe("beside c top");
    expect(placeAt(d.hit("lift"), bottomOf(d.lift.layout.get("b")!))).toBe("swap b");
  });
});

describe("hit on the base (the landed layout drawn)", () => {
  const d = tilingDrag(three, pane("a"), opts());
  const hit = d.hit("base");
  const B = d.base.layout.get("b")!;

  it("home covers the neighbor that grew, and wins over it", () => {
    expect(hit.placeAt({ x: 50, y: 100 })).toBe("home");
    expect(B.y).toBe(0);
  });

  it("a zone that runs on beneath home is held by its visible part only: home's rim far from it reads home", () => {
    // a over b, b's swap below home: taken in b, then the pointer at home's top edge (2 px in), far from where b's swap
    // shows. Home wins over what lies beneath it, so the swap is not kept there.
    const column: StackedSplit<string> = { split: { axis: "y", ratio: 0.7, a: { pane: "a" }, b: { pane: "b" } } };
    const dc = tilingDrag(column, pane("a"), opts());
    const h = dc.hit("base");
    const home = dc.home!;
    const Bb = dc.lift.layout.get("b")!;
    const taken = h.hold(null, { x: Bb.x + Bb.width / 2, y: Bb.y + Bb.height / 2 });
    expect(taken?.place).toBe("swap:b");
    expect(h.hold(taken, { x: home.x + home.width / 2, y: home.y + 2 })?.place).toBe("home");
    // Just inside home next to where the swap shows, the edge measure still keeps it.
    expect(h.hold(taken, { x: home.x + home.width / 2, y: home.y + home.height - 3 })?.place).toBe("swap:b");
  });

  it("a held insert draws its landed layout from the first frame, and its release commits it", () => {
    // b is a's run neighbor, so its bottom band is the swap: the insert is taken in its left strip.
    const r = at(hit, { x: B.x + 4, y: B.y + B.height - 40 });
    expect(show(r.held)).toBe("beside b left");
    expect(r.mark).toBeNull();
    expect(hit.drawn(r)).toBe(d.after(r.held!));
    expect(hit.release(r)).toBe(d.after(r.held!));
  });

  it("nothing held outside home draws the base, and releases home", () => {
    const r = at(hit, { x: -200, y: -200 });
    expect(r.held).toBeNull();
    expect(hit.drawn(r)).toBe(d.base);
    expect(hit.release(r).tree).toBe(three);
  });
});

describe("tab slots: the slot under the pointer gives the index; a torn tab's own cell is home", () => {
  it("tearing the drawn tab c out of c, d, e: its own cell and the next give the lift back, the third joins before e", () => {
    const d = tilingDrag(stacked, pane("c"), opts());
    expect(d.home).toBeNull();
    const hit = d.hit("lift");
    const S = d.lift.layout.get("c")!;
    expect(show(at(hit, { x: S.x + 40, y: S.y + 10 }).held)).toBe("home");
    at(hit, { x: -500, y: -500 });
    expect(show(at(hit, { x: S.x + 120, y: S.y + 10 }).held)).toBe("home");
    at(hit, { x: -500, y: -500 });
    expect(show(at(hit, { x: S.x + 200, y: S.y + 10 }).held)).toBe("join d @1");
    at(hit, { x: -500, y: -500 });
    expect(show(at(hit, { x: S.x + 300, y: S.y + 10 }).held)).toBe("join d");
  });

  it("a new tab slot is taken only past the edge measure and after the travel measure from where the last one was taken", () => {
    const d = tilingDrag(stacked, pane("a"), opts());
    const hit = d.hit("base");
    const S = d.base.layout.get("c")!;
    expect(show(at(hit, { x: S.x + 70, y: S.y + 10 }).held)).toBe("join c @0");
    // Into the next cell by 4 px: within the edge measure, the first holds.
    expect(show(at(hit, { x: S.x + 84, y: S.y + 10 }).held)).toBe("join c @0");
    // 8 px in, 18 px from where it was taken: within the travel measure (a quarter of the 80 px cell), still the first.
    expect(show(at(hit, { x: S.x + 88, y: S.y + 10 }).held)).toBe("join c @0");
    // 25 px from where it was taken: the next cell.
    expect(show(at(hit, { x: S.x + 95, y: S.y + 10 }).held)).toBe("join c @1");
  });
});

describe("tilingHitConformance: every property", () => {
  const trees = (seed: number, count: number, stacks: boolean): StackedSplit<string>[] => {
    const rnd = seeded(seed);
    return Array.from({ length: count }, () => {
      const t = randomTree(rnd, 2 + Math.floor(rnd() * 4), { axis: 0.8 });
      const map = (s: Split<number>): Split<string> => ("pane" in s ? { pane: `p${s.pane}` } : { ...s, a: map(s.a), b: map(s.b) });
      const split = map(t);
      if (!stacks || "pane" in split) return { split };
      const first = (s: Split<string>): string => ("pane" in s ? s.pane : first(s.a));
      const host = first(split);
      return { split, stacks: [{ id: `s:${host}`, members: [host, `${host}x`, `${host}y`], active: host }] };
    });
  };

  /** Trees the neighbor rule is easy to get wrong on: both 2×2 grids, nested runs, a row under the subject, a stack beside it. */
  const runs: StackedSplit<string>[] = [
    { split: { axis: "x", ratio: 0.5, a: { axis: "y", ratio: 0.5, a: { pane: "s" }, b: { pane: "n" } }, b: { axis: "y", ratio: 0.5, a: { pane: "t" }, b: { pane: "u" } } } },
    { split: { axis: "y", ratio: 0.5, a: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "t" } }, b: { axis: "x", ratio: 0.5, a: { pane: "n" }, b: { pane: "u" } } } },
    { split: { axis: "y", ratio: 0.3, a: { pane: "s" }, b: { axis: "y", ratio: 0.4, a: { pane: "a" }, b: { pane: "b" } } } },
    { split: { axis: "y", ratio: 0.5, a: { pane: "s" }, b: { axis: "x", ratio: 0.5, a: { pane: "a" }, b: { pane: "b" } } } },
    { split: { axis: "y", ratio: 0.5, a: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "t" } }, b: { pane: "n" } } },
    { split: { axis: "x", ratio: 0.35, a: { pane: "s" }, b: { axis: "x", ratio: 0.5, a: { pane: "n" }, b: { pane: "m" } } }, stacks: [{ id: "g", members: ["n", "n2"], active: "n" }] },
    { split: { axis: "y", ratio: 0.66, a: { pane: "s" }, b: { pane: "n" } }, stacks: [{ id: "h", members: ["s", "s2", "s3"], active: "s" }] },
    // s in the middle of a column: two run neighbors.
    { split: { axis: "y", ratio: 0.3, a: { pane: "a" }, b: { axis: "y", ratio: 0.45, a: { pane: "s" }, b: { pane: "b" } } } },
    // A row: plain run neighbors left and right.
    { split: { axis: "x", ratio: 0.4, a: { pane: "a" }, b: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "b" } } } },
  ];

  it("s in the middle of a run has two run neighbors; each reads home on its band facing s and swap at its far end", () => {
    const dc = tilingDrag(runs[7]!, pane("s"), opts());
    const column = dc.hit("lift");
    const placeAt = (hit: typeof column, p: Point): string => show(hit.heldOf(hit.placeAt(p)!));
    for (const k of ["a", "b"]) {
      const r = dc.lift.layout.get(k)!;
      const [facing, far] = k === "a" ? [r.y + r.height - 3, r.y + 30] : [r.y + 30, r.y + r.height - 3];
      expect(placeAt(column, { x: r.x + r.width / 2, y: facing })).toBe("home");
      expect(placeAt(column, { x: r.x + r.width / 2, y: far })).toBe(`swap ${k}`);
    }
    const dr = tilingDrag(runs[8]!, pane("s"), opts());
    const row = dr.hit("lift");
    const B = dr.lift.layout.get("b")!;
    expect(placeAt(row, { x: B.x + 3, y: B.y + B.height / 2 })).toBe("home");
    expect(placeAt(row, { x: B.x + B.width - 3, y: B.y + B.height / 2 })).toBe("swap b");
    expect(placeAt(row, { x: B.x + B.width / 2, y: B.y + B.height - 3 })).toBe("beside b bottom");
  });

  it("one pass: the 13 diagonal sweeps of the failed draft (bands added to the swap) meet each place at most once", () => {
    const all = [three, stacked, ...trees(11, 12, false), ...trees(23, 10, true)];
    const sweeps: [number, string, "lift" | "base", number, number, number, number][] = [
      [3, "p1", "lift", 478, 386, 190, 269],
      [5, "p0", "lift", 140, 70, 256, 388],
      [5, "p0", "lift", 16, 430, 369, 233],
      [5, "p1", "base", 573, 65, 588, 339],
      [5, "p1", "base", 469, 53, 617, 217],
      [5, "p2", "lift", 140, 70, 256, 388],
      [5, "p2", "lift", 16, 430, 369, 233],
      [9, "p0", "lift", 772, 77, 463, 157],
      [11, "p4", "lift", 723, 44, 742, 358],
      [12, "p0", "base", 628, 415, 334, 15],
      [19, "s:p2", "lift", 559, 400, 458, 19],
      [19, "p0", "lift", 559, 400, 458, 19],
      [20, "s:p0", "lift", 792, 449, 137, 480],
    ];
    for (const [i, who, basis, x0, y0, x1, y1] of sweeps) {
      const tree = all[i]!;
      const stack = tree.stacks?.find((s) => s.id === who);
      const drag = tilingDrag(tree, stack ? { kind: "stack", stack } : pane(who), opts());
      const hit = drag.hit(basis);
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 1.5);
      let state: ReturnType<typeof hit.hold> = null;
      const met: string[] = [];
      for (let s = 0; s <= steps; s++) {
        state = hit.hold(state, { x: x0 + ((x1 - x0) * s) / steps, y: y0 + ((y1 - y0) * s) / steps });
        if (state && met[met.length - 1] !== state.place) met.push(state.place);
      }
      expect({ sweep: `${i} ${who} ${basis}`, twice: met.filter((m, k) => m !== "home" && met.indexOf(m) !== k) }).toEqual({ sweep: `${i} ${who} ${basis}`, twice: [] });
    }
  });

  it("hold on the reference adapter, panes and stacks, both bases", () => {
    const r = tilingHitConformance([three, stacked, ...runs, ...trees(11, 12, false), ...trees(23, 10, true)], opts());
    expect(r.failures).toEqual([]);
    // `spine-no-place` and `named-case-refused` check only under a fold (test/tiling-fold-hit.test.ts runs them);
    // `withheld-refused` checks only when the adapter withholds a place (test/tiling-withheld.test.ts runs it).
    const conditional = new Set(["spine-no-place", "named-case-refused", "withheld-refused"]);
    for (const [p, c] of Object.entries(r.counts)) if (!conditional.has(p)) expect(c.checked, p).toBeGreaterThan(0);
    expect(r.counts["withheld-refused"].checked, "nothing withheld on splitTreeOps").toBe(0);
    expect(r.ok).toBe(true);
  });

  /** Run neighbors little more than a title bar (40 to 64 px along the run), above, below, left and right; and tab groups. */
  const shortNeighbors: StackedSplit<string>[] = [
    { split: { axis: "y", ratio: 0.91, a: { pane: "s" }, b: { pane: "n" } } },
    { split: { axis: "y", ratio: 0.09, a: { pane: "n" }, b: { pane: "s" } } },
    { split: { axis: "x", ratio: 0.93, a: { pane: "s" }, b: { pane: "n" } } },
    { split: { axis: "x", ratio: 0.07, a: { pane: "n" }, b: { pane: "s" } } },
    { split: { axis: "y", ratio: 0.2, a: { pane: "a" }, b: { axis: "y", ratio: 0.88, a: { pane: "s" }, b: { pane: "n" } } } },
    { split: { axis: "y", ratio: 0.91, a: { pane: "s" }, b: { pane: "n" } }, stacks: [{ id: "g", members: ["n", "n2"], active: "n" }] },
    { split: { axis: "y", ratio: 0.5, a: { pane: "n" }, b: { pane: "s" } }, stacks: [{ id: "g", members: ["n", "n2"], active: "n" }] },
    { split: { axis: "x", ratio: 0.5, a: { pane: "s" }, b: { pane: "n" } }, stacks: [{ id: "g", members: ["n2", "n", "n3"], active: "n" }] },
  ];

  it("a run neighbor's facing band reads home, one place with the lift rect; the rest of its swap rectangle is the swap", () => {
    const r = tilingHitConformanceRun([three, stacked, ...runs, ...shortNeighbors, ...trees(11, 12, false), ...trees(23, 10, true)], opts());
    const c = r.counts["neighbor-facing-band"];
    expect(c.failed, "neighbor-facing-band: points failed").toBe(0);
    expect(r.failures, "every property: no failure").toEqual([]);
    // 3371 points at the time of writing.
    expect(c.checked, "neighbor-facing-band: points checked").toBeGreaterThan(3000);
    // Floors: run neighbors whose band was checked (per lift and basis), along each axis, on each side of the subject,
    // short ones and groups. At the time of writing: x 86, y 128, before 113, after 101, short 10, group 22.
    const f = r.facingBands;
    expect(f.x, "facing band floor: along x").toBeGreaterThanOrEqual(60);
    expect(f.y, "facing band floor: along y").toBeGreaterThanOrEqual(90);
    expect(f.before, "facing band floor: before the subject").toBeGreaterThanOrEqual(80);
    expect(f.after, "facing band floor: after the subject").toBeGreaterThanOrEqual(70);
    expect(f.short, "facing band floor: short neighbors").toBeGreaterThanOrEqual(8);
    expect(f.group, "facing band floor: tab-group neighbors").toBeGreaterThanOrEqual(16);
    expect(r.ok).toBe(true);
  });

  it("the facing band, by hand: the pane below a 70 px pane in a column reads home at its bottom band and swaps above it", () => {
    // A tall pane over a short one, the short one dragged: the tall one's bottom band faces it.
    const t: StackedSplit<string> = { split: { axis: "y", ratio: 0.86, a: { pane: "chart" }, b: { pane: "next" } } };
    const d = tilingDrag(t, pane("next"), opts());
    const hit = d.hit("lift");
    const C = d.lift.layout.get("chart")!;
    const x = C.x + C.width / 2;
    for (const up of [3, 6, 14, 30]) expect(show(hit.heldOf(hit.placeAt({ x, y: C.y + C.height - up })!)), `facing band: ${up} px above the bottom`).toBe("home");
    expect(show(hit.heldOf(hit.placeAt({ x, y: C.y + C.height * 0.74 })!)), "facing band: past a quarter, the swap").toBe("swap chart");
    // From the lift rect into the band, the hold is the same: never taken anew.
    const fromHome = { place: "home", from: { x: d.home!.x + 10, y: d.home!.y + 10 } };
    expect(hit.hold(fromHome, { x, y: C.y + C.height - 14 }), "facing band: one place with the lift rect").toBe(fromHome);
    expect(hit.release(at(hit, { x, y: C.y + C.height - 14 })).tree, "facing band: a release changes nothing").toBe(t);
  });

  it('start: a hit made with start: "home" reads from home; with no home, or without it, from nothing held, as before', () => {
    // A hit made with `start: "home"` reads from home: its first read equals the pure read from home at every point.
    // With no home it equals a hit made without the option. A hit made without it reads from nothing held, as before.
    const all = [three, stacked, ...runs, ...trees(11, 12, false), ...trees(23, 10, true)];
    const r = hitStartCheck(all.map((tree) => ({ tree, options: opts(), subjects: tilingSubjects(tree, { ops }) })), 41);
    expect(r.fromHome, "start (from home): the first read is the pure read from home").toEqual([]);
    expect(r.later, "start (once): a later read steps from the hold, not from home again").toEqual([]);
    expect(r.homeless, "start (no home): the hit reads as one made without the option").toEqual([]);
    expect(r.fromNothing, "start (left out): the hit reads from nothing held").toEqual([]);
    expect(r.counts.withHome, "first reads with a home").toBeGreaterThan(1000);
    expect(r.counts.homeless, "first reads with no home (torn tabs)").toBeGreaterThan(100);
    expect(r.counts.entered, "first reads compared in whole with a hit brought to home").toBeGreaterThan(1000);
  });

  it("the hit shows the cap it resolved beside the edge measure", () => {
    const d = tilingDrag(three, pane("a"), opts());
    expect([d.hit("lift").cap, d.hit("lift").intent.tuning.band], "cap: the defaults").toEqual([0.25, 6]);
    const e = tilingDrag(three, pane("a"), opts());
    expect([e.hit("base", { cap: 0.4, edge: 9 }).cap, e.hit("base").intent.tuning.band], "cap: as given").toEqual([0.4, 9]);
    expect(tilingDrag(three, pane("a"), opts()).hit("lift", { cap: -1 }).cap, "cap: never below 0").toBe(0);
  });

  it("hold with floors and a minimum: inserts that move other panes are counted", () => {
    const floor = () => ({ min: 120 });
    const r = tilingHitConformance([three, stacked, ...trees(5, 8, false)], opts({ floor, min: uniform(60) }));
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("hold on master splits: a master split is no run, so panes across it keep their sides", () => {
    const rnd = seeded(31);
    const map = (s: Split<number>): Split<string> => ("pane" in s ? { pane: `p${s.pane}` } : { ...s, a: map(s.a), b: map(s.b) });
    const masters: StackedSplit<string>[] = Array.from({ length: 8 }, () => ({ split: map(randomTree(rnd, 3 + Math.floor(rnd() * 3), { master: 0.6 })) }));
    const hand: StackedSplit<string> = { split: { master: { count: 1, side: "left" }, a: { pane: "s" }, b: { axis: "y", ratio: 0.5, a: { pane: "n" }, b: { pane: "m" } } } };
    const r = tilingHitConformance([hand, ...masters], opts());
    expect(r.failures).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("hold with a run neighbor narrower than its run (a fixed length across): it keeps its sides", () => {
    const column: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { pane: "s" }, b: { pane: "n" } } };
    const fixedAcross = (child: Split<string>): number | undefined => ("pane" in child && child.pane === "n" ? 300 : undefined);
    const r = tilingHitConformance([column, three], opts({ fixedAcross }));
    expect(r.failures).toEqual([]);
    const d = tilingDrag(column, pane("s"), opts({ fixedAcross }));
    const hit = d.hit("lift");
    const N = d.lift.layout.get("n")!;
    expect(N.width).toBe(300);
    expect(show(hit.heldOf(hit.placeAt({ x: N.x + N.width / 2, y: N.y + N.height - 3 })!))).toBe("beside n bottom");
  });
});
