/**
 * ./tiling, one order of claims on a split's room: each side's need, then each side's least size where a pin decides
 * the split (`SplitOptions.min`), then the pin, then the ratio; and a short room (the needs don't fit) decided by the
 * ratio between the needs, for every caller, a split a pin decides included.
 *
 * - "A pin after its sibling's least size": a fixed length that is not kept is honoured only after its sibling has its
 *   least size; where everything fits it is exact; a split a ratio decides never reads a least size.
 * - "An expand keeps the pin": an expand laid out by `layOutChange` with the pin stored as it is draws the pin cut to
 *   what is left, and the pin again once the window grows; nothing writes it.
 * - "A short room reads the ratio": the ratio clamped between what each need leaves the other; the divider stores the
 *   ratio it draws; a split a pin decides takes the same rule there.
 * - "A change writes what its solve decided and the next layout will read": the solve classes each split as the next
 *   layout will and aims only the ratios that layout reads; the next layout of the returned tree is the solve's.
 * - "Continuous", and "Without `min`, nothing moves outside a short room" (against the 26.12.15 layout, copied).
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import { decideSplit, layOutChange, layoutSplitTree, panesOf, splitTreeOps, type FixedLength, type MinLength, type Split, type SplitSide, type SplitStep, type StackedSplit } from "../src/tiling";
import { under } from "../src/geometry";
import { laySplitTree } from "../src/tiling/layout";
import { laySplitTree as laySplitTree261215 } from "./legacy/tiling-layout-26.12.15";
import { randomTree, seeded } from "./tiling-fixture";

type K = number;
type Axis = "x" | "y";
type Node = Split<K>;
type Branch = Exclude<Node, { readonly pane: K }>;
const dim = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");
const lengthOf = (r: Rect, axis: Axis): number => (axis === "x" ? r.width : r.height);

/** A host's pane: its least size, its pin along its parent's axis (kept for a collapsed pane), if any. */
interface Pane {
  readonly box: Size;
  readonly pin?: { readonly axis: Axis; readonly length: number; readonly keep: boolean };
}

/** The axis of the split right above `pane`. */
function parentAxis(split: Node, pane: K): Axis | null {
  if ("pane" in split) return null;
  if (("pane" in split.a && split.a.pane === pane) || ("pane" in split.b && split.b.pane === pane)) return split.axis ?? null;
  return parentAxis(split.a, pane) ?? parentAxis(split.b, pane);
}

/** A seeded scene: a tree with an axis and an id on every split, boxes from 40 to 180 px, pins and collapsed panes. */
function scene(rnd: () => number): { tree: Node; panes: Map<K, Pane> } {
  const n = 2 + Math.floor(rnd() * 6);
  const tree = randomTree(rnd, n, { axis: 1, id: 1, gap: 0.3, noRatio: 0.2 });
  const panes = new Map<K, Pane>();
  for (const pane of panesOf(tree)) {
    const u = (a: number, b: number): number => Math.round(a + rnd() * (b - a));
    const box = { width: u(40, 180), height: u(40, 180) };
    const axis = parentAxis(tree, pane);
    const r = rnd();
    if (axis && r < 0.12) panes.set(pane, { box: { ...box, [dim(axis)]: 28 }, pin: { axis, length: 28, keep: true } });
    else if (axis && r < 0.5) panes.set(pane, { box, pin: { axis, length: Math.round(box[dim(axis)] + rnd() * 160), keep: false } });
    else panes.set(pane, { box });
  }
  return { tree, panes };
}

const CHROME: MinLength = { min: 28, net: false };

/** The host's options under chrome floors (every pane's floor its 28 px title bar, no net), without `min`. */
function chromeNoMin(panes: ReadonlyMap<K, Pane>) {
  return {
    gap: 4,
    handle: 2,
    floor: (): MinLength => CHROME,
    fixed: (child: Node, axis: Axis): FixedLength | undefined => {
      const p = "pane" in child ? panes.get(child.pane)?.pin : undefined;
      return p && p.axis === axis ? { length: p.length, keep: p.keep } : undefined;
    },
  };
}

/** The host's options under chrome floors, with each pane's least size its box (`min`). */
function chrome(panes: ReadonlyMap<K, Pane>) {
  return { ...chromeNoMin(panes), min: (pane: K): Size => panes.get(pane)!.box };
}

/** A node's least size along `axis`, written apart from the library: its pane's box (a pin cuts it, a kept length is it), its sides'. */
function leastOf(node: Node, axis: Axis, panes: ReadonlyMap<K, Pane>, gutter: (split: Node) => number): number {
  if ("pane" in node) {
    const p = panes.get(node.pane)!;
    if (p.pin && p.pin.axis === axis) return p.pin.keep ? p.pin.length : Math.min(p.box[dim(axis)], p.pin.length);
    return p.box[dim(axis)];
  }
  const a = leastOf(node.a, axis, panes, gutter);
  const b = leastOf(node.b, axis, panes, gutter);
  return node.axis === axis ? a + gutter(node) + b : Math.max(a, b);
}

