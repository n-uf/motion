/**
 * ./tiling, an expand (`layOutExpand`): "An expand draws the layout as stored, with the pane open" and its one
 * exception, "where the stored layout gives the pane no more than it holds collapsed, the expand opens it at its least
 * size as far as other panes can spare". docs/placement.md, *An expand*.
 *
 * Scenes: seeded trees of 2 to 7 panes with boxes from 40 to 180 px, some pinned (kept 28 px title bars, and pins the
 * person set), dividers set anywhere, under two floor regimes ("chrome": every floor 28 px, no net; "body": the floor
 * is the box), and a shape of three to six panes of 96 px least size with one pinned pane (the "96 shape"). A pane is
 * collapsed by its host: kept at a 28 px bar along its parent's axis; it holds what the layout then gives it.
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import { under } from "../src/geometry";
import { layOutChange, layOutExpand, layoutSplitTree, panesOf, splitTreeOps, type FixedLength, type MinLength, type Split, type SplitFold, type StackedSplit } from "../src/tiling";
import { randomTree, seeded } from "./tiling-fixture";

type K = number;
type Axis = "x" | "y";
type Node = Split<K>;
type Floors = "chrome" | "body";
const BAR = 28;
const dim = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");
const ops = splitTreeOps<K>();
interface Pane {
  readonly box: Size;
  readonly pin?: { readonly axis: Axis; readonly length: number; readonly keep: boolean };
}

function parentAxis(split: Node, pane: K): Axis | null {
  if ("pane" in split) return null;
  if (("pane" in split.a && split.a.pane === pane) || ("pane" in split.b && split.b.pane === pane)) return split.axis ?? null;
  return parentAxis(split.a, pane) ?? parentAxis(split.b, pane);
}

function scene(rnd: () => number): { tree: Node; panes: Map<K, Pane> } {
  const n = 2 + Math.floor(rnd() * 6);
  const tree = randomTree(rnd, n, { axis: 1, id: 1, gap: 0.3, noRatio: 0.2 });
  const panes = new Map<K, Pane>();
  for (const pane of panesOf(tree)) {
    const u = (a: number, b: number): number => Math.round(a + rnd() * (b - a));
    const box = { width: u(40, 180), height: u(40, 180) };
    const axis = parentAxis(tree, pane);
    const r = rnd();
    if (axis && r < 0.12) panes.set(pane, { box: { ...box, [dim(axis)]: BAR }, pin: { axis, length: BAR, keep: true } });
    else if (axis && r < 0.5) panes.set(pane, { box, pin: { axis, length: Math.round(box[dim(axis)] + rnd() * 160), keep: false } });
    else panes.set(pane, { box });
  }
  return { tree, panes };
}

function opts(panes: ReadonlyMap<K, Pane>, floors: Floors, gap: number, handle: number) {
  return {
    gap,
    handle,
    floor: (child: Node, axis: Axis): MinLength =>
      floors === "chrome" ? { min: BAR, net: false } : "pane" in child ? { min: panes.get(child.pane)!.box[dim(axis)], net: true } : { min: 0, net: false },
    fixed: (child: Node, axis: Axis): FixedLength | undefined => {
      const p = "pane" in child ? panes.get(child.pane)?.pin : undefined;
      return p && p.axis === axis ? { length: p.length, keep: p.keep } : undefined;
    },
    min: (pane: K): Size => panes.get(pane)!.box,
  };
}

/** The panes with `opening` collapsed: kept at its bar along its pin's axis, its least size there the bar. */
function shut(panes: ReadonlyMap<K, Pane>, opening: K): Map<K, Pane> {
  const pin = panes.get(opening)!.pin!;
  const out = new Map(panes);
  out.set(opening, { box: { ...panes.get(opening)!.box, [dim(pin.axis)]: BAR }, pin: { axis: pin.axis, length: BAR, keep: true } });
  return out;
}

/** The largest px any pane lies apart in two layouts (Infinity where one lacks a pane). */
function apart(p: ReadonlyMap<K, Rect>, q: ReadonlyMap<K, Rect>): number {
  if (p.size !== q.size) return Infinity;
  let off = 0;
  for (const [k, r] of p) {
    const s = q.get(k);
    if (!s) return Infinity;
    off = Math.max(off, Math.abs(s.x - r.x), Math.abs(s.y - r.y), Math.abs(s.width - r.width), Math.abs(s.height - r.height));
  }
  return off;
}

/** A tree with every ratio taken out: what an expand may not change. */
const shape = (s: Node): unknown => ("pane" in s ? s : { ...s, ratio: undefined, a: shape(s.a), b: shape(s.b) });

interface Expand {
  readonly tree: Node;
  readonly panes: Map<K, Pane>;
  readonly opening: K;
  readonly area: Rect;
  readonly floors: Floors;
  readonly gap: number;
  readonly handle: number;
}

/** The seeded expands: chrome and body over `scene`, and the 96 shape (chrome, gap 6, handle 4). */
function expands(): { readonly set: string; readonly e: Expand }[] {
  const out: { set: string; e: Expand }[] = [];
  for (const floors of ["chrome", "body"] as Floors[]) {
    const rnd = seeded(13783);
    for (let i = 0; i < 4000; i++) {
      const { tree: drawn, panes } = scene(rnd);
      const byHand = (s: Node): Node => ("pane" in s ? s : { ...s, ratio: 0.05 + 0.9 * rnd(), a: byHand(s.a), b: byHand(s.b) });
      const tree = byHand(drawn);
      const area = { x: 0, y: 0, width: 160 + rnd() * 600, height: 120 + rnd() * 450 };
      const pinned = panesOf(tree).filter((k) => panes.get(k)!.pin?.keep === false);
      if (pinned.length === 0) continue;
      const opening = pinned[Math.floor(rnd() * pinned.length)]!;
      out.push({ set: floors, e: { tree, panes, opening, area, floors, gap: 4, handle: 2 } });
    }
  }
  for (let seed = 1; seed <= 150; seed++) {
    const r = seeded(seed * 7919);
    const drawn = randomTree(r, 2 + Math.floor(r() * 5), { axis: 1, id: 1 });
    const anywhere = (s: Node): Node => ("pane" in s ? s : { ...s, ratio: Math.round((0.05 + r() * 0.9) * 1000) / 1000, a: anywhere(s.a), b: anywhere(s.b) });
    const tree = anywhere(drawn);
    const ids = panesOf(tree);
    const opening = ids[Math.floor(r() * ids.length)]!;
    const pw = Math.round(20 + r() * 300);
    const ph = Math.round(20 + r() * 300);
    const axis = parentAxis(tree, opening)!;
    const panes = new Map<K, Pane>();
    for (const k of ids) panes.set(k, k === opening ? { box: { width: 96, height: 96 }, pin: { axis, length: axis === "x" ? pw : ph, keep: false } } : { box: { width: 96, height: 96 } });
    for (let k = 0; k < 8; k++) {
      const area = { x: 0, y: 0, width: Math.round(160 + r() * 600), height: Math.round(120 + r() * 450) };
      out.push({ set: "96 shape", e: { tree, panes, opening, area, floors: "chrome", gap: 6, handle: 4 } });
    }
  }
  return out;
}

