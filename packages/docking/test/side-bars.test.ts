/**
 * Property tests for dynamic vertical side bars (`DockState.sideBars`, `DockEdge.sideBar`, `SideBarPlace`):
 * - P-B1: boundary enumeration (`0`, `1`, `2+`, static & dynamic `isSideColumn`), deduplication, `home` collapse, and `stay` lifecycle;
 * - P-B2: interleaved ring order, `columnFloor` / `sideBarFloor`, `outsideInset` non-hoisting, and give-way (`chromeWidth` / `columnRoom`);
 * - P-B3: ownership beside `not-accepted` columns (`gutter = 0`), hand rule (0001), one-layout (0003), marks (0002), solo-bar sliding `home`, refusals, and non-compact `isSideBar` alignment;
 * - P-B4: `storeDockState` / `readDockState` interleaved round-trip, `v: 1` compatibility, and lenient malformed handling.
 */
import { describe, expect, it } from "vitest";
import { overlaps, rect } from "@n-uf/placement";
import type { StackForm } from "@n-uf/placement/stack";
import {
  closeItem,
  dockDrag,
  dockHome,
  foldItem,
  homeFor,
  isOutsideSideBar,
  isSideBar,
  isSideColumn,
  lanes,
  liftItem,
  mergeSideColumns,
  moveTo,
  openItem,
  parseTargetId,
  placeTargetId,
  readDockState,
  refusals,
  solve,
  stops,
  storeDockState,
  targetId,
  targets,
  virtualEdgeId,
  type DockEdge,
  type DockItem,
  type DockState,
  type SideBarTemplate,
} from "../src";
import { isReservedEdgeId } from "../src/targets/ids";
import { cutsByHalves } from "../src/aim";

const PANEL_FORMS: readonly StackForm[] = [
  { kind: "open", main: { min: 140, natural: 300, grows: true }, cross: { natural: 260, min: 180 } },
  { kind: "header", main: { min: 32, natural: 32 }, cross: { natural: 260, min: 32 } },
  { kind: "rail", main: { min: 36, natural: 36 }, cross: { natural: 32 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 32 } },
];

const GROUP_COL_FORMS: readonly StackForm[] = [
  { kind: "icons", main: { min: 120, natural: 120 }, cross: { natural: 40, min: 40 } },
  { kind: "fold", main: { min: 36, natural: 36 }, cross: { natural: 40, min: 40 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 40 } },
];

const GROUP_ROW_FORMS: readonly StackForm[] = [
  { kind: "row", main: { min: 120, natural: 160 }, cross: { natural: 36, min: 36 } },
  { kind: "icons", main: { min: 80, natural: 80 }, cross: { natural: 36, min: 36 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 36 } },
];

const NON_COMPACT_COL_FORMS: readonly StackForm[] = [
  { kind: "wrap", main: { min: 120, natural: 120 }, cross: { natural: 52, min: 52 } },
  { kind: "fold", main: { min: 36, natural: 36 }, cross: { natural: 52, min: 52 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 52 } },
];

const THICK_COL_FORMS: readonly StackForm[] = [
  { kind: "wrap", main: { min: 120, natural: 120 }, cross: { natural: 90, min: 90 } },
  { kind: "menu", main: { min: 28, natural: 28 }, cross: { natural: 32 } },
];

const COL_TEMPLATE = { accepts: ["panel"], cross: { min: 180, max: 420, rail: 32 }, gap: 8 };
const BAR_TEMPLATE: SideBarTemplate = {
  accepts: ["group"],
  cross: { min: 40, max: 56, rail: 40 },
  gap: 8,
  pad: { start: 8, end: 8 },
  menu: { main: 28 },
};

const panel = (id: string, used: number, extra: Partial<DockItem> = {}): DockItem => ({
  id,
  kind: "panel",
  used,
  forms: { column: PANEL_FORMS },
  ...extra,
});

const group = (id: string, used: number, extra: Partial<DockItem> = {}): DockItem => ({
  id,
  kind: "group",
  used,
  forms: { row: GROUP_ROW_FORMS, column: GROUP_COL_FORMS },
  ...extra,
});