describe("A pin after its sibling's least size", () => {
  it("E1: a 200 px pin beside two panes of least 96 on 300 px is drawn 108 | 96 | 96; on 900 px, 200", () => {
    const tree: Split<string> = { axis: "y", ratio: 0.5, a: { pane: "A" }, b: { axis: "y", ratio: 0.5, a: { pane: "B" }, b: { pane: "C" } } };
    const options = {
      floor: (): MinLength => CHROME,
      fixed: (child: Split<string>, axis: Axis): FixedLength | undefined => ("pane" in child && child.pane === "A" && axis === "y" ? { length: 200 } : undefined),
      min: (): Size => ({ width: 96, height: 96 }),
    };
    const at = (height: number): number[] => {
      const p = layoutSplitTree(tree, { x: 0, y: 0, width: 400, height }, options).panes;
      return ["A", "B", "C"].map((k) => p.get(k)!.height);
    };
    expect(at(300), "a pin after its sibling's least size").toEqual([108, 96, 96]);
    expect(at(900)[0], "a pin where everything fits is exact").toBe(200);
    // Every tier, step by step down the height (gutters 0): pin, least sizes, needs, the short room.
    for (let h = 20; h <= 600; h += 3) {
      const expected = h >= 96 + 192 ? Math.min(200, h - 192) : h >= 28 + 56 ? 28 + ((h - 84) * 68) / (68 + 136) : Math.max(h - 56, Math.min(28, h * 0.5));
      expect(at(h)[0], `a pin after its sibling's least size: the tiers at ${h} px`).toBeCloseTo(expected, 9);
    }
  });

  it("over seeded scenes: where both least sizes fit, no sibling of a pin is under its least size; where everything fits, the pin is exact", () => {
    const rnd = seeded(1378);
    let fits = 0;
    let exact = 0;
    let shared = 0;
    for (let i = 0; i < 1500; i++) {
      const { tree, panes } = scene(rnd);
      const options = chrome(panes);
      const area = { x: 0, y: 0, width: 120 + rnd() * 1100, height: 120 + rnd() * 800 };
      const laid = layoutSplitTree(tree, area, options);
      const rectOf = (n: Node): Rect => ("pane" in n ? laid.panes.get(n.pane)! : laid.splits.get(n.id!)!.rect);
      const gutter = (n: Node): number => ("pane" in n ? 0 : (n.gap ?? options.gap) + options.handle);
      const walk = (n: Node): void => {
        if ("pane" in n) return;
        const s = laid.splits.get(n.id!);
        if (s) {
          const axis = s.axis;
          const fa = options.fixed(n.a, axis);
          const fb = options.fixed(n.b, axis);
          if (s.step === "fixed" && !fa?.keep && !fb?.keep) {
            const first = fa !== undefined;
            const [lead, sib] = first ? [n.a, n.b] : [n.b, n.a];
            const pin = (first ? fa : fb)!.length;
            const [needL, needS] = first ? s.needs! : [s.needs![1], s.needs![0]];
            const room = lengthOf(s.rect, axis) - gutter(n);
            const leastL = Math.max(needL, Math.min(leastOf(lead, axis, panes, gutter), pin));
            const leastS = Math.max(needS, leastOf(sib, axis, panes, gutter));
            const tol = 1e-6;
            if (leastL + leastS <= room - tol) {
              fits++;
              expect(lengthOf(rectOf(sib), axis), "a pin after its sibling's least size: the sibling keeps its least").toBeGreaterThanOrEqual(leastS - tol);
            } else shared++;
            if (Math.max(pin, needL) + leastS <= room - tol) {
              exact++;
              expect(lengthOf(rectOf(lead), axis), "a pin where everything fits is exact").toBeCloseTo(Math.max(pin, needL), 6);
            }
          }
        }
        walk(n.a);
        walk(n.b);
      };
      walk(tree);
    }
    expect(fits, "splits a pin decides with both least sizes in room").toBeGreaterThan(300);
    expect(exact, "splits a pin decides with everything in room").toBeGreaterThan(200);
    expect(shared, "splits a pin decides with the least sizes over the room").toBeGreaterThan(50);
  });

  it("a split a ratio decides never reads the least size: a divider still takes a pane past its box", () => {
    const tree: Split<string> = { axis: "x", ratio: 0.1, a: { pane: "A" }, b: { pane: "B" } };
    const laid = layoutSplitTree(tree, { x: 0, y: 0, width: 300, height: 200 }, { floor: (): MinLength => CHROME, min: () => ({ width: 96, height: 96 }) });
    expect(laid.panes.get("A")!.width, "a split a ratio decides reads no least size").toBe(30);
  });

  it("a kept length is never cut by its sibling's least size", () => {
    const d = decideSplit(300, 0, 0.5, { need: 28, fixed: { length: 250, keep: true }, least: 250 }, { need: 28, least: 96 });
    expect(d, "a kept length stays exact").toMatchObject({ a: 250, b: 50, step: "kept" });
  });
});