/** One expand: the stored layout, the collapsed one, and `layOutExpand`'s result, on the tree with the pane open. */
function run(e: Expand) {
  const host = opts(e.panes, e.floors, e.gap, e.handle);
  const tree: StackedSplit<K> = { split: e.tree };
  const stored = layoutSplitTree(e.tree, e.area, host);
  const collapsed = layoutSplitTree(e.tree, e.area, opts(shut(e.panes, e.opening), e.floors, e.gap, e.handle));
  const axis = e.panes.get(e.opening)!.pin!.axis;
  const holds = collapsed.panes.get(e.opening)![dim(axis)];
  const result = layOutExpand(tree, new Map([[e.opening, { axis, length: holds }]]), { ...host, ops, area: e.area });
  const next = layoutSplitTree(result.tree.split, e.area, host);
  const exception = !under(holds, stored.panes.get(e.opening)![dim(axis)]);
  return { host, tree, stored, holds, result, next, exception };
}

/**
 * The yardstick for the exception's share (a search, in the test only): the most the opening pane gets along its fold
 * in the next layout of a change (`layOutChange`, `before` = `base` less the opening pane) that owes it a share s of
 * its least size, s bisected, judged with every other pane kept at min(least, stored).
 */
function bisected(e: Expand, base: ReadonlyMap<K, Rect>, stored: ReadonlyMap<K, Rect>): number {
  const host = opts(e.panes, e.floors, e.gap, e.handle);
  const along = dim(e.panes.get(e.opening)!.pin!.axis);
  const kept = (laid: ReadonlyMap<K, Rect>): boolean => {
    for (const [k, r] of laid) {
      if (k === e.opening) continue;
      const b = e.panes.get(k)!.box;
      const c = stored.get(k)!;
      if (under(r.width, Math.min(b.width, c.width)) || under(r.height, Math.min(b.height, c.height))) return false;
    }
    return true;
  };
  let got = -Infinity;
  const at = (s: number): boolean => {
    const before = new Map(base);
    before.delete(e.opening);
    const box = e.panes.get(e.opening)!.box;
    const lowered = new Map(e.panes);
    lowered.set(e.opening, { ...e.panes.get(e.opening)!, box: { width: s * box.width, height: s * box.height } });
    const o = s === 1 ? host : opts(lowered, e.floors, e.gap, e.handle);
    const c = layOutChange({ split: e.tree }, before, { ...o, ops, area: e.area }, { first: [e.opening] });
    const n = layoutSplitTree(c.tree.split, e.area, host).panes;
    const ok = kept(n);
    if (ok && n.get(e.opening)![along] > got) got = n.get(e.opening)![along];
    return ok;
  };
  if (at(1)) return got;
  at(0);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid)) lo = mid;
    else hi = mid;
  }
  return got;
}

describe("An expand draws the layout as stored", () => {
  it("over seeded hosts: collapse, resize, expand equals the resize alone, to the pixel", () => {
    const rnd = seeded(14671);
    let same = 0;
    let exceptions = 0;
    for (let i = 0; i < 3000; i++) {
      const { tree, panes } = scene(rnd);
      const pinned = panesOf(tree).filter((k) => panes.get(k)!.pin?.keep === false);
      const floors: Floors = rnd() < 0.5 ? "chrome" : "body";
      const before = { x: 0, y: 0, width: 160 + rnd() * 600, height: 120 + rnd() * 450 };
      const after = { x: 0, y: 0, width: 160 + rnd() * 600, height: 120 + rnd() * 450 };
      if (pinned.length === 0) continue;
      const opening = pinned[Math.floor(rnd() * pinned.length)]!;
      // Collapsed at one size, the window resized (the host writes nothing for either: a collapse is the pane's kept
      // bar, a resize a new area), then expanded at the new size against what the pane holds collapsed there.
      const collapsedBefore = layoutSplitTree(tree, before, opts(shut(panes, opening), floors, 4, 2));
      expect(collapsedBefore.panes.has(opening), "collapsed: the pane is drawn at its bar").toBe(true);
      const r = run({ tree, panes, opening, area: after, floors, gap: 4, handle: 2 });
      const resized = layoutSplitTree(tree, after, r.host);
      if (r.exception) {
        exceptions++;
        continue;
      }
      expect(apart(r.result.panes, resized.panes), `collapse, resize, expand equals the resize alone, to the pixel: ${JSON.stringify(tree)} in ${after.width}x${after.height}`).toBe(0);
      expect(r.result.tree, "collapse, resize, expand equals the resize alone: the tree comes back as it came").toBe(r.tree);
      expect(r.result.refused, "collapse, resize, expand equals the resize alone: nothing refused").toBeNull();
      same++;
    }
    // Found: 2,294 expands drawn as stored, 232 in the exception (floors about half).
    expect(same, "expands drawn as stored").toBeGreaterThan(1100);
    expect(exceptions, "expands in the exception").toBeGreaterThan(110);
  });

  it("a must-not: an expand writes no pin, and no ratio outside the exception; only the opening pane is reported", () => {
    let outside = 0;
    let written = 0;
    for (const { e } of expands()) {
      const r = run(e);
      expect(shape(r.result.tree.split!), "an expand writes no pin: only ratios change").toEqual(shape(e.tree));
      if (r.result.short) expect(r.result.short.pane, "only the opening pane is reported").toBe(e.opening);
      if (r.result.refused) expect(r.result.refused.pane, "only the opening pane is refused").toBe(e.opening);
      if (!r.exception) {
        expect(r.result.tree, "an expand writes no ratio outside the exception").toBe(r.tree);
        outside++;
      } else if (r.result.tree !== r.tree) written++;
    }
    // Found: 7,081 expands outside the exception, none written; 362 exceptions that write (every one opened).
    expect(outside, "expands outside the exception").toBeGreaterThan(3500);
    expect(written, "exceptions that write").toBeGreaterThan(180);
  });

  it("a pane left under its least size is reported in short, the pane drawn as stored", () => {
    let reported = 0;
    for (const { e } of expands()) {
      const r = run(e);
      if (r.exception) continue;
      const gives = r.stored.panes.get(e.opening)!;
      const box = e.panes.get(e.opening)!.box;
      const isShort = under(gives.width, box.width) || under(gives.height, box.height);
      expect(r.result.short !== null, "a pane left under its least size is reported in short").toBe(isShort);
      if (isShort) reported++;
    }
    // Found: 2,910 of 7,081 expands drawn as stored leave the pane under its least size, each reported.
    expect(reported, "expands that leave the pane under its least size").toBeGreaterThan(1400);
  });
});

