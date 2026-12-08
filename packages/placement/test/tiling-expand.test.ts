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
import { layOutChange, layOutExpand, layoutSplitTree, panesOf, splitTreeOps, type FixedLength, type MinLength, type Split, type StackedSplit } from "../src/tiling";
import { laySplitTree } from "../src/tiling/layout";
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
  const holds = collapsed.panes.get(e.opening)!;
  const result = layOutExpand(tree, new Map([[e.opening, { width: holds.width, height: holds.height }]]), { ...host, ops, area: e.area });
  const next = layoutSplitTree(result.tree.split, e.area, host);
  const gives = stored.panes.get(e.opening)!;
  const exception = !under(holds.width, gives.width) && !under(holds.height, gives.height);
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
    // Found: 1,826 expands drawn as stored, 241 in the exception (floors about half).
    expect(same, "expands drawn as stored").toBeGreaterThan(900);
    expect(exceptions, "expands in the exception").toBeGreaterThan(100);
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
    expect(outside, "expands outside the exception").toBeGreaterThan(2000);
    expect(written, "exceptions that write").toBeGreaterThan(150);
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
    expect(reported, "expands that leave the pane under its least size").toBeGreaterThan(200);
  });
});

describe("The exception: the stored layout gives the pane no more than it holds collapsed", () => {
  it("over the seeded expands: it opens wherever other panes can spare, and only there; the share is the order of claims", () => {
    const rows = new Map<string, { population: number; spare: number; opens: number; noSpare: number; noSpareOpens: number; along: number[]; least: number }>();
    for (const { set, e } of expands()) {
      const r = run(e);
      if (!r.exception) continue;
      const row = rows.get(set) ?? { population: 0, spare: 0, opens: 0, noSpare: 0, noSpareOpens: 0, along: [], least: 0 };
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
        expect(apart(r.next.panes, r.result.panes), "the exception: the next layout of the returned tree is the expand's").toBeLessThanOrEqual(1e-6);
        expect(got, "the exception: an opened pane gets more than it holds collapsed").toBeGreaterThan(BAR);
      }
      // The council's no-room test: no share opens the pane, from the collapsed layout, judged against the stored one.
      const collapsed = layoutSplitTree(e.tree, e.area, opts(shut(e.panes, e.opening), e.floors, e.gap, e.handle)).panes;
      const noRoom = !(bisected(e, collapsed, r.stored.panes) > BAR + 1e-6);
      if (noRoom) {
        row.noSpare++;
        if (opened) {
          row.noSpareOpens++;
          console.log(`MEASURE no-room opened ${set}: ${got.toFixed(2)} of ${e.panes.get(e.opening)!.box[along]} ${JSON.stringify(e.tree)} ${e.area.width}x${e.area.height} pins ${JSON.stringify([...e.panes])}`);
        }
        continue;
      }
      row.spare++;
      if (!opened) {
        const host = opts(e.panes, e.floors, e.gap, e.handle);
        const owedOf = (k: K): Size => {
          const b = e.panes.get(k)!.box;
          if (k === e.opening) return b;
          const s = r.stored.panes.get(k)!;
          return { width: Math.min(b.width, s.width), height: Math.min(b.height, s.height) };
        };
        const read = new Set<Node>();
        const ratios = new Map<Node, number>();
        const aimFloor = (child: Node, axis: Axis, at: Node): MinLength => {
          const h = host.floor(child, axis);
          return "pane" in child ? { min: owedOf(child.pane)[dim(axis)], net: h.net } : { min: 0, net: h.net };
        };
        const yields = (child: Node): boolean => panesOf(child).includes(e.opening);
        const solve = laySplitTree(e.tree, e.area, { ...host, aim: { floor: aimFloor, read, yields } }, ratios);
        console.log(`MEASURE solve: opener ${JSON.stringify(solve.panes.get(e.opening))} ratios ${JSON.stringify([...ratios].map(([n, v]) => [(n as { id?: string }).id, v, read.has(n)]))} others ${JSON.stringify([...solve.panes].filter(([k]) => k !== e.opening).map(([k, q]) => [k, q.width.toFixed(1), q.height.toFixed(1), owedOf(k).width, owedOf(k).height]))}`);
        console.log(`MEASURE spare refused ${set}: yardstick ${bisected(e, r.stored.panes, r.stored.panes).toFixed(2)} holds ${JSON.stringify(r.holds)} stored ${JSON.stringify(r.stored.panes.get(e.opening))} opening ${e.opening} ${JSON.stringify(e.tree)} ${e.area.width}x${e.area.height} gap ${e.gap} handle ${e.handle} panes ${JSON.stringify([...e.panes])} steps ${JSON.stringify([...r.stored.splits].map(([id, g]) => [id, g.step, g.ratio]))}`);
        continue;
      }
      row.opens++;
      row.along.push(got);
      if (!under(got, e.panes.get(e.opening)!.box[along])) row.least++;
      // The pane gets no less than the yardstick finds.
      expect(got, "the exception: the pane gets what the others can spare (the yardstick's share)").toBeGreaterThanOrEqual(bisected(e, r.stored.panes, r.stored.panes) - 1e-3);
    }
    for (const [set, row] of rows) {
      const s = [...row.along].sort((a, b) => a - b);
      console.log(`MEASURE ${set}: opens along min ${s[0]?.toFixed(1)} median ${s[s.length >> 1]?.toFixed(1)} max ${s[s.length - 1]?.toFixed(1)}; full least ${row.least}/${row.opens}`);
    }
    const counts = Object.fromEntries([...rows].map(([set, row]) => [set, [row.population, row.spare, row.opens, row.noSpare, row.noSpareOpens]]));
    // population, with room, opened, without room, opened without room
    expect(counts, "the exception's counts (population, with room, opened, without room, opened without room)").toEqual({
      chrome: [396, 246, 246, 150, 0],
      body: [231, 0, 0, 231, 0],
      "96 shape": [184, 115, 115, 69, 0],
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
