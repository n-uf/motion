/**
 * The side column cap (`DockState.sideColumns` as a count): its reading (`sideColumnCap`), the targets and changes that
 * respect it, the merge past it (`mergeSideColumns(state, max?)`) and the fold order across one side's columns. The
 * clauses are quoted above each block; `scripts/side-columns-mutants.mjs` holds their red controls.
 */
import { describe, expect, it } from "vitest";
import {
  closeItem,
  dockHome,
  floatAt,
  foldItem,
  isSideColumn,
  keepItem,
  liftItem,
  markUsed,
  mergeSideColumns,
  moveTo,
  openItem,
  orientFloat,
  parseTargetId,
  raiseFloat,
  refusals,
  resetBetween,
  resetLengths,
  resizeBetween,
  resizeEdge,
  resizeFloat,
  setRailMode,
  setSide,
  sideColumnCap,
  solve,
  stops,
  targets,
  virtualEdgeId,
  type DockEdge,
  type DockState,
} from "../src";
import { closeRings, sideRings } from "../src/changes";
import { capPanel, capWindow, col } from "./side-column-cap-window";

const SIDES = ["left", "right"] as const;

/** The columns a side holds, counted here on its own: each holding an item, and each declared (not dynamic) edge. */
const held = (s: DockState, side: "left" | "right"): number => s.edges.filter((e) => e.side === side && isSideColumn(s, e) && (e.items.length > 0 || e.column !== true)).length;
const within = (s: DockState, cap: number): boolean => SIDES.every((side) => held(s, side) <= cap);

const lines = (s: DockState, id: string, side: "left" | "right") => targets(s, id, { previous: solve(s) }).filter((t) => t.place.kind === "column" && t.place.side === side);
const railStops = (s: DockState, id: string, side: "left" | "right") => targets(s, id, { previous: solve(s) }).filter((t) => t.place.kind === "rail" && t.place.side === side);
const center = (r: { x: number; y: number; width: number; height: number }) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** A declared (static) column edge, empty. */
const declared = (id: string, side: "left" | "right", ring: number): DockEdge => ({ ...col(id, side, ring, []), column: undefined });

/** States within their cap, each with the cap it declares. */
function capStates(): { name: string; s: DockState; cap: number }[] {
  const two = capWindow(1440, { sideColumns: 2, floating: true });
  const oneEach = mergeSideColumns(capWindow(1440, { sideColumns: 2, floating: true }), 1);
  const withDeclared: DockState = { ...oneEach, edges: closeRings([...oneEach.edges, declared("right-x", "right", 1)], new Set(["right"])) };
  return [
    { name: "two left columns, cap 2", s: two, cap: 2 },
    { name: "two left columns folded at 900, cap 2", s: capWindow(900, { sideColumns: 2, floating: true }), cap: 2 },
    { name: "an outer column folded by hand, cap 2", s: foldItem(two, "a", true), cap: 2 },
    { name: "one column a side, cap 1", s: mergeSideColumns(capWindow(1440, { sideColumns: 1, floating: true })), cap: 1 },
    { name: "one column a side, cap \"one\"", s: mergeSideColumns(capWindow(1440, { sideColumns: "one", floating: true })), cap: 1 },
    { name: "a declared empty column edge, cap 2", s: { ...withDeclared, sideColumns: 2 }, cap: 2 },
    { name: "two left columns, cap 3", s: capWindow(1440, { sideColumns: 3, floating: true }), cap: 3 },
  ];
}

