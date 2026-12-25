/**
 * ./tiling, what a split needs: a floor is a landed length, a fixed length yields to its sibling's floor (and across,
 * to its box), and a nested split's floor is what its panes need. One property holds them together: where a tree's
 * need fits the area, every pane lands at or above its floor.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import { layoutSplitTree, splitNeed, type Split, type SplitOptions } from "../src/tiling";
import { layoutPanes as layoutSplit, randomTree, seeded, unsound } from "./tiling-fixture";

const leaf = <K>(pane: K): Split<K> => ({ pane });
const pair = (extra: object = {}): Split<string> => ({ a: leaf("a"), b: leaf("b"), axis: "x", ...extra });
const byPane = <T>(values: Record<string, T>) => (child: Split<string>): T | undefined => ("pane" in child ? values[child.pane] : undefined);

describe("a floor is a landed length", () => {
  it("a side reported at F lands at F: 0.02 of 1000, a floor of 40, a gutter of 10", () => {
    const l = layoutSplit(pair({ ratio: 0.02 }), { x: 0, y: 0, width: 1000, height: 600 }, { gap: 10, floor: () => ({ min: 40, net: false }) });
    expect(l.get("a")!.width, "first side at its floor").toBeCloseTo(40, 9);
    const high = layoutSplit(pair({ ratio: 0.99 }), { x: 0, y: 0, width: 1000, height: 600 }, { gap: 10, floor: () => ({ min: 40, net: false }) });
    expect(high.get("b")!.width, "second side at its floor").toBeCloseTo(40, 9);
  });

  it("two floors fit when they and the gutter fit the extent, exactly", () => {
    // 200 + 10 + 290 = 500: both land at their floors, whatever the ratio.
    for (const ratio of [0, 0.3, 0.7, 1]) {
      const l = layoutSplit(pair({ ratio }), { x: 0, y: 0, width: 500, height: 100 }, { gap: 10, floor: byPane({ a: { min: 200, net: false }, b: { min: 290, net: false } }) as never });
      expect([l.get("a")!.width, l.get("b")!.width], "both at their floors").toEqual([expect.closeTo(200, 6), expect.closeTo(290, 6)]);
    }
  });
});

describe("a fixed length yields", () => {
  const area: Rect = { x: 0, y: 0, width: 400, height: 300 };

  it("along: a fixed side that would leave its sibling under its floor gives up what the sibling needs, no more", () => {
    const l = layoutSplit(pair({ ratio: 0.5 }), area, { gap: 20, fixed: byPane({ a: { length: 300 } }), floor: () => ({ min: 150, net: false }) });
    expect(l.get("a")!.width, "the pin gives up 70").toBeCloseTo(230, 9);
    expect(l.get("b")!.width, "the sibling at its floor").toBeCloseTo(150, 9);
  });

  it("along: a fixed side that leaves its sibling its floor keeps its length", () => {
    const l = layoutSplit(pair({ ratio: 0.5 }), area, { gap: 20, fixed: byPane({ a: { length: 230 } }), floor: () => ({ min: 150, net: false }) });
    expect(l.get("a")!.width, "the pin holds").toBe(230);
  });

  it("along: a kept length holds beside a sibling it starves", () => {
    const l = layoutSplit(pair({ ratio: 0.5 }), area, { gap: 20, fixed: byPane({ a: { length: 300, keep: true } }), floor: () => ({ min: 150, net: false }) });
    expect(l.get("a")!.width, "a kept length never yields").toBe(300);
  });

  it("across: a fixed length larger than the box takes the box", () => {
    const l = layoutSplit(pair(), area, { gap: 20, fixedAcross: byPane({ a: 500, b: 120 }) });
    expect(l.get("a")!.height, "larger than the box").toBe(300);
    expect(l.get("b")!.height, "smaller than the box").toBe(120);
  });
});

describe("a nested split's floor is its panes' need", () => {
  const area: Rect = { x: 0, y: 0, width: 600, height: 300 };
  const floor: SplitOptions<string>["floor"] = (child) => ({ min: "pane" in child ? 100 : 0, net: false });

  it("along: a nested row needs its panes' floors and its gutter", () => {
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "x" }, axis: "x", ratio: 0.95 };
    const l = layoutSplit(tree, area, { gap: 10, floor });
    expect(l.get("b")!.width, "b keeps its floor").toBeGreaterThanOrEqual(100 - 1e-9);
    expect(l.get("c")!.width, "c keeps its floor").toBeGreaterThanOrEqual(100 - 1e-9);
  });

  it("across: a nested column needs the largest of its panes' floors", () => {
    const wide: SplitOptions<string>["floor"] = (child) => ({ min: "pane" in child ? (child.pane === "c" ? 250 : 100) : 0, net: false });
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "y" }, axis: "x", ratio: 0.95 };
    const l = layoutSplit(tree, area, { gap: 10, floor: wide });
    expect(l.get("c")!.width, "c keeps its floor across the column").toBeGreaterThanOrEqual(250 - 1e-9);
  });

  it("the host's floor of a nested split still counts when it is larger", () => {
    const big: SplitOptions<string>["floor"] = (child) => ({ min: "pane" in child ? 100 : 400, net: false });
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "x" }, axis: "x", ratio: 0.5 };
    const l = layoutSplit(tree, area, { gap: 10, floor: big });
    expect(l.get("b")!.width + 10 + l.get("c")!.width, "the nested row at the host's floor").toBeGreaterThanOrEqual(400 - 1e-6);
  });
});

describe("splitNeed: the least a tree lands at, laid out alone", () => {
  const floor: SplitOptions<string>["floor"] = (child) => ({ min: "pane" in child ? 40 : 300 });
  const row: Split<string> = { a: leaf("a"), b: leaf("b"), axis: "x" };

  it("a pane alone needs 0, and nothing is asked: no split measures it", () => {
    const asked: string[] = [];
    expect(splitNeed(leaf("a"), "x", { floor: (c) => (asked.push("asked"), floor(c, "x", row)) }), "a pane alone").toBe(0);
    expect(asked, "no asks").toEqual([]);
  });

  it("a row: both panes' floors and the gutter along it; across it, the larger pane's floor is not measured at the root", () => {
    expect(splitNeed(row, "x", { gap: 10, floor }), "along").toBe(90);
    expect(splitNeed(row, "y", { gap: 10, floor }), "across, nothing measures it").toBe(0);
  });

  it("a nested split's own floor counts where a split above measures it, and the larger wins", () => {
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "x" }, axis: "x" };
    expect(splitNeed(tree, "x", { gap: 10, floor }), "40 + 10 + max(300, 90)").toBe(350);
  });

  it("a split's own gap, the handle, a kept length; a length across and a fixed length that is not kept never count", () => {
    const tree: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "x", gap: 2 }, axis: "x" };
    const options: SplitOptions<string> = {
      gap: 10,
      handle: 1,
      floor: (c) => ({ min: "pane" in c ? 40 : 0 }),
      fixed: byPane({ a: { length: 100, keep: true }, b: { length: 500 } }),
      fixedAcross: byPane({ c: 900 }),
    };
    expect(splitNeed(tree, "x", options), "100 + 11 + (40 + 3 + 40)").toBe(194);
  });

  it("a master split and a split with no axis are not looked into", () => {
    const loose: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c") }, axis: "x" };
    expect(splitNeed(loose, "x", { gap: 10, floor }), "no axis: its own floor only").toBe(40 + 10 + 300);
    const master: Split<string> = { a: leaf("a"), b: { a: leaf("b"), b: leaf("c"), axis: "x", master: { count: 1 } }, axis: "x" };
    expect(splitNeed(master, "x", { gap: 10, floor }), "master: its own floor only").toBe(40 + 10 + 300);
  });

  it("with the net on, a split's need leaves the net its 5 %: at the need nothing is squeezed and every floor lands", () => {
    // L | (A | B), floors 100, 0 and 300, gap 10, nets on: the inner row needs (300 + 5) / 0.95, not 310.
    const tree: Split<string> = { id: "root", a: leaf("L"), b: { id: "row", a: leaf("A"), b: leaf("B"), axis: "x" }, axis: "x", ratio: 0.5 };
    const floors: Record<string, number> = { L: 100, A: 0, B: 300 };
    const options: SplitOptions<string> = { gap: 10, floor: (c) => ({ min: "pane" in c ? floors[c.pane]! : 0 }) };
    const need = splitNeed(tree, "x", options);
    expect(need, "the need with the net").toBeCloseTo(100 + 10 + 305 / 0.95, 9);
    for (const width of [need, need + 5, 631, 1000]) {
      const laid = layoutSplitTree(tree, { x: 0, y: 0, width, height: 200 }, options);
      expect([...laid.splits.values()].map((s) => s.step), `not squeezed at ${width}`).not.toContain("squeezed");
      expect(laid.panes.get("B")!.width, `B at its floor at ${width}`).toBeGreaterThanOrEqual(300 - 1e-6);
      expect(laid.panes.get("L")!.width, `L at its floor at ${width}`).toBeGreaterThanOrEqual(100 - 1e-6);
    }
  });

  // L | (A | B), floors 50, 200 and 200, gap 10: the row needs 410, the host gives it 150.
  const shortFloors: Record<string, number> = { L: 50, A: 200, B: 200 };
  const shortFloor: SplitOptions<string>["floor"] = (c) => ({ min: "pane" in c ? shortFloors[c.pane]! : 0 });
  const shortRow: Split<string> = { id: "row", a: leaf("A"), b: leaf("B"), axis: "x" };
  const rowLength = (length: number, keep: boolean) => (c: Split<string>) => (c === shortRow ? { length, keep } : undefined);

  it("the exception: a split node the host gives its own kept or across length shorter than its need is squeezed at any size", () => {
    const cases: [string, Split<string>, SplitOptions<string>][] = [
      ["kept", { id: "root", a: leaf("L"), b: shortRow, axis: "x" }, { gap: 10, floor: shortFloor, fixed: rowLength(150, true) }],
      ["across", { id: "root", a: leaf("L"), b: shortRow, axis: "y" }, { gap: 10, floor: shortFloor, fixedAcross: (c) => (c === shortRow ? 150 : undefined) }],
    ];
    for (const [what, tree, options] of cases) {
      const need = splitNeed(tree, "x", options);
      for (const width of [need, need + 100, 2000]) {
        const laid = layoutSplitTree(tree, { x: 0, y: 0, width, height: Math.max(need, splitNeed(tree, "y", options)) + 50 }, options);
        expect(laid.splits.get("row")!.step, `${what}: the row is squeezed at ${width}`).toBe("squeezed");
        expect(laid.splits.get("row")!.rect.width, `${what}: the host's length is taken at ${width}`).toBe(150);
      }
    }
  });

  it("no exception for a fixed length that is not kept: a split node pinned shorter than its need lands at that need", () => {
    const tree: Split<string> = { id: "root", a: leaf("L"), b: shortRow, axis: "x" };
    const options: SplitOptions<string> = { gap: 10, floor: shortFloor, fixed: rowLength(150, false) };
    const need = splitNeed(tree, "x", options);
    expect(need, "the need counts the row's panes").toBe(50 + 10 + 410);
    for (const width of [need, need + 100, 2000]) {
      const laid = layoutSplitTree(tree, { x: 0, y: 0, width, height: 400 }, options);
      expect(laid.splits.get("row")!.step, `the row fits at ${width}`).not.toBe("squeezed");
      expect(laid.splits.get("row")!.rect.width, `the pinned row at its need at ${width}`).toBeCloseTo(410, 9);
    }
  });

  it("without floor there are no needs", () => {
    expect(splitNeed(row, "x", { gap: 10 }), "no floor").toBe(0);
  });
});

// ── the property ──────────────────────────────────────────────────────────────

type Dim = "x" | "y";
interface Pin {
  readonly length: number;
  readonly keep: boolean;
}
interface Case {
  readonly tree: Split<number>;
  readonly area: Rect;
  readonly gap: number;
  readonly handle: number;
  readonly floors: readonly Record<Dim, number>[];
  readonly pins: readonly Partial<Record<Dim, Pin>>[];
}

/** A tree with an axis on every split, random floors per pane and axis, and (with `pins`) random fixed lengths. */
function randomCase(rnd: () => number, pins: boolean): Case {
  const n = 2 + Math.floor(rnd() * 6);
  const tree = randomTree(rnd, n, { axis: 1, noRatio: 0.1 });
  const floors = Array.from({ length: n }, () => ({ x: rnd() < 0.7 ? rnd() * 160 : 0, y: rnd() < 0.7 ? rnd() * 160 : 0 }));
  const pinsOf = Array.from({ length: n }, () => {
    const p: Partial<Record<Dim, Pin>> = {};
    if (pins) for (const d of ["x", "y"] as const) if (rnd() < 0.25) p[d] = { length: 20 + rnd() * 700, keep: rnd() < 0.15 };
    return p;
  });
  const gap = [0, 4, 10, 22][Math.floor(rnd() * 4)]!;
  const handle = rnd() < 0.3 ? 2 : 0;
  return { tree, area: { x: 0, y: 0, width: 80 + rnd() * 1700, height: 80 + rnd() * 1000 }, gap, handle, floors, pins: pinsOf };
}