function makeWindow(opts: {
  width?: number;
  height?: number;
  gutter?: number;
  inset?: number;
  edges: readonly DockEdge[];
  items: Readonly<Record<string, DockItem>>;
  columns?: DockState["columns"];
  rails?: DockState["rails"];
  sideBars?: DockState["sideBars"];
  sideColumns?: DockState["sideColumns"];
  contentMin?: DockState["contentMin"];
  keepClear?: DockState["keepClear"];
}): DockState {
  const ins = opts.inset ?? 12;
  return {
    stage: rect(0, 0, opts.width ?? 1440, opts.height ?? 800),
    edges: opts.edges,
    items: opts.items,
    floats: [],
    floatKinds: ["panel", "group"],
    ...(opts.columns !== undefined ? { columns: opts.columns } : { columns: { left: COL_TEMPLATE, right: COL_TEMPLATE } }),
    ...(opts.rails !== undefined ? { rails: opts.rails } : { rails: { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } } }),
    sideBars: opts.sideBars ?? { left: BAR_TEMPLATE, right: BAR_TEMPLATE },
    ...(opts.sideColumns !== undefined ? { sideColumns: opts.sideColumns } : {}),
    contentMin: opts.contentMin ?? { width: 320, height: 240, chromeWidth: 220 },
    inset: { top: ins, right: ins, bottom: ins, left: ins },
    gutter: opts.gutter ?? 8,
    ...(opts.keepClear ? { keepClear: opts.keepClear } : {}),
  };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("P-B1: vertical side-bar boundary enumeration, deduplication, home collapse, and stay lifecycle", () => {
  it("round-trips sideBar target ids, virtualEdgeId, and reserves sideBar:<side>", () => {
    for (const side of ["left", "right"] as const) {
      expect(virtualEdgeId("sideBar", side)).toBe(`sideBar:${side}`);
      expect(isReservedEdgeId(`sideBar:${side}`)).toBe(true);
      for (const ring of [0, 1, 2, 5]) {
        const id = targetId({ kind: "sideBar", side, ring });
        expect(id).toBe(`sideBar:${side}:${ring}`);
        expect(parseTargetId(id)).toEqual({ kind: "sideBar", side, ring });
        expect(placeTargetId({ kind: "sideBar", side, ring }, "g1")).toBe(id);
      }
    }
  });

  it("enumerates exact vertical boundaries for 0, 1, and 2+ open columns (>= 30 cases per count) and leaves top/bottom unchanged", () => {
    const rng = seeded(101);
    for (const colCount of [0, 1, 2, 3]) {
      let checked = 0;
      for (let i = 0; i < 32; i++) {
        const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
        const isStatic = i % 3 === 0;
        const gutter = [0, 4, 8, 12][i % 4]!;
        const width = 1280 + Math.floor(rng() * 320);
        const items: Record<string, DockItem> = { g1: group("g1", 10) };
        const edges: DockEdge[] = [
          { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
          { id: "bottom", side: "bottom", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
        ];
        for (let c = 0; c < colCount; c++) {
          const pid = `p${c}`;
          items[pid] = panel(pid, c + 1);
          edges.push({
            id: isStatic ? `static-${side}-${c}` : `${side}-${c}`,
            side,
            ring: c,
            accepts: ["panel"],
            items: [pid],
            cross: { min: 180, max: 320, rail: 32 },
            gap: 8,
            ...(isStatic ? {} : { column: true }),
          });
        }
        const s = makeWindow({
          width,
          gutter,
          edges,
          items,
          columns: isStatic ? undefined : { left: COL_TEMPLATE, right: COL_TEMPLATE },
          rails: isStatic ? undefined : { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } },
        });
        const ts = targets(s, "g1");
        const sideBarTs = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === side);
        expect(sideBarTs.length, `colCount=${colCount} case=${i}`).toBe(colCount + 1);
        // Stops include one clean entry per boundary; no top/bottom sideBar targets ever exist.
        const st = stops(s, "g1").filter((t) => t.place.kind === "sideBar" && t.place.side === side);
        expect(st.length).toBe(colCount + 1);
        expect(ts.some((t) => t.place.kind === "sideBar" && (t.place.side as string) !== "left" && (t.place.side as string) !== "right")).toBe(false);
        // Every offered boundary lands drawn on the right side at the expected ring.
        const expectedRings = Array.from({ length: colCount + 1 }, (_, r) => r);
        expect(sideBarTs.map((t) => (t.place as { ring: number }).ring).sort((a, b) => a - b)).toEqual(expectedRings);
        checked++;
      }
      expect(checked).toBeGreaterThanOrEqual(30);
    }
  });

  it("deduplicates boundaries occupied in rest by static outer bars and occupied dynamic seam bars, while ignoring hidden edges and showIn targets", () => {
    const base = makeWindow({
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
        { id: "static-outer", side: "left", ring: 0, accepts: ["group"], items: [], cross: { min: 40, max: 56, rail: 40 }, compact: true },
        { id: "left-0", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 320, rail: 32 } },
        { id: "left-bar-0", side: "left", ring: 2, sideBar: true, accepts: ["group"], items: ["g2"], cross: { min: 40, max: 56, rail: 40 } },
        { id: "left-1", side: "left", ring: 3, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 320, rail: 32 } },
        // Hidden dynamic side bar at inner ring should not suppress visible inner boundary.
        { id: "hidden-bar", side: "left", ring: 4, sideBar: true, hidden: true, showIn: "left-bar-0", accepts: ["group"], items: ["g3"], cross: { min: 40, max: 56, rail: 40 } },
      ],
      items: {
        g1: group("g1", 10),
        g2: group("g2", 5),
        g3: group("g3", 4),
        p0: panel("p0", 1),
        p1: panel("p1", 2),
      },
    });
    const ts = targets(base, "g1");
    const leftSideBarTs = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === "left");
    // Outer suppressed by static-outer, seam suppressed by occupied left-bar-0; only inner remains.
    expect(leftSideBarTs.map((t) => t.id)).toEqual(["sideBar:left:4"]);
    // showIn lending to dynamic sideBar: true is ignored.
    const layout = solve(base);
    expect(layout.notes.some((n) => n.code === "show-in-ignored" && n.edge === "hidden-bar")).toBe(true);
    expect(layout.items.g3).toBeUndefined();
  });

  it("collapses a lone item's vanished dynamic side bar to home in targets() with no duplicate non-home sideBar target", () => {
    for (const barId of ["left-bar-0", "left-bar-2"]) {
      const s = makeWindow({
        edges: [
          { id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
          { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 320, rail: 32 } },
          { id: barId, side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 } },
          { id: "left-1", side: "left", ring: 2, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 320, rail: 32 } },
        ],
        items: { g1: group("g1", 10), p0: panel("p0", 1), p1: panel("p1", 2) },
      });
      const ts = targets(s, "g1");
      // Seam ring 1 is g1's own place and must collapse to home:<g1>, leaving only outer (ring 0) and inner (ring 2).
      const leftNonHome = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === "left");
      expect(leftNonHome.map((t) => t.id).sort(), `lone-item home collapse (${barId})`).toEqual(["sideBar:left:0", "sideBar:left:2"]);
      expect(ts.some((t) => t.id === "home:g1" && t.place.kind === "home"), `home target (${barId})`).toBe(true);
      expect(stops(s, "g1").some((t) => t.id === "sideBar:left:1"), `stops exclude home (${barId})`).toBe(false);
    }
  });

  it("keeps dynamic side bars visible under stay (close, fold, auto give-way, prune, mergeSideColumns) without consuming sideColumnCap", () => {
    let cases = 0;
    for (let i = 0; i < 32; i++) {
      const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
      const cap = (i % 3) + 1;
      const base = makeWindow({
        width: 1440,
        sideColumns: cap,
        edges: [
          { id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
          { id: `${side}-bar-0`, side, ring: 0, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 } },
          { id: `${side}-0`, side, ring: 1, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 320, rail: 32 } },
          { id: `${side}-bar-1`, side, ring: 2, sideBar: true, accepts: ["group"], items: ["g2"], cross: { min: 40, max: 56, rail: 40 } },
          { id: `${side}-1`, side, ring: 3, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 320, rail: 32 } },
        ],
        items: { g1: group("g1", 10), g2: group("g2", 9), p0: panel("p0", 1), p1: panel("p1", 2), p2: panel("p2", 3) },
      });
      // Dynamic side bars are side bars, never side columns.
      const bar0 = base.edges.find((e) => e.id === `${side}-bar-0`)!;
      expect(isSideBar(base, bar0), "dynamic side bar isSideBar").toBe(true);
      expect(isSideColumn(base, bar0), "dynamic side bar is not sideColumn").toBe(false);
      // 1. closeItem keeps both dynamic side bars visible; openItem restores p0 between them.
      const closed = closeItem(base, "p0");
      const lClosed = solve(closed);
      expect(lClosed.items.g1?.edge).toBe(`${side}-bar-0`);
      expect(lClosed.items.g2?.edge).toBe(`${side}-bar-1`);
      expect(lClosed.items.g1?.floating).toBeFalsy();
      const reopened = openItem(closed, "p0");
      expect(reopened.edges.find((e) => e.id === `${side}-0`)?.ring).toBe(1);
      // 2. foldItem keeps both dynamic side bars visible; unfolding restores p0 between them.
      const folded = foldItem(base, "p0", true);
      const lFolded = solve(folded);
      expect(lFolded.items.g1?.edge).toBe(`${side}-bar-0`);
      expect(lFolded.items.g2?.edge).toBe(`${side}-bar-1`);
      expect(lFolded.edges[`${side}-bar-0`]?.folded).toBeUndefined();
      // 3. Auto give-way on narrow stage folds panels, never dynamic side bars.
      const narrow = { ...base, stage: rect(0, 0, 560, 800) };
      const lNarrow = solve(narrow);
      expect(lNarrow.items.g1?.edge).toBe(`${side}-bar-0`);
      expect(lNarrow.items.g2?.edge).toBe(`${side}-bar-1`);
      expect(lNarrow.items.g1?.rail).toBeUndefined();
      // 4. Pruning p0 between g1 and g2 keeps both dynamic side bars separate and visible (no auto-merge).
      const pruned = liftItem(base, "p0");
      expect(pruned.edges.some((e) => e.id === `${side}-0`)).toBe(false);
      expect(pruned.edges.find((e) => e.id === `${side}-bar-0`)?.items).toEqual(["g1"]);
      expect(pruned.edges.find((e) => e.id === `${side}-bar-1`)?.items).toEqual(["g2"]);
      // 5. Lifting the last item from a dynamic side bar prunes it and closes rings.
      const liftedBar = liftItem(base, "g1");
      expect(liftedBar.edges.some((e) => e.id === `${side}-bar-0`)).toBe(false);
      expect(liftedBar.edges.filter((e) => e.side === side).map((e) => e.ring).sort((a, b) => a - b)).toEqual([0, 1, 2]);
      // 6. mergeSideColumns(base, 1) leaves both dynamic side bars intact and merges only panel columns.
      const merged = mergeSideColumns(base, 1);
      expect(merged.edges.find((e) => e.id === `${side}-bar-0`)?.items).toEqual(["g1"]);
      expect(merged.edges.find((e) => e.id === `${side}-bar-1`)?.items).toEqual(["g2"]);
      expect(merged.edges.filter((e) => e.side === side && isSideColumn(merged, e)).length).toBe(1);
      // 7. sideColumnCap ignores dynamic side bars: with cap === 1 and 0 columns + 2 dynamic side bars, a new panel column is still allowed.
      const onlyBars = moveTo(liftItem(liftItem(base, "p0"), "p1"), "p2", { kind: "column", side, ring: 0 });
      expect(onlyBars.edges.some((e) => e.column === true && e.items.includes("p2"))).toBe(true);
      cases++;
    }
    expect(cases).toBeGreaterThanOrEqual(30);
  });

  it("supports homeFor and dockHome for dynamic side bars preserving side, ring, zone, and space", () => {
    const start = makeWindow({
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
        { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 320, rail: 32 } },
        { id: "left-bar-0", side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 } },
      ],
      items: { g1: group("g1", 10, { align: "end", space: 140 }), p0: panel("p0", 1) },
    });
    const movedAway = moveTo(start, "g1", { edge: "top", zone: "start", at: 0 });
    expect(movedAway.edges.some((e) => e.id === "left-bar-0")).toBe(false);
    const place = homeFor(movedAway, "g1", start);
    expect(place).toEqual({ kind: "sideBar", side: "left", ring: 1, zone: "end", space: 140 });
    const restored = dockHome(movedAway, "g1", start);
    const bar = restored.edges.find((e) => e.sideBar === true);
    expect(bar?.ring).toBe(1);
    expect(restored.items.g1?.align).toBe("end");
    expect(restored.items.g1?.space).toBe(140);
  });
});