describe("the cap", () => {
  // "From a state within the cap, every target a drag offers, once taken, and every change function the library
  // exports, gives a state where each side holds at most its cap, folded columns and declared empty ones counted. A
  // place that makes a column (a new-column line, or a rail stop that makes one) is offered on a side exactly when the
  // side would hold fewer columns than its cap with the dragged item dropped on another side. The line at a lone
  // panel's own ring is its home, not a new column, and is shown as home; next to an empty declared column it may be
  // offered as a line, which draws the panel where it is. With no cap declared, the targets are those
  // of 26.12.11."
  it("every target a drag offers, once taken, keeps each side within its cap", () => {
    for (const { name, s, cap } of capStates()) {
      expect(within(s, cap), `${name}: the state is within its cap`).toBe(true);
      for (const id of Object.keys(s.items)) {
        for (const t of targets(s, id, { previous: solve(s) })) {
          const after = t.after(center(t.hit)).state;
          expect(within(after, cap), `${name}: ${id} to ${t.id}: a target taken keeps each side within its cap`).toBe(true);
        }
      }
    }
  });

  it("every change function keeps each side within its cap", () => {
    for (const { name, s, cap } of capStates()) {
      const ids = Object.keys(s.items);
      const outs: [string, DockState][] = [];
      const acting: [string, DockState, DockState][] = [];
      for (const id of ids) {
        for (const side of SIDES)
          for (const ring of [0, 1, 2, 3, Infinity]) {
            outs.push([`moveTo ${id} column ${side} ${ring}`, moveTo(s, id, { kind: "column", side, ring })]);
            outs.push([`moveTo ${id} rail ${side} ${ring}`, moveTo(s, id, { kind: "rail", side, ring })]);
          }
        for (const e of s.edges) outs.push([`moveTo ${id} ${e.id}`, moveTo(s, id, { edge: e.id, at: 0 })]);
        outs.push([`floatAt ${id}`, floatAt(s, id)], [`liftItem ${id}`, liftItem(s, id)], [`foldItem ${id}`, foldItem(s, id, true)], [`unfold ${id}`, foldItem(s, id, false)]);
        outs.push([`markUsed ${id}`, markUsed(s, id)], [`keepItem ${id}`, keepItem(s, id, true)], [`closeItem ${id}`, closeItem(s, id)], [`openItem ${id}`, openItem(closeItem(s, id), id)]);
        // Dock from a start with every panel in a column of its own on the left: three columns there.
        const start: DockState = { ...s, edges: [col("left-0", "left", 0, ["a"]), col("left-1", "left", 1, ["b"]), col("left-2", "left", 2, ["c"]), col("left-3", "left", 3, ["d"])] };
        outs.push([`dockHome ${id}`, dockHome(s, id, start)]);
        // Changes that must act here, each on an input it changes (a call that gives its input back tests nothing).
        // Unfolded: a folded float takes no hand resize (`fitResize` refuses it).
        const floating = foldItem(floatAt(s, id), id, false);
        const other = ids.find((x) => x !== id)!;
        const under = floatAt(floating, other);
        acting.push([`raiseFloat ${id}`, under, raiseFloat(under, id)], [`orientFloat ${id}`, floating, orientFloat(floating, id, "row")]);
        acting.push([`resizeFloat ${id}`, floating, resizeFloat(floating, id, { x: 400, y: 200, width: 320, height: 420 })]);
      }
      // a and b in one column, so the dividers between them have something to trade.
      const host = s.edges.find((e) => e.items.includes("a"))!;
      // (a unfolded: a panel folded by hand has no divider)
      const shared = foldItem(host.items.includes("b") ? s : moveTo(s, "b", { edge: host.id, at: 1 }), "a", false);
      const traded = resizeBetween(shared, "a", "b", 40);
      acting.push(["resizeBetween a b", shared, traded], ["resetBetween a b", traded, resetBetween(traded, "a", "b")], [`resetLengths ${host.id}`, traded, resetLengths(traded, host.id)]);
      for (const e of s.edges) for (const side of SIDES) outs.push([`setSide ${e.id} ${side}`, setSide(s, e.id, side)]);
      for (const e of s.edges) acting.push([`resizeEdge ${e.id}`, s, resizeEdge(s, e.id, 420)]);
      // A side's rails show titles by default: set icons, then titles back from icons.
      for (const side of SIDES) {
        const icons = setRailMode(s, side, "icons");
        acting.push([`setRailMode ${side} icons`, s, icons], [`setRailMode ${side} titles`, icons, setRailMode(icons, side, "titles")]);
      }
      outs.push(["mergeSideColumns", mergeSideColumns(s)]);
      for (const [what, input, out] of acting) {
        expect(out, `${name}: ${what}: the call acts`).not.toBe(input);
        outs.push([what, out]);
      }
      for (const [what, out] of outs) expect(within(out, cap), `${name}: ${what}: a change keeps each side within its cap`).toBe(true);
    }
  });

  it("a place that makes a column (a line, or a rail stop that makes one) is offered on a side exactly when the side, the item lifted, holds fewer columns than its cap", () => {
    for (const { name, s, cap } of capStates()) {
      for (const id of Object.keys(s.items)) {
        const offered = targets(s, id, { previous: solve(s) });
        // A place the window has no room for is still offered: as a refusal on the side's line or rail edge.
        const refused = refusals(s, id, { previous: solve(s) });
        const rest = liftItem(s, id);
        for (const side of SIDES) {
          // A line on the side, as a new-column target or as home's. Every side here declares a rail, so each of its
          // rail stops (`rail:<side>:<ring>`, not home) makes a column too.
          const line =
            offered.some((t) => parseTargetId(t.id)?.kind === "column" && (t.place.kind === "column" ? t.place.side === side : t.id.startsWith(`column:${side}:`))) ||
            refused.some((r) => r.edge === virtualEdgeId("column", side));
          const stop = offered.some((t) => t.place.kind === "rail" && t.place.side === side) || refused.some((r) => r.edge === virtualEdgeId("rail", side));
          const below = held(rest, side) < cap;
          if (!below) expect(stop, `${name}: ${id} to the ${side}: a full side offers no rail stop that makes a column`).toBe(false);
          // The line at a lone panel's own ring is its home, not a new column, and is shown as home (folded into home's
          // tile, src/targets/generate.ts `sameAsHome`): that move draws the item where it is. (Beside an empty declared column
          // edge it is still offered as a line: the new column goes inside that static edge, a different state that
          // draws the same; a case for the target rule's home test, not for the cap.)
          const own = s.edges.find((e) => e.items.includes(id));
          if (own?.side === side && own.items.length === 1) {
            const ring = sideRings(s.edges, side).get(own.id)!;
            const now = solve(s).items[id]!;
            const there = solve(moveTo(s, id, { kind: "column", side, ring })).items[id]!;
            expect([there.rect, there.rail], `${name}: ${id} to the ${side}: the line at its own ring is home's tile`).toEqual([now.rect, now.rail]);
          }
          // No side-drag is left out: where the own-ring line is home's, a rail stop or another line is the place.
          expect(line || stop, `${name}: ${id} to the ${side}: a place that makes a column is offered exactly when the side is below its cap`).toBe(below);
        }
      }
    }
  });

  it("a full side offers no new-column line, and a side below its cap does", () => {
    // Two columns on the left, c dragged from the right.
    expect(lines(capWindow(1440, { sideColumns: 2 }), "c", "left"), "a full side offers no line").toEqual([]);
    expect(lines(capWindow(1440, { sideColumns: 3 }), "c", "left").length, "a side below its cap offers lines").toBe(3);
    expect(lines(capWindow(1440, { sideColumns: 2, floating: true }), "d", "right").length, "a side below its cap offers lines").toBeGreaterThan(0);
    expect(lines(capWindow(1440, { sideColumns: 2, floating: true }), "d", "left"), "a full side offers no line").toEqual([]);
    // "Move to ›" and the arrow keys read the same places.
    const full = capWindow(1440, { sideColumns: 2, floating: true });
    expect(stops(full, "d").filter((t) => (t.place.kind === "column" || t.place.kind === "rail") && t.place.side === "left"), "a full side offers no keyboard stop that makes a column").toEqual([]);
    expect(stops(full, "d").some((t) => t.place.kind === "column" && t.place.side === "right"), "a side below its cap offers a keyboard stop for a new column").toBe(true);
  });

  it("folded columns count", () => {
    // At 900 both left columns are folded to the rail by give-way.
    const s = capWindow(900, { sideColumns: 2 });
    expect(solve(s).items.a!.rail, "the outer column is folded").toBe("left");
    expect(solve(s).items.b!.rail, "the inner column is folded").toBe("left");
    expect(lines(s, "c", "left"), "folded columns count: a full side offers no line").toEqual([]);
    // Both left columns folded by hand at 1440.
    const hand = foldItem(foldItem(capWindow(1440, { sideColumns: 2 }), "a", true), "b", true);
    expect(lines(hand, "c", "left"), "folded columns count: a full side offers no line").toEqual([]);
    expect(railStops(hand, "c", "left"), "folded columns count: a full side offers no rail stop").toEqual([]);
  });

  it("a declared column edge counts, empty or not", () => {
    const base = mergeSideColumns(capWindow(1440, { sideColumns: 2 }), 1);
    const s: DockState = { ...base, edges: closeRings([...base.edges, declared("left-x", "left", 1)], new Set(["left"])) };
    expect(lines(s, "c", "left"), "an empty declared column counts: a full side offers no line").toEqual([]);
    expect(lines({ ...s, sideColumns: 3 }, "c", "left").length, "a side below its cap offers lines").toBeGreaterThan(0);
  });

  it("a column the lift empties does not count: a panel alone in its column moves past its neighbor on a full side", () => {
    const s = capWindow(1440, { sideColumns: 2 });
    expect(lines(s, "a", "left").length, "the dragged item's own column does not count").toBeGreaterThan(0);
    // Its line inside the inner column, taken: a and b swap rings.
    const inner = lines(s, "a", "left").find((t) => t.place.kind === "column" && t.place.ring === 1)!;
    const after = inner.after(center(inner.hit)).state;
    expect(after.edges.filter((e) => e.side === "left").sort((x, y) => x.ring - y.ring).map((e) => e.items), "the swap").toEqual([["b"], ["a"]]);
  });

  it("each side is counted on its own", () => {
    // One column a side, a floating panel dragged: two columns in all, under a cap of 2 each side has room.
    const s = { ...mergeSideColumns(capWindow(1440, { sideColumns: 2, floating: true }), 1), sideColumns: 2 };
    expect(lines(s, "d", "left").length, "each side is counted on its own").toBeGreaterThan(0);
    expect(lines(s, "d", "right").length, "each side is counted on its own").toBeGreaterThan(0);
  });

  it("a rail stop on a full side makes no column, and moveTo there changes nothing", () => {
    for (const w of [1440, 900]) {
      const s = capWindow(w, { sideColumns: 2 });
      expect(railStops(s, "c", "left"), `${w}: a full side offers no rail stop that makes a column`).toEqual([]);
      // With no cap the stop is there where the rail shows (900, both left columns folded); at 1440 the left side offers
      // none either way.
      if (w === 900) expect(railStops(capWindow(w), "c", "left").length, `${w}: with no cap the rail stop is there`).toBeGreaterThan(0);
      expect(moveTo(s, "c", { kind: "rail", side: "left", ring: 0 }), "moveTo a rail on a full side changes nothing").toBe(s);
      expect(moveTo(s, "c", { kind: "column", side: "left", ring: 2 }), "moveTo a column on a full side changes nothing").toBe(s);
    }
  });

  it("setSide moves no column onto a full side, and dockHome makes no column there", () => {
    const s = capWindow(1440, { sideColumns: 2 });
    expect(setSide(s, "right-0", "left"), "setSide onto a full side changes nothing").toBe(s);
    expect(held(setSide(capWindow(1440, { sideColumns: 3 }), "right-0", "left"), "left"), "setSide onto a side with room").toBe(3);
    const start: DockState = { ...s, edges: [col("left-0", "left", 0, ["a"]), col("left-1", "left", 1, ["b"]), col("left-2", "left", 2, ["c"])] };
    const docked = dockHome(s, "c", start);
    expect(held(docked, "left"), "dockHome makes no column on a full side").toBe(2);
    expect(docked.edges.find((e) => e.items.includes("c"))!.id, "c stays where it is").toBe("right-0");
  });

  it("openItem puts a closed panel back in the column it kept: the column counted while it was closed", () => {
    const s = closeItem(capWindow(1440, { sideColumns: 2 }), "b");
    expect(held(s, "left"), "a column holding only a closed panel counts").toBe(2);
    expect(lines(s, "c", "left"), "a column holding only a closed panel counts").toEqual([]);
    expect(held(openItem(s, "b"), "left"), "openItem makes no column").toBe(2);
  });

  it("with no cap declared, the targets are those of 26.12.11", () => {
    // As measured on 26.12.11: c dragged to the left offers three lines at 1440 (outside a, between, inside b); at 900,
    // with both left columns folded, one line (inside) and the rail stop.
    expect(lines(capWindow(1440), "c", "left").length, "no cap: as 26.12.11").toBe(3);
    expect(lines(capWindow(900), "c", "left").length, "no cap: as 26.12.11").toBe(1);
    expect(railStops(capWindow(900), "c", "left").length, "no cap: as 26.12.11").toBeGreaterThan(0);
    for (const w of [1440, 900])
      for (const id of ["a", "b", "c"]) {
        const ids = (s: DockState) => targets(s, id, { previous: solve(s) }).map((t) => t.id);
        expect(ids(capWindow(w, { sideColumns: Infinity })), "Infinity reads as no cap").toEqual(ids(capWindow(w)));
      }
  });
});