const gutterOf = (c: Case, s: Exclude<Split<number>, { pane: number }>): number => (s.gap ?? c.gap) + c.handle;

/**
 * The spec, written apart from the layout: the least length `node` lands at along `d`. A pane needs its floor where
 * a split above it measures `d` (else nothing), or its kept length; a split along `d` needs both sides and its gutter,
 * one across `d` the larger side. A fixed length that is not kept is never counted: it yields.
 */
function need(c: Case, node: Split<number>, d: Dim, measured: boolean): number {
  if ("pane" in node) {
    const pin = c.pins[node.pane]![d];
    if (pin?.keep) return pin.length;
    return measured ? c.floors[node.pane]![d] : 0;
  }
  if (node.axis === d) return need(c, node.a, d, true) + gutterOf(c, node) + need(c, node.b, d, true);
  return Math.max(need(c, node.a, d, measured), need(c, node.b, d, measured));
}

/** The host's options: each pane's floor (net off), nothing for a nested split, each pane's fixed lengths. */
function optionsOf(c: Case): SplitOptions<number> {
  return {
    gap: c.gap,
    handle: c.handle,
    floor: (child, axis) => ({ min: "pane" in child ? c.floors[child.pane]![axis] : 0, net: false }),
    fixed: (child, axis) => ("pane" in child ? c.pins[child.pane]![axis] : undefined),
    fixedAcross: (child, axis) => ("pane" in child ? c.pins[child.pane]![axis === "x" ? "y" : "x"]?.length : undefined),
  };
}