describe("The exception: the stored layout gives the pane no more than it holds collapsed", () => {
  it("over the seeded expands: it opens wherever other panes can spare, and only there; the share is the order of claims", () => {
    const rows = new Map<string, { population: number; spare: number; opens: number; noSpare: number; noSpareOpens: number; least: number; underLeast: number }>();
    for (const { set, e } of expands()) {
      const r = run(e);
      if (!r.exception) continue;
      const row = rows.get(set) ?? { population: 0, spare: 0, opens: 0, noSpare: 0, noSpareOpens: 0, least: 0, underLeast: 0 };
      rows.set(set, row);
      row.population++;
      const along = dim(e.panes.get(e.opening)!.pin!.axis);
      // The exception's population is the stored layout giving the pane its bar or less along its fold.
      expect(r.stored.panes.get(e.opening)![along], "the exception: the stored layout gives the pane no more than its bar").toBeLessThanOrEqual(BAR + 1e-6);
      const opened = r.result.refused === null;
      const got = r.result.panes.get(e.opening)?.[along] ?? 0;
      if (opened) {
        // The share: every other pane keeps min(least, stored), and the next layout is the expand's.
        for (const [k, q] of r.result.panes) {
          if (k === e.opening) continue;
          const b = e.panes.get(k)!.box;
          const s = r.stored.panes.get(k)!;
          expect(under(q.width, Math.min(b.width, s.width)) || under(q.height, Math.min(b.height, s.height)), "the exception: every other pane keeps what it is owed").toBe(false);
        }
        // Across its fold the opening pane claims nothing: no other pane changes size across the fold.
        const across = along === "width" ? "height" : "width";
        for (const [k, q] of r.result.panes) {
          if (k === e.opening) continue;
          expect(Math.abs(q[across] - r.stored.panes.get(k)![across]), `the exception: no other pane changes size across its fold (pane ${k})`).toBeLessThanOrEqual(1e-6);
        }
        expect(apart(r.next.panes, r.result.panes), "the exception: the next layout of the returned tree is the expand's").toBeLessThanOrEqual(1e-6);
        expect(got, "the exception: an opened pane gets more than it holds collapsed").toBeGreaterThan(BAR);
        // Never above its least size along its fold: the host's least size (`min`), not the length its pin asks.
        expect(
          under(e.panes.get(e.opening)!.box[along], got),
          `the exception: the pane never ends above its least size along its fold: ${got} over ${e.panes.get(e.opening)!.box[along]}; ${set}, ${JSON.stringify(e.tree)} in ${e.area.width}x${e.area.height}, gap ${e.gap} handle ${e.handle}, panes ${JSON.stringify([...e.panes])}, opening ${e.opening}; stored ${JSON.stringify([...r.stored.panes])}; result ${JSON.stringify([...r.result.panes])}; written ${JSON.stringify(r.result.tree.split)}`,
        ).toBe(false);
        // Opened under its least size: drawn, not refused, and named in `short`.
        if (under(got, e.panes.get(e.opening)!.box[along])) {
          row.underLeast++;
          expect(r.result.short?.pane, "a pane the exception opens under its least size is in short, with refused null").toBe(e.opening);
        }
      } else {
        expect(r.result.short, "short is empty on a refusal").toBeNull();
        expect(r.result.tree, "on a refusal nothing changed: the tree as it came").toBe(r.tree);
        expect(apart(r.result.panes, r.stored.panes), "on a refusal nothing changed: the layout as stored").toBe(0);
      }
      // The no-room test: no share opens the pane, from the collapsed layout, judged against the stored one.
      const collapsed = layoutSplitTree(e.tree, e.area, opts(shut(e.panes, e.opening), e.floors, e.gap, e.handle)).panes;
      const noRoom = !(bisected(e, collapsed, r.stored.panes) > BAR + 1e-6);
      if (noRoom) {
        row.noSpare++;
        if (opened) row.noSpareOpens++;
        continue;
      }
      row.spare++;
      if (!opened) continue;
      row.opens++;
      if (!under(got, e.panes.get(e.opening)!.box[along])) row.least++;
      // The pane gets no less than the yardstick finds.
      expect(got, "the exception: the pane gets what the others can spare (the yardstick's share)").toBeGreaterThanOrEqual(bisected(e, r.stored.panes, r.stored.panes) - 1e-3);
    }
    const counts = Object.fromEntries([...rows].map(([set, row]) => [set, [row.population, row.spare, row.opens, row.noSpare, row.noSpareOpens, row.least, row.underLeast]]));
    // Population (the stored layout gives the pane its bar or less), with room by the yardstick, opened, without room
    // by the yardstick, opened without room, opened at its least size (with room; never above it), opened under its
    // least size (all opens, each in `short`). The one chrome expand opened without room by the yardstick opens at its
    // least size (166 px), every other pane kept: the yardstick's search runs the change's solve, where a pin inside
    // the opening side shares its split by the least sizes, so it never finds it.
    expect(counts, "the exception's counts (population, with room, opened, without room, opened without room, at its least size, under least)").toEqual({
      chrome: [396, 246, 246, 150, 1, 99, 147],
      body: [231, 0, 0, 231, 0, 0, 0],
      "96 shape": [184, 115, 115, 69, 0, 40, 75],
    });
  });

  it("a fixed case: a pane stored at its bar opens to the least size the others can spare, and the change writes the ratio", () => {
    // 400 px high: (pane 0 over pane 1) over pane 2. Pane 0 has a 200 px pin and least 96, pane 1 least 40, pane 2
    // least 60; chrome floors (28). The root's ratio 0.1 gives the top only its floors (56), and the pin's split shares
    // them, 28 each: the pane is stored at its bar. The pin's split reads no ratio, so the spare comes from the root:
    // pane 2 claims its 60 first, the top claims its least sizes (96 + 40), and the pin then draws pane 0 at 96.
    const panes = new Map<K, Pane>([
      [0, { box: { width: 40, height: 96 }, pin: { axis: "y", length: 200, keep: false } }],
      [1, { box: { width: 40, height: 40 } }],
      [2, { box: { width: 40, height: 60 } }],
    ]);
    const tree: Node = { id: "root", axis: "y", ratio: 0.1, a: { id: "top", axis: "y", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
    const e: Expand = { tree, panes, opening: 0, area: { x: 0, y: 0, width: 200, height: 400 }, floors: "chrome", gap: 0, handle: 0 };
    const r = run(e);
    expect(r.exception, "the stored layout gives the pane its bar").toBe(true);
    expect(r.result.refused, "it opens").toBeNull();
    expect(r.result.tree, "the change writes the ratio").not.toBe(r.tree);
    expect(r.stored.panes.get(0)!.height, "stored at its bar").toBeCloseTo(BAR, 9);
    expect(r.result.panes.get(0)!.height, "the pane opens at its least size").toBeCloseTo(96, 9);
    expect(r.result.panes.get(1)!.height, "its sibling keeps its least size").toBeCloseTo(40, 9);
    expect(r.result.panes.get(2)!.height, "the other pane keeps the rest, more than it is owed").toBeCloseTo(264, 9);
  });
});

/** The fixed case above (pane 0 stored at its bar, least 96, a 200 px pin), with or without a fold. */
function fixedCase(fold?: SplitFold<K>) {
  const panes = new Map<K, Pane>([
    [0, { box: { width: 40, height: 96 }, pin: { axis: "y", length: 200, keep: false } }],
    [1, { box: { width: 40, height: 40 } }],
    [2, { box: { width: 40, height: 60 } }],
  ]);
  const tree: Node = { id: "root", axis: "y", ratio: 0.1, a: { id: "top", axis: "y", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
  const area = { x: 0, y: 0, width: 200, height: 400 };
  const host = { ...opts(panes, "chrome", 0, 0), ...(fold ? { fold } : {}) };
  const stored = layoutSplitTree(tree, area, host);
  const expand = (length: number) => layOutExpand<StackedSplit<K>, K>({ split: tree }, new Map([[0, { axis: "y" as const, length }]]), { ...host, ops, area });
  return { tree, area, host, stored, expand };
}

describe("An expand under a fold", () => {
  it("under a fold, the fixed case opens the pane at its least size through the fold's kept splits, and the next layout is the expand's", () => {
    // Fold floors at the bar: nothing folds, and every split is a kept split the fold lays out on its own.
    const c = fixedCase({ floor: () => BAR, spine: 14, order: [0, 1, 2] });
    expect(c.stored.folds, "under a fold: nothing folds").toEqual([]);
    expect(c.stored.panes.get(0)!.height, "under a fold: stored at its bar").toBeCloseTo(BAR, 9);
    const r = c.expand(c.stored.panes.get(0)!.height);
    expect(r.refused, "under a fold: it opens").toBeNull();
    expect(r.folds, "under a fold: nothing folds after the expand").toEqual([]);
    expect(r.panes.get(0)!.height, "under a fold: the pane opens at its least size").toBeCloseTo(96, 9);
    expect(r.panes.get(1)!.height, "under a fold: its sibling keeps its least size").toBeCloseTo(40, 9);
    expect(r.panes.get(2)!.height, "under a fold: the other pane keeps the rest").toBeCloseTo(264, 9);
    expect(apart(layoutSplitTree(r.tree.split, c.area, c.host).panes, r.panes), "under a fold: the next layout of the returned tree is the expand's").toBeLessThanOrEqual(1e-6);
  });
});

describe("Two opening panes that both open", () => {
  it("two openers on both sides of a split both open at their least size, never above it, and the other pane keeps what it is owed", () => {
    // 400 x 200, chrome floors (28), no gap: (pane 0 | pane 1) at 0.5 beside pane 2, the root at 0.15. The pair gets
    // 60, 30 each: both are held. Both open along x: least 96 each, pane 2 least 100.
    const panes = new Map<K, Pane>([
      [0, { box: { width: 96, height: 40 } }],
      [1, { box: { width: 96, height: 40 } }],
      [2, { box: { width: 100, height: 40 } }],
    ]);
    const tree: Node = { id: "root", axis: "x", ratio: 0.15, a: { id: "pair", axis: "x", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
    const area = { x: 0, y: 0, width: 400, height: 200 };
    const host = opts(panes, "chrome", 0, 0);
    const stored = layoutSplitTree(tree, area, host).panes;
    expect(stored.get(0)!.width, "two openers: pane 0 stored").toBeCloseTo(30, 9);
    const collapsed = new Map([0, 1].map((k) => [k, { axis: "x" as const, length: stored.get(k)!.width }]));
    const r = layOutExpand<StackedSplit<K>, K>({ split: tree }, collapsed, { ...host, ops, area });
    expect(r.refused, "two openers: both open").toBeNull();
    for (const k of [0, 1]) expect(r.panes.get(k)!.width, `two openers: pane ${k} opens at its least size, never above it`).toBeCloseTo(96, 9);
    expect(r.panes.get(2)!.width, "two openers: the other pane keeps what it is owed").toBeGreaterThanOrEqual(100 - 1e-6);
    expect(apart(layoutSplitTree(r.tree.split, area, host).panes, r.panes), "two openers: the next layout is the expand's").toBeLessThanOrEqual(1e-6);
  });
});

describe("Held at its bar: the one comparison decides open against drawn as stored", () => {
  it("held at its bar: a length within 1e-6 of what the stored layout gives is held (the exception), one 2e-6 under it is not", () => {
    const c = fixedCase();
    const s = c.stored.panes.get(0)!.height;
    for (const length of [s, s + 1e-6, s - 0.5e-6]) {
      const r = c.expand(length);
      expect(r.refused, `held at its bar: ${length - s} from the stored length opens`).toBeNull();
      expect(r.panes.get(0)!.height, `held at its bar: ${length - s} from the stored length opens at its least size`).toBeCloseTo(96, 9);
    }
    const r = c.expand(s - 2e-6);
    expect(r.refused, "held at its bar: 2e-6 under the stored length is drawn as stored").toBeNull();
    expect(r.tree.split, "held at its bar: 2e-6 under the stored length writes nothing").toBe(c.tree);
    expect(apart(r.panes, c.stored.panes), "held at its bar: 2e-6 under the stored length is the layout as stored").toBe(0);
  });
});

/**
 * The independent judge: runs no solve. Over every setting of the tree's ratios it tries (a search: the stored ratios,
 * the expand's own, and two seeded random starts, each improved split by split over a grid of 25 ratios, two sweeps),
 * the plain layout with the host's own options (its floors, pins and least sizes) is judged: every other pane keeps
 * min(least, stored) in both dimensions, and the opening pane's length along its fold is the score. A ratio the next
 * layout does not read changes nothing, so trying every split's ratio covers those it reads.
 */
function judge(e: Expand, from: readonly ReadonlyMap<Node, number>[], rnd: () => number): { best: number; ratios: Map<Node, number> } {
  const host = opts(e.panes, e.floors, e.gap, e.handle);
  const along = dim(e.panes.get(e.opening)!.pin!.axis);
  const stored = layoutSplitTree(e.tree, e.area, host).panes;
  const branches: Exclude<Node, { readonly pane: K }>[] = [];
  const walk = (n: Node): void => {
    if ("pane" in n) return;
    branches.push(n);
    walk(n.a);
    walk(n.b);
  };
  walk(e.tree);
  const build = (ratios: ReadonlyMap<Node, number>, n: Node): Node => ("pane" in n ? n : { ...n, ratio: ratios.get(n) ?? n.ratio, a: build(ratios, n.a), b: build(ratios, n.b) });
  /** The opening pane's length along its fold where every other pane keeps min(least, stored); else below -1e9, less the shortfall. */
  const score = (ratios: ReadonlyMap<Node, number>): number => {
    const laid = layoutSplitTree(build(ratios, e.tree), e.area, host).panes;
    let shortfall = 0;
    for (const [k, r] of laid) {
      if (k === e.opening) continue;
      const b = e.panes.get(k)!.box;
      const s = stored.get(k)!;
      for (const d of ["width", "height"] as const) {
        const owed = Math.min(b[d], s[d]);
        if (under(r[d], owed)) shortfall += owed - r[d];
      }
    }
    return shortfall > 0 ? -1e9 - shortfall : (laid.get(e.opening)?.[along] ?? 0);
  };
  const GRID = Array.from({ length: 25 }, (_, i) => i / 24);
  let best = -Infinity;
  let bestRatios = new Map<Node, number>();
  const starts = [...from, ...[0, 1].map(() => new Map(branches.map((n) => [n, rnd()] as [Node, number])))];
  for (const start of starts) {
    const ratios = new Map<Node, number>(branches.map((n) => [n, start.get(n) ?? n.ratio ?? 0.5] as [Node, number]));
    let here = score(ratios);
    for (let sweep = 0; sweep < 2; sweep++) {
      for (const n of branches) {
        const keep = ratios.get(n)!;
        let pick = keep;
        for (const v of GRID) {
          ratios.set(n, v);
          const s = score(ratios);
          if (s > here) {
            here = s;
            pick = v;
          }
        }
        ratios.set(n, pick);
      }
    }
    if (here > best) {
      best = here;
      bestRatios = new Map(ratios);
    }
  }
  return { best, ratios: bestRatios };
}

/** A split tree's ratios by node, read from `tree` laid against the shape of `like` (the same shape). */
function ratiosAlong(like: Node, tree: Node): Map<Node, number> {
  const out = new Map<Node, number>();
  const pair = (a: Node, b: Node): void => {
    if ("pane" in a || "pane" in b) return;
    if (b.ratio !== undefined) out.set(a, b.ratio);
    pair(a.a, b.a);
    pair(a.b, b.b);
  };
  pair(like, tree);
  return out;
}

describe("An independent judge (no solve)", () => {
  it("over the seeded expands: no refused expand could open, and no pane opened under its least size could be given more", () => {
    const rnd = seeded(14672);
    const judged = { refused: 0, underLeast: 0 };
    const found: string[] = [];
    for (const { set, e } of expands()) {
      const r = run(e);
      if (!r.exception) continue;
      const along = dim(e.panes.get(e.opening)!.pin!.axis);
      const stored = new Map<Node, number>();
      if (r.result.refused) {
        judged.refused++;
        const j = judge(e, [stored], rnd);
        if (under(r.holds, j.best)) found.push(`${set}: refused, but the judge opens it to ${j.best} (holds ${r.holds}): ${JSON.stringify(e.tree)} in ${e.area.width}x${e.area.height}, panes ${JSON.stringify([...e.panes])}, opening ${e.opening}, ratios ${JSON.stringify([...j.ratios.values()])}`);
        continue;
      }
      const got = r.result.panes.get(e.opening)![along];
      if (!under(got, e.panes.get(e.opening)!.box[along])) continue;
      judged.underLeast++;
      const j = judge(e, [stored, ratiosAlong(e.tree, r.result.tree.split!)], rnd);
      if (under(got, j.best)) found.push(`${set}: opened at ${got}, but the judge gives it ${j.best}: ${JSON.stringify(e.tree)} in ${e.area.width}x${e.area.height}, panes ${JSON.stringify([...e.panes])}, opening ${e.opening}, ratios ${JSON.stringify([...j.ratios.values()])}`);
    }
    expect(found, "the judge finds no expand the build refuses or opens short that could be given more").toEqual([]);
    // Judged: 449 refused (149 + 231 + 69) and 222 opened under the least size (147 + 75); floors about half.
    expect(judged.refused, "refused expands judged").toBeGreaterThan(220);
    expect(judged.underLeast, "expands opened under the least size judged").toBeGreaterThan(110);
  });
});

describe("A refusal is all or nothing", () => {
  /** `tree` expanded under chrome floors (28 px, no net), gap 0, the panes in `opening` each holding a 28 px bar along y. */
  const expand = (tree: Node, panes: ReadonlyMap<K, Pane>, area: Rect, opening: readonly K[]) => {
    const host = opts(panes, "chrome", 0, 0);
    const stored = layoutSplitTree(tree, area, host);
    const given: StackedSplit<K> = { split: tree };
    const result = layOutExpand(given, new Map(opening.map((k) => [k, { axis: "y" as const, length: BAR }])), { ...host, ops, area });
    return { stored, given, result };
  };
  const refusedWhole = (x: ReturnType<typeof expand>, pane: K, what: string): void => {
    expect(x.result.refused?.pane, `all or nothing: ${what}: refused`).toBe(pane);
    expect(x.result.short, `all or nothing: ${what}: short is empty on a refusal`).toBeNull();
    expect(x.result.tree, `all or nothing: ${what}: nothing of the result is applied`).toBe(x.given);
    expect(apart(x.result.panes, x.stored.panes), `all or nothing: ${what}: drawn as stored`).toBe(0);
  };

  it("several panes in one call, one with room beside it and one without: the whole expand is refused", () => {
    // Left, 200 px wide: the fixed case above (pane 0 opens to 96). Right: pane 3 (least 96) over pane 4 (least 372),
    // at ratio 0.02: pane 3 is at its 28 px floor and pane 4 holds exactly its least size, so nothing can be spared.
    const panes = new Map<K, Pane>([
      [0, { box: { width: 40, height: 96 }, pin: { axis: "y", length: 200, keep: false } }],
      [1, { box: { width: 40, height: 40 } }],
      [2, { box: { width: 40, height: 60 } }],
      [3, { box: { width: 40, height: 96 } }],
      [4, { box: { width: 40, height: 372 } }],
    ]);
    const left: Node = { id: "root", axis: "y", ratio: 0.1, a: { id: "top", axis: "y", ratio: 0.5, a: { pane: 0 }, b: { pane: 1 } }, b: { pane: 2 } };
    const right: Node = { id: "right", axis: "y", ratio: 0.02, a: { pane: 3 }, b: { pane: 4 } };
    const tree: Node = { id: "sides", axis: "x", ratio: 0.5, a: left, b: right };
    const area = { x: 0, y: 0, width: 400, height: 400 };
    const alone = expand(tree, panes, area, [0]);
    expect(alone.result.refused, "pane 0 alone opens").toBeNull();
    expect(alone.result.panes.get(0)!.height, "pane 0 alone opens at its least size").toBeCloseTo(96, 9);
    refusedWhole(expand(tree, panes, area, [3]), 3, "pane 3 alone, no room");
    const both = expand(tree, panes, area, [0, 3]);
    refusedWhole(both, 3, "one with room and one without");
  });

  it("panes on both sides of a short split: one would open, the other not, and the whole expand is refused", () => {
    // 200 px high: pane 3 (least 96) over (pane 5, least 96, over pane 6, least 140), both splits at ratio 0.02: panes 3
    // and 5 at their 28 px floors, pane 6 at 144. The outer split is short for both sides; the inner one gives pane 5
    // what pane 6 can spare (32 px), but nothing reaches pane 3.
    const panes = new Map<K, Pane>([
      [3, { box: { width: 40, height: 96 } }],
      [5, { box: { width: 40, height: 96 } }],
      [6, { box: { width: 40, height: 140 } }],
    ]);
    const tree: Node = { id: "outer", axis: "y", ratio: 0.02, a: { pane: 3 }, b: { id: "inner", axis: "y", ratio: 0.02, a: { pane: 5 }, b: { pane: 6 } } };
    const area = { x: 0, y: 0, width: 200, height: 200 };
    const five = expand(tree, panes, area, [5]);
    expect(five.result.refused, "pane 5 alone opens").toBeNull();
    expect(five.result.panes.get(5)!.height, "pane 5 alone opens past its bar").toBeGreaterThan(BAR);
    const both = expand(tree, panes, area, [3, 5]);
    refusedWhole(both, 3, "both sides of a short split");
  });
});

type Path = readonly ("a" | "b")[];
/** The path from `n` to `pane` (`a`/`b` steps), null where it is not in `n`. */
function pathTo(n: Node, pane: K): Path | null {
  if ("pane" in n) return n.pane === pane ? [] : null;
  const a = pathTo(n.a, pane);
  if (a) return ["a", ...a];
  const b = pathTo(n.b, pane);
  return b ? ["b", ...b] : null;
}
const nodeAt = (n: Node, path: Path): Node => path.reduce<Node>((m, step) => ("pane" in m ? m : m[step]), n);
/** `n` with the split at `path` set to `ratio`. */
function withRatio(n: Node, path: Path, ratio: number): Node {
  if ("pane" in n) return n;
  if (path.length === 0) return { ...n, ratio };
  const [step, ...rest] = path;
  return step === "a" ? { ...n, a: withRatio(n.a, rest, ratio) } : { ...n, b: withRatio(n.b, rest, ratio) };
}
/** A side's extent along `d` in a layout: the span of its panes (the gaps inside it are the same in both layouts). */
function extentOf(laid: ReadonlyMap<K, Rect>, side: Node, d: "width" | "height"): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const k of panesOf(side)) {
    const r = laid.get(k)!;
    const at = d === "width" ? r.x : r.y;
    lo = Math.min(lo, at);
    hi = Math.max(hi, at + r[d]);
  }
  return hi - lo;
}

describe("Who gains in the exception: the opener's ancestor sides along its fold", () => {
  it("over the seeded expands that open: gains only inside the opener's ancestor sides along the fold, by kind; nearest first; losses bounded by the side they face", () => {
    const EPS = 1e-6;
    const kinds = { shares: 0, noRatio: 0, other: 0 };
    const losses = { panes: 0, faced: 0 };
    const misses = { outside: 0, underOwed: 0, across: 0, rider1: 0, rider2: 0, lossBound: 0, shrinks: 0, nearest: 0 };
    let nearestJudged = 0;
    let opened = 0;
    let worst: { gain: number; what: string } = { gain: 0, what: "" };
    let worstRider2: { over: number; what: string } = { over: 0, what: "" };
    /** By category: how many, and the largest case. */
    const notes = new Map<string, { count: number; v: number; what: string }>();
    const note = (category: string, v: number, what: string): void => {
      const n = notes.get(category) ?? { count: 0, v: -Infinity, what: "" };
      n.count++;
      if (v > n.v) Object.assign(n, { v, what });
      notes.set(category, n);
    };
    /** The scenes of the tightness misses (area and opener): the pending rows hold only the one known case. */
    const tight = new Set<string>();
    for (const { set, e } of expands()) {
      const r = run(e);
      if (!r.exception || r.result.refused !== null) continue;
      opened++;
      const axis = e.panes.get(e.opening)!.pin!.axis;
      const d = dim(axis);
      const across = d === "width" ? "height" : "width";
      const stored = r.stored.panes;
      const laid = r.result.panes;
      const written = r.result.tree.split!;
      const line = pathTo(e.tree, e.opening)!;
      const gainOf = (side: Node): number => extentOf(laid, side, d) - extentOf(stored, side, d);
      /** Whether the next layout reads a ratio at the split at `path`: setting it elsewhere moves a pane. */
      const reads = (path: Path): boolean =>
        [0.05, 0.95].some((v) => apart(layoutSplitTree(withRatio(written, path, v), e.area, r.host).panes, r.next.panes) > EPS);
      const scene = `${JSON.stringify(e.tree)} in ${e.area.width}x${e.area.height}, opening ${e.opening}`;
      const what = `${set}: ${JSON.stringify(e.tree)} in ${e.area.width}x${e.area.height}, gap ${e.gap}, opening ${e.opening}`;
      // The outermost ancestor split along the fold: below it, the opener's ancestor sides.
      const first = line.findIndex((_, i) => (nodeAt(e.tree, line.slice(0, i)) as { axis?: Axis }).axis === axis);
      // Rider 1: on the opener's line, at a split along the fold, the side without it gains only where no ratio is read.
      for (let i = 0; i < line.length; i++) {
        const x = nodeAt(e.tree, line.slice(0, i)) as { axis?: Axis };
        if (x.axis !== axis) continue;
        const other = nodeAt(e.tree, [...line.slice(0, i), line[i] === "a" ? "b" : "a"]);
        if (gainOf(other) > EPS && reads(line.slice(0, i))) {
          misses.rider1++;
          tight.add(scene);
          note("rider 1", gainOf(other), `${what}: at ${line.slice(0, i).join("") || "root"} the side without the opener grows ${gainOf(other)}, the opener's side ${gainOf(nodeAt(e.tree, line.slice(0, i + 1)))}; the next layout reads its ratio`);
        }
      }
      const siblingAt = (i: number): Node => nodeAt(e.tree, [...line.slice(0, i), line[i] === "a" ? "b" : "a"]);
      const alongAt = (i: number): boolean => (nodeAt(e.tree, line.slice(0, i)) as { axis?: Axis }).axis === axis;
      // Rider 2: an ancestor side grows no more than the side inside it that holds the opener, plus that side's
      // sibling's gain where no ratio is read at their split.
      for (let i = 1; i < line.length; i++) {
        const allowed = alongAt(i) && !reads(line.slice(0, i)) ? Math.max(0, gainOf(siblingAt(i))) : 0;
        const over = gainOf(nodeAt(e.tree, line.slice(0, i))) - gainOf(nodeAt(e.tree, line.slice(0, i + 1))) - allowed;
        if (over > EPS) {
          misses.rider2++;
          tight.add(scene);
          if (over > worstRider2.over) worstRider2 = { over, what: `${what}: the side at ${line.slice(0, i).join("") || "root"} grows ${over} more than the side inside it` };
        }
      }
      // No ancestor side of the opener shrinks along the fold.
      for (let i = 1; i <= line.length; i++) {
        const g = gainOf(nodeAt(e.tree, line.slice(0, i)));
        if (g < -EPS) {
          misses.shrinks++;
          note("an ancestor side shrinks", -g, `${what}: the side at ${line.slice(0, i).join("")} shrinks ${-g}`);
        }
      }
      // Nearest first: where an ancestor side grows, every sibling inside it on the line whose split reads a ratio is at
      // what it is owed (a pane at min(least, stored), a split side at its need under those floors).
      const owedOf = (k: K): Size => {
        const b = e.panes.get(k)!.box;
        const s = stored.get(k)!;
        return { width: Math.min(b.width, s.width), height: Math.min(b.height, s.height) };
      };
      /** A side's need along the fold with every pane at what it is owed (a kept pane at its length): written apart. */
      const owedNeed = (n: Node): number => {
        if ("pane" in n) {
          const f = r.host.fixed(n, axis);
          return f?.keep ? f.length : owedOf(n.pane)[d];
        }
        if (n.axis === axis) return owedNeed(n.a) + (n.gap ?? e.gap) + e.handle + owedNeed(n.b);
        return Math.max(owedNeed(n.a), owedNeed(n.b));
      };
      const atOwed = (side: Node): boolean => extentOf(laid, side, d) <= owedNeed(side) + EPS;
      // The side judged grows at a split along the fold whose ratio is read: there its sibling gave, by the solve.
      for (let i = 1; i < line.length; i++) {
        if (!(gainOf(nodeAt(e.tree, line.slice(0, i))) > EPS)) continue;
        if (!alongAt(i - 1) || !reads(line.slice(0, i - 1))) continue;
        for (let j = i; j < line.length; j++) {
          if (!alongAt(j) || !reads(line.slice(0, j))) continue;
          nearestJudged++;
          if (!atOwed(siblingAt(j))) {
            misses.nearest++;
            tight.add(scene);
            const grew = gainOf(siblingAt(j)) > EPS;
            note(`nearest first${grew ? ", the sibling grew" : ""}`, gainOf(nodeAt(e.tree, line.slice(0, i))), `${what}: the side at ${line.slice(0, i).join("")} grows ${gainOf(nodeAt(e.tree, line.slice(0, i)))} while the sibling at ${line.slice(0, j).join("") || "root"} is above what it is owed (extent ${extentOf(laid, siblingAt(j), d)}, stored ${extentOf(stored, siblingAt(j), d)})`);
          }
        }
      }
      for (const [k, q] of laid) {
        if (k === e.opening) continue;
        const s = stored.get(k)!;
        if (Math.abs(q[across] - s[across]) > EPS) misses.across++;
        const path = pathTo(e.tree, k)!;
        let at = 0;
        while (path[at] === line[at]) at++;
        const lca = nodeAt(e.tree, line.slice(0, at)) as { axis?: Axis };
        const gain = q[d] - s[d];
        if (gain > EPS) {
          const where = `pane ${k} gains ${gain} (${s[d]} to ${q[d]}); parted at ${line.slice(0, at).join("") || "root"} (${lca.axis ?? "no axis"}, its gain ${gainOf(nodeAt(e.tree, line.slice(0, at)))}, reads ${lca.axis === undefined ? "-" : reads(line.slice(0, at))})`;
          let kind: string;
          if (lca.axis === axis) kind = reads(line.slice(0, at)) ? "c: sibling where a ratio is read" : "b";
          else kind = gain <= gainOf(nodeAt(e.tree, line.slice(0, at))) + EPS ? "a" : "c: across, beyond the side's gain";
          if (kind === "a") kinds.shares++;
          else if (kind === "b") kinds.noRatio++;
          else {
            kinds.other++;
            tight.add(scene);
          }
          note(`kind ${kind}`, gain, `${what}: ${where}`);
          if (first < 0 || at <= first) {
            misses.outside++;
            note(`outside, kind ${kind}`, gain, `${what}: ${where}`);
          }
          if (gain > worst.gain) worst = { gain, what: `${what}: pane ${k} gains ${gain} (${s[d]} to ${q[d]})` };
        } else if (gain < -EPS) {
          losses.panes++;
          const owed = Math.min(e.panes.get(k)!.box[d], s[d]);
          if (under(q[d], owed)) misses.underOwed++;
          // The opener's ancestor side it faces: the opener's side of the split that parts them, where it runs along the fold.
          const faces = lca.axis === axis ? gainOf(nodeAt(e.tree, line.slice(0, at + 1))) : 0;
          if (lca.axis === axis) losses.faced++;
          if (-gain > faces + EPS) {
            misses.lossBound++;
            note("loss bound", -gain - faces, `${what}: pane ${k} loses ${-gain} (${s[d]} to ${q[d]}); parted at ${line.slice(0, at).join("") || "root"} (${lca.axis ?? "no axis"}), the side it faces grows ${faces}`);
          }
        }
      }
    }
    const why = `; worst gain ${worst.gain}: ${worst.what}; worst rider 2 ${worstRider2.over}: ${worstRider2.what}; ${[...notes].map(([c, n]) => `${c}: ${n.count}, largest ${n.v}: ${n.what}`).join("; ")}`;
    // Hard: these hold the expand.
    expect(misses.outside, `the property: an expand moves a pane outside the opener's ancestor sides${why}`).toBe(0);
    expect(misses.underOwed, `the property: a pane shrinks to no less than it is owed${why}`).toBe(0);
    expect(misses.across, `the property: no pane changes size across the fold${why}`).toBe(0);
    expect(misses.lossBound, `the loss bound: no pane loses more along the fold than the opener's ancestor side it faces grows${why}`).toBe(0);
    expect(misses.shrinks, `no ancestor side of the opener shrinks along the fold${why}`).toBe(0);
    // Tightness, pending at its measured count: one expand, where a split a fixed length decides (pane 3's pin) hands
    // the opening line its sibling's least sizes, more than the line can take with the opener at its least size; the
    // rest goes to the sibling at the split below whose ratio is read (2 panes grow 31 px), not to the opener. The rows
    // are keyed to that case: a different case in its place turns them red.
    const KNOWN =
      '{"a":{"a":{"pane":3},"b":{"a":{"a":{"a":{"pane":0},"b":{"pane":1},"axis":"y","ratio":0.7825907463906333,"id":"s4"},"b":{"pane":5},"axis":"y","ratio":0.725685170502402,"gap":2,"id":"s3"},"b":{"a":{"pane":4},"b":{"pane":2},"axis":"x","ratio":0.49105190702248364,"gap":10,"id":"s5"},"axis":"y","ratio":0.6279114614939317,"id":"s2"},"axis":"y","ratio":0.534256582823582,"gap":5,"id":"s1"},"b":{"pane":6},"axis":"y","ratio":0.31384633446577936,"gap":8,"id":"s0"} in 296.6615427657962x566.2082102545537, opening 5';
    expect([...tight], `the pending rows hold only the known case${why}`).toEqual(tight.size === 0 ? [] : [KNOWN]);
    const pendingGain = notes.get("kind c: sibling where a ratio is read")?.v ?? 0;
    if (kinds.other > 0) expect(pendingGain, `the pending case's largest gain (31 px)${why}`).toBeCloseTo(31.1357, 3);
    expect(kinds.other, `the gains by kind: none other than a shared extent or a sibling no ratio decides, but the pending 2${why}`).toBeLessThanOrEqual(2);
    expect(misses.rider1, `rider 1: the side without the opener gains only where no ratio is read, but the pending 1${why}`).toBeLessThanOrEqual(1);
    expect(misses.rider2, `rider 2: an ancestor side grows no more than the side inside it that holds the opener, plus its sibling's gain where no ratio is read, but the pending 1${why}`).toBeLessThanOrEqual(1);
    expect(misses.nearest, `nearest first: where an ancestor side grows, every sibling inside it on the line whose split reads a ratio is at what it is owed, but the pending 1${why}`).toBeLessThanOrEqual(1);
    // Floors, about half of what was measured: 362 opened; gains of kind (a) 127, kind (b) 439; 503 panes lose along
    // the fold; 149 siblings judged nearest first.
    expect(opened, "who gains: expands that open").toBeGreaterThan(180);
    expect(kinds.shares, "who gains: gains of kind (a), a shared extent").toBeGreaterThan(60);
    expect(kinds.noRatio, "who gains: gains of kind (b), a sibling no ratio decides").toBeGreaterThan(220);
    expect(losses.panes, "who gains: panes that lose along the fold").toBeGreaterThan(250);
    expect(nearestJudged, "who gains: siblings judged nearest first").toBeGreaterThan(70);
  });
});