describe("the reading", () => {
  // "Absent or infinite: no cap. "one": 1. A whole number of 1 or more: itself. Any other number: rounded down, never
  // below 1. Not a number: 1."
  it("reads every declaration", () => {
    const cases: [number | "one" | undefined, number][] = [
      [undefined, Infinity],
      [Infinity, Infinity],
      ["one", 1],
      [1, 1],
      [2, 2],
      [5, 5],
      [0, 1],
      [-3, 1],
      [-Infinity, 1],
      [0.5, 1],
      [2.5, 2],
      [2.9, 2],
      [NaN, 1],
    ];
    for (const [v, cap] of cases) expect(sideColumnCap(v === undefined ? {} : { sideColumns: v }), `the reading of ${String(v)}`).toBe(cap);
  });
});

/** The 26.12.11 function, as it was: each side merged into its outermost column. */
function mergeAsBefore(state: DockState): DockState {
  let edges = [...state.edges];
  const sides = new Set<string>();
  for (const side of SIDES) {
    const cols = edges.filter((e) => e.side === side && isSideColumn(state, e)).sort((a, b) => a.ring - b.ring);
    if (cols.length < 2) continue;
    const [keep, ...rest] = cols;
    const merged: DockEdge = { ...keep!, items: [...keep!.items, ...rest.flatMap((e) => e.items)] };
    edges = edges.filter((e) => !rest.includes(e)).map((e) => (e === keep ? merged : e));
    sides.add(side);
  }
  return sides.size === 0 ? state : { ...state, edges: closeRings(edges, sides) };
}