/** The axes a split above each pane measures it along. */
function measuredAxes(node: Split<number>, above: ReadonlySet<Dim> = new Set(), out = new Map<number, ReadonlySet<Dim>>()): Map<number, ReadonlySet<Dim>> {
  if ("pane" in node) return out.set(node.pane, above);
  const next = new Set(above).add(node.axis!);
  measuredAxes(node.a, next, out);
  measuredAxes(node.b, next, out);
  return out;
}

/** Where the tree's need fits the area: the panes under their floor (one that takes its own fixed length is not). */
function underFloor(c: Case): string[] {
  const out: string[] = [];
  const laid = layoutSplit(c.tree, c.area, optionsOf(c));
  for (const [pane, axes] of measuredAxes(c.tree)) {
    const r = laid.get(pane)!;
    for (const d of axes) {
      const length = d === "x" ? r.width : r.height;
      const pin = c.pins[pane]![d];
      if (pin && Math.abs(length - pin.length) < 1e-6) continue;
      if (length < c.floors[pane]![d] - 1e-6) out.push(`pane ${pane} ${d}: ${length.toFixed(3)} under ${c.floors[pane]![d].toFixed(3)}`);
    }
  }
  return [...out, ...unsound([...laid.values()], c.area)];
}

describe("where the need fits, every pane keeps its floor", () => {
  for (const pins of [false, true]) {
    it(`${pins ? "with" : "without"} fixed lengths, over seeded trees`, () => {
      const rnd = seeded(pins ? 687 : 686);
      let fitting = 0;
      const failures: string[] = [];
      for (let i = 0; i < 3000; i++) {
        const c = randomCase(rnd, pins);
        if (need(c, c.tree, "x", false) > c.area.width || need(c, c.tree, "y", false) > c.area.height) continue;
        fitting++;
        const found = underFloor(c);
        if (found.length && failures.length < 3) failures.push(`${JSON.stringify(c)}\n  ${found.join("\n  ")}`);
        else if (found.length) failures.push("");
      }
      expect(fitting, "the sample has fitting trees").toBeGreaterThan(2000);
      expect(failures.length, `trees with a pane under its floor:\n${failures.slice(0, 3).join("\n")}`).toBe(0);
    });
  }
});