describe("P-B2: interleaved ring order, columnFloor/sideBarFloor, outsideInset non-hoisting, and give-way", () => {
  it("allows inserting a dynamic panel column outer to a dynamic side bar (columnFloor) and a dynamic side bar outer to a static panel column (sideBarFloor)", () => {
    const s1 = makeWindow({
      edges: [
        { id: "anchor-l", side: "left", ring: 0, accepts: [], items: ["a0"], cross: { min: 32, max: 32, rail: 32 }, outsideInset: true },
        { id: "left-bar-0", side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 } },
      ],
      items: {
        a0: { id: "a0", kind: "anchor", fixed: true, used: 1, forms: { column: [{ kind: "rail", main: { min: 40, natural: 40 }, cross: { natural: 32 } }] } },
        g1: group("g1", 2),
        p0: panel("p0", 3),
      },
    });
    // columnFloor must stop at left-bar-0 (ring 1), allowing p0 to dock at ring 1 outer to left-bar-0 (pushing left-bar-0 to ring 2).
    const afterCol = moveTo(s1, "p0", { kind: "column", side: "left", ring: 1 });
    expect(afterCol.edges.find((e) => e.items.includes("p0"))?.ring, "columnFloor outer to dynamic sideBar").toBe(1);
    expect(afterCol.edges.find((e) => e.id === "left-bar-0")?.ring).toBe(2);
    expect(afterCol.edges.find((e) => e.id === "anchor-l")?.ring).toBe(0);

    // sideBarFloor must stop at static panel column (ring 0), allowing g1 to dock at ring 0 outer to it.
    const s2 = makeWindow({
      columns: undefined,
      rails: undefined,
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        { id: "static-col", side: "left", ring: 0, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 320, rail: 32 } },
      ],
      items: { g1: group("g1", 2), p0: panel("p0", 1) },
    });
    const afterBar = moveTo(s2, "g1", { kind: "sideBar", side: "left", ring: 0 });
    expect(afterBar.edges.find((e) => e.sideBar === true)?.ring).toBe(0);
    expect(afterBar.edges.find((e) => e.id === "static-col")?.ring).toBe(1);
  });

  it("never hoists seam or inner dynamic outsideInset side bars and accounts for height, gutter, and chromeWidth accurately (>= 30 interleaved states)", () => {
    const outTpl: SideBarTemplate = { ...BAR_TEMPLATE, outsideInset: true };
    const inset = 16;
    const gutter = 10;
    let checked = 0;
    for (let i = 0; i < 36; i++) {
      const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
      const outside = i % 3 !== 0;
      const barPos = i % 3; // 0 = outer, 1 = seam, 2 = inner
      const foldFirst = i % 4 === 0;
      const wide = i % 5 !== 0;
      const edges: DockEdge[] = [];
      const items: Record<string, DockItem> = {
        p0: panel("p0", 1, foldFirst ? { from: 1 } : {}),
        p1: panel("p1", 2),
        g1: group("g1", 3),
      };
      const barEdge: DockEdge = {
        id: `${side}-bar-0`,
        side,
        ring: barPos,
        sideBar: true,
        accepts: ["group"],
        items: ["g1"],
        cross: { min: 40, max: 56, rail: 40 },
        ...(outside ? { outsideInset: true } : {}),
      };
      const col0: DockEdge = { id: `${side}-0`, side, ring: barPos === 0 ? 1 : 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 180, max: 240, rail: 32 } };
      const col1: DockEdge = { id: `${side}-1`, side, ring: barPos === 2 ? 1 : 2, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 180, max: 240, rail: 32 } };
      edges.push(barEdge, col0, col1);
      const s = makeWindow({
        width: wide ? 1200 : 720,
        height: 800,
        inset,
        gutter,
        edges,
        items,
        sideBars: { left: outside ? outTpl : BAR_TEMPLATE, right: outside ? outTpl : BAR_TEMPLATE },
      });
      const layout = solve(s);
      const barLayout = layout.edges[barEdge.id]!;
      const expectedOutside = outside && barPos === 0;
      expect(isOutsideSideBar(s, barEdge), `case ${i}`).toBe(expectedOutside);
      if (expectedOutside) {
        // Outermost with outsideInset: full stage height, flush at stage edge.
        expect(barLayout.rect.y, `case ${i} outside y`).toBe(0);
        expect(barLayout.rect.height, `case ${i} outside height`).toBe(800);
      } else {
        // Seam or inner (even if outsideInset: true, or inward of a folded column): inside inset, column height, with gutter!
        expect(barLayout.rect.y, `case ${i} inside y`).toBe(inset);
        expect(barLayout.rect.height, `case ${i} inside height`).toBe(800 - 2 * inset);
      }
      // Drawn x-order of visible non-folded edges matches ring order.
      const drawnOnSide = [barEdge, col0, col1]
        .filter((e) => (layout.edges[e.id]?.cross ?? 0) > 0 && !layout.edges[e.id]?.folded)
        .sort((a, b) => a.ring - b.ring);
      for (let k = 1; k < drawnOnSide.length; k++) {
        const prev = layout.edges[drawnOnSide[k - 1]!.id]!.rect;
        const curr = layout.edges[drawnOnSide[k]!.id]!.rect;
        if (side === "left") expect(prev.x + prev.width, `case ${i} x-order`).toBeLessThanOrEqual(curr.x + 1e-6);
        else expect(curr.x + curr.width, `case ${i} x-order`).toBeLessThanOrEqual(prev.x + 1e-6);
      }
      checked++;
    }
    expect(checked).toBeGreaterThanOrEqual(30);

    // Explicit chromeWidth + gutter check for a seam dynamic bar with outsideInset: true:
    // Seam bar (40 px + 10 px gutter = 50 px) must count + gutter in chrome and used width.
    // Stage width = 2*12(inset) + 200(col0) + 10(g) + 40(bar) + 10(g) + 320(content) = 604 px -> with chromeWidth 270 (allowance 50),
    // content = 320 - 50 = 270 fits at width = 554 px without shrinking col0!
    const exact = makeWindow({
      width: 554,
      height: 800,
      inset: 12,
      gutter: 10,
      contentMin: { width: 320, height: 240, chromeWidth: 270 },
      sideBars: { left: outTpl },
      edges: [
        { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 180, max: 200, rail: 32 } },
        { id: "left-bar-0", side: "left", ring: 1, sideBar: true, outsideInset: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 40, rail: 40 } },
      ],
      items: {
        p0: panel("p0", 1, { forms: { column: [{ kind: "open", main: { min: 140, natural: 300, grows: true }, cross: { natural: 200, min: 180 } }] } }),
        g1: group("g1", 2),
      },
    });
    const lExact = solve(exact);
    // Available area = 554 - 24 = 530. col0(200) + g(10) + bar(40) + g(10) = 260 -> content = 270 === chromeWidth (no shrink, no content-narrow!).
    expect(lExact.edges["left-bar-0"]!.rect.y).toBe(12);
    expect(lExact.edges["left-bar-0"]!.rect.height).toBe(776);
    expect(lExact.edges["left-0"]!.cross).toBe(200);
    expect(lExact.content.width).toBe(270);
    expect(lExact.notes.some((n) => n.code === "column-shrunk" || n.code === "content-narrow")).toBe(false);
    // One px narrower (553) must shrink col0 by 1 px because bar's gutter IS counted in used.
    const lTight = solve({ ...exact, stage: rect(0, 0, 553, 800) });
    expect(lTight.edges["left-0"]!.cross).toBe(199);
  });
});

