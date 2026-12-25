/**
 * `naturalRatios` and `splitLeast`: the start ratios of a split tree from what each pane asks for, and the least length
 * a tree works at. One worked board with its variants, small examples, and properties over seeded trees. What a solve
 * gave is read from the ordinary layout of the tree with the solve's ratios written in, so every property also reads
 * that the layout draws the solve. The expected lengths come from `Asked` below, the rules written out for trees with
 * no pin, net or cap, or from a plain loop over a row's panes.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Axis, Rect, Size } from "../index";
import {
  decideSplit,
  layOutChange,
  layoutSplitTree,
  naturalRatios,
  panesOf,
  splitLeast,
  splitNeed,
  splitTreeOps,
  tilingDrag,
  type FixedLength,
  type NaturalRatiosOptions,
  type Split,
  type SplitGeometry,
  type SplitLayout,
  type SplitOptions,
  type StackedSplit,
} from "../src/tiling";
import { shuffle } from "./stack-fixture";
import { layoutPanes as layoutSplit, randomTree, seeded } from "./tiling-fixture";

type Tree<K> = Split<K>;
type Branch<K> = Exclude<Tree<K>, { readonly pane: K }>;

const AXES: readonly Axis[] = ["x", "y"];
const dimOf = (axis: Axis): "width" | "height" => (axis === "x" ? "width" : "height");
const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
const box = (width: number, height: number): Rect => ({ x: 0, y: 0, width, height });

/** Every split of `tree`, a parent before its children. */
const splitsOf = <K>(tree: Tree<K>): Branch<K>[] => ("pane" in tree ? [] : [tree, ...splitsOf(tree.a), ...splitsOf(tree.b)]);

/** `tree` with `fn` applied to every split, children first. */
const mapSplits = <K>(tree: Tree<K>, fn: (node: Branch<K>, from: Branch<K>) => Branch<K>): Tree<K> =>
  "pane" in tree ? tree : fn({ ...tree, a: mapSplits(tree.a, fn), b: mapSplits(tree.b, fn) }, tree);

const written = <K>(tree: Tree<K>, ratios: ReadonlyMap<Tree<K>, number>): Tree<K> =>
  mapSplits(tree, (node, from) => (ratios.has(from) ? { ...node, ratio: ratios.get(from)! } : node));

/** `tree` with an id on every split: `s0`, `s1`, … a parent before its children. */
function named<K>(tree: Tree<K>): Tree<K> {
  const ids = new Map(splitsOf(tree).map((node, i) => [node, `s${i}`]));
  return mapSplits(tree, (node, from) => ({ ...node, id: ids.get(from)! }));
}

/** The solve of `tree` (every split with an id): its map, by id, and the ordinary layout of the tree with it written in. */
interface Solved<K> {
  readonly ratios: Map<Tree<K>, number>;
  readonly byId: Record<string, number>;
  readonly laid: SplitLayout<K>;
  /** A split's two lengths along it, as drawn. */
  readonly sides: (id: string) => readonly [number, number];
  readonly length: (pane: K, axis: Axis) => number;
}

function solve<K>(tree: Tree<K>, area: Rect, options: NaturalRatiosOptions<K>): Solved<K> {
  const ratios = naturalRatios(tree, area, options);
  const laid = layoutSplitTree(written(tree, ratios), area, options);
  const byId: Record<string, number> = {};
  for (const [node, ratio] of ratios) if (!("pane" in node)) byId[node.id!] = ratio;
  return { ratios, byId, laid, sides: (id) => sidesOf(laid.splits.get(id)!), length: (pane, axis) => laid.panes.get(pane)![dimOf(axis)] };
}

const gutterOf = (g: SplitGeometry): number => (g.divider ? g.divider[dimOf(g.axis)] : 0);
/** A split's two lengths, from its divider (a split a ratio decides). */
function sidesOf(g: SplitGeometry): readonly [number, number] {
  const extent = g.rect[dimOf(g.axis)];
  const half = gutterOf(g) / 2;
  return [extent * g.ratio - half, extent * (1 - g.ratio) - half];
}

/** The largest difference between two layouts' pane rects. */
function apart<K>(a: ReadonlyMap<K, Rect>, b: ReadonlyMap<K, Rect>): number {
  if (a.size !== b.size) return Infinity;
  return Math.max(0, ...[...a].flatMap(([k, r]) => (["x", "y", "width", "height"] as const).map((p) => Math.abs(r[p] - b.get(k)![p]))));
}

// ---------------------------------------------------------------------------------------------------------------------
// The worked board: S1 (y) A | S2; S2 (y) B | S3; S3 (y) S4 | G; S4 (x) S5 | S6; S5 (y) C | D; S6 (y) E | F.

type Pane = "A" | "B" | "C" | "D" | "E" | "F" | "G";
const p = <K>(pane: K): Tree<K> => ({ pane });
const y = <K>(id: string, a: Tree<K>, b: Tree<K>, ratio?: number): Branch<K> => ({ id, axis: "y", a, b, ...(ratio === undefined ? {} : { ratio }) });
const x = <K>(id: string, a: Tree<K>, b: Tree<K>, ratio?: number): Branch<K> => ({ id, axis: "x", a, b, ...(ratio === undefined ? {} : { ratio }) });

const board = (ratio?: number): Tree<Pane> =>
  y("S1", p("A"), y("S2", p("B"), y("S3", x("S4", y("S5", p("C"), p("D"), ratio), y("S6", p("E"), p("F"), ratio), ratio ?? 0.5495), p("G"), ratio), ratio), ratio);
const BOARD = board();
const AREA: Rect = { x: 20, y: 50, width: 1400, height: 781 };
const NATURAL: Readonly<Record<Pane, number>> = { A: 46, B: 155, C: 142, D: 94, E: 0, F: 70, G: 70 };
const LEAST: Readonly<Record<Pane, number>> = { A: 40, B: 150, C: 84, D: 84, E: 150, F: 70, G: 70 };

/** The board's options: heights only (no natural width), D and E grow along y, each pane's floor its least height, the net on. */
function boardOptions(least: Readonly<Record<Pane, number>>, more: Partial<NaturalRatiosOptions<Pane>> = {}): NaturalRatiosOptions<Pane> {
  return {
    gap: 8,
    floor: (node, axis) => ({ min: "pane" in node && axis === "y" ? least[node.pane] : 0 }),
    min: (pane) => ({ width: 0, height: least[pane] }),
    natural: (pane) => ({ width: 0, height: NATURAL[pane] }),
    grows: (pane, axis) => axis === "y" && (pane === "D" || pane === "E"),
    ...more,
  };
}

const near = (actual: number, expected: number, what: string, within = 1e-6): void => expect(Math.abs(actual - expected), `${what}: ${actual} for ${expected}`).toBeLessThanOrEqual(within);

/** Checks a solve's ratios (to 1e-6, as the case states them) and heights, and that it has no other key. */
function expectBoard(s: Solved<Pane>, ratios: Record<string, number>, heights: Partial<Record<Pane, number>>, tag: string): void {
  expect(Object.keys(s.byId).sort(), `natural-first-user: ${tag}: the splits with a ratio`).toEqual(Object.keys(ratios).sort());
  for (const [id, ratio] of Object.entries(ratios)) near(s.byId[id]!, ratio, `natural-first-user: ${tag}: ${id}`);
  for (const [pane, height] of Object.entries(heights)) near(s.length(pane as Pane, "y"), height, `natural-first-user: ${tag}: pane ${pane}`, 0.005);
}

describe("natural-first-user: the worked board", () => {
  it("case B: every natural size fits, the spare goes to the growing panes, the split nothing asks in keeps its ratio", () => {
    const s = solve(BOARD, AREA, boardOptions(LEAST));
    expectBoard(s, { S1: 0.06402, S2: 0.218707, S3: 0.868794, S5: 0.300412, S6: 0.847737 }, { A: 46, B: 155, C: 142, D: 336, E: 408, F: 70, G: 70 }, "B");
    near(s.length("C", "x"), 765.3, "natural-first-user: B: the left column at the stored ratio");
    near(s.length("E", "x"), 626.7, "natural-first-user: B: the right column at the stored ratio");
  });

  it("case B': a least size over a natural size wins", () => {
    const s = solve(BOARD, AREA, boardOptions({ ...LEAST, F: 84, G: 84 }));
    expectBoard(s, { S1: 0.06402, S2: 0.218707, S3: 0.843972, S5: 0.309322, S6: 0.813559 }, { A: 46, B: 155, C: 142, D: 322, E: 380, F: 84, G: 84 }, "B'");
  });

  it("case B'': one least size for every pane, under most natural sizes", () => {
    const s = solve(BOARD, AREA, boardOptions({ A: 60, B: 60, C: 60, D: 60, E: 60, F: 60, G: 60 }));
    expectBoard(s, { S1: 0.081946, S2: 0.223001, S3: 0.865455, S5: 0.309322, S6: 0.84322 }, { A: 60, B: 155, C: 142, D: 322, E: 394, F: 70, G: 70 }, "B''");
  });

  it("case C: natural sizes that don't fit give up the same share down to the least sizes", () => {
    const s = solve(BOARD, { ...AREA, height: 520 }, boardOptions(LEAST));
    expectBoard(s, { S1: 0.088034, S2: 0.330655, S3: 0.761859, S5: 0.586045, S6: 0.68205 }, { A: 41.78, B: 151.48, C: 132.4, D: 92.34, E: 154.74, F: 70, G: 70 }, "C");
  });

  it("case A: least sizes that don't fit are squeezed in proportion to the needs", () => {
    const least = { A: 180, B: 180, C: 180, D: 180, E: 180, F: 180, G: 180 };
    const s = solve(BOARD, AREA, boardOptions(least));
    expectBoard(s, { S1: 0.197931, S2: 0.247848, S3: 0.668576, S5: 0.5, S6: 0.5 }, { A: 150.58, B: 150.26, C: 149.16, D: 149.16, E: 149.16, F: 149.16, G: 149.83 }, "A");
  });
});

/** A small tree's options: per pane its natural, least, floor, cap, whether it grows, its fixed length; alike on both axes. */
interface Facts {
  readonly natural?: number;
  readonly least?: number;
  readonly floor?: number;
  readonly max?: number;
  readonly grows?: boolean;
  readonly fixed?: FixedLength;
}

const sized = (n: number): Size => ({ width: n, height: n });

function optionsOf(facts: Readonly<Record<string, Facts>>, more: Partial<NaturalRatiosOptions<string>> = {}): NaturalRatiosOptions<string> {
  const all = Object.values(facts);
  return {
    min: (pane) => sized(facts[pane]!.least ?? 0),
    natural: (pane) => sized(facts[pane]!.natural ?? 0),
    grows: (pane) => facts[pane]!.grows === true,
    ...(all.some((f) => f.fixed) ? { fixed: (node: Tree<string>) => ("pane" in node ? facts[node.pane]!.fixed : undefined) } : {}),
    ...(all.some((f) => f.max !== undefined) ? { max: (pane: string) => (facts[pane]!.max === undefined ? undefined : sized(facts[pane]!.max)) } : {}),
    ...(all.some((f) => f.floor !== undefined) ? { floor: (node: Tree<string>) => ({ min: "pane" in node ? (facts[node.pane]!.floor ?? 0) : 0, net: false }) } : {}),
    ...more,
  };
}

/** The panes' heights as solved in a box `height` tall. */
function heights(tree: Tree<string>, height: number, options: NaturalRatiosOptions<string>): Readonly<Record<"A" | "B" | "C", number>> {
  const s = solve(tree, box(500, height), options);
  return Object.fromEntries(panesOf(tree).map((k) => [k, s.length(k, "y")])) as Record<"A" | "B" | "C", number>;
}