describe("An expand keeps the pin", () => {
  /**
   * A host with one pane pinned 200 px tall above two panes of least 96, and the pane collapsed to its 28 px title
   * bar (a kept length). The host stores the pin as the person set it; an expand is a change laid out by
   * `layOutChange`, and the host commits the tree it gives.
   */
  function host() {
    const pins = new Map<string, number>([["A", 200]]);
    const collapsed = new Set<string>(["A"]);
    let tree: StackedSplit<string> = { split: { axis: "y", ratio: 0.5, a: { pane: "A" }, b: { axis: "y", ratio: 0.5, a: { pane: "B" }, b: { pane: "C" } } } };
    const options = () => ({
      floor: (): MinLength => CHROME,
      fixed: (child: Split<string>, axis: Axis): FixedLength | undefined => {
        if (!("pane" in child) || axis !== "y") return undefined;
        if (collapsed.has(child.pane)) return { length: 28, keep: true };
        const pin = pins.get(child.pane);
        return pin === undefined ? undefined : { length: pin };
      },
      min: (pane: string): Size => (collapsed.has(pane) ? { width: 28, height: 28 } : { width: 96, height: 96 }),
    });
    const area = (height: number): Rect => ({ x: 0, y: 0, width: 400, height });
    const draw = (height: number) => layoutSplitTree(tree.split, area(height), options()).panes;
    const expand = (pane: string, height: number) => {
      const before = draw(height);
      before.delete(pane);
      collapsed.delete(pane);
      const laid = layOutChange(tree, before, { ...options(), ops: splitTreeOps<string>(), area: area(height) }, { first: [pane] });
      // The host commits the tree the change gives; the pin stays the person's.
      tree = laid.tree;
      return laid;
    };
    return { pins, collapsed, draw, expand };
  }

  it("E2: an expand on 300 px draws the pane at what is left and keeps its 200 px pin; on 900 px it is drawn 200", () => {
    const h = host();
    expect(h.draw(300).get("A")!.height, "collapsed: the title bar").toBe(28);
    const laid = h.expand("A", 300);
    expect(laid.short, "no pane is short: 108 is above the least 96").toBeNull();
    expect(laid.panes.get("A")!.height, "drawn at what is left").toBeCloseTo(108, 9);
    expect(h.pins.get("A"), "an expand keeps the pin").toBe(200);
    expect(h.draw(900).get("A")!.height, "an expand keeps the pin: drawn again when the window grows").toBe(200);
    h.collapsed.add("A");
    h.expand("A", 900);
    expect(h.draw(900).get("A")!.height, "an expand keeps the pin: collapse then expand is home").toBe(200);
  });

  it("over heights from 150 to 900 px: the pin is never written, and at 900 px it is drawn exactly", () => {
    for (let height = 150; height <= 900; height += 9) {
      const h = host();
      h.expand("A", height);
      expect(h.pins.get("A"), `an expand keeps the pin at ${height} px`).toBe(200);
      expect(h.draw(900).get("A")!.height, `an expand keeps the pin: at 900 px after an expand at ${height} px`).toBe(200);
    }
  });

  /**
   * Hosts whose dividers were set by hand anywhere (0.05 to 0.95), so some panes start under their least size; one
   * pinned pane is collapsed to its title bar (a kept length), then expanded by `layOutChange` with its pin as stored.
   * "Home" is the layout before the collapse. A pane the expand leaves under what it is owed (its least size, or its
   * size while the pane was collapsed where that is smaller) was under its least size at home, or the opening pane
   * was: the opening pane is owed its whole least size, so where it had less at home it takes the room from a
   * neighbour. How much an already short pane gives is not bounded: at home a divider took it under its least size,
   * and the change's solve shares the room again by what each pane is owed.
   */
  it("over seeded hosts: an expand leaves short only a pane that was under its least size before the collapse, or a neighbour of an opening pane that was", () => {
    const rnd = seeded(13783);
    const ops = splitTreeOps<K>();
    let expands = 0;
    let shortAfter = 0;
    for (let i = 0; i < 4000; i++) {
      const { tree: drawn, panes } = scene(rnd);
      const byHand = (s: Node): Node => ("pane" in s ? s : { ...s, ratio: 0.05 + 0.9 * rnd(), a: byHand(s.a), b: byHand(s.b) });
      const tree = byHand(drawn);
      const area = { x: 0, y: 0, width: 160 + rnd() * 600, height: 120 + rnd() * 450 };
      const pinned = panesOf(tree).filter((k) => panes.get(k)!.pin?.keep === false);
      if (pinned.length === 0) continue;
      const opening = pinned[Math.floor(rnd() * pinned.length)]!;
      const pin = panes.get(opening)!.pin!;
      const home = layoutSplitTree(tree, area, chrome(panes)).panes;
      const shut = new Map(panes);
      shut.set(opening, { box: { ...panes.get(opening)!.box, [dim(pin.axis)]: 28 }, pin: { axis: pin.axis, length: 28, keep: true } });
      const collapsed = layoutSplitTree(tree, area, chrome(shut)).panes;
      const before = new Map(collapsed);
      before.delete(opening);
      const result = layOutChange({ split: tree }, before, { ...chrome(panes), ops, area }, { first: [opening] });
      expands++;
      for (const [k, r] of result.panes) {
        if (k === opening) continue;
        const box = panes.get(k)!.box;
        const then = collapsed.get(k)!;
        if (!under(r.width, Math.min(box.width, then.width)) && !under(r.height, Math.min(box.height, then.height))) continue;
        shortAfter++;
        const where = `pane ${k} of ${JSON.stringify(tree)} in ${area.width}x${area.height}, opening ${opening}; panes ${JSON.stringify([...panes])}; home ${JSON.stringify([...home])}; collapsed ${JSON.stringify([...collapsed])}; after ${JSON.stringify([...result.panes])}`;
        const underAtHome = (pane: K): boolean => {
          const h = home.get(pane)!;
          const b = panes.get(pane)!.box;
          return under(h.width, b.width) || under(h.height, b.height);
        };
        expect(underAtHome(k) || underAtHome(opening), `an expand leaves short only a pane under its least size before the collapse, or a neighbour of an opening pane that was: ${where}`).toBe(true);
      }
    }
    expect(expands, "expands").toBeGreaterThan(1000);
    expect(shortAfter, "other panes an expand leaves short").toBeGreaterThan(1000);
    // Panes fine at home and short beside an opening pane that was not: 13 under the closure, 0 since the solve models
    // the next layout (1,124 left short over 3,346 expands, all under their least size at home); the law allows both.
  });
});

