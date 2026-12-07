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
 * - "Continuous", and "Without `min`, nothing moves outside a short room" (against the 26.12.15 layout, copied).
 */
import { describe, expect, it } from "vitest";
import type { Rect, Size } from "../index";
import { decideSplit, layOutChange, layoutSplitTree, panesOf, splitTreeOps, type FixedLength, type MinLength, type Split, type SplitSide, type StackedSplit } from "../src/tiling";
import { laySplitTree } from "../src/tiling/layout";
import { laySplitTree as laySplitTree261215 } from "./legacy/tiling-layout-26.12.15";
import { randomTree, seeded } from "./tiling-fixture";

type K = number;
type Axis = "x" | "y";
type Node = Split<K>;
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

/** The host's options under chrome floors (every pane's floor its 28 px title bar, no net). */
function chrome(panes: ReadonlyMap<K, Pane>, withMin = true) {
  return {
    gap: 4,
    handle: 2,
    floor: (): MinLength => CHROME,
    fixed: (child: Node, axis: Axis): FixedLength | undefined => {
      const p = "pane" in child ? panes.get(child.pane)?.pin : undefined;
      return p && p.axis === axis ? { length: p.length, keep: p.keep } : undefined;
    },
    ...(withMin ? { min: (pane: K): Size => panes.get(pane)!.box } : {}),
  };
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
        ...chrome(panes, false),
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