/** Four columns on the left and three on the right, two items in some, listed out of ring order, a static edge outside. */
function many(sideColumns?: number): DockState {
  const ids = ["a1", "a2", "b1", "c1", "c2", "d1", "e1", "f1", "f2", "g1"];
  const base = capWindow(1600);
  return {
    ...base,
    items: {
      ...Object.fromEntries(ids.map((id, i) => [id, { ...capPanel(id, i + 1), ...(id === "b1" ? { kept: true } : {}) }])),
      marks: { id: "marks", kind: "marks", used: 0, fixed: true, forms: { column: [] } },
    },
    edges: [
      { id: "left-bar", side: "left", ring: 0, accepts: ["tool"], items: [], cross: { min: 30, max: 30, rail: 30 }, compact: true },
      col("left-2", "left", 3, ["c1", "c2"]),
      col("left-0", "left", 1, ["a1", "a2"]),
      col("left-3", "left", 4, ["d1"]),
      col("left-1", "left", 2, ["b1"]),
      // An anchor inside the columns: it takes nothing, so it is no column, and its ring closes up behind the merge.
      { id: "left-anchor", side: "left", ring: 5, accepts: [], items: ["marks"], cross: { min: 40, max: 40, rail: 40 } },
      col("right-0", "right", 0, ["e1"]),
      { ...col("right-1", "right", 1, ["f1", "f2"]), size: 420 },
      col("right-2", "right", 2, ["g1"]),
    ],
    ...(sideColumns !== undefined ? { sideColumns } : {}),
  };
}
const sideOf = (s: DockState, side: "left" | "right") =>
  s.edges
    .filter((e) => e.side === side)
    .sort((a, b) => a.ring - b.ring)
    .map((e) => [e.id, e.ring, e.items]);