describe("A short room reads the ratio", () => {
  it("E3: needs 180 and 96 in 206 px (gutter 6) at ratio 0.5 are drawn 104 | 96", () => {
    expect(decideSplit(206, 6, 0.5, { need: 180 }, { need: 96 }), "a short room reads the ratio").toMatchObject({ a: 104, b: 96, step: "squeezed", divider: true });
  });

  it("over seeded short rooms: each side between what the other's need leaves and its own need, at the ratio's clamp", () => {
    const rnd = seeded(206);
    let checked = 0;
    for (let i = 0; i < 20000; i++) {
      const g = rnd() < 0.3 ? 0 : rnd() * 12;
      const E = g + rnd() * 400;
      const net = rnd() < 0.5;
      const needA = rnd() * 300;
      const needB = rnd() * 300;
      const ratio = rnd() < 0.1 ? undefined : rnd();
      const d = decideSplit(E, g, ratio, { need: needA, net }, { need: needB, net });
      const raise = net ? Math.max(0, 0.05 * E - g / 2) : 0;
      const nA = Math.max(needA, raise);
      const nB = Math.max(needB, raise);
      const room = E - g;
      if (!(E > 0) || nA + nB <= room + 1e-9 * E) continue;
      checked++;
      const want = Math.min(room, Math.max(0, Math.max(room - nB, Math.min(nA, E * (ratio ?? 0.5) - g / 2))));
      expect(d.step, "a short room reads the ratio: the step").toBe("squeezed");
      expect(d.a, "a short room reads the ratio: the clamp").toBeCloseTo(want, 9);
      expect(d.a + d.b, "a short room reads the ratio: the room is shared").toBeCloseTo(room, 9);
      expect(d.a, "a short room reads the ratio: no side over its need").toBeLessThanOrEqual(nA + 1e-9);
      expect(d.b, "a short room reads the ratio: no side over its need").toBeLessThanOrEqual(nB + 1e-9);
    }
    expect(checked).toBeGreaterThan(5000);
  });

  /**
   * A repair: every split whose layout reads its ratio stores the ratio in effect. Repairing a repaired tree changes
   * nothing, to the bit: where a short room's clamp is not active, the ratio in effect is the ratio stored, with no
   * round trip through px (6 panes at 320x240 once took 0.5 to 0.5000000000000001).
   */
  it("over seeded trees: repairing a repaired tree changes nothing, to the bit", () => {
    const rnd = seeded(13787);
    let stored = 0;
    let rooms = 0;
    for (let i = 0; i < 2000; i++) {
      const { tree, panes } = scene(rnd);
      const area = { x: 0, y: 0, width: 120 + rnd() * 700, height: 100 + rnd() * 500 };
      const options = rnd() < 0.5 ? chrome(panes) : body(panes);
      const repair = (split: Node): Node => {
        const steps = stepsOf(split, area, options);
        const go = (n: Node): Node => {
          if ("pane" in n) return n;
          const laid = steps.get(n);
          return { ...n, ...(laid && readsRatio(laid.step) ? { ratio: laid.ratio } : {}), a: go(n.a), b: go(n.b) };
        };
        return go(split);
      };
      const once = repair(tree);
      const twice = repair(once);
      const steps = stepsOf(once, area, options);
      for (const [a, b] of pairsOf(once, twice)) {
        if (a.ratio === undefined) continue;
        stored++;
        if (steps.get(a)?.step === "squeezed") rooms++;
        expect(Object.is(b.ratio, a.ratio), `repairing a repaired tree changes nothing, to the bit: ${a.ratio} then ${b.ratio} (${JSON.stringify(tree)} in ${area.width}x${area.height})`).toBe(true);
      }
    }
    expect(stored, "ratios stored by a repair").toBeGreaterThan(2000);
    expect(rooms, "of those, in a short room").toBeGreaterThan(200);
    // At the source: in a short room whose clamp is not active, the ratio in effect is the ratio given, to the bit.
    let inactive = 0;
    for (let i = 0; i < 5000; i++) {
      const g = rnd() * 10;
      const E = g + 20 + rnd() * 600;
      const room = E - g;
      const needA = rnd() * room;
      const needB = room - needA + 1 + rnd() * 100;
      const ratio = rnd();
      const a = E * ratio - g / 2;
      // Inactive: inside both needs' bounds, and inside the room (a side drawn at 0 reports the ratio it draws).
      if (!(a > Math.max(0, room - needB) + 1e-6 && a < needA - 1e-6)) continue;
      inactive++;
      const d = decideSplit(E, g, ratio, { need: needA, net: false }, { need: needB, net: false });
      expect(Object.is(d.ratio, ratio), `repairing a repaired tree changes nothing, to the bit: a short room reports ${d.ratio} for ${ratio}`).toBe(true);
    }
    expect(inactive, "short rooms whose clamp is not active").toBeGreaterThan(500);
  });

  it("the divider writes the ratio it draws: dragged past the clamp, stored, and dragged back, the panes move at once", () => {
    const E = 206;
    const g = 6;
    const a = { need: 180, net: false };
    const b = { need: 96, net: false };
    // The pointer takes the divider far past what the needs allow: the host stores the ratio in effect.
    const past = decideSplit(E, g, 0.05, a, b);
    expect(past.a, "the divider writes the ratio it draws: clamped").toBeCloseTo(E - g - 96, 9);
    const stored = past.ratio;
    expect(decideSplit(E, g, stored, a, b).a, "the divider writes the ratio it draws: a fixed point").toBeCloseTo(past.a, 9);
    // One px back the other way: the first side grows by that px at once, no dead travel.
    const back = decideSplit(E, g, stored + 1 / E, a, b);
    expect(back.a - past.a, "the divider writes the ratio it draws: no dead travel back").toBeCloseTo(1, 9);
    // The layout reports the same ratio for a split in a short room.
    const floor = (c: Node): MinLength => ({ min: "pane" in c && c.pane === 0 ? a.need : b.need, net: false });
    const laid = layoutSplitTree({ id: "s", axis: "x", ratio: 0.05, a: { pane: 0 }, b: { pane: 1 } }, { x: 0, y: 0, width: E, height: 50 }, { gap: g, floor });
    expect(laid.splits.get("s")!.ratio, "the divider writes the ratio it draws: the layout's ratio").toBeCloseTo(stored, 12);
  });

  it("a split a pin decides, in a short room: only the needs and the ratio are read, the pin claims nothing", () => {
    const rnd = seeded(1379);
    let checked = 0;
    for (let i = 0; i < 5000; i++) {
      const g = rnd() * 10;
      const E = g + rnd() * 300;
      const needA = rnd() * 250;
      const needB = rnd() * 250;
      const ratio = rnd();
      if (!(E > 0) || needA + needB <= E - g + 1e-9 * E) continue;
      const pin = { length: 1 + rnd() * 400 };
      const second = rnd() < 0.5;
      const pinned = decideSplit(E, g, ratio, { need: needA, ...(second ? {} : { fixed: pin, least: needA + 50 }) }, { need: needB, ...(second ? { fixed: pin, least: needB + 50 } : {}) });
      const ratioLed = decideSplit(E, g, ratio, { need: needA, net: false }, { need: needB, net: false });
      expect(pinned.a, "a pinned split in a short room reads the ratio").toBeCloseTo(ratioLed.a, 9);
      expect(pinned.b, "a pinned split in a short room reads the ratio").toBeCloseTo(ratioLed.b, 9);
      expect(pinned.divider, "a pinned split has no divider").toBe(false);
      checked++;
    }
    expect(checked).toBeGreaterThan(1000);
  });
});