describe("small examples", () => {
  it("the tiers between need and least size, by hand", () => {
    const tree = y("s", p("A"), p("B"));
    const options = optionsOf({ A: { floor: 28, least: 160, natural: 420 }, B: { floor: 28, least: 120, natural: 360 } }, { gap: 8 });
    const at = (height: number): number[] => Object.values(heights(tree, height, options)).map((v) => Math.round(v * 100) / 100);
    expect(at(300), "tiers: natural sizes give").toEqual([166.24, 125.76]);
    expect(at(288), "tiers: the least sizes just fit").toEqual([160, 120]);
    expect(at(250), "tiers: least sizes give").toEqual([137.61, 104.39]);
    expect(at(60), "tiers: squeezed by the needs").toEqual([26, 26]);
  });

  it("N4: two growing panes share the spare by their natural sizes", () => {
    const h = heights(y("s", p("A"), p("B")), 600, optionsOf({ A: { natural: 300, grows: true }, B: { natural: 100, grows: true } }));
    near(h.A, 450, "N4: A");
    near(h.B, 150, "N4: B");
  });

  it("N5: a growing pane that asks for nothing takes all the spare; two of them share it equally", () => {
    const tree = y("s", p("A"), p("B"));
    near(heights(tree, 600, optionsOf({ A: { grows: true }, B: { natural: 200 } })).A, 400, "N5: one grows");
    near(heights(tree, 600, optionsOf({ A: { grows: true }, B: { grows: true } })).A, 300, "N5: both grow");
  });

  it("N7: a row of three is shared alike in both nestings", () => {
    const facts = { A: { natural: 100, grows: true }, B: { natural: 100, grows: true }, C: { natural: 300, least: 300 } };
    for (const tree of [y("s", p("A"), y("t", p("B"), p("C"))), y("s", y("t", p("A"), p("B")), p("C"))]) {
      const h = heights(tree, 716, optionsOf(facts, { gap: 8 }));
      near(h.A, 200, "N7: A");
      near(h.B, 200, "N7: B");
      near(h.C, 300, "N7: C");
    }
  });

  it("N9: an ask on one side only solves the split, the other side at its least size", () => {
    const h = heights(y("s", p("A"), p("B")), 300, optionsOf({ A: { natural: 120, least: 60 }, B: { least: 90 } }));
    near(h.A, 90 * (120 / 210) + 120, "N9: A");
    near(h.B, 90 * (90 / 210) + 90, "N9: B");
  });

  it("an empty tree and a pane alone have no ratios; an area with no room gives none along it and solves across it", () => {
    const options = optionsOf({ A: { natural: 100 }, B: { natural: 50 }, C: { natural: 10 } });
    expect(naturalRatios(null, box(100, 100), options).size, "no tree").toBe(0);
    expect(naturalRatios(p("A"), box(100, 100), options).size, "a pane alone").toBe(0);
    const tree = x("s", y("t", p("A"), p("B")), p("C"));
    const [flat, tall] = [solve(tree, box(0, 300), options).byId, solve(tree, box(300, NaN), options).byId];
    expect([Object.keys(flat), Object.keys(tall)], "the splits with room are solved").toEqual([["t"], ["s"]]);
    near(flat["t"]!, 200 / 300, "no width: the heights are solved");
    near(tall["s"]!, 100 / 110, "a height that is no number: the widths are solved");
  });

  it("asks min, max and natural each pane once, with the tree", () => {
    const asked: string[] = [];
    const facts = { A: { natural: 100, least: 10, max: 900 }, B: { natural: 50, least: 10, max: 900 }, C: { natural: 10, least: 10, max: 900 } };
    const plain = optionsOf(facts);
    const tree = x("s", y("t", p("A"), p("B")), p("C"));
    const once =
      <R>(name: string, fn: (pane: string, tree: Tree<string>) => R) =>
      (pane: string, given: Tree<string>): R => {
        expect(given, "asked for the tree being laid out").toBe(tree);
        asked.push(`${name} ${pane}`);
        return fn(pane, given);
      };
    naturalRatios(tree, box(400, 400), { ...plain, min: once("min", plain.min), natural: once("natural", plain.natural), max: once("max", plain.max!) });
    expect(asked.sort(), "each pane once").toEqual(["max A", "max B", "max C", "min A", "min B", "min C", "natural A", "natural B", "natural C"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Seeded trees.

interface SeededFacts extends Facts {
  readonly natural: number;
  readonly least: number;
  readonly floor: number;
  readonly growsOn: Readonly<Record<Axis, boolean>>;
}

interface Shape {
  /** Chance a pane has a fixed length, and that such a length is kept. */
  readonly fixed?: number;
  readonly kept?: number;
  readonly max?: number;
  readonly master?: number;
  /** Chance a split has no axis. */
  readonly loose?: number;
  /** Chance the net is on. */
  readonly net?: number;
  readonly grows?: number;
  readonly fold?: number;
  readonly panes?: readonly [number, number];
  /** The area, as shares of the length the tree works at; from a short room to spare by default. */
  readonly room?: readonly [number, number];
}

interface Case {
  readonly tree: Tree<number>;
  readonly area: Rect;
  readonly options: NaturalRatiosOptions<number>;
  readonly facts: ReadonlyMap<number, SeededFacts>;
  readonly net: boolean;
}

/** One pane's least size over its floor, and a natural size mostly over that, sometimes under it, sometimes 0. */
function seededFacts(rnd: () => number, shape: Shape): SeededFacts {
  const floor = 5 + rnd() * 40;
  const least = floor + rnd() * 80;
  const u = rnd();
  const natural = u < 0.2 ? 0 : u < 0.35 ? rnd() * least : least + rnd() * 200;
  const grows = shape.grows ?? 0.35;
  return {
    floor,
    least,
    natural,
    growsOn: { x: rnd() < grows, y: rnd() < grows },
    ...(rnd() < (shape.max ?? 0) ? { max: least + rnd() * 250 } : {}),
    ...(rnd() < (shape.fixed ?? 0) ? { fixed: { length: 20 + rnd() * 180, keep: rnd() < (shape.kept ?? 0.4) } } : {}),
  };
}

/** Seeded cases: a tree, its panes' facts, and an area from a short room to one with spare. */
function* cases(seed: number, count: number, shape: Shape = {}): Generator<Case> {
  const rnd = seeded(seed);
  const [fewest, most] = shape.panes ?? [2, 7];
  const [tightest, widest] = shape.room ?? [0.2, 3];
  for (let i = 0; i < count; i++) {
    const grown = randomTree(rnd, fewest + Math.floor(rnd() * (most - fewest + 1)), { axis: 1, gap: 0.2, master: shape.master ?? 0 });
    const tree = named(
      mapSplits(grown, (node) => {
        if (rnd() >= (shape.loose ?? 0)) return node;
        const { axis: _axis, ...rest } = node;
        return rest;
      }),
    );
    const panes = panesOf(tree);
    const facts = new Map(panes.map((k) => [k, seededFacts(rnd, shape)]));
    const net = rnd() < (shape.net ?? 0);
    const order = shuffle(rnd, panes);
    const options: NaturalRatiosOptions<number> = {
      gap: Math.floor(rnd() * 12),
      handle: rnd() < 0.3 ? 4 : 0,
      floor: (node) => ({ min: "pane" in node ? facts.get(node.pane)!.floor : 0, net }),
      min: (k) => sized(facts.get(k)!.least),
      natural: (k) => sized(facts.get(k)!.natural),
      grows: (k, axis) => facts.get(k)!.growsOn[axis],
      ...(shape.fixed ? { fixed: (node: Tree<number>) => ("pane" in node ? facts.get(node.pane)!.fixed : undefined) } : {}),
      ...(shape.max ? { max: (k: number) => (facts.get(k)!.max === undefined ? undefined : sized(facts.get(k)!.max!)) } : {}),
      ...(rnd() < (shape.fold ?? 0) ? { fold: { floor: (node: Tree<number>) => ("pane" in node ? facts.get(node.pane)!.least + 30 : 60), spine: 14, order } } : {}),
    };
    // From under the needs to over the natural sizes, on each axis.
    const { fold: _fold, ...plain } = options;
    const span = (axis: Axis): number => (tightest + rnd() * (widest - tightest)) * Math.max(40, splitLeast(tree, axis, plain));
    yield { tree, area: { x: rnd() * 20, y: rnd() * 20, width: span("x"), height: span("y") }, options, facts, net };
  }
}

/** What a side asks for by the rules, written out for trees with no fixed length, net or cap. */
interface Asked {
  readonly need: number;
  readonly least: number;
  readonly natural: number;
  /** Its share of the spare: its growing panes' natural sizes, and all its panes'; how many panes each counts. */
  readonly grow: number;
  readonly all: number;
  readonly growers: number;
  readonly panes: number;
}

function askedBy(node: Tree<number>, axis: Axis, c: Case): Asked {
  if ("pane" in node) {
    const f = c.facts.get(node.pane)!;
    const natural = Math.max(f.least, f.natural);
    const grows = f.growsOn[axis];
    return { need: f.floor, least: f.least, natural, grow: grows ? natural : 0, all: natural, growers: grows ? 1 : 0, panes: 1 };
  }
  const a = askedBy(node.a, axis, c);
  const b = askedBy(node.b, axis, c);
  const along = node.axis === axis;
  const gutter = (node.gap ?? c.options.gap ?? 0) + (c.options.handle ?? 0);
  const length = (u: number, v: number): number => (along ? u + v + gutter : Math.max(u, v));
  const share = (u: number, v: number): number => (along ? u + v : Math.max(u, v));
  return {
    need: length(a.need, b.need),
    least: length(a.least, b.least),
    natural: length(a.natural, b.natural),
    grow: share(a.grow, b.grow),
    all: share(a.all, b.all),
    growers: share(a.growers, b.growers),
    panes: share(a.panes, b.panes),
  };
}

type Tier = "spare" | "natural" | "least" | "squeeze";

/** Each split with a ratio, as drawn: its room and lengths, what its sides ask for, and the tier that decides it. */
function* drawnSplits(c: Case): Generator<{ tier: Tier; room: number; lengths: readonly [number, number]; a: Asked; b: Asked; tag: string }> {
  const s = solve(c.tree, c.area, c.options);
  for (const node of splitsOf(c.tree)) {
    if (!s.ratios.has(node)) continue;
    const g = s.laid.splits.get(node.id!)!;
    const room = g.rect[dimOf(g.axis)] - gutterOf(g);
    const a = askedBy(node.a, g.axis, c);
    const b = askedBy(node.b, g.axis, c);
    const tier: Tier = a.need + b.need > room ? "squeeze" : a.least + b.least > room ? "least" : a.natural + b.natural > room ? "natural" : "spare";
    yield { tier, room, lengths: sidesOf(g), a, b, tag: `split ${node.id} in ${room}` };
  }
}

/** The tiers of a tree with no fixed length, net or cap: `check` on each split of `tier`, at least 30 of them. */
function eachOf(tier: Tier, seed: number, check: (split: { room: number; lengths: readonly [number, number]; a: Asked; b: Asked; tag: string }) => void): void {
  let seen = 0;
  for (const c of cases(seed, 400)) {
    for (const split of drawnSplits(c)) {
      if (split.tier !== tier) continue;
      seen++;
      check(split);
    }
  }
  expect(seen, `splits decided by ${tier}`).toBeGreaterThanOrEqual(30);
}

describe("one order: need, least size, pin, natural size, spare", () => {
  it("least-wins: a least size over a natural size is read as the natural size", () => {
    let raised = 0;
    let zero = 0;
    for (const c of cases(101, 300, { fixed: 0.2, max: 0.2, net: 0.5, master: 0.05 })) {
      const s = solve(c.tree, c.area, c.options);
      const lifted = solve(c.tree, c.area, { ...c.options, natural: (k) => sized(c.facts.get(k)!.natural === 0 ? 0 : Math.max(c.facts.get(k)!.natural, c.facts.get(k)!.least)) });
      expect(s.byId, "least-wins: the solve with natural set to min").toEqual(lifted.byId);
      if ([...c.facts.values()].some((f) => f.natural > 0 && f.natural < f.least)) raised++;
      // A pane that asks for nothing solves as one that asks for its least size, where the split is solved at all.
      const asked = solve(c.tree, c.area, { ...c.options, natural: (k) => sized(c.facts.get(k)!.natural || c.facts.get(k)!.least) });
      if (Object.keys(asked.byId).length !== Object.keys(s.byId).length) continue;
      if ([...c.facts.values()].some((f) => f.natural === 0)) zero++;
      expect(s.byId, "least-wins: 0 reads as the least size").toEqual(asked.byId);
    }
    expect(raised, "a natural size under the least").toBeGreaterThanOrEqual(30);
    expect(zero, "a natural size of 0").toBeGreaterThanOrEqual(30);
  });

  it("natural-fits: every side at least its natural size, the spare to the growing panes by theirs", () => {
    let growing = 0;
    let none = 0;
    eachOf("spare", 102, ({ room, lengths, a, b, tag }) => {
      const spare = room - a.natural - b.natural;
      const some = a.growers + b.growers > 0;
      if (some) growing++;
      else none++;
      const [u, v] = some ? [a.grow, b.grow] : [a.all, b.all];
      expect(lengths[0], `natural-fits: a at least its natural size: ${tag}`).toBeGreaterThanOrEqual(a.natural - 1e-6);
      expect(lengths[1], `natural-fits: b at least its natural size: ${tag}`).toBeGreaterThanOrEqual(b.natural - 1e-6);
      near(lengths[0], a.natural + (spare * u) / (u + v), `natural-fits: the spare by the ${some ? "growing" : "panes'"} natural sizes: ${tag}`);
    });
    expect(growing, "some pane grows").toBeGreaterThanOrEqual(30);
    expect(none, "no pane grows").toBeGreaterThanOrEqual(30);
  });

  it("natural-short: short of the natural sizes, both sides give up the same share down to their least sizes", () => {
    eachOf("natural", 103, ({ room, lengths, a, b, tag }) => {
      const t = (a.natural + b.natural - room) / (a.natural - a.least + b.natural - b.least);
      near(lengths[0], a.natural - t * (a.natural - a.least), `natural-short: a: ${tag}`);
      near(lengths[1], b.natural - t * (b.natural - b.least), `natural-short: b: ${tag}`);
    });
  });

  it("least-short: short of the least sizes, both sides give up the same share down to their needs", () => {
    eachOf("least", 104, ({ room, lengths, a, b, tag }) => {
      const t = (a.least + b.least - room) / (a.least - a.need + b.least - b.need);
      near(lengths[0], a.least - t * (a.least - a.need), `least-short: a: ${tag}`);
      near(lengths[1], b.least - t * (b.least - b.need), `least-short: b: ${tag}`);
    });
  });

  it("natural-squeeze: short of the needs, the sides are in proportion to them", () => {
    eachOf("squeeze", 105, ({ room, lengths, a, b, tag }) => {
      near(lengths[0], (room * a.need) / (a.need + b.need), `natural-squeeze: a: ${tag}`);
      near(lengths[1], (room * b.need) / (a.need + b.need), `natural-squeeze: b: ${tag}`);
    });
  });

  it("pin-last-in-outer: N8, a pin inside gives only once every other pane is at its least size", () => {
    const tree = y("s", p("A"), y("t", p("B"), p("C")));
    const options = optionsOf(
      { A: { natural: 300, least: 100, floor: 20 }, B: { least: 80, floor: 20, fixed: { length: 200 } }, C: { natural: 200, least: 100, floor: 20 } },
      { gap: 8 },
    );
    const at = (room: number): number[] => Object.values(heights(tree, room + 8, options)).map((v) => Math.round(v * 1e6) / 1e6);
    expect(at(558), "pin-last-in-outer: the natural sizes give, the pin nothing").toEqual([200, 200, 150]);
    expect(at(348), "pin-last-in-outer: the pin gives, the others at their least sizes").toEqual([100, 140, 100]);
  });

  it("pin-last-in-outer: over seeded columns, shrunk step by step", () => {
    let cut = 0;
    let held = 0;
    const rnd = seeded(106);
    for (let i = 0; i < 120; i++) {
      const facts = new Map(Array.from({ length: 4 }, (_, k) => [k, { ...seededFacts(rnd, {}), natural: 1 + rnd() * 300 }]));
      const length = facts.get(1)!.least + 20 + rnd() * 100;
      const inner = rnd() < 0.5 ? y("t", p(1), p(2)) : y("t", p(2), p(1));
      const tree = y("s", rnd() < 0.5 ? y("u", p(0), inner) : y("u", inner, p(0)), p(3));
      const options: NaturalRatiosOptions<number> = {
        gap: 6,
        floor: (node) => ({ min: "pane" in node ? facts.get(node.pane)!.floor : 0, net: false }),
        min: (k) => sized(facts.get(k)!.least),
        natural: (k) => sized(facts.get(k)!.natural),
        fixed: (node) => ("pane" in node && node.pane === 1 ? { length } : undefined),
      };
      const least = splitLeast(tree, "y", options);
      for (let height = least + 1; height < least + 400; height += 23) {
        const s = solve(tree, box(300, height), options);
        const short = [0, 2, 3].map((k) => s.length(k, "y") - facts.get(k)!.least);
        expect(s.length(1, "y"), "pin-last-in-outer: never under its least size here").toBeGreaterThanOrEqual(facts.get(1)!.least - 1e-6);
        if (s.length(1, "y") < length - 1e-6) {
          cut++;
          expect(Math.max(...short), "pin-last-in-outer: the pin is cut only with the others at their least sizes").toBeLessThanOrEqual(1e-6);
        } else held++;
      }
    }
    expect(cut, "a cut pin").toBeGreaterThanOrEqual(30);
    expect(held, "a held pin").toBeGreaterThanOrEqual(30);
  });

  it("natural-continuous: no change of the extent by d moves a side by more than d, over every tier", () => {
    let steps = 0;
    for (const c of cases(107, 200, { fixed: 0.25, max: 0.35, net: 0.4 })) {
      const root = splitsOf(c.tree)[0]!;
      const axis = root.axis!;
      const top = 3 * splitLeast(c.tree, axis, c.options) + 60;
      const across = c.area[dimOf(other(axis))];
      const at = (extent: number): readonly [number, number] | null => {
        const s = solve(c.tree, axis === "x" ? box(extent, across) : box(across, extent), c.options);
        return s.ratios.has(root) && s.laid.splits.get(root.id!)!.divider ? s.sides(root.id!) : null;
      };
      let before = at(20);
      const d = top / 60;
      for (let extent = 20 + d; extent < top; extent += d) {
        const now = at(extent);
        if (now && before) {
          steps++;
          expect(Math.max(Math.abs(now[0] - before[0]), Math.abs(now[1] - before[1])), `natural-continuous: ${extent - d} to ${extent}`).toBeLessThanOrEqual(d + 1e-6);
        }
        before = now;
      }
    }
    expect(steps, "steps compared").toBeGreaterThan(3000);
  });
});

/** The lengths of a column's panes with `room` between them, by a plain loop: the tiers, then each group's spare by weight. */
function columnBySpec(facts: readonly SeededFacts[], room: number): number[] {
  const sum = (of: (f: SeededFacts) => number): number => facts.reduce((t, f) => t + of(f), 0);
  const capOf = (f: SeededFacts): number => Math.max(f.least, f.max ?? Infinity);
  const naturalOf = (f: SeededFacts): number => Math.min(capOf(f), Math.max(f.least, f.natural));
  const tiers = [(f: SeededFacts): number => f.floor, (f: SeededFacts): number => f.least, naturalOf];
  for (let i = 1; i < tiers.length; i++) {
    const [low, high] = [tiers[i - 1]!, tiers[i]!];
    if (sum(high) > room) return facts.map((f) => low(f) + ((room - sum(low)) * (high(f) - low(f))) / (sum(high) - sum(low)));
  }
  const out = facts.map(naturalOf);
  for (const grows of [true, false]) {
    for (;;) {
      const spare = room - out.reduce((t, v) => t + v, 0);
      const open = facts.map((_, i) => i).filter((i) => facts[i]!.growsOn.y === grows && out[i]! < capOf(facts[i]!) - 1e-9);
      if (open.length === 0 || spare < 1e-9) break;
      const weight = open.reduce((t, i) => t + naturalOf(facts[i]!), 0);
      // Up to the first cap reached.
      const part = Math.min(spare, ...open.map((i) => ((capOf(facts[i]!) - out[i]!) * weight) / naturalOf(facts[i]!)));
      for (const i of open) out[i] = out[i]! + (part * naturalOf(facts[i]!)) / weight;
    }
  }
  return out;
}

/** A column over `panes` in order, nested at random. */
function nest(rnd: () => number, panes: readonly Tree<number>[], axis: Axis): Tree<number> {
  if (panes.length === 1) return panes[0]!;
  const cut = 1 + Math.floor(rnd() * (panes.length - 1));
  return { axis, a: nest(rnd, panes.slice(0, cut), axis), b: nest(rnd, panes.slice(cut), axis) };
}

describe("natural-shape-free: the panes along one axis are laid out alike whatever the nesting", () => {
  it("over seeded columns, with and without caps, against a plain loop over the panes", () => {
    const rnd = seeded(108);
    const seen = { spare: 0, natural: 0, least: 0, capped: 0 };
    for (let i = 0; i < 400; i++) {
      const count = 3 + Math.floor(rnd() * 4);
      const facts = Array.from({ length: count }, () => seededFacts(rnd, { max: i % 2 ? 0.6 : 0 }));
      const gap = Math.floor(rnd() * 10);
      const options: NaturalRatiosOptions<number> = {
        gap,
        floor: (node) => ({ min: "pane" in node ? facts[node.pane]!.floor : 0, net: false }),
        min: (k) => sized(facts[k]!.least),
        natural: (k) => sized(facts[k]!.natural),
        grows: (k, axis) => facts[k]!.growsOn[axis],
        ...(i % 2 ? { max: (k: number) => (facts[k]!.max === undefined ? undefined : sized(facts[k]!.max)) } : {}),
      };
      if (facts.every((f) => f.natural === 0 && !f.growsOn.y)) continue;
      const total = (of: (f: SeededFacts) => number): number => facts.reduce((t, f) => t + of(f), 0);
      const needs = total((f) => f.floor);
      const caps = total((f) => Math.max(f.least, f.max ?? Infinity));
      const room = needs + rnd() * (Math.min(caps, 3 * total((f) => Math.max(f.least, f.natural))) - needs);
      seen[room < total((f) => f.least) ? "least" : room < total((f) => Math.max(f.least, f.natural)) ? "natural" : "spare"]++;
      const want = columnBySpec(facts, room);
      if (i % 2 && want.some((v, k) => facts[k]!.max !== undefined && Math.abs(v - Math.max(facts[k]!.least, facts[k]!.max)) < 1e-6)) seen.capped++;
      const panes = facts.map((_, k) => p(k));
      for (let n = 0; n < 3; n++) {
        const tree = named(nest(rnd, panes, "y"));
        // A split under which nothing asks keeps its stored ratio, so only the panes beside it are compared.
        const s = solve(tree, box(200, room + gap * (count - 1)), options);
        const alone = new Set(splitsOf(tree).filter((node) => !s.ratios.has(node)).flatMap((node) => panesOf(node)));
        want.forEach((v, k) => {
          if (!alone.has(k)) near(s.length(k, "y"), v, `natural-shape-free: pane ${k} of ${count} in ${room}`);
        });
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `natural-shape-free: columns with ${what}`).toBeGreaterThanOrEqual(30);
  });

  it("the board's own column: A, B, S4 and G nested three ways", () => {
    const s4 = (): Tree<Pane> => x("S4", y("S5", p("C"), p("D")), y("S6", p("E"), p("F")), 0.5495);
    const ways: Tree<Pane>[] = [
      BOARD,
      y("S1", y("S2", p("A"), p("B")), y("S3", s4(), p("G"))),
      y("S1", y("S2", y("S3", p("A"), p("B")), s4()), p("G")),
    ];
    for (const height of [781, 520]) {
      const want = solve(BOARD, { ...AREA, height }, boardOptions(LEAST)).laid.panes;
      for (const tree of ways) expect(apart(solve(tree, { ...AREA, height }, boardOptions(LEAST)).laid.panes, want), `natural-shape-free: the board ${height} tall`).toBeLessThan(1e-6);
    }
  });
});

describe("which splits have a ratio", () => {
  it("left-alone: a split under which nothing asks along its axis keeps its stored ratio", () => {
    let alone = 0;
    let oneSided = 0;
    for (const c of cases(109, 400, { grows: 0.1, fixed: 0.15 })) {
      // Most panes ask for nothing.
      const quiet = new Set([...c.facts.keys()].filter((k) => k % 3 !== 0));
      const natural = (k: number): Size => (quiet.has(k) ? sized(0) : c.options.natural(k, c.tree));
      const s = solve(c.tree, c.area, { ...c.options, natural });
      const asks = (node: Tree<number>, axis: Axis): boolean => {
        if ("pane" in node) return natural(node.pane).width > 0 || c.facts.get(node.pane)!.growsOn[axis];
        const fixed = (child: Tree<number>): boolean => node.axis === axis && "pane" in child && c.facts.get(child.pane)!.fixed !== undefined;
        return [node.a, node.b].some((child) => !fixed(child) && asks(child, axis));
      };
      for (const node of splitsOf(c.tree)) {
        const axis = node.axis!;
        if (!asks(node, axis)) {
          alone++;
          expect(s.ratios.has(node), `left-alone: no ratio for ${node.id}`).toBe(false);
          continue;
        }
        const fixed = [node.a, node.b].some((child) => "pane" in child && c.facts.get(child.pane)!.fixed);
        const g = s.laid.splits.get(node.id!)!;
        if (fixed || !(g.rect[dimOf(axis)] - gutterOf(g) > 0)) continue;
        expect(s.ratios.has(node), `left-alone: an ask solves ${node.id}`).toBe(true);
        if (asks(node.a, axis) !== asks(node.b, axis)) oneSided++;
      }
    }
    expect(alone, "splits left alone").toBeGreaterThanOrEqual(30);
    expect(oneSided, "splits asked on one side only").toBeGreaterThanOrEqual(30);
  });

  it("natural-skips-fixed: N2, a pinned pane on the board", () => {
    const pin = { fixed: (node: Tree<Pane>): FixedLength | undefined => ("pane" in node && node.pane === "D" ? { length: 120 } : undefined) };
    const s = solve(BOARD, AREA, boardOptions(LEAST, pin));
    expectBoard(s, { S1: 0.06402, S2: 0.218707, S3: 0.868794, S6: 0.847737 }, { A: 46, B: 155, C: 358, D: 120, E: 408, F: 70, G: 70 }, "N2");
  });

  it("natural-skips-fixed: N3, a collapsed pane on the board", () => {
    const bar = { fixed: (node: Tree<Pane>): FixedLength | undefined => ("pane" in node && node.pane === "F" ? { length: 26, keep: true } : undefined) };
    const s = solve(BOARD, AREA, boardOptions(LEAST, bar));
    expectBoard(s, { S1: 0.06402, S2: 0.218707, S3: 0.868794, S5: 0.300412 }, { A: 46, B: 155, C: 142, D: 336, E: 452, F: 26, G: 70 }, "N3");
  });

  it("natural-skips-fixed: no ratio where a fixed length, a master or no axis decides, over seeded trees", () => {
    const seen = { pin: 0, kept: 0, master: 0, loose: 0 };
    for (const c of cases(110, 400, { fixed: 0.3, master: 0.12, loose: 0.12, net: 0.5 })) {
      const s = solve(c.tree, c.area, c.options);
      const walk = (node: Tree<number>): void => {
        if ("pane" in node) return;
        if (node.master) {
          seen.master++;
          for (const under of splitsOf(node)) expect(s.ratios.has(under), "natural-skips-fixed: a master split").toBe(false);
          return;
        }
        const fixed = [node.a, node.b].flatMap((child) => ("pane" in child ? [c.facts.get(child.pane)!.fixed] : [])).filter((f) => f !== undefined);
        const step = s.laid.splits.get(node.id!)!.step;
        if (node.axis === undefined) {
          seen.loose++;
          expect(s.ratios.has(node), "natural-skips-fixed: a split with no axis").toBe(false);
        } else if (fixed.some((f) => f.keep)) {
          seen.kept++;
          expect(s.ratios.has(node), "natural-skips-fixed: a kept length").toBe(false);
        } else if (fixed.length > 0 && step === "fixed") {
          seen.pin++;
          expect(s.ratios.has(node), "natural-skips-fixed: a pinned split").toBe(false);
        }
        walk(node.a);
        walk(node.b);
      };
      walk(c.tree);
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `natural-skips-fixed: ${what}`).toBeGreaterThanOrEqual(30);
  });
});

/** Every ratio of the map is the ratio the layout draws its split at, and solving the drawn tree again changes nothing. */
function expectDrawn(c: Case, tag: string): Solved<number> {
  const s = solve(c.tree, c.area, c.options);
  for (const [node, ratio] of s.ratios) {
    const g = s.laid.splits.get((node as Branch<number>).id!);
    expect(g, `${tag}: a split with a ratio is drawn`).toBeDefined();
    near(g!.ratio, ratio, `${tag}: drawn at its ratio`, 1e-9);
    expect(["ratio", "squeezed"], `${tag}: its ratio is read`).toContain(g!.step);
  }
  const again = solve(written(c.tree, s.ratios), c.area, c.options);
  expect(Object.keys(again.byId), `${tag}: solved again, the same splits`).toEqual(Object.keys(s.byId));
  for (const [id, ratio] of Object.entries(s.byId)) near(again.byId[id]!, ratio, `${tag}: solved again, ${id}`, 1e-9);
  return s;
}

/** `tree` with the ratio of every split with an axis set by `ratioOf`; one laid out flat or with no axis keeps its own. */
const reratioed = (tree: Tree<number>, ratioOf: () => number | undefined): Tree<number> =>
  mapSplits(tree, (node) => {
    if (node.axis === undefined || node.master) return node;
    const { ratio: _ratio, ...rest } = node;
    const ratio = ratioOf();
    return ratio === undefined ? rest : { ...rest, ratio };
  });

describe("drawn as solved", () => {
  it("drawn-as-solved: the ordinary layout draws the solve, over pins, kept lengths, nets, caps, masters, loose splits and short rooms", () => {
    const seen = { ratio: 0, squeezed: 0, net: 0, capped: 0, fixed: 0 };
    for (const c of cases(111, 600, { fixed: 0.25, max: 0.3, net: 0.6, master: 0.08, loose: 0.08 })) {
      const s = expectDrawn(c, "drawn-as-solved");
      for (const node of s.ratios.keys()) {
        const g = s.laid.splits.get((node as Branch<number>).id!)!;
        seen[g.step as "ratio" | "squeezed"]++;
        if (c.net) seen.net++;
        if (g.caps) seen.capped++;
      }
      if (splitsOf(c.tree).some((node) => s.laid.splits.get(node.id!)?.step === "fixed")) seen.fixed++;
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `drawn-as-solved: ${what}`).toBeGreaterThanOrEqual(30);
  });

  it("drawn-as-solved: with a fold, a folded split has no ratio and the kept ones are drawn at theirs", () => {
    let folded = 0;
    let keptBesideFold = 0;
    let unfolded = 0;
    for (const c of cases(112, 600, { fold: 1, fixed: 0.15, max: 0.3, net: 0.7, master: 0.08 })) {
      const s = expectDrawn(c, "drawn-as-solved: fold");
      const before = layoutSplitTree(c.tree, c.area, c.options);
      expect(s.laid.folds.map((f) => [f.id, f.open]), "drawn-as-solved: fold: what folds reads no ratio and no natural size").toEqual(before.folds.map((f) => [f.id, f.open]));
      for (const f of s.laid.folds) expect(Object.keys(s.byId), "drawn-as-solved: fold: a folded split has no ratio").not.toContain(f.id);
      if (s.laid.folds.length === 0) unfolded++;
      else {
        folded++;
        if (s.ratios.size > 0) keptBesideFold++;
      }
    }
    expect(folded, "trees that fold").toBeGreaterThanOrEqual(30);
    expect(keptBesideFold, "a solved split in a tree that folds").toBeGreaterThanOrEqual(30);
    expect(unfolded, "trees that don't fold").toBeGreaterThanOrEqual(30);
  });

  it("drawn-as-solved: a folded side asks for its open pane and the spine", () => {
    // B and C fold (a spine of 14 and the gap of 6 beside the open B): their side asks for 200 + 20, and gives down to
    // 120, what C needs as the open one (100 + 20): the outer split holds that much whichever of them shows.
    const tree = x("s", p("A"), x("t", p("B"), p("C")));
    const floors: Readonly<Record<string, number>> = { A: 60, B: 90, C: 100 };
    const options = optionsOf(
      { A: { natural: 80, least: 60 }, B: { natural: 200, least: 40 }, C: { natural: 900, least: 40, grows: true } },
      { gap: 6, fold: { floor: (node) => ("pane" in node ? floors[node.pane]! : 1), spine: 14, order: ["B", "A", "C"] } },
    );
    const s = solve(tree, box(255, 300), options);
    expect(s.laid.folds.map((f) => f.id), "the inner split folds").toEqual(["t"]);
    expect(Object.keys(s.byId), "the outer split alone is solved").toEqual(["s"]);
    expect(s.laid.splits.get("s")!.needs, "the needs the fold chose").toEqual([60, 120]);
    // Room 249 for 80 and 220: 51 short, of the 20 and 100 they can give.
    near(s.sides("s")[0], 80 - (20 * 51) / 120, "drawn-as-solved: a folded side asks for its open pane and the spine");
  });

  it("natural-reads-no-ratio: the same map whatever the stored ratios", () => {
    let alone = 0;
    let short = 0;
    for (const c of cases(113, 400, { fixed: 0.2, max: 0.2, net: 0.5, fold: 0.4 })) {
      const rnd = seeded(c.facts.size * 7919);
      const want = solve(c.tree, c.area, c.options).byId;
      for (const ratioOf of [(): number => rnd(), (): number => 0.1, (): undefined => undefined]) {
        const got = solve(reratioed(c.tree, ratioOf), c.area, c.options);
        expect(Object.keys(got.byId), "natural-reads-no-ratio: the same splits").toEqual(Object.keys(want));
        for (const [id, ratio] of Object.entries(want)) near(got.byId[id]!, ratio, `natural-reads-no-ratio: ${id}`, 1e-9);
        if ([...got.laid.splits.values()].some((g) => g.step === "squeezed")) short++;
      }
      if (Object.keys(want).length < splitsOf(c.tree).length) alone++;
    }
    expect(alone, "a split with no ratio in the tree").toBeGreaterThanOrEqual(30);
    expect(short, "a short room").toBeGreaterThanOrEqual(30);
  });

  it("natural-reads-no-ratio: N6, the board at any stored ratio", () => {
    const want = solve(BOARD, AREA, boardOptions(LEAST)).byId;
    for (const tree of [board(0.1), board(0.9)]) expect(solve(tree, AREA, boardOptions(LEAST)).byId, "natural-reads-no-ratio: N6").toEqual(want);
  });

  it("natural-net: N1, a small pane lands at the net, in the solve and drawn", () => {
    const tree = x("s", p("A"), p("B"));
    const facts = { A: { natural: 600, least: 200, grows: true }, B: { natural: 40, least: 40 } };
    const s = solve(tree, box(1440, 500), optionsOf(facts, { gap: 8, floor: () => ({ min: 40 }) }));
    near(s.byId["s"]!, 0.95, "natural-net: the ratio");
    near(s.length("B", "x"), 68, "natural-net: the small pane");
    // A small pane beside a growing one in a wide box, at any size and on either side.
    const rnd = seeded(114);
    for (let i = 0; i < 60; i++) {
      const [width, natural, first] = [900 + rnd() * 1500, 5 + rnd() * 25, rnd() < 0.5];
      const small = { A: { natural: 600, least: 200, grows: true }, B: { natural, least: natural * rnd() } };
      const wide = solve(first ? x("s", p("B"), p("A")) : tree, box(width, 500), optionsOf(small, { gap: 8, floor: () => ({ min: 4 }) }));
      near(wide.byId["s"]!, first ? 0.05 : 0.95, "natural-net: the ratio at the net", 1e-9);
      near(wide.length("B", "x"), 0.05 * width - 4, "natural-net: the small pane at the net");
    }
  });

  it("natural-one-least: the least size read is min, never the floor", () => {
    let seen = 0;
    for (const c of cases(115, 300)) {
      const lower = { ...c.options, floor: (node: Tree<number>) => ({ min: "pane" in node ? c.facts.get(node.pane)!.floor * 0.5 : 0, net: false }) };
      const [s, t] = [solve(c.tree, c.area, c.options), solve(c.tree, c.area, lower)];
      const tiers = [...drawnSplits(c)].map((split) => split.tier);
      // Floors move nothing where every split has its least sizes.
      if (tiers.length === 0 || !tiers.every((tier) => tier === "natural" || tier === "spare")) continue;
      seen++;
      for (const [id, ratio] of Object.entries(s.byId)) near(t.byId[id]!, ratio, `natural-one-least: ${id}`, 1e-9);
    }
    expect(seen, "trees at or over their least sizes").toBeGreaterThanOrEqual(30);
  });
});

/** A digest of the ordinary layout over seeded trees, floors, pins, caps, folds, changes and drags; `extra` in every call's options. */
function ordinaryDigest(extra: object): string {
  const hash = createHash("sha256");
  const put = (v: unknown): void =>
    void hash.update(JSON.stringify(v, (_key, value: unknown) => (value instanceof Map ? [...(value as Map<unknown, unknown>)] : typeof value === "number" && !Number.isFinite(value) ? String(value) : value)));
  const rnd = seeded(987);
  for (let i = 0; i < 1500; i++) {
    const folds = i % 3 === 0;
    const tree = randomTree(rnd, 1 + Math.floor(rnd() * 8), { axis: folds ? 1 : 0.8, id: 0.7, gap: 0.2, master: 0.08 });
    const panes = panesOf(tree);
    const facts = new Map(panes.map((k) => [k, seededFacts(rnd, { fixed: 0.25, max: 0.3 })]));
    const net = rnd() < 0.5;
    const [floors, leasts, caps] = [rnd() < 0.7, rnd() < 0.6, rnd() < 0.5];
    const min = (k: number): Size => sized(facts.get(k)!.least);
    const options: SplitOptions<number> = {
      ...extra,
      gap: Math.floor(rnd() * 10),
      handle: rnd() < 0.3 ? 4 : 0,
      fixed: (node) => ("pane" in node ? facts.get(node.pane)!.fixed : undefined),
      ...(floors ? { floor: (node: Tree<number>) => ({ min: "pane" in node ? facts.get(node.pane)!.floor : 0, net }) } : {}),
      ...(leasts ? { min } : {}),
      ...(caps ? { max: (k: number) => (facts.get(k)!.max === undefined ? undefined : sized(facts.get(k)!.max!)) } : {}),
    };
    const area: Rect = { x: rnd() * 9, y: 3, width: rnd() * 1300, height: rnd() * 900 };
    put(layoutSplit(tree, area, options));
    put([splitNeed(tree, "x", options), splitNeed(tree, "y", options)]);
    const folding = folds ? { ...options, fold: { floor: (node: Tree<number>) => ("pane" in node ? facts.get(node.pane)!.floor + 60 : 60), spine: 14, order: panes } } : options;
    put(layoutSplitTree(tree, area, folding));
    if (i % 5 === 0) {
      const judged = { ...folding, ops: splitTreeOps<number>(), area, min };
      const stacked: StackedSplit<number> = { split: tree };
      put(layOutChange(stacked, new Map(), judged));
      if (panes.length > 1 && i % 25 === 0) {
        const drag = tilingDrag(stacked, { kind: "pane", pane: panes[0]! }, judged);
        put([drag.lift, drag.base, drag.after({ kind: "swap", at: panes[1]! })]);
      }
    }
    const side = (): { need?: number; net: boolean; least?: number; max?: number; fixed?: FixedLength } => ({
      net: rnd() < 0.8,
      ...(rnd() < 0.8 ? { need: rnd() * 200 } : {}),
      ...(rnd() < 0.5 ? { least: rnd() * 300 } : {}),
      ...(rnd() < 0.4 ? { max: rnd() * 400 } : {}),
      ...(rnd() < 0.3 ? { fixed: { length: rnd() * 300, keep: rnd() < 0.3 } } : {}),
    });
    put(decideSplit(rnd() * 700, rnd() * 12, rnd(), side(), side()));
  }
  return hash.digest("hex");
}

describe("natural-absent-byte-equal: the ordinary layout reads no natural size", () => {
  // Taken from the layout as it was before `naturalRatios` came in. A change that means to move the ordinary layout
  // takes the new digest from the failure.
  const BEFORE = "13f2fb190dbe4cdcb1d4f4722e835a8e5d2124dc92a5321fa05436714888ca82";

  it("every layout, change, drag and decision is byte for byte as before", () => {
    expect(ordinaryDigest({}), "natural-absent-byte-equal: as before").toBe(BEFORE);
  });

  it("options that hold a natural size and grows change none of them", () => {
    for (const c of cases(121, 150, { fixed: 0.2, max: 0.2, net: 0.5, fold: 0.3, master: 0.05 })) {
      const { natural: _natural, grows: _grows, ...ordinary } = c.options;
      expect(layoutSplitTree(c.tree, c.area, c.options), "natural-absent-byte-equal: naturals in the options").toEqual(layoutSplitTree(c.tree, c.area, ordinary));
    }
    expect(ordinaryDigest({ natural: () => sized(500), grows: () => true }), "natural-absent-byte-equal: naturals in the options").toBe(BEFORE);
  });
});

describe("natural-pinned-short-room: a pinned split reads its ratio only in a short room", () => {
  it("gets the ratio that shares the room by the needs where they don't fit, and none where they do", () => {
    const seen = { short: 0, fits: 0, quiet: 0, kept: 0 };
    for (const c of cases(116, 900, { fixed: 0.45, kept: 0.25, panes: [2, 4], net: 0.5, room: [0.1, 1.4] })) {
      const s = solve(c.tree, c.area, c.options);
      for (const node of splitsOf(c.tree)) {
        const sides = [node.a, node.b].map((child) => ("pane" in child ? c.facts.get(child.pane)! : null));
        const fixed = sides.flatMap((f) => (f?.fixed ? [f.fixed] : []));
        if (fixed.length === 0) continue;
        const g = s.laid.splits.get(node.id!)!;
        const extent = g.rect[dimOf(g.axis)];
        const gutter = (node.gap ?? c.options.gap ?? 0) + (c.options.handle ?? 0);
        const [needA, needB] = g.needs!;
        const short = needA + needB > extent - gutter + 1e-6 && extent - gutter > 1e-6;
        if (fixed.some((f) => f.keep)) {
          if (short) seen.kept++;
          expect(s.ratios.has(node), "natural-pinned-short-room: a kept side, no ratio in a short room either").toBe(false);
          continue;
        }
        const quiet = [node.a, node.b].every((child) => {
          if (!("pane" in child)) return false;
          const f = c.facts.get(child.pane)!;
          return f.fixed !== undefined || (f.natural === 0 && !f.growsOn[g.axis]);
        });
        if (quiet) {
          if (short) seen.quiet++;
          expect(s.ratios.has(node), "natural-pinned-short-room: nothing asks, no ratio").toBe(false);
        } else if (short && [node.a, node.b].some((child) => "pane" in child && !c.facts.get(child.pane)!.fixed)) {
          seen.short++;
          near(s.ratios.get(node) ?? NaN, (((extent - gutter) * needA) / (needA + needB) + gutter / 2) / extent, "natural-pinned-short-room: the squeeze by needs", 1e-9);
        } else if (needA + needB < extent - gutter - 1e-6) {
          seen.fits++;
          expect(s.ratios.has(node), "natural-pinned-short-room: the pin decides, no ratio").toBe(false);
        }
      }
      expectDrawn(c, "natural-pinned-short-room");
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `natural-pinned-short-room: ${what}`).toBeGreaterThanOrEqual(30);
  });

  it("keeps what is inside a pinned split from reading a stored ratio", () => {
    // S's side is pinned as a whole; in a short room the pane beside it asks for nothing, and what is inside still asks.
    const inner: Tree<string> = y("t", p("A"), p("B"));
    const at = (ratio: number): Record<string, number> => {
      const tree = y("s", inner, p("C"), ratio);
      const options = optionsOf({ A: { natural: 90, floor: 60, least: 60 }, B: { floor: 40, least: 40 }, C: { floor: 50, least: 50 } });
      return solve(tree, box(300, 100), { ...options, fixed: (node) => ("pane" in node ? undefined : { length: 150 }) }).byId;
    };
    expect(at(0.2), "natural-pinned-short-room: inside a pinned split").toEqual(at(0.9));
    near(at(0.2)["s"]!, 100 / 150, "natural-pinned-short-room: the pinned split");
  });
});

describe("natural-max-cap: spare beside a cap", () => {
  const nestings: Tree<string>[] = [y("s", p("A"), y("t", p("B"), p("C"))), y("s", y("t", p("A"), p("B")), p("C")), y("s", p("B"), y("t", p("C"), p("A")))];

  it("a capped growing pane leaves the spare to the uncapped one, never to a pane that doesn't grow, in every nesting", () => {
    const facts = { A: { natural: 100, grows: true, max: 120 }, B: { natural: 100 }, C: { natural: 100, grows: true } };
    for (const tree of nestings) {
      const h = heights(tree, 600, optionsOf(facts));
      near(h.A, 120, "natural-max-cap: the capped pane at its cap");
      near(h.B, 100, "natural-max-cap: nothing to the pane that doesn't grow");
      near(h.C, 380, "natural-max-cap: the rest to the uncapped growing pane");
    }
  });

  it("with every growing pane at its cap, the rest goes to the others", () => {
    const facts = { A: { natural: 100, grows: true, max: 120 }, B: { natural: 100 }, C: { natural: 100, grows: true, max: 130 } };
    for (const tree of nestings) {
      const h = heights(tree, 600, optionsOf(facts));
      near(h.A, 120, "natural-max-cap: A at its cap");
      near(h.C, 130, "natural-max-cap: C at its cap");
      near(h.B, 350, "natural-max-cap: the rest to B");
    }
  });

  it("with both sides at their caps and room left, the room is shared by the caps, inside the bounds the layout holds", () => {
    const s = solve(y("s", p("A"), p("B")), box(300, 608), optionsOf({ A: { natural: 100, max: 100 }, B: { natural: 200, max: 200, grows: true } }, { gap: 8 }));
    near(s.sides("s")[0], 200, "natural-max-cap: shared by the caps");
    near(s.laid.splits.get("s")!.ratio, s.byId["s"]!, "natural-max-cap: drawn", 1e-12);
  });

  it("a cap of the other pane across: a row grows as far as its tallest pane may", () => {
    // Beside A, a row of B (capped) and C (not growing): the row takes spare up to B's cap, A the rest.
    const tree = y("s", p("A"), x("t", p("B"), p("C")));
    const facts = { A: { natural: 100, grows: true }, B: { natural: 100, grows: true, max: 150 }, C: { natural: 120 } };
    const s = solve(tree, box(300, 500), optionsOf(facts));
    // The row starts at 120 and takes up to 30 more; A takes the rest.
    near(s.sides("s")[1], 150, "natural-max-cap: a row up to its growing pane's cap");
  });

  it("a net-lifted inner split keeps its capped grower's headroom", () => {
    const tree = y("s0", y("s1", p("A"), p("B")), p("C"));
    const a = solve(tree, box(300, 1350), {
      gap: 0,
      floor: () => ({ min: 10, net: true }),
      min: () => sized(10),
      natural: (k) => sized(k === "A" ? 10 : k === "B" ? 1000 : 200),
      max: (k) => sized(k === "A" ? 50 : k === "B" ? 1100 : 500),
      grows: (k, axis) => axis === "y" && k === "B",
    });
    near(a.length("A", "y"), 50, "natural-max-cap: case A smaller side at its cap");
    near(a.length("B", "y"), 1100, "natural-max-cap: case A grower at its cap");
    near(a.length("C", "y"), 200, "natural-max-cap: case A outer pane takes no spare");
    const b = solve(tree, box(300, 1000 / 0.95 + 220), {
      gap: 0,
      floor: () => ({ min: 10, net: true }),
      min: () => sized(10),
      natural: (k) => sized(k === "A" ? 10 : k === "B" ? 1000 : 200),
      max: (k) => sized(k === "A" ? 500 : k === "B" ? 1020 : 500),
      grows: (k, axis) => axis === "y" && k === "B",
    });
    near(b.length("C", "y"), 200, "natural-max-cap: case B outer pane takes no spare");
    near(b.length("A", "y"), 0.05 * (1000 / 0.95 + 20), "natural-max-cap: case B smaller side holds 5% net");
    near(b.length("B", "y"), 1019, "natural-max-cap: case B grower gets 95% of spare");
    for (const reversed of [false, true]) {
      const ordered = y("s0", reversed ? y("s1", p("B"), p("A")) : y("s1", p("A"), p("B")), p("C"));
      const c = solve(ordered, box(300, 1020 / 0.95 + 200), {
        gap: 0,
        floor: () => ({ min: 10, net: true }),
        min: () => sized(10),
        natural: (k) => sized(k === "A" ? 10 : k === "B" ? 1000 : 200),
        max: (k) => sized(k === "A" ? 500 : k === "B" ? 1020 : 500),
        grows: (k, axis) => axis === "y" && k === "B",
      });
      near(c.length("A", "y"), (1020 / 0.95) * 0.05, "natural-max-cap: case C smaller side holds 5% net");
      near(c.length("B", "y"), 1020, "natural-max-cap: case C grower reaches cap under net growth");
      near(c.length("C", "y"), 200, "natural-max-cap: case C outer pane takes no spare");
    }
    const d = solve(tree, box(300, 1273), {
      gap: 0,
      floor: () => ({ min: 10, net: true }),
      min: () => sized(10),
      natural: (k) => sized(k === "A" ? 10 : k === "B" ? 1000 : 200),
      max: (k) => sized(k === "A" ? 53 : k === "B" ? 1020 : 500),
      grows: (k, axis) => axis === "y" && k === "B",
    });
    near(d.length("A", "y"), 53, "natural-max-cap: case D smaller side holds its cap");
    near(d.length("B", "y"), 1020, "natural-max-cap: case D grower reaches cap past transition");
    near(d.length("C", "y"), 200, "natural-max-cap: case D outer pane takes no spare");
    for (const reversed of [false, true]) {
      const ordered = y("s0", reversed ? y("s1", p("B"), p("A")) : y("s1", p("A"), p("B")), p("C"));
      const e = solve(ordered, box(300, 1300), {
        gap: 0,
        floor: () => ({ min: 10, net: true }),
        min: () => sized(10),
        natural: (k) => sized(k === "A" ? 10 : k === "B" ? 950 : 200),
        max: (k) => sized(k === "A" ? 100 : k === "B" ? 1000 : 600),
        grows: (k, axis) => axis === "y" && (k === "A" || k === "C"),
      });
      near(e.length("A", "y"), 50 + (100 * 10) / 210, "natural-max-cap: case E net-lifted grower takes spare");
      near(e.length("B", "y"), 950, "natural-max-cap: case E non-grower stays at natural");
      near(e.length("C", "y"), 200 + (100 * 200) / 210, "natural-max-cap: case E outer grower shares spare");
      const eHigh = solve(ordered, box(300, 2400), {
        gap: 0,
        floor: () => ({ min: 10, net: true }),
        min: () => sized(10),
        natural: (k) => sized(k === "A" ? 10 : k === "B" ? 950 : 200),
        max: (k) => sized(k === "A" ? 100 : k === "B" ? 1000 : 2000),
        grows: (k, axis) => axis === "y" && (k === "A" || k === "C"),
      });
      near(eHigh.length("A", "y"), 100, "natural-max-cap: case E capped grower stops at cap");
      near(eHigh.length("B", "y"), 950, "natural-max-cap: case E capped non-grower stays at natural");
      near(eHigh.length("C", "y"), 1350, "natural-max-cap: case E net-lifted headroom stops at cap");
      const eGap = solve(ordered, box(300, 1300), {
        gap: 8,
        floor: () => ({ min: 10, net: true }),
        min: () => sized(10),
        natural: (k) => sized(k === "A" ? 10 : k === "B" ? 950 : 200),
        max: (k) => sized(k === "A" ? 100 : k === "B" ? 1000 : 600),
        grows: (k, axis) => axis === "y" && (k === "A" || k === "C"),
      });
      const innerStart = (950 + 4) / 0.95;
      const a0 = 0.05 * innerStart - 4;
      const spareGap = 1300 - innerStart - 200 - 8;
      near(eGap.length("A", "y"), a0 + (spareGap * 10) / 210, "natural-max-cap: case E with gap net-lifted grower takes spare");
      near(eGap.length("B", "y"), 950, "natural-max-cap: case E with gap non-grower stays at natural");
    }
    const fOpts: NaturalRatiosOptions<string> = {
      gap: 0,
      floor: () => ({ min: 10, net: true }),
      min: () => sized(10),
      natural: (k) => sized(k === "A" ? 10 : k === "B" ? 950 : 200),
      max: (k) => sized(k === "A" ? 100 : k === "B" ? 1000 : 600),
      grows: (_, axis) => axis === "y",
    };
    const f1300 = solve(tree, box(300, 1300), fOpts);
    const f1400 = solve(tree, box(300, 1400), fOpts);
    near(f1300.length("B", "y"), 1000, "natural-max-cap: case F B reaches cap at 1300");
    near(f1400.length("B", "y"), 1000, "natural-max-cap: case F B stays at cap at 1400");
    expect(f1400.length("A", "y") - f1300.length("A", "y"), "natural-max-cap: case F A keeps growing past B cap").toBeGreaterThan(4);
  });

  it("a shorter column's already-capped grower drops out above its sibling's natural", () => {
    const tree = y("s0", x("s1", y("s2", p("A"), p("B")), p("C")), p("D"));
    const s = solve(tree, box(300, 190), {
      gap: 0,
      floor: () => ({ min: 0, net: false }),
      min: () => sized(0),
      natural: (k) => sized(k === "C" ? 120 : 50),
      max: (k) => (k === "A" ? sized(60) : undefined),
      grows: (k, axis) => axis === "y" && k !== "C",
    });
    near(s.length("A", "y"), 60, "natural-max-cap: capped column grower stops at cap");
    near(s.length("B", "y"), 70, "natural-max-cap: remaining column grower shares spare equally");
    near(s.length("C", "y"), 130, "natural-max-cap: sibling fills the column height");
    near(s.length("D", "y"), 60, "natural-max-cap: outer grower shares spare equally");
  });

  it("a cross split's share never exceeds its sides' individual shares", () => {
    const tree = y("s0", x("s1", y("s2", p("A"), p("B")), y("s3", p("C"), p("D"))), p("E"));
    const s = solve(tree, box(300, 172), {
      gap: 0,
      floor: () => ({ min: 0, net: false }),
      min: () => sized(0),
      natural: (k) => sized(k === "A" ? 80 : k === "B" ? 20 : 50),
      max: (k) => (k === "A" ? sized(88) : k === "C" ? sized(100) : undefined),
      grows: (k, axis) => axis === "y" && k !== "D",
    });
    near(s.length("A", "y"), 88, "natural-max-cap: cross-split A at cap");
    near(s.length("B", "y"), 24, "natural-max-cap: cross-split B shares spare");
    near(s.length("C", "y"), 62, "natural-max-cap: cross-split C fills row");
    near(s.length("D", "y"), 50, "natural-max-cap: cross-split D at natural");
    near(s.length("E", "y"), 60, "natural-max-cap: cross-split E not starved");
    const rnd = seeded(401);
    for (let i = 0; i < 200; i++) {
      const nat = Array.from({ length: 5 }, () => 10 + rnd() * 100);
      const grows = [rnd() < 0.7, rnd() < 0.7, rnd() < 0.7, rnd() < 0.7, true];
      const caps = Array.from({ length: 4 }, (_, k) => (rnd() < 0.7 ? nat[k]! + rnd() * 80 : undefined));
      const rowStart = Math.max(nat[0]! + nat[1]!, nat[2]! + nat[3]!);
      const room = rowStart + nat[4]! + rnd() * 200;
      const mk = (extra: Partial<NaturalRatiosOptions<number>> = {}): NaturalRatiosOptions<number> => ({
        gap: 0,
        floor: () => ({ min: 0, net: false }),
        min: () => sized(0),
        natural: (k) => sized(nat[k]!),
        max: (k) => (k < 4 && caps[k] !== undefined ? sized(caps[k]) : undefined),
        grows: (k, axis) => axis === "y" && grows[k]!,
        ...extra,
      });
      const left = y("l", p(0), p(1));
      const right = y("r", p(2), p(3));
      const lifted = (side: Tree<number>): NaturalRatiosOptions<number> => mk({ floor: (node) => ({ min: node === side ? rowStart : 0, net: false }) });
      const combined = solve(y("s", x("row", left, right), p(4)), box(300, room), mk()).sides("s")[0];
      const leftAlone = solve(y("s", left, p(4)), box(300, room), lifted(left)).sides("s")[0];
      const rightAlone = solve(y("s", right, p(4)), box(300, room), lifted(right)).sides("s")[0];
      expect(combined, `natural-max-cap: cross-split dominance #${i}`).toBeLessThanOrEqual(Math.max(leftAlone, rightAlone) + 1e-6);
    }
  });

  it("an unreachable cap under the net changes no pane's length", () => {
    for (const reversed of [false, true]) {
      const tree = y("s0", reversed ? y("s1", p("B"), p("A")) : y("s1", p("A"), p("B")), p("C"));
      const mk = (capB?: number): NaturalRatiosOptions<string> => ({
        gap: 0,
        floor: () => ({ min: 10, net: true }),
        min: () => sized(10),
        natural: (k) => sized(k === "A" ? 50 : k === "B" ? 950 : 200),
        grows: (_, axis) => axis === "y",
        ...(capB === undefined ? {} : { max: (k: string) => (k === "B" ? sized(capB) : undefined) }),
      });
      const uncapped = solve(tree, box(300, 1800), mk());
      near(uncapped.length("A", "y"), 75, "natural-max-cap: unreachable net cap uncapped A");
      near(uncapped.length("B", "y"), 1425, "natural-max-cap: unreachable net cap uncapped B");
      near(uncapped.length("C", "y"), 300, "natural-max-cap: unreachable net cap uncapped C");
      const above = solve(tree, box(300, 1800), mk(1430));
      near(above.length("A", "y"), 75, "natural-max-cap: unreachable net cap A");
      near(above.length("B", "y"), 1425, "natural-max-cap: unreachable net cap B");
      near(above.length("C", "y"), 300, "natural-max-cap: unreachable net cap C");
      const binding = solve(tree, box(300, 1800), mk(1410));
      near(binding.length("A", "y"), 78, "natural-max-cap: binding net cap A");
      near(binding.length("B", "y"), 1410, "natural-max-cap: binding net cap B");
      near(binding.length("C", "y"), 312, "natural-max-cap: binding net cap C");
    }
    let checked = 0;
    for (const c of cases(402, 100, { net: 1, room: [2.5, 4] })) {
      const base = solve(c.tree, c.area, c.options);
      const panes = panesOf(c.tree);
      const target = panes[checked % panes.length]!;
      const tf = c.facts.get(target)!;
      const cap = {
        width: Math.max(base.length(target, "x"), tf.natural, tf.least, 0.05 * c.area.width) + 1,
        height: Math.max(base.length(target, "y"), tf.natural, tf.least, 0.05 * c.area.height) + 1,
      };
      const capped = solve(c.tree, c.area, { ...c.options, max: (k) => (k === target ? cap : undefined) });
      for (const [id, ratio] of Object.entries(base.byId)) {
        near(capped.byId[id]!, ratio, `natural-max-cap: unreachable net cap sweep ${id}`, 1e-6);
      }
      checked++;
    }
    expect(checked).toBe(100);
  });

  it("a fixed-across pane takes no spare past its fixed length", () => {
    for (const reversed of [false, true]) {
      const tree = y("s0", reversed ? x("s1", p("B"), p("A")) : x("s1", p("A"), p("B")), p("C"));
      const s = solve(tree, box(300, 400), {
        gap: 0,
        floor: () => ({ min: 0, net: false }),
        min: () => sized(0),
        natural: () => sized(100),
        grows: (k, axis) => axis === "y" && (k === "A" || k === "C"),
        fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 100 : undefined),
      });
      near(s.length("A", "y"), 100, "natural-max-cap: fixed-across A at fixed length");
      near(s.length("B", "y"), 100, "natural-max-cap: fixed-across sibling B takes no spare");
      near(s.length("C", "y"), 300, "natural-max-cap: fixed-across outer grower C takes spare");
      const partial = solve(tree, box(300, 400), {
        gap: 0,
        floor: () => ({ min: 0, net: false }),
        min: () => sized(0),
        natural: (k) => sized(k === "C" ? 100 : 60),
        grows: (k, axis) => axis === "y" && (k === "A" || k === "C"),
        fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 100 : undefined),
      });
      near(partial.length("A", "y"), 100, "natural-max-cap: fixed-across partial A reaches fixed length");
      near(partial.length("B", "y"), 100, "natural-max-cap: fixed-across partial B matches fixed length");
      near(partial.length("C", "y"), 300, "natural-max-cap: fixed-across partial C takes remaining spare");
    }
  });

  it("a fixed-across limit preserves least-size reservation for a neighboring pin", () => {
    for (const reversed of [false, true]) {
      for (const net of [false, true]) {
        const tree = y("s0", y("s1", reversed ? x("s2", p("B"), p("A")) : x("s2", p("A"), p("B")), p("C")), p("D"));
        const s = solve(tree, box(300, 400), {
          gap: 0,
          floor: () => ({ min: 0, net }),
          min: (k) => sized(k === "A" ? 150 : 50),
          natural: (k) => sized(k === "A" ? 150 : k === "D" ? 100 : 50),
          grows: (k, axis) => axis === "y" && k === "D",
          fixed: (child, axis) => (axis === "y" && "pane" in child && child.pane === "C" ? { length: 100 } : undefined),
          fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 50 : undefined),
        });
        near(s.length("A", "y"), 50, "natural-max-cap: fixed-across pin A at limit");
        near(s.length("B", "y"), 150, "natural-max-cap: fixed-across pin B at sibling least");
        near(s.length("C", "y"), 100, "natural-max-cap: fixed-across pin C keeps pin above min");
        near(s.length("D", "y"), 150, "natural-max-cap: fixed-across pin D takes remaining spare");
      }
    }
  });

  it("nested cross splits are grouping-free and continuous across plateaus", () => {
    const mk = (natC: number): NaturalRatiosOptions<string> => ({
      gap: 0,
      floor: () => ({ min: 0, net: false }),
      min: () => sized(0),
      natural: (k) => sized(k === "A" ? 100 : k === "B" ? 20 : k === "C" ? natC : 40),
      grows: (k, axis) => axis === "y" && k !== "C",
      fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 110 : undefined),
    });
    const leftTree = y("s0", x("s1", x("s2", p("A"), p("B")), p("C")), p("D"));
    const rightTree = y("s0", x("s1", p("A"), x("s2", p("B"), p("C"))), p("D"));
    const left = solve(leftTree, box(300, 200), mk(109.99));
    const right = solve(rightTree, box(300, 200), mk(109.99));
    for (const [k, expected] of [
      ["A", 110],
      ["B", 126.66],
      ["C", 126.66],
      ["D", 73.34],
    ] as const) {
      near(left.length(k, "y"), expected, `natural-max-cap: nested cross splits match left ${k}`);
      near(right.length(k, "y"), expected, `natural-max-cap: nested cross splits match right ${k}`);
    }
    const leftAt110 = solve(leftTree, box(300, 200), mk(110));
    expect(Math.abs(leftAt110.length("C", "y") - left.length("C", "y")), "natural-max-cap: nested cross split continuous across plateau").toBeLessThanOrEqual(0.01 + 1e-6);
    const rnd = seeded(403);
    for (let i = 0; i < 100; i++) {
      const nat = Array.from({ length: 4 }, () => 10 + rnd() * 100);
      const grows = Array.from({ length: 4 }, () => rnd() < 0.7);
      const caps = Array.from({ length: 4 }, (_, k) => (rnd() < 0.6 ? nat[k]! + rnd() * 80 : undefined));
      const fixedA = rnd() < 0.7 ? nat[0]! * (0.5 + rnd()) : undefined;
      const room = Math.max(nat[0]!, nat[1]!, nat[2]!) + nat[3]! + rnd() * 200;
      const keys = ["A", "B", "C", "D"] as const;
      const idx = (k: string): number => keys.indexOf(k as (typeof keys)[number]);
      const opts: NaturalRatiosOptions<string> = {
        gap: 0,
        floor: () => ({ min: 0, net: false }),
        min: () => sized(0),
        natural: (k) => sized(nat[idx(k)]!),
        max: (k) => {
          const cap = caps[idx(k)];
          return cap === undefined ? undefined : sized(cap);
        },
        grows: (k, axis) => axis === "y" && grows[idx(k)]!,
        fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? fixedA : undefined),
      };
      const l = solve(leftTree, box(300, room), opts);
      const r = solve(rightTree, box(300, room), opts);
      for (const k of keys) near(l.length(k, "y"), r.length(k, "y"), `natural-max-cap: nested cross splits match sweep #${i} ${k}`);
    }
  });

  it("a cross-along-cross sandwich stays continuous across its plateau", () => {
    for (const reversed of [false, true]) {
      for (const net of [false, true]) {
        const inner = reversed ? y("s2", p("E"), x("s3", p("A"), p("B"))) : y("s2", x("s3", p("A"), p("B")), p("E"));
        const tree = y("s0", x("s1", inner, p("C")), p("D"));
        const mk = (natC: number): NaturalRatiosOptions<string> => ({
          gap: 0,
          floor: () => ({ min: 0, net }),
          min: () => sized(0),
          natural: (k) => sized(k === "A" ? 100 : k === "B" ? 20 : k === "C" ? natC : k === "D" ? 40 : 10),
          grows: (k, axis) => axis === "y" && (k === "A" || k === "B" || k === "D"),
          fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 110 : undefined),
        });
        const at11999 = solve(tree, box(300, 210), mk(119.99));
        const at120 = solve(tree, box(300, 210), mk(120));
        near(at11999.length("D", "y"), 73.34, "natural-max-cap: cross-along-cross continuous across plateau");
        near(at11999.length("B", "y"), 126.66, "natural-max-cap: cross-along-cross B at 119.99");
        near(at11999.length("C", "y"), 136.66, "natural-max-cap: cross-along-cross C at 119.99");
        near(at120.length("D", "y"), 220 / 3, "natural-max-cap: cross-along-cross D at 120");
        expect(Math.abs(at120.length("D", "y") - at11999.length("D", "y")), "natural-max-cap: cross-along-cross step bound").toBeLessThanOrEqual(0.01 + 1e-6);
      }
    }
  });

  it("a pinned subtree preserves its least-size reservation for a neighboring pin", () => {
    for (const reversed of [false, true]) {
      for (const net of [false, true]) {
        for (const floorMin of [0, 10]) {
          const inner = reversed ? x("s3", p("B"), p("A")) : x("s3", p("A"), p("B"));
          const tree = y("s0", y("s1", y("s2", inner, p("C")), p("D")), p("E"));
          const s = solve(tree, box(300, 400), {
            gap: 0,
            floor: () => ({ min: floorMin, net }),
            min: (k) => sized(k === "A" ? 150 : 50),
            natural: (k) => sized(k === "A" ? 150 : k === "E" ? 100 : 50),
            grows: (k, axis) => axis === "y" && k === "E",
            fixed: (child, axis) =>
              axis === "y" && "id" in child && child.id === "s3" ? { length: 50 } : axis === "y" && "pane" in child && child.pane === "D" ? { length: 100 } : undefined,
            fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 50 : undefined),
          });
          near(s.length("A", "y"), 50, "natural-max-cap: pinned subtree A at fixedAcross");
          near(s.length("B", "y"), 50, "natural-max-cap: pinned subtree B at min");
          near(s.length("C", "y"), 150, "natural-max-cap: pinned subtree C at sibling least");
          near(s.length("D", "y"), 100, "natural-max-cap: pinned subtree preserves neighboring pin");
          near(s.length("E", "y"), 100, "natural-max-cap: pinned subtree E at natural");
        }
      }
    }
  });

  it("a net-lifted row with a capped grower stays continuous across its plateau", () => {
    const tree = y("s0", x("s1", p("A"), p("B")), p("C"));
    const options: NaturalRatiosOptions<string> = {
      gap: 0,
      floor: () => ({ min: 10, net: true }),
      min: () => sized(10),
      natural: (k) => sized(k === "A" ? 100 : k === "B" ? 10 : 1000),
      max: (k) => (k === "A" ? sized(110) : undefined),
      grows: (_, axis) => axis === "y",
    };
    const rowAt = (h: number): number => solve(tree, box(300, h), options).sides("s0")[0];
    near(rowAt(2200) - rowAt(2199.99), 0, "natural-max-cap: continuous across plateau", 0.01 + 1e-6);
    let prev = rowAt(2199);
    for (let h = 2199.05; h <= 2201.0001; h += 0.05) {
      const next = rowAt(h);
      expect(Math.abs(next - prev), `natural-max-cap: continuous across plateau at ${h}`).toBeLessThanOrEqual(0.05 + 1e-6);
      prev = next;
    }
  });

  it("a net-driven split preserves follower plateau continuity", () => {
    for (const reversed of [false, true]) {
      const inner = reversed ? y("s1", p("C"), x("s2", p("A"), p("B"))) : y("s1", x("s2", p("A"), p("B")), p("C"));
      const tree = y("s0", inner, p("D"));
      const solveCase = (natC: number, capC: number) =>
        solve(tree, box(300, 2600), {
          gap: 0,
          floor: () => ({ min: 0, net: true }),
          min: () => sized(0),
          natural: (k) => sized(k === "A" ? 100 : k === "B" ? 10 : k === "C" ? natC : 200),
          max: (k) => (k === "C" ? sized(capC) : undefined),
          grows: (_, axis) => axis === "y",
          fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 110 : undefined),
        });
      const base = solveCase(1900, 2090);
      near(base.length("D", "y"), 400, "natural-max-cap: net plateau base D");
      near(base.length("B", "y"), 110, "natural-max-cap: net plateau base B");
      const shiftedNat = solveCase(1900.0000001, 2090);
      expect(Math.abs(shiftedNat.length("D", "y") - 400), "natural-max-cap: net plateau continuous across cap").toBeLessThanOrEqual(1e-4);
      const shiftedCap = solveCase(1900, 2090.0000001);
      expect(Math.abs(shiftedCap.length("D", "y") - 400), "natural-max-cap: net plateau continuous across cap limit").toBeLessThanOrEqual(1e-4);
    }
  });

  it("a net-driven split preserves follower plateau continuity across growth groups", () => {
    for (const reversed of [false, true]) {
      for (const useAcross of [true, false]) {
        const inner = reversed ? y("s1", p("C"), x("s2", p("A"), p("B"))) : y("s1", x("s2", p("A"), p("B")), p("C"));
        const tree = y("s0", inner, p("D"));
        const solveCase = (capC: number) =>
          solve(tree, box(300, 2600), {
            gap: 0,
            floor: () => ({ min: 0, net: true }),
            min: () => sized(0),
            natural: (k) => sized(k === "A" ? 100 : k === "B" ? 10 : k === "C" ? 1900 : 200),
            max: (k) => (k === "C" ? sized(capC) : !useAcross && k === "A" ? sized(110) : undefined),
            grows: (k, axis) => axis === "y" && k === "C",
            ...(useAcross ? { fixedAcross: (child: Tree<string>, axis: Axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 110 : undefined) } : {}),
          });
        const base = solveCase(2090);
        const baseD = 399 + 1 / 21;
        near(base.length("D", "y"), baseD, "natural-max-cap: net plateau cross-group base D");
        near(base.length("B", "y"), 110 + 20 / 21, "natural-max-cap: net plateau cross-group base B");
        for (const capC of [2090.0000001, 2089.9999999]) {
          const shifted = solveCase(capC);
          expect(Math.abs(shifted.length("D", "y") - baseD), "natural-max-cap: net plateau continuous across growth groups").toBeLessThanOrEqual(1e-4);
        }
      }
    }
  });

  it("an unreachable max under fixedAcross does not shift surplus weights", () => {
    for (const revX of [false, true]) {
      for (const revY of [false, true]) {
        const innerY = revY ? y("s2", p("C"), p("B")) : y("s2", p("B"), p("C"));
        const innerX = revX ? x("s1", innerY, p("A")) : x("s1", p("A"), innerY);
        const tree = y("s0", innerX, p("D"));
        const run = (maxA: number) =>
          solve(tree, box(300, 800), {
            gap: 0,
            floor: () => ({ min: 0, net: false }),
            min: () => sized(100),
            natural: () => sized(100),
            max: (k) => (k === "A" ? sized(maxA) : k === "C" || k === "D" ? sized(100) : undefined),
            grows: (_, axis) => axis === "y",
            fixed: (child, axis) => (axis === "y" && "pane" in child && child.pane === "B" ? { length: 200, keep: true } : undefined),
            fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 100 : undefined),
          });
        for (const maxA of [150, 300]) {
          const s = run(maxA);
          near(s.length("A", "y"), 100, "natural-max-cap: fixed-across unreachable cap keeps surplus unchanged A");
          near(s.length("B", "y"), 200, "natural-max-cap: fixed-across unreachable cap keeps surplus unchanged B");
          near(s.length("C", "y"), 300, "natural-max-cap: fixed-across unreachable cap keeps surplus unchanged C");
          near(s.length("D", "y"), 300, "natural-max-cap: fixed-across unreachable cap keeps surplus unchanged D");
        }
        const runSub = (maxA: number) =>
          solve(tree, box(300, 800), {
            gap: 0,
            floor: () => ({ min: 0, net: false }),
            min: (k) => sized(k === "A" ? 50 : 100),
            natural: (k) => sized(k === "A" ? 50 : 100),
            max: (k) => (k === "A" ? sized(maxA) : k === "C" || k === "D" ? sized(50) : undefined),
            grows: (_, axis) => axis === "y",
            fixed: (child, axis) => (axis === "y" && "pane" in child && child.pane === "B" ? { length: 200, keep: true } : undefined),
            fixedAcross: (child, axis) => (axis === "x" && "pane" in child && child.pane === "A" ? 100 : undefined),
          });
        for (const maxA of [80, 150]) {
          const s = runSub(maxA);
          near(s.length("C", "y"), 300, "natural-max-cap: fixed-across sub-limit cap keeps surplus unchanged C");
          near(s.length("D", "y"), 300, "natural-max-cap: fixed-across sub-limit cap keeps surplus unchanged D");
        }
      }
    }
  });

  it("deep geometric mixed-growth net trees stay polynomial and draw as solved", () => {
    const facts = new Map<string, { readonly nat: number; readonly cap: number; readonly grows: boolean }>();
    let nextId = 0;
    const mk = (nat: number, mult: number, grows: boolean): Tree<string> => {
      const id = `g${nextId++}`;
      facts.set(id, { nat, cap: nat * mult, grows });
      return p(id);
    };
    let w = 0.001;
    let t: Tree<string> = x("x0", mk(w, 1.1, true), mk(0.1 * w, 1e6, false));
    for (let i = 0; i < 16; i++) {
      const v = 20 * w;
      w = (v / 0.95) * 1.00001;
      t = x(`x${i + 1}`, y(`y${i + 1}`, t, mk(v, 1.1 + i / 10, true)), mk(w, 1.1, false));
    }
    const s = solve(t, box(300, 2600), {
      gap: 0,
      floor: () => ({ min: 0, net: true }),
      min: () => sized(0),
      natural: (k) => ({ width: 0, height: facts.get(k)!.nat }),
      max: (k) => ({ width: Infinity, height: facts.get(k)!.cap }),
      grows: (k, axis) => axis === "y" && facts.get(k)!.grows,
    });
    expect(s.ratios.size, "natural-max-cap: deep geometric net solved ratios").toBeGreaterThan(0);
    for (const [id, ratio] of Object.entries(s.byId)) {
      near(s.laid.splits.get(id)!.ratio, ratio, `natural-max-cap: deep geometric net drawn ${id}`, 1e-9);
    }
  });

  it("short-room grouping without floors keeps gutters and kept lengths unshrunk", () => {
    const leftGutter = y("s0", y("s1", p("A"), p("B")), p("C"));
    const rightGutter = y("s0", p("A"), y("s1", p("B"), p("C")));
    const gutterOpts: NaturalRatiosOptions<string> = {
      gap: 10,
      min: () => sized(100),
      natural: () => sized(100),
    };
    for (const s of [solve(leftGutter, box(300, 170), gutterOpts), solve(rightGutter, box(300, 170), gutterOpts)]) {
      for (const k of ["A", "B", "C"]) near(s.length(k, "y"), 50, `natural-max-cap: floorless short-room grouping gutter ${k}`);
    }
    const keptOpts: NaturalRatiosOptions<string> = {
      gap: 0,
      min: () => sized(100),
      natural: () => sized(100),
      fixed: (child, axis) => (axis === "y" && "pane" in child && child.pane === "A" ? { length: 100, keep: true } : undefined),
    };
    for (const s of [solve(leftGutter, box(300, 140), keptOpts), solve(rightGutter, box(300, 140), keptOpts)]) {
      near(s.length("A", "y"), 100, "natural-max-cap: floorless short-room grouping kept A");
      near(s.length("B", "y"), 20, "natural-max-cap: floorless short-room grouping kept B");
      near(s.length("C", "y"), 20, "natural-max-cap: floorless short-room grouping kept C");
    }
  });

  it("surplus beyond caps is grouping-free across gutters and kept panes", () => {
    const left = y("s0", y("s1", p("A"), p("B")), p("C"));
    const right = y("s0", p("A"), y("s1", p("B"), p("C")));
    const gutterOpts: NaturalRatiosOptions<string> = {
      gap: 10,
      floor: () => ({ min: 0, net: false }),
      min: () => sized(100),
      natural: () => sized(100),
      max: () => sized(100),
    };
    for (const s of [solve(left, box(300, 620), gutterOpts), solve(right, box(300, 620), gutterOpts)]) {
      for (const k of ["A", "B", "C"]) near(s.length(k, "y"), 200, `natural-max-cap: surplus beyond caps grouping gutter ${k}`);
    }
    const keptOpts: NaturalRatiosOptions<string> = {
      gap: 0,
      floor: () => ({ min: 0, net: false }),
      min: () => sized(100),
      natural: () => sized(100),
      max: () => sized(100),
      fixed: (child, axis) => (axis === "y" && "pane" in child && child.pane === "B" ? { length: 100, keep: true } : undefined),
    };
    for (const s of [solve(left, box(300, 500), keptOpts), solve(right, box(300, 500), keptOpts)]) {
      near(s.length("A", "y"), 200, "natural-max-cap: surplus beyond caps grouping kept A");
      near(s.length("B", "y"), 100, "natural-max-cap: surplus beyond caps grouping kept B");
      near(s.length("C", "y"), 200, "natural-max-cap: surplus beyond caps grouping kept C");
    }
  });

  it("over seeded trees: caps bound the sides, a natural size over its cap reads as the cap, and the layout draws it", () => {
    const seen = { capped: 0, surplus: 0, over: 0, free: 0 };
    for (const c of cases(117, 700, { max: 0.6, fixed: 0.1, net: 0.4 })) {
      const s = expectDrawn(c, "natural-max-cap");
      const flexOf = (node: Tree<number>, axis: Axis): number => {
        if ("pane" in node) {
          const f = c.facts.get(node.pane)!;
          const cap = Math.max(f.floor, f.least, f.max ?? Infinity);
          return Number.isFinite(cap) ? cap : 0;
        }
        if (node.axis !== axis) return Math.max(flexOf(node.a, axis), flexOf(node.b, axis));
        const side = (child: Tree<number>): number => (c.options.fixed?.(child, axis) ? 0 : flexOf(child, axis));
        return side(node.a) + side(node.b);
      };
      for (const node of s.ratios.keys()) {
        const branch = node as Branch<number>;
        const g = s.laid.splits.get(branch.id!)!;
        if (!g.caps || g.step !== "ratio") continue;
        const room = g.rect[dimOf(g.axis)] - gutterOf(g);
        const [a, b] = sidesOf(g);
        const [capA, capB] = [Math.max(g.caps[0], g.needs![0]), Math.max(g.caps[1], g.needs![1])];
        if (capA + capB >= room) {
          seen.capped++;
          expect(a, "natural-max-cap: a within its cap").toBeLessThanOrEqual(capA + 1e-6);
          expect(b, "natural-max-cap: b within its cap").toBeLessThanOrEqual(capB + 1e-6);
        } else {
          seen.surplus++;
          const [fA, fB] = [flexOf(branch.a, g.axis), flexOf(branch.b, g.axis)];
          const [wA, wB] = fA + fB > 0 ? [fA, fB] : [capA, capB];
          near(a, capA + ((room - capA - capB) * wA) / (wA + wB), "natural-max-cap: surplus by the caps");
        }
      }
      const cut = (k: number): number => Math.min(c.facts.get(k)!.natural, Math.max(c.facts.get(k)!.least, c.facts.get(k)!.max ?? Infinity));
      const clamped = solve(c.tree, c.area, { ...c.options, natural: (k) => sized(cut(k)) }).byId;
      expect(clamped, "natural-max-cap: a natural size over its cap reads as the cap").toEqual(s.byId);
      if ([...c.facts.keys()].some((k) => cut(k) < c.facts.get(k)!.natural)) seen.over++;
      // Caps nothing reaches change nothing.
      const { max: _max, ...uncapped } = c.options;
      const [free, high] = [solve(c.tree, c.area, uncapped).byId, solve(c.tree, c.area, { ...uncapped, max: () => sized(1e7) }).byId];
      seen.free++;
      for (const [id, ratio] of Object.entries(free)) near(high[id]!, ratio, `natural-max-cap: a cap out of reach: ${id}`, 1e-7);
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `natural-max-cap: ${what}`).toBeGreaterThanOrEqual(30);
  });
});