describe("P-B3: ownership, hand rule (0001), one-layout (0003), marks (0002), solo-bar sliding home, refusals, and non-compact side bars", () => {
  it("preserves full symmetric >= 12x24 seam and inner hits at gutter = 0 beside not-accepted columns without overlapping refusals or rails", () => {
    for (const gutter of [0, 8, 12]) {
      for (const side of ["left", "right"] as const) {
        const s = makeWindow({
          gutter,
          edges: [
            { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
            { id: `${side}-0`, side, ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
            { id: `${side}-1`, side, ring: 1, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
          ],
          items: { g1: group("g1", 10), p0: panel("p0", 1), p1: panel("p1", 2) },
        });
        const ts = targets(s, "g1");
        const rs = refusals(s, "g1");
        const sbTs = ts.filter((t) => t.place.kind === "sideBar" && t.place.side === side);
        expect(sbTs.length, `gutter=${gutter} side=${side}`).toBe(3);
        for (const t of sbTs) {
          expect(t.hit.width, `${t.id} gutter=${gutter} width`).toBeGreaterThanOrEqual(12 - 1e-6);
          expect(t.hit.height, `${t.id} gutter=${gutter} height`).toBeGreaterThanOrEqual(24 - 1e-6);
          for (const r of rs) {
            for (const rh of r.hits ?? [r.hit]) {
              for (const th of t.hits ?? [t.hit]) {
                expect(overlaps(th, rh), `${t.id} overlaps refusal ${r.id}`).toBe(false);
              }
            }
          }
        }
        // Seam lane in lanes() also keeps full >= 12 px hit width at gutter = 0.
        const reg = lanes(s, "g1");
        const seamLane = reg.lanes.find((l) => l.id === `sideBar:${side}:${side}-1`)!;
        expect(seamLane).toBeDefined();
        expect(Math.max(...seamLane.hits.map((h) => h.width)), `seam lane hit width gutter=${gutter}`).toBeGreaterThanOrEqual(12 - 1e-6);
      }
    }
    // Drawn rail always owns its rect against sideBarLine.
    const withRail = makeWindow({
      gutter: 0,
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
        { id: "left-1", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
      ],
      items: { g1: group("g1", 10), p0: panel("p0", 1, { from: 1 }), p1: panel("p1", 2) },
    });
    const lRail = solve(withRail);
    const railRect = lRail.rails.left!.rect;
    for (const t of targets(withRail, "g1").filter((x) => x.place.kind === "sideBar" && x.place.side === "left")) {
      for (const h of t.hits ?? [t.hit]) expect(overlaps(h, railRect), `${t.id} overlaps drawn rail`).toBe(false);
    }
  });

  it("slides and pitches along full vertical height honoring Decision 0001 hand rule, Decision 0003 one-layout, and Decision 0002 marks (>= 40 drags)", () => {
    let drags = 0;
    for (const gutter of [0, 8]) {
      for (const mode of ["free", "pitched"] as const) {
        for (const emptyLanes of ["real", "edge"] as const) {
          const s = makeWindow({
            gutter,
            height: 800,
            edges: [
              { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
              { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
              { id: "left-1", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
            ],
            items: { g1: group("g1", 10), p0: panel("p0", 1), p1: panel("p1", 2) },
          });
          const prev = solve(s);
          const drag = dockDrag(s, "g1", { previous: prev, stretchPositions: mode, emptyLanes });
          const sbLanes = drag.regions.lanes.filter((l) => l.id.startsWith("sideBar:left:"));
          expect(sbLanes.length).toBe(3);
          for (const lane of sbLanes) {
            if (mode === "free") {
              expect(lane.spots.length).toBe(1);
              const spot = lane.spots[0]!;
              expect(spot.slide, "virtual sideBarLine sliding spot").toBeDefined();
              expect(spot.slide!.to - spot.slide!.from).toBeGreaterThan(400);
              // Test pointer positions along the full height (including y = 600).
              for (const py of [80, 240, 400, 600, 720]) {
                const pt = { x: lane.hits[0]!.x + lane.hits[0]!.width / 2, y: py };
                const held = { kind: "spot" as const, spot: spot.id, point: pt };
                const res = drag.after(held);
                expect(res.landing).not.toBeNull();
                // Decision 0001: landing stays within 48 px of pointer across the full height.
                const cy = res.landing!.y + res.landing!.height / 2;
                expect(Math.abs(cy - py), `${lane.id} py=${py}`).toBeLessThanOrEqual(48 + 1);
                // Decision 0003: one-layout parity with solve(after.state, { previous }).
                const reSolved = solve(res.state, { previous: prev });
                expect(res.layout.items.g1!.rect).toEqual(reSolved.items.g1!.rect);
                // Room open: guides show :before/:after free-room boxes and zero mark over held landing.
                const openGuides = drag.guides({ held, room: true, guides: [{ lane: lane.id, held }] });
                for (const m of openGuides) {
                  expect(overlaps(m.rect, res.landing!), `${lane.id} mark overlaps landing`).toBe(false);
                }
                // Outline (room: false): held mark is dropped via notHeld.
                const outlineGuides = drag.guides({ held, room: false, guides: [{ lane: lane.id, held }] });
                expect(outlineGuides, `${lane.id} outline guides`).toEqual([]);
                drags++;
              }
            } else {
              // Pitched mode: multiple pitched spots along full height, landing near y = 600.
              expect(lane.spots.length).toBeGreaterThan(5);
              for (const sp of lane.spots) {
                const pt = { x: lane.hits[0]!.x + lane.hits[0]!.width / 2, y: sp.landing.y + sp.landing.height / 2 };
                const held = { kind: "spot" as const, spot: sp.id, point: pt };
                const outlineGuides = drag.guides({ held, room: false, guides: [{ lane: lane.id, held }] });
                expect(outlineGuides, `${lane.id} pitched outline ${sp.id}`).toEqual([]);
              }
              const near600 = lane.spots.reduce((best, sp) =>
                Math.abs(sp.landing.y + sp.landing.height / 2 - 600) < Math.abs(best.landing.y + best.landing.height / 2 - 600) ? sp : best,
              );
              expect(Math.abs(near600.landing.y + near600.landing.height / 2 - 600)).toBeLessThanOrEqual(48);
              // Rest marks: single rest box (or hatch under emptyLanes: "edge"), never a stack of pitched boxes.
              expect(lane.marks.length).toBe(1);
              expect(lane.marks[0]!.kind).toBe(emptyLanes === "edge" ? "hatch" : "box");
              drags++;
            }
          }
        }
      }
    }
    expect(drags).toBeGreaterThanOrEqual(40);
  });

  it("keeps solo-bar sliding live as home when lifting the sole item of a dynamic side bar (y=0->600 and y=200->600, no duplicate lane)", () => {
    for (const startSpace of [0, 200]) {
      const s = makeWindow({
        height: 800,
        edges: [
          { id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 } },
          { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
          { id: "left-bar-0", side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 }, pad: { start: 8, end: 8 }, gap: 8 },
          { id: "left-1", side: "left", ring: 2, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
        ],
        items: { g1: group("g1", 10, startSpace > 0 ? { space: startSpace } : {}), p0: panel("p0", 1), p1: panel("p1", 2) },
      });
      const prev = solve(s);
      const liftY = prev.items.g1!.rect.y;
      const drag = dockDrag(s, "g1", { previous: prev });
      // No duplicate overlapping home lane on left-bar-0.
      expect(drag.regions.lanes.some((l) => l.id === "left-bar-0"), "solo-bar sliding has no duplicate home lane").toBe(false);
      const seamLane = drag.regions.lanes.find((l) => l.id === "sideBar:left:left-1");
      expect(seamLane).toBeDefined();
      expect(seamLane!.spots.length).toBe(1);
      const spot = seamLane!.spots[0]!;
      expect(spot.home).toBe(true);
      expect(spot.slide).toBeDefined();
      expect(spot.slide!.snaps.some((v) => Math.abs(v - liftY) < 1e-3)).toBe(true);
      expect(drag.home).toEqual({ lane: seamLane!.id, spot: spot.id });

      // Releasing near lift snaps cleanly to home (state unchanged).
      const atLift = drag.after({ kind: "spot", spot: spot.id, point: { x: seamLane!.hits[0]!.x + 10, y: liftY + prev.items.g1!.rect.height / 2 } });
      expect(atLift.state).toBe(s);

      // Sliding down to y = 600 moves g1 cleanly to y ~ 600 (Decision 0001 hand rule).
      const at600 = drag.after({ kind: "spot", spot: spot.id, point: { x: seamLane!.hits[0]!.x + 10, y: 600 } });
      expect(at600.landing).not.toBeNull();
      expect(Math.abs(at600.landing!.y + at600.landing!.height / 2 - 600)).toBeLessThanOrEqual(48);
      expect(at600.state).not.toBe(s);
      // Room open guides around g1 at y = 600 emit :before/:after free-room boxes and never cover landing.
      const gs = drag.guides({ held: { kind: "spot", spot: spot.id, point: { x: seamLane!.hits[0]!.x + 10, y: 600 } }, room: true, guides: [{ lane: seamLane!.id, held: { kind: "spot", spot: spot.id, point: { x: seamLane!.hits[0]!.x + 10, y: 600 } } }] });
      expect(gs.length).toBeGreaterThan(0);
      for (const m of gs) expect(overlaps(m.rect, at600.landing!)).toBe(false);
    }

    // Short bar fallback (to - from < STEP): collapses to fixed home lane (bar height 136 - 16 pad === 120 item height).
    const shortWin = makeWindow({
      height: 152,
      inset: 8,
      edges: [
        { id: "left-bar-0", side: "left", ring: 0, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 }, pad: { start: 8, end: 8 } },
      ],
      items: { g1: group("g1", 10) },
    });
    const shortDrag = dockDrag(shortWin, "g1");
    expect(shortDrag.home?.lane).toBe("left-bar-0");
    expect(shortDrag.regions.lanes.find((l) => l.id === "left-bar-0")?.spots[0]?.slide).toBeUndefined();

    // Pitched mode on solo-bar home: holding @home, @0, and @end in Outline (room: false) drops the held guide via notHeld.
    const soloPitchedState = makeWindow({
      height: 800,
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 } },
        { id: "left-0", side: "left", ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
        { id: "left-bar-0", side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 }, pad: { start: 8, end: 8 }, gap: 8 },
        { id: "left-1", side: "left", ring: 2, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
      ],
      items: { g1: group("g1", 10, { space: 200 }), p0: panel("p0", 1), p1: panel("p1", 2) },
    });
    const pitchedDrag = dockDrag(soloPitchedState, "g1", { stretchPositions: "pitched", pitch: 80 });
    const pitchedSeam = pitchedDrag.regions.lanes.find((l) => l.id === "sideBar:left:left-1")!;
    expect(pitchedSeam).toBeDefined();
    for (const tag of ["home", "0", "end"]) {
      const sp = pitchedSeam.spots.find((x) => x.id.endsWith(`@${tag}`))!;
      expect(sp, `solo pitched spot @${tag}`).toBeDefined();
      const held = { kind: "spot" as const, spot: sp.id, point: { x: sp.landing.x + sp.landing.width / 2, y: sp.landing.y + sp.landing.height / 2 } };
      expect(pitchedDrag.guides({ held, room: false, guides: [{ lane: pitchedSeam.id, held }] }), `solo pitched outline @${tag}`).toEqual([]);
    }

    // Solo-bar sliding when a hidden: true edge precedes the bar on the same side (both outer and seam cases).
    const hiddenOuterEdge: DockEdge = { id: "left-hidden", side: "left", ring: 0, hidden: true, accepts: ["group"], items: [], cross: { min: 40, max: 56, rail: 40 } };
    const hiddenCases: { name: string; edges: DockEdge[]; laneId: string; expectedOrder: readonly string[] }[] = [
      {
        name: "outer beside hidden",
        edges: [
          hiddenOuterEdge,
          { id: "left-bar-0", side: "left", ring: 1, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 }, pad: { start: 8, end: 8 }, gap: 8 },
          { id: "left-0", side: "left", ring: 2, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
        ],
        laneId: "sideBar:left:left-0",
        expectedOrder: ["left-hidden", "left-bar-0", "left-0"],
      },
      {
        name: "seam beside hidden",
        edges: [
          hiddenOuterEdge,
          { id: "left-0", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
          { id: "left-bar-0", side: "left", ring: 2, sideBar: true, accepts: ["group"], items: ["g1"], cross: { min: 40, max: 56, rail: 40 }, pad: { start: 8, end: 8 }, gap: 8 },
          { id: "left-1", side: "left", ring: 3, column: true, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 240, rail: 32 } },
        ],
        laneId: "sideBar:left:left-1",
        expectedOrder: ["left-hidden", "left-0", "left-bar-0", "left-1"],
      },
    ];
    for (const hc of hiddenCases) {
      const hs = makeWindow({
        height: 800,
        edges: [{ id: "top", side: "top", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 } }, ...hc.edges],
        items: { g1: group("g1", 10, { space: 200 }), p0: panel("p0", 1), p1: panel("p1", 2) },
      });
      const hPrev = solve(hs);
      const hDrag = dockDrag(hs, "g1", { previous: hPrev });
      const hLane = hDrag.regions.lanes.find((l) => l.id === hc.laneId)!;
      expect(hLane, hc.name).toBeDefined();
      const hSpot = hLane.spots[0]!;
      expect(hSpot.home).toBe(true);
      expect(hSpot.slide).toBeDefined();
      const moved = hDrag.after({ kind: "spot", spot: hSpot.id, point: { x: hLane.hits[0]!.x + hLane.hits[0]!.width / 2, y: 600 } });
      expect(moved.landing, hc.name).not.toBeNull();
      expect(Math.abs(moved.landing!.y + moved.landing!.height / 2 - 600), hc.name).toBeLessThanOrEqual(48);
      const leftAfter = moved.state.edges.filter((e) => e.side === "left").sort((a, b) => a.ring - b.ring);
      expect(leftAfter.map((e) => e.id), hc.name).toEqual(hc.expectedOrder);
      expect(leftAfter.map((e) => e.ring), hc.name).toEqual(hc.expectedOrder.map((_, idx) => idx));
    }
  });

  it("refuses unplaceable side-bar boundaries with too-thick and no-room (>= 25 refusal cases)", () => {
    let refusalCount = 0;
    // 1. too-thick: item column forms require 90 px across, template cross.max is 56.
    for (let i = 0; i < 15; i++) {
      const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
      const s = makeWindow({
        width: 1200 + i * 20,
        edges: [
          { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["thick"], cross: { min: 36, max: 44, rail: 36 } },
          { id: `${side}-0`, side, ring: 0, column: true, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 240, rail: 32 } },
        ],
        items: {
          thick: { id: "thick", kind: "group", used: 10, forms: { row: GROUP_ROW_FORMS, column: THICK_COL_FORMS } },
          p0: panel("p0", 1),
        },
      });
      const rs = refusals(s, "thick").filter((r) => r.edge === virtualEdgeId("sideBar", side));
      expect(rs.length, `too-thick case ${i}`).toBeGreaterThan(0);
      for (const r of rs) expect(r.reason).toBe("too-thick");
      expect(targets(s, "thick").some((t) => t.place.kind === "sideBar" && t.place.side === side)).toBe(false);
      refusalCount += rs.length;
    }
    // 2. no-room: stage too short for item (overflow/inMenu), compact template without icons form, or keepClear blocking bar.
    for (let i = 0; i < 15; i++) {
      const variant = i % 3;
      const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
      const s =
        variant === 0
          ? makeWindow({
              height: 76,
              inset: 4,
              edges: [{ id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1", "g2"], cross: { min: 36, max: 44, rail: 36 } }],
              items: { g1: group("g1", 10), g2: group("g2", 5) },
            })
          : variant === 1
            ? makeWindow({
                sideBars: { left: { ...BAR_TEMPLATE, compact: true }, right: { ...BAR_TEMPLATE, compact: true } },
                edges: [{ id: "top", side: "top", ring: 0, accepts: ["group"], items: ["noIcons"], cross: { min: 36, max: 44, rail: 36 } }],
                items: {
                  noIcons: {
                    id: "noIcons",
                    kind: "group",
                    used: 10,
                    forms: { row: GROUP_ROW_FORMS, column: NON_COMPACT_COL_FORMS },
                  },
                },
              })
            : makeWindow({
                width: 60,
                inset: 12,
                edges: [{ id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } }],
                items: { g1: group("g1", 10) },
              });
      const rs = refusals(s, variant === 1 ? "noIcons" : "g1").filter((r) => r.edge === virtualEdgeId("sideBar", side));
      expect(rs.length, `no-room variant=${variant} case=${i}`).toBeGreaterThan(0);
      for (const r of rs) expect(r.reason).toBe("no-room");
      expect(targets(s, variant === 1 ? "noIcons" : "g1").some((t) => t.place.kind === "sideBar" && t.place.side === side)).toBe(false);
      refusalCount += rs.length;
    }
    expect(refusalCount).toBeGreaterThanOrEqual(25);
  });

  it("aligns non-compact vertical side bars with isSideBar across cutsByHalves, stretches sliding, and drawnStays guides", () => {
    const nonCompactBar: DockEdge = {
      id: "left-bar-0",
      side: "left",
      ring: 0,
      sideBar: true,
      accepts: ["group"],
      items: ["g2"],
      cross: { min: 52, max: 60, rail: 52 },
      gap: 8,
      pad: { start: 8, end: 8 },
    };
    const s = makeWindow({
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        nonCompactBar,
        { id: "bottom", side: "bottom", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 } },
      ],
      items: {
        g1: { id: "g1", kind: "group", used: 10, forms: { row: GROUP_ROW_FORMS, column: NON_COMPACT_COL_FORMS } },
        g2: { id: "g2", kind: "group", used: 5, forms: { row: GROUP_ROW_FORMS, column: NON_COMPACT_COL_FORMS } },
      },
    });
    // 1. cutsByHalves must return false for non-compact side bars.
    expect(cutsByHalves(s, nonCompactBar), "non-compact isSideBar cutsByHalves").toBe(false);
    // 2. stretches() must emit a sliding spot on the non-compact side bar's free stretch below g2.
    const drag = dockDrag(s, "g1");
    const barLane = drag.regions.lanes.find((l) => l.id === "left-bar-0");
    expect(barLane).toBeDefined();
    expect(barLane!.spots.some((sp) => !!sp.slide), "non-compact side bar must have a sliding spot").toBe(true);
    // 3. drawnStays: an empty virtual column or bar lane's guides must not cover the drawn non-compact side bar.
    const s2 = makeWindow({
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        { ...nonCompactBar, outsideInset: true },
        { id: "bottom", side: "bottom", ring: 0, accepts: ["group"], items: [], cross: { min: 36, max: 44, rail: 36 } },
      ],
      items: {
        g1: { id: "g1", kind: "group", used: 10, forms: { row: GROUP_ROW_FORMS, column: NON_COMPACT_COL_FORMS } },
        g2: { id: "g2", kind: "group", used: 5, forms: { row: GROUP_ROW_FORMS, column: NON_COMPACT_COL_FORMS } },
      },
    });
    const drag2 = dockDrag(s2, "g1");
    const barRect = solve(s2).edges["left-bar-0"]!.rect;
    const bottomGuides = drag2.guides({ held: null, room: false, guides: [{ lane: "bottom", held: null }] });
    for (const m of bottomGuides) expect(overlaps(m.rect, barRect), "empty bottom bar guide must yield to drawn non-compact side bar").toBe(false);
  });
});