/** The host's options under body floors (every pane's floor its least size along the axis, with the net). */
function body(panes: ReadonlyMap<K, Pane>) {
  return { ...chrome(panes), floor: (c: Node, axis: Axis): MinLength => ("pane" in c ? { min: panes.get(c.pane)!.box[dim(axis)], net: true } : { min: 0, net: false }) };
}

/** Whether a pin decides `node`: a usable fixed length on either side, along its axis. */
const pinnedBy = (options: ReturnType<typeof body>) => (node: Node): boolean =>
  !("pane" in node) && !!node.axis && [node.a, node.b].some((c) => (options.fixed(c, node.axis!)?.length ?? 0) > 0);

/** The splits of two trees of one shape, side by side. */
function pairsOf(a: Node, b: Node, out: [Branch, Branch][] = []): [Branch, Branch][] {
  if ("pane" in a || "pane" in b) return out;
  out.push([a, b]);
  pairsOf(a.a, b.a, out);
  pairsOf(a.b, b.b, out);
  return out;
}

/**
 * A change's solve, written apart from `layOutChange`: each split classed by the host's floors and full least sizes;
 * where the class reads a ratio (a split a ratio decides, or a short room), the ratio aimed at what each pane is owed
 * (each pane's owed length as its floor, the net as the host's floor says, a split node's own floor 0) and drawn as
 * the host's class draws it. Its layout, the ratio it draws in each split, the splits it leaves in a short room, and
 * the splits whose ratio it reads.
 */
function solveOf(split: Node, area: Rect, options: ReturnType<typeof body>, owed: (pane: K) => Size) {
  const floor = (child: Node, axis: Axis): MinLength => {
    const host = options.floor(child, axis);
    if ("pane" in child) return { min: owed(child.pane)[dim(axis)], ...(host.net === undefined ? {} : { net: host.net }) };
    if (child.master) return host;
    return { min: 0, ...(host.net === undefined ? {} : { net: host.net }) };
  };
  const ratios = new Map<Node, number>();
  const rooms = new Set<Node>();
  const read = new Set<Node>();
  const laid = laySplitTree(split, area, { ...options, aim: { floor, read } }, ratios, rooms);
  return { laid, ratios, rooms, read };
}