describe("natural-nested-kept: collapsed panes nested beside open ones", () => {
  const bar = (length: number): FixedLength => ({ length, keep: true });

  it("a nested split of collapsed panes holds its own length, and the open pane beside it takes the spare though it doesn't grow", () => {
    let seen = 0;
    const rnd = seeded(118);
    for (let i = 0; i < 60; i++) {
      const [a, b, gap] = [20 + rnd() * 30, 20 + rnd() * 30, Math.floor(rnd() * 10)];
      const natural = 40 + rnd() * 100;
      const inner = y("t", p("A"), p("B"));
      const tree = rnd() < 0.5 ? y("s", inner, p("C")) : y("s", p("C"), inner);
      const facts = { A: { natural: 300, grows: true, fixed: bar(a) }, B: { natural: 200, fixed: bar(b) }, C: { natural, least: 30 }, D: {} };
      const height = a + b + natural + 2 * gap + 10 + rnd() * 500;
      const s = solve(tree, box(300, height), optionsOf(facts, { gap }));
      expect(Object.keys(s.byId), "natural-nested-kept: only the outer split has a ratio").toEqual(["s"]);
      near(s.length("A", "y"), a, "natural-nested-kept: A at its length");
      near(s.length("B", "y"), b, "natural-nested-kept: B at its length");
      near(s.length("C", "y"), height - a - b - 2 * gap, "natural-nested-kept: the open pane takes the rest");
      seen++;
    }
    expect(seen).toBeGreaterThanOrEqual(30);
  });

  it("a tree of collapsed panes only is left alone, with its stored ratios", () => {
    const facts = { A: { natural: 300, grows: true, fixed: bar(30) }, B: { natural: 200, fixed: bar(40) }, C: { natural: 90, fixed: bar(30) }, D: { grows: true, fixed: { length: 80 } } };
    const tree = y("s", y("t", p("A"), p("B")), y("u", p("C"), p("D")), 0.3);
    expect(solve(tree, box(300, 600), optionsOf(facts)).byId, "natural-nested-kept: nothing asks").toEqual({});
  });

  it("two collapsed sides leave the room between them, as the layout does, and what is inside across is solved in their lengths", () => {
    const tree = y("s", x("t", p("A"), p("B")), p("C"));
    const options = optionsOf({ A: { natural: 100 }, B: { natural: 50 }, C: { natural: 10 }, D: {} });
    const s = solve(tree, box(300, 600), { ...options, fixed: (node, axis) => (axis === "y" ? bar("pane" in node ? 40 : 60) : undefined) });
    expect(Object.keys(s.byId), "natural-nested-kept: the split across is solved").toEqual(["t"]);
    near(s.length("A", "x"), 200, "natural-nested-kept: across");
    near(s.length("A", "y"), 60, "natural-nested-kept: the first collapsed side");
    near(s.length("C", "y"), 40, "natural-nested-kept: the second");
  });

  it("a collapsed master or unaxised split asks nothing and reads no grows", () => {
    const master: Tree<string> = { id: "m", axis: "y", a: p("A"), b: p("B"), master: {} };
    const unaxised: Tree<string> = { id: "u", a: p("A"), b: p("B") };
    for (const fixedNode of [master, unaxised]) {
      const tree = y("s0", y("s1", fixedNode, p("C")), p("D"), 0.35);
      const seenGrows: string[] = [];
      const s = solve(tree, box(300, 600), {
        fixed: (node, axis) => (axis === "y" && node === fixedNode ? bar(120) : undefined),
        min: () => sized(20),
        natural: () => sized(0),
        grows: (k, axis) => {
          seenGrows.push(`${k}:${axis}`);
          return k === "A" && axis === "y";
        },
      });
      expect(s.byId, "natural-nested-kept: outer split stays left alone").toEqual({});
      expect(seenGrows.filter((k) => k.startsWith("A:") || k.startsWith("B:")), "natural-nested-kept: fixed split panes' grows unread").toEqual([]);
    }
  });
});

