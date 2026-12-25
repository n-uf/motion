/**
 * Dynamic vertical side-bar boundaries (`DockState.sideBars`, `DockEdge.sideBar`, `SideBarPlace`) with their 9 red
 * controls: each mutant breaks one rule and a named test of `test/side-bars.test.ts` must fail on it. Run with the
 * repository's mutant runner (`scripts/mutants.mjs`):
 *
 *   node scripts/side-bars-mutants.mjs
 *   node scripts/side-bars-mutants.mjs 1 7
 *   node scripts/side-bars-mutants.mjs control
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/side-bars.test.ts";
const aim = "src/aim.ts";
const changes = "src/changes/insert.ts";
const drag = "src/drag/dock-drag.ts";
const filter = "src/targets/filter.ts";
const helpers = "src/helpers/edges.ts";
const laneBuild = "src/lanes/build.ts";
const laneSideBars = "src/lanes/side-bars.ts";
const laneStretches = "src/lanes/stretches.ts";
const ownership = "src/targets/ownership.ts";
const solveColumns = "src/solve/columns.ts";
const solveSides = "src/solve/sides.ts";
const store = "src/store/read.ts";

const MUTANTS = [
  {
    n: 1,
    what: "columnFloor omits e.sideBar !== true",
    patches: [[changes, "while (n < mine.length && mine[n]!.column !== true && mine[n]!.sideBar !== true) n++;", "while (n < mine.length && mine[n]!.column !== true) n++;"]],
    by: [T, /columnFloor outer to dynamic sideBar/],
  },
  {
    n: 2,
    what: "ownership omits ownedRectOf yield for sideBarLine",
    patches: [[ownership, "              : yieldsSideBarBand(o, s)\n                ? subtract(o.rect, ownedRectOf(s))\n                : [o.rect]", "              : [o.rect]"]],
    by: [T, /gutter=0 width/],
  },
  {
    n: 3,
    what: "placeKey omits e.sideBar === true dynamic id erasure",
    patches: [[filter, 'e.column === true ? "c" : e.sideBar === true ? "b" : e.id, e.column === true || e.sideBar === true', 'e.column === true ? "c" : e.id, e.column === true']],
    by: [T, /lone-item home collapse/],
  },
  {
    n: 4,
    what: "readDockState omits static isSideColumn interleaved ring restoration",
    patches: [[store, "      if (!isSideColumn(base, s)) {", "      if (isSideColumn(base, s) || !isSideColumn(base, s)) {"]],
    by: [T, /case \d+ re-store/],
  },
  {
    n: 5,
    what: "virtual sideBarLine lanes disable sliding and stay fixed at top",
    patches: [[laneSideBars, "  if (from === undefined || to === undefined || to - from < STEP) {", "  if (from === undefined || to === undefined || to - from >= -Infinity) {"]],
    by: [T, /virtual sideBarLine sliding spot/],
  },
  {
    n: 6,
    what: "isSideColumn counts dynamic sideBar: true edges as panel columns",
    patches: [[helpers, "export const isSideColumn = (state: DockState, e: DockEdge): boolean => (e.side === \"left\" || e.side === \"right\") && !e.compact && e.accepts.length > 0 && !isSideBar(state, e);", "export const isSideColumn = (state: DockState, e: DockEdge): boolean => (e.side === \"left\" || e.side === \"right\") && !e.compact && e.accepts.length > 0 && (!isSideBar(state, e) || e.sideBar === true);"]],
    by: [T, /dynamic side bar is not sideColumn/],
  },
  {
    n: 7,
    what: "vanished sole-item dynamic side bar collapses into fixed home even when to - from >= STEP",
    patches: [[laneBuild, "  if (vanishedBar && own) {", "  if (!vanishedBar && own && vanishedBar) {"]],
    by: [T, /solo-bar sliding has no duplicate home lane/],
  },
  {
    n: 8,
    what: "laySide and solve/columns test raw outsideInset instead of isOutsideSideBar",
    patches: [
      [solveSides, "  const tall = (edge: DockEdge): number => H + (isOutsideInsetSide(d.state, edge) ? reach.up + reach.down : 0);", "  const tall = (edge: DockEdge): number => H + (edge.outsideInset === true ? reach.up + reach.down : 0);"],
      [solveSides, "    if (isOutsideInsetSide(state, c.edge)) {", "    if (c.edge.outsideInset === true) {"],
      [solveColumns, "const chrome = floor === undefined ? 0 : cols.filter((c) => isChrome(state, c) && c.width > 0).reduce((s, c) => s + c.width + (isOutsideSideBar(state, c.edge) ? 0 : gutter), 0);", "const chrome = floor === undefined ? 0 : cols.filter((c) => isChrome(state, c) && c.width > 0).reduce((s, c) => s + c.width + (c.edge.outsideInset === true ? 0 : gutter), 0);"],
      [solveColumns, "for (const [c, w] of widths) used += w > 0 ? w + (isOutsideInsetSide(state, c.edge) ? 0 : gutter) : 0;", "for (const [c, w] of widths) used += w > 0 ? w + (c.edge.outsideInset === true ? 0 : gutter) : 0;"],
    ],
    by: [T, /case \d+ inside y/],
  },
  {
    n: 9,
    what: "cutsByHalves, stretches, and drawnStays keep compact-only checks instead of isSideBar",
    patches: [
      [aim, "  return (edge.side === \"left\" || edge.side === \"right\") && !edge.compact && !isSideBar(state, edge);", "  return (edge.side === \"left\" || edge.side === \"right\") && !edge.compact;"],
      [laneStretches, "    if (!bar && !e.compact && !isSideBar(state, e)) continue;", "    if (!bar && !e.compact) continue;"],
      [drag, "        .filter((e) => (e.side === \"top\" || e.side === \"bottom\" || !!e.compact || isSideBar(screen.state, e)) && (screen.layout.edges[e.id]?.cross ?? 0) > EPS)", "        .filter((e) => (e.side === \"top\" || e.side === \"bottom\" || !!e.compact) && (screen.layout.edges[e.id]?.cross ?? 0) > EPS)"],
    ],
    by: [T, /non-compact isSideBar cutsByHalves/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