/** Each split of `split` laid out with `options`: the step that decided it and its ratio in effect. */
function stepsOf(split: Node, area: Rect, options: ReturnType<typeof body>): Map<Node, { readonly step: SplitStep; readonly ratio: number }> {
  let next = 0;
  const name = (n: Node): Node => ("pane" in n ? n : { ...n, id: `n${next++}`, a: name(n.a), b: name(n.b) });
  const named = name(split);
  const laid = layoutSplitTree(named, area, options);
  const out = new Map<Node, { step: SplitStep; ratio: number }>();
  for (const [node, twin] of pairsOf(split, named)) {
    const g = laid.splits.get(twin.id!);
    if (g) out.set(node, { step: g.step, ratio: g.ratio });
  }
  return out;
}

/** Whether a split's layout reads its stored ratio: a ratio decides it, or it is in a short room. */
const readsRatio = (step: SplitStep | undefined): boolean => step === "ratio" || step === "squeezed";

/** The ratio a layout reads from a stored one. */
const readOf = (ratio: number | undefined): number => (ratio === undefined || !Number.isFinite(ratio) ? 0.5 : Math.min(1, Math.max(0, ratio)));

const near = (a: number | undefined, b: number | undefined): boolean => a !== undefined && b !== undefined && Math.abs(a - b) <= 1e-9;

/** How far two layouts' panes lie apart, px (Infinity where a pane is missing from one). */
function apart(p: ReadonlyMap<K, Rect>, q: ReadonlyMap<K, Rect>): number {
  let off = p.size === q.size ? 0 : Infinity;
  for (const [k, r] of p) {
    const s = q.get(k);
    off = s ? Math.max(off, Math.abs(r.x - s.x), Math.abs(r.y - s.y), Math.abs(r.width - s.width), Math.abs(r.height - s.height)) : Infinity;
  }
  return off;
}

interface SeededChange {
  readonly options: ReturnType<typeof body>;
  readonly area: Rect;
  readonly split: Node;
  /** What the change gives, or null where it threw (`thrown`). */
  readonly result: { readonly tree: StackedSplit<K>; readonly panes: Map<K, Rect>; readonly short: unknown } | null;
  readonly thrown: unknown;
  readonly solve: ReturnType<typeof solveOf>;
  readonly owed: (pane: K) => Size;
}

/**
 * Seeded drops under body floors: trees of 4 to 8 panes, ratios 0.3 to 0.7, boxes of title, card and panel shapes, a
 * third of the panes pinned (not kept) along their parent's axis, in 900x650 and 560x420; every swap and every side of
 * every pane, each laid out by `layOutChange` against the tree's own layout. The changed tree, what the change gives
 * (or what it threw), and its solve.
 */
function seededChanges(seed: number, trees: number, visit: (c: SeededChange) => void): void {
  const rnd = seeded(seed);
  const ops = splitTreeOps<K>();
  const shape = (): Size => {
    const r = rnd();
    const u = (a: number, b: number): number => Math.round(a + rnd() * (b - a));
    if (r < 0.25) return { width: u(120, 180), height: u(40, 62) };
    if (r < 0.75) return { width: u(80, 120), height: u(80, 120) };
    return { width: u(140, 180), height: u(140, 180) };
  };
  const middling = (s: Node): Node => ("pane" in s ? s : { ...s, ratio: 0.3 + 0.4 * rnd(), a: middling(s.a), b: middling(s.b) });
  for (let t = 0; t < trees; t++) {
    const tree = middling(randomTree(rnd, 4 + Math.floor(rnd() * 5), { axis: 1, noRatio: 0.3 }));
    const panes = new Map<K, Pane>();
    for (const pane of panesOf(tree)) {
      const box = shape();
      const axis = parentAxis(tree, pane);
      panes.set(pane, axis && rnd() < 0.3 ? { box, pin: { axis, length: Math.round(box[dim(axis)] + rnd() * 80), keep: false } } : { box });
    }
    const area = t % 2 === 0 ? { x: 0, y: 0, width: 900, height: 650 } : { x: 0, y: 0, width: 560, height: 420 };
    const options = body(panes);
    const before = layoutSplitTree(tree, area, options).panes;
    const owed = (k: K): Size => {
      const b = panes.get(k)!.box;
      const r = before.get(k);
      return r ? { width: Math.min(b.width, r.width), height: Math.min(b.height, r.height) } : b;
    };
    for (const pane of panesOf(tree))
      for (const at of panesOf(tree)) {
        if (pane === at) continue;
        const subject = { kind: "pane", pane } as const;
        for (const side of [null, "left", "right", "top", "bottom"] as const) {
          const changed = ops.normalize!(side ? ops.beside(ops.release({ split: tree }, subject), subject, at, side, { kind: "half" }) : ops.swap({ split: tree }, subject, at));
          const split = ops.split(changed)!;
          let result: SeededChange["result"] = null;
          let thrown: unknown;
          try {
            result = layOutChange(changed, before, { ...options, ops, area });
          } catch (e) {
            thrown = e;
          }
          visit({ options, area, split, result, thrown, solve: solveOf(split, area, options, owed), owed });
        }
      }
  }
}

/** The floors on the cases the seeded properties below find: about half of what they found when written. */
const FLOORS = { solved: 2900, pinnedRooms: 1800, rooms: 12000, pinned: 3000, written: 11000, stored: 4800, writtenPinned: 1600, collapsed: 900, otherWritten: 900, homes: 750 };