describe("split-least: the least length a tree works at", () => {
  const least = (tree: Tree<number> | null, axis: Axis, options: SplitOptions<number> & { min: NaturalRatiosOptions<number>["min"] }): number => splitLeast(tree, axis, options);

  it("the board's, a pane alone, an empty tree, a master split and one with no axis", () => {
    expect(splitLeast(BOARD, "y", boardOptions(LEAST)), "split-least: the board").toBe(40 + 8 + 150 + 8 + 228 + 8 + 70);
    const min = (k: number): Size => ({ width: 10 * k, height: 20 * k });
    expect(least(p(3), "x", { min }), "split-least: a pane alone, across").toBe(30);
    expect(least(p(3), "y", { min }), "split-least: a pane alone, down").toBe(60);
    expect(least(null, "y", { min }), "split-least: no tree").toBe(0);
    expect(least({ axis: "x", a: p(1), b: p(2), master: {} }, "x", { min }), "split-least: a master split").toBe(0);
    expect(least({ a: p(1), b: p(2) }, "x", { min }), "split-least: no axis").toBe(0);
    expect(least(p(1), "x", { min: () => ({ width: NaN, height: -4 }) }), "split-least: no size").toBe(0);
  });

  it("refuses a fold", () => {
    const options = { min: () => sized(10), fold: { floor: () => 10, spine: 10, order: [] } };
    expect(() => splitLeast(p(1), "x", options), "split-least: a fold").toThrow(/splitLeast does not fold a split tree/);
  });

  it("adds along the axis, takes the larger across it, reads kept lengths and gutters, and lets pins give down to min", () => {
    const seen = { kept: 0, pin: 0, gap: 0, handle: 0 };
    for (const c of cases(119, 400, { fixed: 0.4 })) {
      const handle = c.options.handle ?? 0;
      for (const axis of AXES) {
        const by = (node: Tree<number>, direct: boolean): number => {
          if ("pane" in node) {
            const f = c.facts.get(node.pane)!;
            if (direct && f.fixed) seen[f.fixed.keep ? "kept" : "pin"]++;
            return direct && f.fixed?.keep ? f.fixed.length : f.least;
          }
          if (node.axis !== axis) return Math.max(by(node.a, false), by(node.b, false));
          if (node.gap !== undefined) seen.gap++;
          if (handle > 0) seen.handle++;
          return by(node.a, true) + by(node.b, true) + (node.gap ?? c.options.gap ?? 0) + handle;
        };
        near(splitLeast(c.tree, axis, c.options), by(c.tree, false), "split-least: by the rule");
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `split-least: ${what}`).toBeGreaterThanOrEqual(30);
  });

  it("an area that long and wide leaves no pane under its least size", () => {
    let seen = 0;
    for (const c of cases(120, 400, { fixed: 0.25, fold: 0 })) {
      const area = box(splitLeast(c.tree, "x", c.options), splitLeast(c.tree, "y", c.options));
      const s = solve(c.tree, area, c.options);
      const walk = (node: Tree<number>, along: Axis | null): void => {
        if (!("pane" in node)) {
          walk(node.a, node.axis!);
          walk(node.b, node.axis!);
          return;
        }
        const f = c.facts.get(node.pane)!;
        for (const axis of AXES) {
          if (axis === along && f.fixed) continue;
          // Only a length a split above it decides, or the area's own.
          seen++;
          expect(s.length(node.pane, axis), `split-least: pane ${node.pane} along ${axis}`).toBeGreaterThanOrEqual(f.least - 1e-6);
        }
      };
      // A split nothing asks in keeps a ratio that may not fit: every pane asks here.
      if ([...c.facts.values()].some((f) => f.natural === 0)) continue;
      walk(c.tree, null);
    }
    expect(seen, "lengths compared").toBeGreaterThan(200);
  });
});
