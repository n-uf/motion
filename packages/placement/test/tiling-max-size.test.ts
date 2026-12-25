/**
 * Per-pane maximum size caps (`SplitOptions.max`, `SplitSide.max`, `SplitGeometry.caps`):
 *
 * - P-C1: `decideSplit` bounds, precedence (`no-room > kept > fixed > ratio (+ max) > squeezed`), net bounded by
 *   effective cap, both-capped surplus inversion, 1-Lipschitz continuity, `a <-> b` symmetry, exact fixed point, and
 *   uncapped bit-parity.
 * - P-C2: Subtree cap aggregation (`+ g +` along, `Math.max` across, pinned children outward, master/unaxised
 *   uncapped), `SplitGeometry.caps` null when uncapped, invalid-value normalization, `askOnceMax`, and `splitNeed`
 *   exactness under net bounded by cap.
 * - P-C3: `layOutChange`, `layOutExpand`, conflicting `max < min` under small floors, capped-opening expands,
 *   unaffected-capped-split anti-ratchet write guard, and `tilingConformance` (`swap-exchanges` skipped).
 * - P-C4: Folding (`layoutSplitTree` with `fold`), `fold.floor` beating `max`, order-independent folded-split caps on
 *   spine flips, and no-fold fast-path parity.
 */
import { describe, expect, it } from "vitest";
import type { Axis, Rect, Size } from "../index";
import {
  decideSplit,
  layOutChange,
  layOutExpand,
  layoutSplitTree,
  panesOf,
  splitNeed,
  splitTreeOps,
  type FixedLength,
  type FoldingSplitOptions,
  type MaxSize,
  type MinLength,
  type Split,
  type SplitFold,
  type SplitOptions,
  type SplitSide,
  type StackedSplit,
  type TilingCollapsed,
} from "../src/tiling";
import { tilingConformance } from "../src/testing";
import { layoutPanes as layoutSplit, randomTree, seeded, unsound } from "./tiling-fixture";

type K = number;
type Node = Split<K>;
type Branch = Exclude<Node, { readonly pane: K }>;

const lengthOf = (r: Rect, axis: Axis): number => (axis === "x" ? r.width : r.height);
const capPx = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : Infinity);
const px = (v: number | undefined): number => (v !== undefined && Number.isFinite(v) && v > 0 ? v : 0);

/** Pairs every split node of `a` with the split at the same position in `b` (same shape). */
function pairsOf(a: Node | null, b: Node | null, out: [Branch, Branch][] = []): [Branch, Branch][] {
  if (!a || !b || "pane" in a || "pane" in b) return out;
  out.push([a, b]);
  pairsOf(a.a, b.a, out);
  pairsOf(a.b, b.b, out);
  return out;
}

/** Maximum rect difference across all panes in `a` and `b`. */
function apart(a: ReadonlyMap<K, Rect>, b: ReadonlyMap<K, Rect>): number {
  if (a.size !== b.size) return Infinity;
  let off = 0;
  for (const [k, r] of a) {
    const q = b.get(k);
    if (!q) return Infinity;
    off = Math.max(off, Math.abs(r.x - q.x), Math.abs(r.y - q.y), Math.abs(r.width - q.width), Math.abs(r.height - q.height));
  }
  return off;
}