describe("A change writes what its solve decided and the next layout will read", () => {
  it("over seeded changes: the next layout of the returned tree is the solve's layout", () => {
    const ops = splitTreeOps<K>();
    let solved = 0;
    let pinnedRooms = 0;
    seededChanges(13781, 120, ({ options, area, split, result, thrown, solve }) => {
      expect(thrown, `the next layout of the returned tree is the solve's layout: ${String(thrown)} (${JSON.stringify(split)})`).toBeUndefined();
      const out = ops.split(result!.tree)!;
      if (out === split) return; // nothing written: the plain layout gave every pane what it is owed
      solved++;
      if ([...solve.rooms].some(pinnedBy(options))) pinnedRooms++;
      const again = layoutSplitTree(out, area, options);
      expect(apart(again.panes, solve.laid.panes), `the next layout of the returned tree is the solve's layout (${JSON.stringify(split)} in ${area.width}x${area.height})`).toBeLessThanOrEqual(1e-6);
      expect(apart(result!.panes, solve.laid.panes), "the next layout of the returned tree is the solve's layout: the change gives it").toBeLessThanOrEqual(1e-6);
    });
    expect(solved, "changes that write a ratio").toBeGreaterThan(FLOORS.solved);
    expect(pinnedRooms, "of those, changes whose solve leaves a split a pin decides in a short room").toBeGreaterThan(FLOORS.pinnedRooms);
  });

  it("over seeded changes: every split the returned tree's layout reads a ratio from in a short room carries the solve's ratio; written-but-unread is 0", () => {
    const ops = splitTreeOps<K>();
    let rooms = 0;
    let pinned = 0;
    let written = 0;
    let unread = 0;
    seededChanges(13782, 120, ({ options, area, split, result, thrown, solve }) => {
      expect(thrown, `every split the returned tree's layout reads a ratio from in a short room carries the solve's ratio: ${String(thrown)}`).toBeUndefined();
      const out = ops.split(result!.tree)!;
      if (out === split) return; // nothing written: the plain layout gave every pane what it is owed, and no solve ran
      const steps = stepsOf(out, area, options);
      for (const [was, now] of pairsOf(split, out)) {
        const laid = steps.get(now);
        if (laid?.step === "squeezed") {
          rooms++;
          if (pinnedBy(options)(was)) pinned++;
          expect(readOf(now.ratio), `every split the returned tree's layout reads a ratio from in a short room carries the solve's ratio (${JSON.stringify(split)})`).toBeCloseTo(solve.ratios.get(was)!, 9);
        }
        if (now.ratio === was.ratio) continue;
        written++;
        if (!readsRatio(laid?.step)) unread++;
      }
    });
    expect(unread, "written-but-unread: a ratio written on a split the next layout reads no ratio from").toBe(0);
    expect(rooms, "splits the returned trees' layouts read a ratio from in a short room").toBeGreaterThan(FLOORS.rooms);
    expect(pinned, "of those, splits a pin decides").toBeGreaterThan(FLOORS.pinned);
    expect(written, "ratios written").toBeGreaterThan(FLOORS.written);
  });

  it("a write is weighed against the stored ratio, not the ratio the layout before the change draws", () => {
    const ops = splitTreeOps<K>();
    let found = 0;
    seededChanges(13784, 120, ({ options, area, split, result, thrown, solve }) => {
      expect(thrown, `a write is weighed against the stored ratio: ${String(thrown)}`).toBeUndefined();
      const out = ops.split(result!.tree)!;
      if (out === split) return;
      const plain = new Map<Node, number>();
      laySplitTree(split, area, options, plain);
      for (const [was, now] of pairsOf(split, out)) {
        if (!solve.read.has(was)) continue;
        const ratio = solve.ratios.get(was)!;
        if (!near(plain.get(was), ratio) || near(readOf(was.ratio), ratio)) continue;
        found++;
        expect(readOf(now.ratio), `a write is weighed against the stored ratio: drawn alike before the change, stored otherwise (${JSON.stringify(split)})`).toBeCloseTo(ratio, 9);
      }
    });
    expect(found, "splits whose solve ratio the layout before the change draws, stored otherwise").toBeGreaterThan(FLOORS.stored);
  });

  it("a split the change wrote is read as written: the next layout reads it in a short room and the change is given", () => {
    const ops = splitTreeOps<K>();
    let found = 0;
    seededChanges(13785, 120, ({ options, area, split, result, thrown }) => {
      expect(thrown, `a split the change wrote is read as written: ${String(thrown)}`).toBeUndefined();
      const out = ops.split(result!.tree)!;
      const steps = stepsOf(out, area, options);
      for (const [was, now] of pairsOf(split, out)) if (now.ratio !== was.ratio && pinnedBy(options)(was) && steps.get(now)?.step === "squeezed") found++;
    });
    expect(found, "splits a pin decides that the change wrote and the next layout reads in a short room").toBeGreaterThan(FLOORS.writtenPinned);
  });

  /**
   * Hosts with a pinned pane collapsed to its 28 px title bar (a kept length) in a cramped stage; another change (two
   * other panes swapped) laid out by `layOutChange` and committed; then the pane expanded in a stage where everything
   * fits.
   */
  it("a must-not: no change writes the ratio of a split whose side is collapsed; collapse, another change, then expand is home", () => {
    const rnd = seeded(13786);
    const ops = splitTreeOps<K>();
    let looked = 0;
    let written = 0;
    let homes = 0;
    for (let i = 0; i < 3000; i++) {
      const { tree, panes } = scene(rnd);
      const pinned = panesOf(tree).filter((k) => panes.get(k)!.pin?.keep === false);
      const others = panesOf(tree).filter((k) => !pinned.includes(k));
      if (pinned.length === 0 || others.length < 2) continue;
      const shut = pinned[Math.floor(rnd() * pinned.length)]!;
      const pin = panes.get(shut)!.pin!;
      const roomy = { x: 0, y: 0, width: 4000, height: 4000 };
      const collapsed = new Map(panes);
      collapsed.set(shut, { box: { ...panes.get(shut)!.box, [dim(pin.axis)]: 28 }, pin: { axis: pin.axis, length: 28, keep: true } });
      const cramped = { x: 0, y: 0, width: 160 + rnd() * 400, height: 120 + rnd() * 300 };
      const before = layoutSplitTree(tree, cramped, chrome(collapsed)).panes;
      const swapped = ops.swap({ split: tree }, { kind: "pane", pane: others[0]! }, others[1]!);
      // Home: the changed tree with the pane open, where everything fits; its pin decides it where drawn at the pin.
      const home = layoutSplitTree(ops.split(swapped)!, roomy, chrome(panes)).panes.get(shut)!;
      const atPin = Math.abs(lengthOf(home, pin.axis) - pin.length) <= 1e-6;
      const changed = layOutChange(swapped, before, { ...chrome(collapsed), ops, area: cramped });
      const out = ops.split(changed.tree)!;
      const collapsedSide = (n: Node): boolean => !("pane" in n) && [n.a, n.b].some((c) => "pane" in c && c.pane === shut);
      for (const [was, now] of pairsOf(ops.split(swapped)!, out)) {
        if (now.ratio !== was.ratio) written++;
        if (!collapsedSide(was)) continue;
        looked++;
        expect(now.ratio, `no change writes the ratio of a split whose side is collapsed (${JSON.stringify(tree)})`).toBe(was.ratio);
      }
      const opened = layOutChange(changed.tree, layoutSplitTree(out, roomy, chrome(collapsed)).panes, { ...chrome(panes), ops, area: roomy }, { first: [shut] });
      if (!atPin) continue;
      homes++;
      expect(lengthOf(opened.panes.get(shut)!, pin.axis), `collapse, another change, then expand is home (${JSON.stringify(tree)})`).toBeCloseTo(pin.length, 6);
    }
    expect(homes, "expands whose pane is drawn at its pin at home").toBeGreaterThan(FLOORS.homes);
    expect(looked, "splits whose side is collapsed").toBeGreaterThan(FLOORS.collapsed);
    expect(written, "ratios the other changes wrote").toBeGreaterThan(FLOORS.otherWritten);
  });
});