describe("the merge", () => {
  // "After `mergeSideColumns(state, max)` each side holds at most `max` columns. The `max − 1` outermost are unchanged.
  // Every item is there exactly once and unchanged. In the merged column its own items come first, then the others' by
  // ring, each column's order kept. A side within `max` is unchanged. Merging again changes nothing, and merging to 2
  // then to 1 equals merging to 1. With `max` left out it is the declared cap, or 1 with none. With `max` 1 the result
  // equals the 26.12.11 function's on every state."
  it("keeps the max − 1 outermost, fills the max-th by ring, closes the rings", () => {
    const m = mergeSideColumns(many(), 2);
    expect(sideOf(m, "left"), "the merged side").toEqual([
      ["left-bar", 0, []],
      ["left-0", 1, ["a1", "a2"]],
      ["left-1", 2, ["b1", "c1", "c2", "d1"]],
      ["left-anchor", 3, ["marks"]],
    ]);
    expect(sideOf(m, "right"), "the right side merged too").toEqual([
      ["right-0", 0, ["e1"]],
      ["right-1", 1, ["f1", "f2", "g1"]],
    ]);
  });

  it("holds the clause on every max", () => {
    for (const s of [many(), many(2), capWindow(1440), capWindow(1440, { sideColumns: 2 })]) {
      for (const max of [1, 2, 3, 4, 5]) {
        const m = mergeSideColumns(s, max);
        for (const side of SIDES) {
          const before = s.edges.filter((e) => e.side === side && isSideColumn(s, e)).sort((a, b) => a.ring - b.ring);
          const after = m.edges.filter((e) => e.side === side && isSideColumn(m, e)).sort((a, b) => a.ring - b.ring);
          expect(after.length, `max ${max} ${side}: each side holds at most max columns`).toBe(Math.min(max, before.length));
          if (before.length <= max) {
            expect(after.map((e) => [e.id, e.items, e.size]), `max ${max} ${side}: a side within max is unchanged`).toEqual(before.map((e) => [e.id, e.items, e.size]));
            continue;
          }
          for (let i = 0; i < max - 1; i++) expect(after[i]!.items, `max ${max} ${side}: the max − 1 outermost are unchanged`).toEqual(before[i]!.items);
          expect(after[max - 1]!.id, `max ${max} ${side}: the merged column keeps its id`).toBe(before[max - 1]!.id);
          expect(after[max - 1]!.size, `max ${max} ${side}: the merged column keeps its size`).toBe(before[max - 1]!.size);
          expect(after[max - 1]!.items, `max ${max} ${side}: its own items first, then the others' by ring`).toEqual(before.slice(max - 1).flatMap((e) => e.items));
          const rings = m.edges.filter((e) => e.side === side).map((e) => e.ring).sort((a, b) => a - b);
          expect(rings, `max ${max} ${side}: the rings are closed up`).toEqual(rings.map((_, i) => i));
        }
        const all = m.edges.flatMap((e) => e.items);
        expect([...all].sort(), `max ${max}: every item is there exactly once`).toEqual(s.edges.flatMap((e) => e.items).sort());
        expect(m.items, `max ${max}: no item changes, its used and kept included`).toBe(s.items);
        expect(mergeSideColumns(m, max), `max ${max}: merging again changes nothing`).toBe(m);
      }
      expect(mergeSideColumns(mergeSideColumns(s, 2), 1), "merging to 2 then to 1 equals merging to 1").toEqual(mergeSideColumns(s, 1));
    }
  });

  it("max left out is the declared cap, or 1 with none", () => {
    expect(mergeSideColumns(many(2)), "max left out: the declared cap").toEqual(mergeSideColumns(many(2), 2));
    expect(mergeSideColumns(many(3)), "max left out: the declared cap").toEqual(mergeSideColumns(many(3), 3));
    expect(mergeSideColumns(many()), "max left out: 1 with none declared").toEqual(mergeSideColumns(many(), 1));
    const two = capWindow(1440, { sideColumns: 2 });
    expect(mergeSideColumns(two), "a stored two-column layout under a cap of 2 is unchanged").toBe(two);
  });

  it("max is read as the cap is", () => {
    expect(mergeSideColumns(many(), 2.9), "max 2.9 reads as 2").toEqual(mergeSideColumns(many(), 2));
    expect(mergeSideColumns(many(), 0), "max 0 reads as 1").toEqual(mergeSideColumns(many(), 1));
    expect(mergeSideColumns(many(), NaN), "max NaN reads as 1").toEqual(mergeSideColumns(many(), 1));
    const s = many();
    expect(mergeSideColumns(s, Infinity), "max Infinity merges nothing").toBe(s);
  });

  it("with max 1 it equals the 26.12.11 function on every state", () => {
    for (const s of [many(), many(2), capWindow(1440), capWindow(900, { sideColumns: 2 }), mergeSideColumns(capWindow(1440), 1)]) {
      expect(mergeSideColumns(s, 1), "max 1: as 26.12.11").toEqual(mergeAsBefore(s));
    }
  });

  it("the merged column is drawn as wide as its widest open item where no size is set, at its size where one is", () => {
    // a (300) and b (350) merged into a's column, which has no size: it draws 350, as b asks.
    const m = mergeSideColumns(capWindow(1440), 1);
    const l = solve(m);
    expect(l.items.a!.rect.width, "no size: the merged column draws its widest open item's width").toBe(350);
    expect(l.items.b!.rect.width, "no size: the merged column draws its widest open item's width").toBe(350);
    // With a size set on the kept column, it keeps it.
    const sized: DockState = { ...capWindow(1440), edges: capWindow(1440).edges.map((e) => (e.id === "left-0" ? { ...e, size: 300 } : e)) };
    expect(solve(mergeSideColumns(sized, 1)).items.b!.rect.width, "a size set: the merged column keeps it").toBe(300);
  });
});

describe("the fold order", () => {
  // "Across the columns of one side, the fold order is the give-way order; the cap adds nothing."
  it("the inner column, used longest ago, folds first: at 1219, then the right at 971, the outer at 723", () => {
    const used = { a: 4, b: 2, c: 3 };
    const folds: Record<string, number> = {};
    let previous: ReturnType<typeof solve> | undefined;
    for (let w = 1440; w >= 700; w--) {
      const l = solve(capWindow(w, { used, sideColumns: 2 }), previous ? { previous } : {});
      for (const id of ["a", "b", "c"]) if (l.items[id]?.rail && folds[id] === undefined) folds[id] = w;
      previous = l;
    }
    expect(folds, "the fold order follows use across one side's columns").toEqual({ b: 1219, c: 971, a: 723 });
  });
});