/** Exact unsqueezed threshold of `tree` along `axis` found by bisection over `layoutSplitTree`. */
function unsqueezedBySearch(tree: Node, axis: Axis, options: SplitOptions<K>): number {
  const fits = (E: number): boolean => {
    const area: Rect = axis === "x" ? { x: 0, y: 0, width: E, height: 10000 } : { x: 0, y: 0, width: 10000, height: E };
    const laid = layoutSplitTree(tree, area, options);
    return [...laid.splits.values()].every((s) => s.step !== "squeezed" && s.step !== "no-room");
  };
  let lo = 0;
  let hi = 1;
  while (!fits(hi) && hi < 1e7) hi *= 2;
  for (let i = 0; i < 80 && hi - lo > 1e-9 * Math.max(1, hi); i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Assigns unique ids `s0, s1, ...` to every branch in `tree`. */
function withIds(tree: Node): Node {
  let n = 0;
  const walk = (node: Node): Node => {
    if ("pane" in node) return node;
    return { ...node, id: `s${n++}`, a: walk(node.a), b: walk(node.b) };
  };
  return walk(tree);
}

describe("P-C1: decideSplit bounds, continuity, symmetry, fixed point and uncapped parity", () => {
  it("enforces caps, precedence, surplus inversion, continuity, symmetry, fixed point and uncapped parity across generated splits", () => {
    const rnd = seeded(420101);
    let total = 0;
    let singleActive = 0;
    let singleUserSmaller = 0;
    let bothSurplus = 0;
    let boundarySweep = 0;
    let maxUnderNeed = 0;
    let maxUnderLeast = 0;
    let rawNetOverCap = 0;
    let maxOnlyNoFloor = 0;
    let pinnedWithCap = 0;
    let symmetryChecked = 0;

    const assertInvariants = (E: number, g: number, ratio: number | undefined, a: SplitSide, b: SplitSide, tag: string): void => {
      const d = decideSplit(E, g, ratio, a, b);
      const room = Math.max(0, E - g);
      const twoKept = !!(a.fixed?.keep && px(a.fixed.length) > 0 && b.fixed?.keep && px(b.fixed.length) > 0);

      expect(d.a, `${tag}: a >= 0`).toBeGreaterThanOrEqual(0);
      expect(d.b, `${tag}: b >= 0`).toBeGreaterThanOrEqual(0);

      // Exact bit-level fixed point on every split (outside Step 0 with non-finite extent).
      if (Number.isFinite(E) && E >= g) {
        const back = decideSplit(E, g, d.ratio, a, b);
        expect(back.ratio, `${tag}: exact fixed point`).toBe(d.ratio);
      }

      // Zero holes whenever E >= g (except two kept pins and Step 0 gap rule where no floor, fixed or cap is active).
      const hasFixed = px(a.fixed?.length) > 0 || px(b.fixed?.length) > 0;
      const floors = a.need !== undefined || b.need !== undefined;
      const hasCap = capPx(a.max) < Infinity || capPx(b.max) < Infinity;
      if (E >= g && !twoKept && (hasFixed || floors || hasCap)) {
        expect(d.a + d.b, `${tag}: zero hole (a + b === room)`).toBeCloseTo(room, 6);
      }

      // 1-Lipschitz continuity in E.
      if (E >= 0 && E < 1e5) {
        const delta = 0.5 + rnd() * 15;
        const next = decideSplit(E + delta, g, ratio, a, b);
        expect(Math.abs(next.a - d.a), `${tag}: 1-Lipschitz continuity on a`).toBeLessThanOrEqual(delta + 1e-7);
        expect(Math.abs(next.b - d.b), `${tag}: 1-Lipschitz continuity on b`).toBeLessThanOrEqual(delta + 1e-7);
      }

      // Ratio step checks (Step 4).
      if (!hasFixed && E > g) {
        const needA = px(a.need);
        const needB = px(b.need);
        const capA = capPx(a.max);
        const capB = capPx(b.max);
        const effCapA = Math.max(needA, px(a.least), capA);
        const effCapB = Math.max(needB, px(b.least), capB);
        const rawNet = floors && a.net !== false && b.net !== false ? Math.max(0, 0.05 * E - g / 2) : 0;
        const nA = Math.max(needA, Math.min(rawNet, effCapA));
        const nB = Math.max(needB, Math.min(rawNet, effCapB));

        // Symmetry check: decideSplit(E, g, 1 - r, b, a) swaps a and b.
        const r = ratio === undefined || !Number.isFinite(ratio) ? 0.5 : Math.min(1, Math.max(0, ratio));
        const sym = decideSplit(E, g, 1 - r, b, a);
        expect(sym.a, `${tag}: a<->b symmetry (sym.a === d.b)`).toBeCloseTo(d.b, 7);
        expect(sym.b, `${tag}: a<->b symmetry (sym.b === d.a)`).toBeCloseTo(d.a, 7);
        symmetryChecked++;

        if (nA + nB <= room + 1e-9 * E) {
          expect(d.step, `${tag}: step stays ratio`).toBe("ratio");
          expect(d.divider, `${tag}: divider stays true`).toBe(true);
          expect(d.a, `${tag}: a >= nA`).toBeGreaterThanOrEqual(nA - 1e-7);
          expect(d.b, `${tag}: b >= nB`).toBeGreaterThanOrEqual(nB - 1e-7);

          if (effCapA + effCapB >= room) {
            if (effCapA < Infinity) expect(d.a, `${tag}: capped side a <= effCapA`).toBeLessThanOrEqual(effCapA + 1e-7);
            if (effCapB < Infinity) expect(d.b, `${tag}: capped side b <= effCapB`).toBeLessThanOrEqual(effCapB + 1e-7);
          } else {
            expect(d.a, `${tag}: both-capped surplus a >= effCapA`).toBeGreaterThanOrEqual(effCapA - 1e-7);
            expect(d.b, `${tag}: both-capped surplus b >= effCapB`).toBeGreaterThanOrEqual(effCapB - 1e-7);
          }
        }
      }
    };

    // 1. General randomized cases (>= 600 cases).
    for (let i = 0; i < 650; i++) {
      total++;
      const g = rnd() < 0.25 ? 0 : Math.round(rnd() * 14);
      const E = g + 40 + rnd() * 2400;
      const room = E - g;
      const ratio = rnd();
      const floors = rnd() < 0.75;
      const net = rnd() < 0.6;
      const needA = floors ? Math.round(rnd() * 140) : undefined;
      const needB = floors ? Math.round(rnd() * 140) : undefined;
      const leastA = rnd() < 0.35 ? Math.round((needA ?? 0) + rnd() * 180) : undefined;
      const leastB = rnd() < 0.35 ? Math.round((needB ?? 0) + rnd() * 180) : undefined;
      const mode = i % 10;

      let maxA: number | undefined;
      let maxB: number | undefined;
      let fixedA: FixedLength | undefined;
      let fixedB: FixedLength | undefined;

      if (mode === 0) {
        // Single-side cap active.
        maxA = Math.max(20, Math.round(room * (0.1 + rnd() * 0.25)));
        const r = Math.min(0.95, (maxA + g / 2) / E + 0.15);
        const a: SplitSide = { ...(floors ? { need: needA, net } : {}), max: maxA };
        const b: SplitSide = { ...(floors ? { need: needB, net } : {}) };
        assertInvariants(E, g, r, a, b, `single-active-${i}`);
        const d = decideSplit(E, g, r, a, b);
        const effCapA = Math.max(px(needA), maxA);
        if (px(needA) + px(needB) <= room && effCapA < room - px(needB)) {
          expect(d.a, "single-cap active caps side a").toBeCloseTo(effCapA, 6);
          singleActive++;
        }
        continue;
      }
      if (mode === 1) {
        // Single-side cap, user ratio smaller than cap preserved.
        maxA = Math.max(150, Math.round(room * 0.65));
        const lowA = Math.max(px(needA) + 20, Math.min(maxA - 30, room * 0.25));
        const r = (lowA + g / 2) / E;
        const a: SplitSide = { need: px(needA), net: false, max: maxA };
        const b: SplitSide = { need: px(needB), net: false };
        assertInvariants(E, g, r, a, b, `single-smaller-${i}`);
        const d = decideSplit(E, g, r, a, b);
        if (lowA < maxA && lowA >= px(needA) && room - lowA >= px(needB)) {
          expect(d.a, "single-cap preserves user ratio smaller than cap").toBeCloseTo(lowA, 6);
          singleUserSmaller++;
        }
        continue;
      }
      if (mode === 2) {
        // Both sides capped with surplus (effCapA + effCapB < room).
        const bigE = g + 700 + rnd() * 1000;
        const bigRoom = bigE - g;
        maxA = 80 + Math.round(rnd() * 160);
        maxB = 80 + Math.round(rnd() * 160);
        const a: SplitSide = { need: 30, net: false, max: maxA };
        const b: SplitSide = { need: 30, net: false, max: maxB };
        assertInvariants(bigE, g, ratio, a, b, `both-surplus-${i}`);
        const d = decideSplit(bigE, g, ratio, a, b);
        expect(d.a, "both-capped surplus keeps a >= effCapA").toBeGreaterThanOrEqual(maxA - 1e-7);
        expect(d.b, "both-capped surplus keeps b >= effCapB").toBeGreaterThanOrEqual(maxB - 1e-7);
        expect(d.a + d.b, "both-capped surplus has zero hole").toBeCloseTo(bigRoom, 6);
        bothSurplus++;
        continue;
      }
      if (mode === 3) {
        // Boundary sweep right across room === effCapA + effCapB.
        maxA = 120 + Math.round(rnd() * 150);
        maxB = 120 + Math.round(rnd() * 150);
        const atBoundary = maxA + maxB + g;
        const a: SplitSide = { need: 40, net: false, max: maxA };
        const b: SplitSide = { need: 40, net: false, max: maxB };
        const dBelow = decideSplit(atBoundary - 0.5, g, ratio, a, b);
        const dAt = decideSplit(atBoundary, g, ratio, a, b);
        const dAbove = decideSplit(atBoundary + 0.5, g, ratio, a, b);
        expect(Math.abs(dAt.a - dBelow.a), "continuous entering capA + capB === room").toBeLessThanOrEqual(0.5 + 1e-7);
        expect(Math.abs(dAbove.a - dAt.a), "continuous leaving capA + capB === room").toBeLessThanOrEqual(0.5 + 1e-7);
        expect(Math.abs(dAbove.b - dAt.b), "continuous on b leaving capA + capB === room").toBeLessThanOrEqual(0.5 + 1e-7);
        assertInvariants(atBoundary, g, ratio, a, b, `boundary-${i}`);
        boundarySweep++;
        continue;
      }
      if (mode === 4) {
        // max < need: floor wins (tested on both sides a and b).
        const nSide = 140 + Math.round(rnd() * 100);
        const lowMax = Math.max(10, nSide - 30 - Math.round(rnd() * 80));
        const bigE = Math.max(E, nSide + 200 + g);
        const a: SplitSide = { need: nSide, net: false, max: lowMax };
        const b: SplitSide = { need: 40, net: false };
        const dA = decideSplit(bigE, g, 0.5, a, b);
        expect(dA.a, "max < need: floor wins over max on side a").toBeGreaterThanOrEqual(nSide - 1e-7);
        const dB = decideSplit(bigE, g, 0.5, b, a);
        expect(dB.b, "max < need: floor wins over max on side b").toBeGreaterThanOrEqual(nSide - 1e-7);
        assertInvariants(bigE, g, 0.5, a, b, `max-under-need-${i}`);
        maxUnderNeed++;
        continue;
      }
      if (mode === 5) {
        // Direct decideSplit with need < least and max < least: least wins over max.
        const nA = 30;
        const lA = 140 + Math.round(rnd() * 100);
        maxA = 60 + Math.round(rnd() * 60);
        const a: SplitSide = { need: nA, least: lA, net: false, max: maxA };
        const b: SplitSide = { need: 30, net: false };
        const bigE = Math.max(E, lA + 300 + g);
        const d = decideSplit(bigE, g, 0.5, a, b);
        expect(d.a, "direct decideSplit: least wins over max when need < least and max < least").toBeCloseTo(lA, 6);
        assertInvariants(bigE, g, 0.5, a, b, `max-under-least-${i}`);
        maxUnderLeast++;
        continue;
      }
      if (mode === 6) {
        // rawNet > effCap: 5% net never inflates capped pane above effCap.
        const wideE = 3500 + Math.round(rnd() * 2000);
        const nA = 40 + Math.round(rnd() * 40);
        maxA = nA + 10 + Math.round(rnd() * 40); // well below 0.05 * wideE (>= 175)
        const a: SplitSide = { need: nA, net: true, max: maxA };
        const b: SplitSide = { need: 40, net: true };
        const d = decideSplit(wideE, g, 0.5, a, b);
        expect(d.a, "5% net never inflates a capped side above effCap").toBeLessThanOrEqual(maxA + 1e-7);
        expect(d.a, "capped side reaches effCap under wide net").toBeCloseTo(maxA, 6);
        assertInvariants(wideE, g, 0.5, a, b, `net-over-cap-${i}`);
        rawNetOverCap++;
        continue;
      }
      if (mode === 7) {
        // max-only without floor or fixed: Step 0 does not short-circuit, and 5% net stays off.
        const wideE = 3000 + Math.round(rnd() * 1500);
        maxA = 120 + Math.round(rnd() * 80);
        const a: SplitSide = { max: maxA };
        const b: SplitSide = {};
        assertInvariants(wideE, g, 0.5, a, b, `max-only-cap-${i}`);
        const dCapped = decideSplit(wideE, g, 0.5, a, b);
        expect(dCapped.a, "max-only without floor still enforces cap (Step 0 bypassed)").toBeCloseTo(maxA, 6);
        // Very small ratio must NOT be inflated by 5% net when floors are absent.
        const tinyR = 0.01;
        const dTiny = decideSplit(wideE, g, tinyR, a, b);
        expect(dTiny.a, "max-only without floor never activates 5% net").toBeCloseTo(Math.max(0, wideE * tinyR - g / 2), 6);
        maxOnlyNoFloor++;
        continue;
      }
      if (mode === 8) {
        // Pinned (kept or fixed) with max: Steps 2-3 remain orthogonal above max.
        const pinLen = 220 + Math.round(rnd() * 120);
        const keep = rnd() < 0.5;
        fixedA = { length: pinLen, keep };
        maxA = 100;
        maxB = 120;
        const bigE = Math.max(E, pinLen + 400 + g);
        const a: SplitSide = { need: 40, net: false, fixed: fixedA, max: maxA };
        const b: SplitSide = { need: 40, net: false, max: maxB };
        const withoutMax = decideSplit(bigE, g, ratio, { need: 40, net: false, fixed: fixedA }, { need: 40, net: false });
        const withMax = decideSplit(bigE, g, ratio, a, b);
        expect(withMax, "kept/fixed pins are completely unaffected by max").toEqual(withoutMax);
        assertInvariants(bigE, g, ratio, a, b, `pinned-cap-${i}`);
        pinnedWithCap++;
        continue;
      }

      // mode === 9: Uncapped parity (omitted max vs invalid max values).
      const invalids: (number | undefined)[] = [undefined, 0, -1, -500, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
      const invA = invalids[i % invalids.length];
      const invB = invalids[(i + 3) % invalids.length];
      if (rnd() < 0.2) fixedB = { length: 150, keep: rnd() < 0.5 };
      const baseA: SplitSide = { ...(floors ? { need: needA, net } : {}), ...(leastA !== undefined ? { least: leastA } : {}) };
      const baseB: SplitSide = { ...(floors ? { need: needB, net } : {}), ...(leastB !== undefined ? { least: leastB } : {}), ...(fixedB ? { fixed: fixedB } : {}) };
      const ref = decideSplit(E, g, ratio, baseA, baseB);
      const got = decideSplit(E, g, ratio, { ...baseA, max: invA }, { ...baseB, max: invB });
      expect(got, "invalid or omitted max is bit-identical to uncapped").toEqual(ref);
      assertInvariants(E, g, ratio, { ...baseA, max: invA }, { ...baseB, max: invB }, `invalid-${i}`);
    }

    expect(total, "P-C1 total floor").toBeGreaterThanOrEqual(500);
    expect(singleActive, "P-C1 single-cap active floor").toBeGreaterThanOrEqual(40);
    expect(singleUserSmaller, "P-C1 single-cap user-smaller floor").toBeGreaterThanOrEqual(40);
    expect(bothSurplus, "P-C1 both-capped surplus floor").toBeGreaterThanOrEqual(40);
    expect(boundarySweep, "P-C1 capA+capB≈room boundary floor").toBeGreaterThanOrEqual(40);
    expect(maxUnderNeed, "P-C1 max < need floor").toBeGreaterThanOrEqual(40);
    expect(maxUnderLeast, "P-C1 direct decideSplit max < least floor").toBeGreaterThanOrEqual(40);
    expect(rawNetOverCap, "P-C1 rawNet > effCap floor").toBeGreaterThanOrEqual(40);
    expect(maxOnlyNoFloor, "P-C1 max-only without floor").toBeGreaterThanOrEqual(40);
    expect(pinnedWithCap, "P-C1 pinned-with-cap floor").toBeGreaterThanOrEqual(40);
    expect(symmetryChecked, "P-C1 a<->b symmetry floor").toBeGreaterThanOrEqual(40);
  });
});

describe("P-C2: tree cap aggregation, SplitGeometry.caps and splitNeed parity", () => {
  it("aggregates caps along/across nested splits, pinned siblings, master/unaxised splits, invalid values and splitNeed", () => {
    const rnd = seeded(420102);
    let trees = 0;
    let nestedAlong = 0;
    let crossHomogeneous = 0;
    let crossMixed = 0;
    let pinnedNested = 0;
    let invalidNorm = 0;
    let splitNeedNetCapped = 0;
    let uncappedCapsNull = 0;

    // 1. Structured topologies with explicit floors (>= 40 each).
    for (let i = 0; i < 45; i++) {
      const gap = i % 2 === 0 ? 10 : 6;
      const handle = i % 3 === 0 ? 4 : 0;
      const g = gap + handle;
      const c1 = 80 + Math.round(rnd() * 80);
      const c2 = 80 + Math.round(rnd() * 80);
      const area: Rect = { x: 0, y: 0, width: 1200, height: 900 };

      // (a) Nested along-axis cap: (0 | 1) beside uncapped 2.
      {
        const tree: Node = {
          id: "root",
          axis: "x",
          ratio: 0.7,
          a: { id: "inner", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
          b: { pane: 2 },
        };
        const max: MaxSize<K> = (pane) => (pane === 0 ? { width: c1 } : pane === 1 ? { width: c2 } : undefined);
        const laid = layoutSplitTree(tree, area, { gap, handle, max });
        expect(laid.splits.get("root")!.caps, "along-axis nested split cap equals capA + gutter + capB").toEqual([c1 + g + c2, Infinity]);
        expect(laid.panes.get(0)!.width + g + laid.panes.get(1)!.width, "nested along-axis pair capped at sum + gutter").toBeCloseTo(c1 + g + c2, 6);
        expect(laid.panes.get(2)!.width, "uncapped outer sibling absorbs surplus").toBeCloseTo(area.width - g - (c1 + g + c2), 6);
        nestedAlong++;
        trees++;
      }

      // (b) Homogeneous cross-axis capped row: (0 / 1) along x, nested inside y-split above uncapped 2.
      {
        const tree: Node = {
          id: "root",
          axis: "y",
          ratio: 0.6,
          a: { id: "row", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
          b: { pane: 2 },
        };
        const max: MaxSize<K> = (pane) => (pane === 0 ? { height: c1 } : pane === 1 ? { height: c2 } : undefined);
        const laid = layoutSplitTree(tree, area, { gap, handle, max });
        const expected = Math.max(c1, c2);
        expect(laid.splits.get("root")!.caps, "homogeneous cross-axis row caps at Math.max(capA, capB)").toEqual([expected, Infinity]);
        expect(laid.splits.get("row")!.caps, "both sides uncapped along row axis => caps is null").toBeNull();
        expect(laid.panes.get(0)!.height, "cross-axis row height capped at max(c1, c2)").toBeCloseTo(expected, 6);
        expect(laid.panes.get(2)!.height, "uncapped chart below absorbs surplus").toBeCloseTo(area.height - g - expected, 6);
        crossHomogeneous++;
        uncappedCapsNull++;
        trees++;
      }

      // (c) Mixed capped + uncapped cross-axis row: 0 capped in height, 1 uncapped, above uncapped 2.
      {
        const tree: Node = {
          id: "root",
          axis: "y",
          ratio: 0.5,
          a: { id: "row", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
          b: { pane: 2 },
        };
        const max: MaxSize<K> = (pane) => (pane === 0 ? { height: c1 } : undefined);
        const laid = layoutSplitTree(tree, area, { gap, handle, max });
        expect(laid.splits.get("root")!.caps, "mixed capped+uncapped cross-axis row stays uncapped (caps null)").toBeNull();
        expect(laid.panes.get(1)!.height, "uncapped chart beside capped card keeps full half height").toBeCloseTo((area.height - g) / 2, 6);
        crossMixed++;
        uncappedCapsNull++;
        trees++;
      }

      // (d) Pinned child inside nested along-axis split routes surplus to uncapped outer sibling.
      {
        const pinLen = 140 + Math.round(rnd() * 60);
        const keep = i % 2 === 0;
        const tree: Node = {
          id: "root",
          axis: "x",
          ratio: 0.75,
          a: { id: "inner", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
          b: { pane: 2 },
        };
        const fixed = (child: Node, axis: Axis): FixedLength | undefined =>
          "pane" in child && child.pane === 0 && axis === "x" ? { length: pinLen, keep } : undefined;
        const max: MaxSize<K> = (pane) => (pane === 1 ? { width: c2 } : undefined);
        const laid = layoutSplitTree(tree, area, { gap, handle, fixed, max });
        expect(laid.splits.get("root")!.caps, "pinned child + capped sibling reports pin + g + cap outward").toEqual([pinLen + g + c2, Infinity]);
        expect(laid.panes.get(0)!.width, "pinned child keeps its exact pin").toBeCloseTo(pinLen, 6);
        expect(laid.panes.get(1)!.width, "capped sibling keeps its cap").toBeCloseTo(c2, 6);
        expect(laid.panes.get(2)!.width, "uncapped outer sibling absorbs surplus").toBeCloseTo(area.width - g - (pinLen + g + c2), 6);
        pinnedNested++;
        trees++;
      }

      // (e) Invalid cap values behave identically to omitting max, and splitNeed matches bisection under net.
      {
        const invalids = [undefined, 0, -1, -250, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
        const tree = withIds(randomTree(rnd, 4, { axis: 1, gap: 0.3 }));
        const floor = (): MinLength => ({ min: 40, net: true });
        const maxInvalid: MaxSize<K> = (pane) => ({ width: invalids[(i + pane) % invalids.length], height: invalids[(i + pane + 2) % invalids.length] });
        const ref = layoutSplitTree(tree, area, { gap, handle, floor });
        const got = layoutSplitTree(tree, area, { gap, handle, floor, max: maxInvalid });
        expect(got.panes, "invalid max values equal omitting max").toEqual(ref.panes);
        for (const s of got.splits.values()) expect(s.caps, "invalid max leaves caps null").toBeNull();
        invalidNorm++;
        trees++;
      }

      // (f) splitNeed exactness when cap bounds 5% net below rawNet.
      {
        // Pane 0 has small need (20..30) and cap (35..50), pane 1 has large need (1800..2400):
        // Uncapped rawNet at (bigNeed + g/2) / 0.95 is >= 85 > smallCap, so capLower bounds the net!
        const bigNeed = 1800 + Math.round(rnd() * 600);
        const smallNeed = 20 + Math.round(rnd() * 10);
        const smallCap = smallNeed + 10 + Math.round(rnd() * 10);
        const tree: Node = { id: "s0", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } };
        const opts: SplitOptions<K> = {
          gap,
          handle,
          floor: (c) => ({ min: "pane" in c && c.pane === 0 ? smallNeed : bigNeed, net: true }),
          max: (pane) => (pane === 0 ? { width: smallCap } : undefined),
        };
        const reported = splitNeed(tree, "x", opts);
        const searched = unsqueezedBySearch(tree, "x", opts);
        expect(reported, "splitNeed matches exact unsqueezed threshold with net bounded by effCap").toBeCloseTo(searched, 5);
        expect(reported, "capped splitNeed is strictly below uncapped net threshold").toBeLessThan(splitNeed(tree, "x", { ...opts, max: undefined }) - 1);
        splitNeedNetCapped++;
      }
    }

    // 2. Master split, unaxised split, lone root, fixedAcross, and askOnceMax.
    {
      const area: Rect = { x: 0, y: 0, width: 1000, height: 600 };
      const masterTree: Node = { id: "m", axis: "x", ratio: 0.5, master: { count: 1 }, a: { pane: 0 }, b: { pane: 1 } };
      const maxAll: MaxSize<K> = () => ({ width: 120, height: 120 });
      expect(layoutSplitTree(masterTree, area, { max: maxAll }).splits.get("m")!.caps, "master split reports caps: null").toBeNull();

      const unaxised: Node = { id: "u", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } };
      const laidUnaxised = layoutSplitTree(unaxised, area, { max: maxAll });
      expect(laidUnaxised.splits.get("u")!.caps, "unaxised split reports caps: null").toBeNull();
      expect(laidUnaxised.panes.get(0)!.width, "unaxised split does not cap").toBeCloseTo(500, 6);

      const lone = layoutSplit({ pane: 0 }, area, { max: maxAll });
      expect(lone.get(0), "lone root pane fills area with no hole").toEqual(area);

      const fixedAcrossLaid = layoutSplitTree(
        { id: "r", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
        area,
        { max: (p) => (p === 0 ? { width: 200, height: 100 } : undefined), fixedAcross: (c) => ("pane" in c && c.pane === 0 ? 300 : undefined) },
      );
      expect(fixedAcrossLaid.panes.get(0)!.width, "along-axis max applies").toBeCloseTo(200, 6);
      expect(fixedAcrossLaid.panes.get(0)!.height, "fixedAcross stays independent of cross-axis max").toBeCloseTo(300, 6);

      const calls = new Map<K, number>();
      const countingTree = withIds({
        axis: "x",
        ratio: 0.5,
        a: { axis: "y", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
        b: { axis: "x", ratio: 0.5, a: { pane: 2 }, b: { pane: 3 } },
      });
      layoutSplitTree(countingTree, area, {
        gap: 6,
        floor: () => ({ min: 40 }),
        max: (pane) => {
          calls.set(pane, (calls.get(pane) ?? 0) + 1);
          return { width: 200, height: 150 };
        },
      });
      for (const pane of panesOf(countingTree)) {
        expect(calls.get(pane), `askOnceMax asks pane ${pane} once per tree`).toBe(1);
      }
    }

    // 3. Random nested trees soundness & splitNeed exactness.
    for (let i = 0; i < 60; i++) {
      const tree = withIds(randomTree(rnd, 3 + (i % 5), { axis: 1, gap: 0.3 }));
      const caps = new Map<K, Partial<Size>>();
      for (const pane of panesOf(tree)) {
        if (rnd() < 0.6) caps.set(pane, { ...(rnd() < 0.7 ? { width: 80 + Math.round(rnd() * 200) } : {}), ...(rnd() < 0.7 ? { height: 80 + Math.round(rnd() * 200) } : {}) });
      }
      const opts: SplitOptions<K> = {
        gap: 6,
        handle: 2,
        floor: (c) => ({ min: "pane" in c ? 30 + (c.pane % 3) * 15 : 0, net: true }),
        max: (pane) => caps.get(pane),
      };
      const area: Rect = { x: 0, y: 0, width: 600 + rnd() * 900, height: 500 + rnd() * 700 };
      const laid = layoutSplitTree(tree, area, opts);
      expect(unsound([...laid.panes.values()], area), "random capped tree is sound").toEqual([]);
      for (const axis of ["x", "y"] as const) {
        const need = splitNeed(tree, axis, opts);
        const searched = unsqueezedBySearch(tree, axis, opts);
        expect(need, `random tree splitNeed (${axis}) matches search`).toBeCloseTo(searched, 4);
      }
      trees++;
    }

    expect(trees, "P-C2 total trees floor").toBeGreaterThanOrEqual(200);
    expect(nestedAlong, "P-C2 nested along-axis floor").toBeGreaterThanOrEqual(30);
    expect(crossHomogeneous, "P-C2 homogeneous cross-axis floor").toBeGreaterThanOrEqual(30);
    expect(crossMixed, "P-C2 mixed cross-axis floor").toBeGreaterThanOrEqual(30);
    expect(pinnedNested, "P-C2 pinned nested floor").toBeGreaterThanOrEqual(30);
    expect(invalidNorm, "P-C2 invalid normalization floor").toBeGreaterThanOrEqual(30);
    expect(splitNeedNetCapped, "P-C2 splitNeed net-capped floor").toBeGreaterThanOrEqual(30);
    expect(uncappedCapsNull, "P-C2 both-uncapped caps null floor").toBeGreaterThanOrEqual(30);
  });
});

describe("P-C3: layOutChange, layOutExpand, anti-ratchet write guard and tilingConformance", () => {
  it("handles drops, expands, max < min under small floors, capped-opening expands and anti-ratchet writes", () => {
    const rnd = seeded(420103);
    const ops = splitTreeOps<K>();
    let changes = 0;
    let expands = 0;
    let maxUnderMin = 0;
    let cappedOpenExpands = 0;
    let antiRatchetChecks = 0;

    // 1. Seeded layOutChange runs with active caps + conflicting max < min.
    for (let i = 0; i < 180; i++) {
      const tree = withIds(randomTree(rnd, 4 + (i % 3), { axis: 1, gap: 0.25 }));
      const panes = panesOf(tree);
      const mins = new Map<K, Size>();
      const maxs = new Map<K, Partial<Size>>();
      const conflictMode = i < 40;
      for (const p of panes) {
        const mw = 90 + Math.round(rnd() * 60);
        const mh = 90 + Math.round(rnd() * 60);
        mins.set(p, { width: mw, height: mh });
        if (conflictMode && p === panes[0]) {
          // max < min under small chrome floor (28 < max < min): must NOT refuse feasible drop!
          maxs.set(p, { width: Math.max(40, mw - 35), height: Math.max(40, mh - 35) });
        } else if (rnd() < 0.45) {
          maxs.set(p, { width: mw + 40 + Math.round(rnd() * 140), height: mh + 40 + Math.round(rnd() * 140) });
        }
      }
      const area: Rect = { x: 0, y: 0, width: 900 + Math.round(rnd() * 500), height: 700 + Math.round(rnd() * 400) };
      const options: FoldingSplitOptions<K> & { readonly min: (p: K) => Size } = {
        gap: 6,
        handle: 2,
        floor: () => ({ min: 28, net: false }),
        min: (p) => mins.get(p)!,
        max: (p) => maxs.get(p),
      };
      const before = layoutSplitTree(tree, area, options).panes;
      const subject = panes[0]!;
      const target = panes[panes.length - 1]!;
      const side = (["left", "right", "top", "bottom"] as const)[i % 4]!;
      const raw = ops.beside(ops.release({ split: tree }, { kind: "pane", pane: subject }), { kind: "pane", pane: subject }, target, side, { kind: "half" })!;
      const next = ops.normalize!(raw);
      const changed = layOutChange(next, before, { ...options, ops, area }, { first: [subject, target] });
      const reLaid = layoutSplitTree(ops.split(changed.tree), area, options);
      expect(apart(reLaid.panes, changed.panes), "layOutChange: committed tree lays out identically to returned panes").toBeLessThanOrEqual(1e-6);
      changes++;

      if (conflictMode) {
        // With huge roomy area, max < min on pane 0 must never cause a spurious fit refusal!
        const roomy: Rect = { x: 0, y: 0, width: 1800, height: 1400 };
        const beforeRoomy = layoutSplitTree(tree, roomy, options).panes;
        const cRoomy = layOutChange(next, beforeRoomy, { ...options, ops, area: roomy }, { first: [subject, target] });
        expect(cRoomy.short, "max < min under floor < min never causes spurious drop refusal").toBeNull();
        expect(cRoomy.panes.get(subject)!.width, "pane with max < min lands >= min.width").toBeGreaterThanOrEqual(mins.get(subject)!.width - 1e-6);
        expect(cRoomy.panes.get(subject)!.height, "pane with max < min lands >= min.height").toBeGreaterThanOrEqual(mins.get(subject)!.height - 1e-6);
        maxUnderMin++;
      }
    }

    // 2. Seeded layOutExpand runs with active caps & capped opening panes.
    for (let i = 0; i < 120; i++) {
      const opener = 0;
      const cappedOpener = i < 40;
      const openerMin = 100 + Math.round(rnd() * 40);
      const openerCap = cappedOpener ? openerMin + 20 + Math.round(rnd() * 50) : Infinity;
      const otherCap = !cappedOpener && rnd() < 0.6 ? 240 + Math.round(rnd() * 140) : Infinity;
      // Opener stored at a tiny ratio so plain layout leaves it <= collapsed bar (28 px) and triggers solveAndWrite.
      const tree: Node =
        i % 2 === 0
          ? { id: "r", axis: "x", ratio: 0.02, a: { pane: 0 }, b: { id: "s", axis: "x", ratio: 0.5, a: { pane: 1 }, b: { pane: 2 } } }
          : { id: "r", axis: "y", ratio: 0.98, a: { id: "s", axis: "y", ratio: 0.5, a: { pane: 1 }, b: { pane: 2 } }, b: { pane: 0 } };
      const axis: Axis = i % 2 === 0 ? "x" : "y";
      const area: Rect = { x: 0, y: 0, width: 900, height: 700 };
      const options = {
        gap: 6,
        handle: 2,
        floor: () => ({ min: 28, net: false }),
        min: (p: K): Size => (p === opener ? { width: openerMin, height: openerMin } : { width: 90, height: 90 }),
        max: (p: K): Partial<Size> | undefined => {
          if (p === opener && openerCap < Infinity) return { width: openerCap, height: openerCap };
          if (p === 1 && otherCap < Infinity) return { width: otherCap, height: otherCap };
          return undefined;
        },
      };
      const collapsed = new Map<K, TilingCollapsed>([[opener, { axis, length: 28 }]]);
      const res = layOutExpand({ split: tree }, collapsed, { ...options, ops, area });
      expect(res.refused, "feasible expand with active caps is not refused").toBeNull();
      const reLaid = layoutSplitTree(ops.split(res.tree), area, options);
      expect(apart(reLaid.panes, res.panes), "layOutExpand: committed tree lays out identically to returned panes").toBeLessThanOrEqual(1e-6);
      expands++;
      if (cappedOpener) {
        const len = lengthOf(res.panes.get(opener)!, axis);
        expect(len, "capped opening pane reaches at least its least size").toBeGreaterThanOrEqual(openerMin - 1e-6);
        expect(len, "capped opening pane does not exceed its cap").toBeLessThanOrEqual(openerCap + 1e-6);
        cappedOpenExpands++;
      }
    }

    // 3. Anti-ratchet write guard in solveAndWrite (>= 35 cases):
    // Left half has a capped split stored at ratio 0.5..0.75 (drawn clamped at cap 100..150 px).
    // Right half undergoes a drop or expand that forces solveAndWrite to write ratios on the right side.
    // The unaffected capped split on the left MUST keep its exact stored ratio!
    for (let i = 0; i < 40; i++) {
      const storedLeftRatio = 0.5 + (i % 5) * 0.05;
      const kpiCap = 100 + (i % 4) * 20;
      const area: Rect = { x: 0, y: 0, width: 1200, height: 900 };
      const leftCapped: Node = { id: "left-capped", axis: "y", ratio: storedLeftRatio, a: { pane: 0 }, b: { pane: 1 } };
      const options = {
        gap: 6,
        handle: 2,
        floor: () => ({ min: 28, net: false }),
        min: (p: K): Size => (p === 0 ? { width: 60, height: 60 } : { width: 120, height: 120 }),
        max: (p: K): Partial<Size> | undefined => (p === 0 ? { height: kpiCap } : undefined),
      };

      if (i % 2 === 0) {
        // Trigger solveAndWrite via layOutChange on the right subtree: pane 3 dropped beside pane 2 with cramped ratio.
        const rightCramped: Node = { id: "right", axis: "x", ratio: 0.05, a: { pane: 2 }, b: { pane: 3 } };
        const tree: Node = { id: "root", axis: "x", ratio: 0.5, a: leftCapped, b: rightCramped };
        const before = new Map<K, Rect>([
          [0, { x: 0, y: 0, width: 596, height: kpiCap }],
          [1, { x: 0, y: kpiCap + 8, width: 596, height: 900 - kpiCap - 8 }],
          [2, { x: 604, y: 0, width: 294, height: 900 }],
          [3, { x: 906, y: 0, width: 294, height: 900 }],
        ]);
        const changed = layOutChange({ split: tree }, before, { ...options, ops, area }, { first: [2, 3] });
        expect(changed.short, "anti-ratchet change fits").toBeNull();
        const out = ops.split(changed.tree)!;
        const pairs = pairsOf(tree, out);
        const leftPair = pairs.find(([was]) => was.id === "left-capped")!;
        const rightPair = pairs.find(([was]) => was.id === "right")!;
        expect(rightPair[1].ratio, "affected right split had its ratio written").not.toBe(rightPair[0].ratio);
        expect(leftPair[1].ratio, "unaffected capped split retains its exact stored ratio (no ratchet)").toBe(storedLeftRatio);
        // Verify shrinking viewport later does NOT crush pane 0 below its stored share.
        const shrunk = layoutSplitTree(out, { x: 0, y: 0, width: 800, height: 220 }, options);
        const expectedShrunk = Math.min(kpiCap, 220 * storedLeftRatio - 4);
        expect(shrunk.panes.get(0)!.height, "after viewport shrink, unratcheted stored ratio keeps pane 0 intact").toBeCloseTo(expectedShrunk, 5);
        antiRatchetChecks++;
      } else {
        // Trigger solveAndWrite via layOutExpand on the right subtree.
        const rightCramped: Node = { id: "right", axis: "x", ratio: 0.02, a: { pane: 2 }, b: { pane: 3 } };
        const tree: Node = { id: "root", axis: "x", ratio: 0.5, a: leftCapped, b: rightCramped };
        const collapsed = new Map<K, TilingCollapsed>([[2, { axis: "x", length: 28 }]]);
        const expanded = layOutExpand({ split: tree }, collapsed, { ...options, ops, area });
        expect(expanded.refused, "anti-ratchet expand fits").toBeNull();
        const out = ops.split(expanded.tree)!;
        const leftPair = pairsOf(tree, out).find(([was]) => was.id === "left-capped")!;
        const rightPair = pairsOf(tree, out).find(([was]) => was.id === "right")!;
        expect(rightPair[1].ratio, "affected right split had its ratio written on expand").not.toBe(rightPair[0].ratio);
        expect(leftPair[1].ratio, "unaffected capped split retains its exact stored ratio on expand (no ratchet)").toBe(storedLeftRatio);
        antiRatchetChecks++;
      }
    }

    // 4. tilingConformance with options.max (swap-exchanges skipped; swap-trades-slots and one-layout pass).
    const confTrees: StackedSplit<K>[] = [
      { split: { id: "r", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { id: "s", axis: "y", ratio: 0.5, a: { pane: 1 }, b: { pane: 2 } } } },
      { split: { id: "r", axis: "y", ratio: 0.6, a: { id: "s", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } } },
      {
        split: { id: "r", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
        stacks: [{ id: "st0", members: [1, 2], active: 1 }],
      },
    ];
    const conf = tilingConformance(confTrees, {
      ops,
      area: { x: 0, y: 0, width: 1000, height: 800 },
      gap: 6,
      handle: 2,
      min: () => ({ width: 80, height: 80 }),
      max: (pane) => (pane === 0 ? { width: 180, height: 140 } : pane === 1 ? { height: 220 } : undefined),
    });
    expect(conf.failures, "tilingConformance passes with options.max").toEqual([]);
    expect(conf.ok, "tilingConformance ok with options.max").toBe(true);
    expect(conf.counts["swap-exchanges"].checked, "swap-exchanges skipped when options.max is set").toBe(0);
    expect(conf.counts["swap-trades-slots"].checked, "swap-trades-slots remains checked").toBeGreaterThan(0);
    expect(conf.counts["one-layout"].checked, "one-layout remains checked").toBeGreaterThan(0);

    expect(changes, "P-C3 changes floor").toBeGreaterThanOrEqual(150);
    expect(expands, "P-C3 expands floor").toBeGreaterThanOrEqual(100);
    expect(maxUnderMin, "P-C3 max < min under floor < min floor").toBeGreaterThanOrEqual(25);
    expect(cappedOpenExpands, "P-C3 capped-opening expands floor").toBeGreaterThanOrEqual(25);
    expect(antiRatchetChecks, "P-C3 unaffected-capped-split anti-ratchet floor").toBeGreaterThanOrEqual(25);
  });

  it("aimedRatio respects max when solving a constrained drop so checkWrite passes and capped panes are not inflated by net", () => {
    const ops = splitTreeOps<K>();
    // Left split has both sides capped (100, 200) on a 4000 px tall stage with net: true (rawNet = 200 > 100)
    // and stored ratio 0.01 (so plain draws 100 | 3900). Right split has a squeezed drop triggering solveAndWrite.
    // If aimedRatio omits max, unbounded rawNet = 200 inflates aimed to 0.05 inside Case 4b's [0.025, 0.95],
    // causing pane 0 to jump from 100 px to 200 px and overwriting left's stored ratio!
    const tree: Node = {
      id: "root",
      axis: "x",
      ratio: 0.5,
      a: { id: "left", axis: "y", ratio: 0.01, a: { pane: 0 }, b: { pane: 1 } },
      b: { id: "right", axis: "x", ratio: 0.05, a: { pane: 2 }, b: { pane: 3 } },
    };
    const area: Rect = { x: 0, y: 0, width: 1200, height: 4000 };
    const options = {
      gap: 0,
      handle: 0,
      floor: () => ({ min: 28, net: true }),
      min: (p: K): Size => (p === 0 || p === 1 ? { width: 50, height: 50 } : { width: 150, height: 150 }),
      max: (p: K): Partial<Size> | undefined => (p === 0 ? { height: 100 } : p === 1 ? { height: 200 } : undefined),
    };
    const before = new Map<K, Rect>([
      [0, { x: 0, y: 0, width: 600, height: 100 }],
      [1, { x: 0, y: 100, width: 600, height: 3900 }],
      [2, { x: 600, y: 0, width: 300, height: 4000 }],
      [3, { x: 900, y: 0, width: 300, height: 4000 }],
    ]);
    const changed = layOutChange({ split: tree }, before, { ...options, ops, area }, { first: [2, 3] });
    expect(changed.short, "change with both-capped split under net fits").toBeNull();
    expect(changed.panes.get(0)!.height, "aimedRatio with max keeps capped pane 0 at 100 px (not inflated to rawNet 200)").toBeCloseTo(100, 6);
    const leftPair = pairsOf(tree, ops.split(changed.tree)).find(([was]) => was.id === "left")!;
    expect(leftPair[1].ratio, "aimedRatio with max leaves left's stored ratio 0.01 untouched").toBe(0.01);
    const reLaid = layoutSplitTree(ops.split(changed.tree), area, options);
    expect(apart(reLaid.panes, changed.panes), "committed tree re-lays out identically").toBeLessThanOrEqual(1e-6);
  });
});

describe("P-C4: folding layoutSplitTree with max", () => {
  it("never triggers extra folds, honors fold.floor > max, preserves order-independence on spine flips and keeps no-fold parity", () => {
    const rnd = seeded(420104);
    let foldingLayouts = 0;
    let asymmetricFlips = 0;
    let maxUnderFoldFloor = 0;

    // 1. Asymmetric-cap folded splits flipped in both directions (>= 40 pairs).
    for (let i = 0; i < 45; i++) {
      const spine = 28;
      const gap = 8;
      const pFloor = 190;
      const cA = pFloor + 10 + Math.round(rnd() * 25); // 200..225
      const cB = cA + 30 + Math.round(rnd() * 35); // 230..290 -> cB + 36 <= 326 < 372
      const area: Rect = { x: 0, y: 0, width: 900, height: 600 };
      const tree: Node = {
        id: "root",
        axis: "x",
        ratio: 0.8,
        a: { id: "inner", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } },
        b: { pane: 2 },
      };
      const baseFold = (order: readonly K[]): SplitFold<K> => ({
        floor: (node) => ("pane" in node && node.pane === 2 ? 520 : pFloor),
        spine,
        order,
      });
      const max: MaxSize<K> = (pane) => (pane === 0 ? { width: cA } : pane === 1 ? { width: cB } : undefined);
      const optsA: FoldingSplitOptions<K> = { gap, fold: baseFold([0, 1, 2]), max };
      const optsB: FoldingSplitOptions<K> = { gap, fold: baseFold([1, 0, 2]), max };
      const laidA = layoutSplitTree(tree, area, optsA);
      const laidB = layoutSplitTree(tree, area, optsB);

      expect(laidA.folds.length, "inner split folds with order [0,1,2]").toBe(1);
      expect(laidB.folds.length, "inner split folds with order [1,0,2]").toBe(1);
      expect(laidA.folds[0]!.open, "order [0,1,2] opens side a").toBe("a");
      expect(laidB.folds[0]!.open, "order [1,0,2] opens side b").toBe("b");

      const expectedInnerCap = Math.max(cA, cB) + spine + gap;
      expect(laidA.splits.get("root")!.caps, "kept root reads order-independent chosenCap on order A").toEqual([expectedInnerCap, Infinity]);
      expect(laidB.splits.get("root")!.caps, "kept root reads order-independent chosenCap on order B").toEqual([expectedInnerCap, Infinity]);
      expect(laidA.splits.get("root")!.ratio, "flipping asymmetric-cap spine moves nothing on enclosing kept split").toBeCloseTo(laidB.splits.get("root")!.ratio, 9);
      expect(laidA.panes.get(2)!.width, "kept root obeys chosenCap (surplus routed to pane 2)").toBeCloseTo(area.width - gap - expectedInnerCap, 6);
      expect(laidA.panes.get(2), "pane 2 outside folded split does not move on spine flip").toEqual(laidB.panes.get(2));
      // Verify uncapped layout folds identically (max never increases folds).
      const uncapped = layoutSplitTree(tree, area, { gap, fold: baseFold([0, 1, 2]) });
      expect(laidA.folds.length, "max never increases fold count").toBe(uncapped.folds.length);
      expect(laidA.panes.size, "max never reduces open pane count").toBe(uncapped.panes.size);
      expect(laidA.panes.get(2)!.width, "capped folded split gives strictly more room to pane 2 than uncapped").toBeGreaterThan(uncapped.panes.get(2)!.width + 1);

      asymmetricFlips++;
      foldingLayouts += 2;
    }

    // 2. max < fold.floor cases (>= 35 cases): fold.floor beats max, never triggers spurious fold.
    for (let i = 0; i < 40; i++) {
      const fFloor = 160 + Math.round(rnd() * 60);
      const smallerCap = Math.max(40, fFloor - 40 - Math.round(rnd() * 60));
      const area: Rect = { x: 0, y: 0, width: 900, height: 600 };
      const tree: Node = { id: "root", axis: "x", ratio: 0.6, a: { pane: 0 }, b: { pane: 1 } };
      const uncapped = layoutSplitTree(tree, area, {
        gap: 8,
        floor: () => ({ min: 28, net: false }),
        fold: { floor: () => fFloor, spine: 28, order: [0, 1] },
      });
      const capped = layoutSplitTree(tree, area, {
        gap: 8,
        floor: () => ({ min: 28, net: false }),
        fold: { floor: () => fFloor, spine: 28, order: [0, 1] },
        max: (pane) => (pane === 0 ? { width: smallerCap } : undefined),
      });
      expect(capped.folds.length, "max < fold.floor never triggers extra folds").toBe(uncapped.folds.length);
      expect(capped.panes.get(0)!.width, "fold.floor beats max when max < fold.floor").toBeCloseTo(fFloor, 6);
      expect(capped.splits.get("root")!.caps, "SplitGeometry.caps raised to fold.floor").toEqual([fFloor, Infinity]);
      maxUnderFoldFloor++;
      foldingLayouts++;
    }

    // 3. General folding layouts across narrow/medium/wide areas + no-fold fast-path parity (>= 80 layouts).
    for (let i = 0; i < 80; i++) {
      const tree = withIds(randomTree(rnd, 3 + (i % 4), { axis: 1, gap: 0.2 }));
      const panes = panesOf(tree);
      const widths = [320, 620, 1400];
      const area: Rect = { x: 0, y: 0, width: widths[i % 3]!, height: 300 + (i % 3) * 300 };
      const fFloor = 120;
      const caps = new Map<K, Partial<Size>>();
      for (const p of panes) {
        if (rnd() < 0.55) caps.set(p, { width: 160 + Math.round(rnd() * 140), height: 160 + Math.round(rnd() * 140) });
      }
      const fold: SplitFold<K> = { floor: () => fFloor, spine: 24, order: panes };
      const baseOpts: SplitOptions<K> = { gap: 6, handle: 2, floor: () => ({ min: fFloor, net: false }), max: (p) => caps.get(p) };
      const uncappedFold = layoutSplitTree(tree, area, { gap: 6, handle: 2, floor: () => ({ min: fFloor, net: false }), fold });
      const cappedFold = layoutSplitTree(tree, area, { ...baseOpts, fold });
      expect(cappedFold.folds.length, "adding max never increases folded splits").toBe(uncappedFold.folds.length);
      expect(cappedFold.panes.size, "adding max never reduces open pane count").toBe(uncappedFold.panes.size);
      expect(unsound([...cappedFold.panes.values()], area), "folded capped layout is sound").toEqual([]);

      // When nothing folds and floor === fold.floor with all caps >= fold.floor, matches unfolded layoutSplitTree to the bit.
      if (cappedFold.folds.length === 0) {
        const unfolded = layoutSplitTree(tree, area, baseOpts);
        expect(cappedFold.panes, "no-fold fast path matches unfolded panes to the bit").toEqual(unfolded.panes);
        expect(cappedFold.splits, "no-fold fast path matches unfolded splits to the bit").toEqual(unfolded.splits);
      }
      foldingLayouts++;
    }

    expect(foldingLayouts, "P-C4 folding layouts floor").toBeGreaterThanOrEqual(150);
    expect(asymmetricFlips, "P-C4 asymmetric-cap spine flips floor").toBeGreaterThanOrEqual(30);
    expect(maxUnderFoldFloor, "P-C4 max < fold.floor floor").toBeGreaterThanOrEqual(30);
  });
});