describe("Continuous", () => {
  it("no change of the extent by d moves a side by more than d (the pin and least tiers, the short room)", () => {
    const rnd = seeded(13780);
    let bad = 0;
    let first = "";
    for (let i = 0; i < 4000; i++) {
      const g = rnd() < 0.3 ? 0 : rnd() * 12;
      const sideOf = (): SplitSide => {
        const need = rnd() * 150;
        const r = rnd();
        const fixed = r < 0.15 ? { length: rnd() * 300, keep: true } : r < 0.6 ? { length: rnd() * 300 } : undefined;
        return { need, net: rnd() < 0.5, ...(fixed ? { fixed } : {}), ...(rnd() < 0.8 ? { least: need + rnd() * 120 } : {}) };
      };
      const a = sideOf();
      const b = sideOf();
      const ratio = rnd();
      for (let E = 0; E < 700; E += 2.5) {
        const d = 0.5 + rnd() * 20;
        const p = decideSplit(E, g, ratio, a, b);
        const q = decideSplit(E + d, g, ratio, a, b);
        if (Math.abs(p.a - q.a) > d + 1e-9 || Math.abs(p.b - q.b) > d + 1e-9) {
          bad++;
          first ||= JSON.stringify({ E, d, g, ratio, a, b, p, q });
        }
      }
    }
    expect(bad, `continuous: ${first}`).toBe(0);
  });
});

describe("Without min, nothing moves outside a short room", () => {
  it("over seeded trees, floors and pins: a layout with no split in a short room is the 26.12.15 layout, bit for bit", () => {
    const rnd = seeded(26121);
    let compared = 0;
    let rooms = 0;
    for (let i = 0; i < 2500; i++) {
      const { tree, panes } = scene(rnd);
      const body = rnd() < 0.5;
      const options = {
        ...chromeNoMin(panes),
        ...(body ? { floor: (c: Node, axis: Axis): MinLength => ("pane" in c ? { min: panes.get(c.pane)!.box[dim(axis)], net: true } : { min: 0, net: false }) } : {}),
      };
      const area = { x: 0, y: 0, width: 60 + rnd() * 1200, height: 60 + rnd() * 900 };
      const short = new Set<Node>();
      const now = laySplitTree(tree, area, options, null, short);
      if (short.size > 0) {
        rooms++;
        continue;
      }
      const then = laySplitTree261215(tree, area, options);
      expect(now.panes, "without min: byte-equal outside a short room").toEqual(then.panes);
      expect(now.splits, "without min: byte-equal outside a short room").toEqual(then.splits);
      compared++;
    }
    expect(compared, "layouts with no short room").toBeGreaterThan(1000);
    expect(rooms, "layouts with a short room").toBeGreaterThan(100);
  });
});