describe("P-B4: storeDockState / readDockState interleaved round-trip, v: 1 compatibility, and lenient degradation", () => {
  it("round-trips >= 40 interleaved states (including >= 15 dynamic side bars outer to static panel columns) with zero drops and identical layout", () => {
    const rng = seeded(404);
    let total = 0;
    let outerToStatic = 0;
    for (let i = 0; i < 44; i++) {
      const side = i % 2 === 0 ? ("left" as const) : ("right" as const);
      const staticCols = i < 20;
      const items: Record<string, DockItem> = {
        g1: group("g1", 10, i % 3 === 0 ? { align: "end", space: 90 } : { space: 40 }),
        g2: group("g2", 9),
        p0: panel("p0", 1, i % 5 === 0 ? { from: 1 } : {}),
        p1: panel("p1", 2),
      };
      const baseEdges: DockEdge[] = [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1", "g2"], cross: { min: 36, max: 44, rail: 36 }, gap: 8 },
        ...(staticCols
          ? [
              { id: `sc-${side}-0`, side, ring: 0, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 300, rail: 32 } },
              { id: `sc-${side}-1`, side, ring: 1, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 300, rail: 32 } },
            ]
          : []),
      ];
      const base = makeWindow({
        width: 1360 + Math.floor(rng() * 120),
        edges: baseEdges,
        items,
        columns: staticCols ? undefined : { left: COL_TEMPLATE, right: COL_TEMPLATE },
        rails: staticCols ? undefined : { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } },
      });
      let state = base;
      if (!staticCols) {
        state = moveTo(state, "p0", { kind: "column", side, ring: 0 });
        state = moveTo(state, "p1", { kind: "column", side, ring: 1 });
      }
      // Place g1 at ring 0 (outer to static or dynamic column!) and g2 at seam or inner.
      const g1Ring = staticCols ? 0 : i % 3;
      state = moveTo(state, "g1", { kind: "sideBar", side, ring: g1Ring, zone: i % 2 === 0 ? "start" : "end", space: 60 });
      state = moveTo(state, "g2", { kind: "sideBar", side, ring: 2 });

      const stored = storeDockState(state);
      expect(stored.v).toBe(1);
      expect(stored.edges.some((e) => e.sideBar === true)).toBe(true);
      expect(stored.edges.some((e) => e.column === true && e.sideBar === true)).toBe(false);

      const read = readDockState(stored, base);
      expect(read.error).toBeUndefined();
      expect(read.dropped, `case ${i}`).toEqual([]);
      expect(storeDockState(read.state), `case ${i} re-store`).toEqual(stored);
      expect(solve(read.state), `case ${i} layout`).toEqual(solve(state));

      if (staticCols) {
        // Dynamic bar outer to static panel column must stay at ring 0 after round-trip.
        expect(read.state.edges.find((e) => e.sideBar === true && e.items.includes("g1"))?.ring, `case ${i} outer ring`).toBe(0);
        expect(read.state.edges.find((e) => e.id === `sc-${side}-0`)?.ring, `case ${i} static col ring`).toBe(1);
        outerToStatic++;
      }
      total++;
    }
    expect(total).toBeGreaterThanOrEqual(40);
    expect(outerToStatic).toBeGreaterThanOrEqual(15);

    // Tampered store trying to swap two static columns must still keep static-to-static base order.
    const staticBase = makeWindow({
      columns: undefined,
      rails: undefined,
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        { id: "sc0", side: "left", ring: 0, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 300, rail: 32 } },
        { id: "sc1", side: "left", ring: 1, accepts: ["panel"], items: ["p1"], cross: { min: 200, max: 300, rail: 32 } },
      ],
      items: { g1: group("g1", 10), p0: panel("p0", 1), p1: panel("p1", 2) },
    });
    const tampered = {
      v: 1,
      edges: [
        { id: "top", side: "top", ring: 0, items: [] },
        { id: "sc1", side: "left", ring: 0, items: ["p1"] },
        { id: "left-bar-0", side: "left", ring: 1, items: ["g1"], sideBar: true },
        { id: "sc0", side: "left", ring: 2, items: ["p0"] },
      ],
      floats: [],
      items: {},
    };
    const readTampered = readDockState(tampered, staticBase);
    expect(readTampered.state.edges.find((e) => e.id === "sc0")!.ring).toBeLessThan(readTampered.state.edges.find((e) => e.id === "sc1")!.ring);
  });

  it("loads >= 20 legacy v: 1 payloads without sideBar identically and degrades >= 20 invalid/empty sideBar cases leniently", () => {
    const base = makeWindow({
      edges: [
        { id: "top", side: "top", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 36, max: 44, rail: 36 } },
        { id: "static-col", side: "left", ring: 0, accepts: ["panel"], items: ["p0"], cross: { min: 200, max: 300, rail: 32 } },
      ],
      items: { g1: group("g1", 10), p0: panel("p0", 1) },
    });
    // >= 20 legacy v: 1 payloads without sideBar.
    for (let i = 0; i < 22; i++) {
      const legacy = {
        v: 1,
        edges: [
          { id: "top", side: "top", ring: 0, items: ["g1"] },
          { id: "static-col", side: "left", ring: 0, items: ["p0"], size: 220 + i },
        ],
        floats: [],
        items: { g1: { used: i + 1 }, p0: { used: i + 2 } },
      };
      const res = readDockState(legacy, base);
      expect(res.error).toBeUndefined();
      expect(res.dropped).toEqual([]);
      expect(res.state.edges.find((e) => e.id === "static-col")?.size).toBe(220 + i);
    }

    // >= 20 invalid / empty / conflicting sideBar payloads.
    const noTemplateBase: DockState = { ...base, sideBars: undefined };
    const invalidCases: { data: unknown; base: DockState; expectDrop: boolean }[] = [
      // Conflicting column + sideBar
      ...Array.from({ length: 4 }, (_, i) => ({
        data: { v: 1, edges: [{ id: `bad-both-${i}`, side: "left", ring: 0, items: ["g1"], column: true, sideBar: true }], floats: [], items: {} },
        base,
        expectDrop: true,
      })),
      // Reserved virtual edge id
      ...(["sideBar:left", "sideBar:right", "column:left", "rail:right"] as const).map((id) => ({
        data: { v: 1, edges: [{ id, side: "left", ring: 0, items: ["g1"], sideBar: true }], floats: [], items: {} },
        base,
        expectDrop: true,
      })),
      // Static edge collision
      ...Array.from({ length: 4 }, () => ({
        data: { v: 1, edges: [{ id: "static-col", side: "left", ring: 0, items: ["g1"], sideBar: true }], floats: [], items: {} },
        base,
        expectDrop: true,
      })),
      // Missing sideBars template
      ...Array.from({ length: 4 }, (_, i) => ({
        data: { v: 1, edges: [{ id: `left-bar-${i}`, side: "left", ring: 0, items: ["g1"], sideBar: true }], floats: [], items: {} },
        base: noTemplateBase,
        expectDrop: true,
      })),
      // Non-boolean sideBar field
      ...Array.from({ length: 4 }, (_, i) => ({
        data: { v: 1, edges: [{ id: "top", side: "top", ring: 0, items: ["g1"], sideBar: i === 0 ? "yes" : i }], floats: [], items: {} },
        base,
        expectDrop: true,
      })),
      // Empty dynamic side bar (or holding only unknown items) -> pruned cleanly
      ...Array.from({ length: 4 }, (_, i) => ({
        data: { v: 1, edges: [{ id: "top", side: "top", ring: 0, items: ["g1"] }, { id: `left-bar-${i}`, side: "left", ring: 0, items: i % 2 === 0 ? [] : ["unknown-x"], sideBar: true }], floats: [], items: {} },
        base,
        expectDrop: false,
      })),
    ];
    expect(invalidCases.length).toBeGreaterThanOrEqual(20);
    for (const c of invalidCases) {
      const res = readDockState(c.data, c.base);
      expect(res.error).toBeUndefined();
      if (c.expectDrop) expect(res.dropped.length).toBeGreaterThan(0);
      // No empty dynamic side bar survives prune.
      expect(res.state.edges.some((e) => e.sideBar === true && e.items.length === 0)).toBe(false);
    }
  });
});
