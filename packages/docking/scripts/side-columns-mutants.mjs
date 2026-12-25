/**
 * The side column cap (`DockState.sideColumns` as a count: src/helpers/edges.ts `sideColumnCap`, the target rule in
 * src/targets/lines.ts and rail-stops.ts, the changes and `mergeSideColumns` in src/changes) and the fold order across one side's
 * columns (src/solve/order.ts `giveWayOrder`), with their red controls: each mutant breaks one part of a clause, and a
 * named assertion of test/side-column-cap.test.ts has to fail on it. Run with the repository's mutant runner
 * (scripts/mutants.mjs):
 *
 *   node scripts/side-columns-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/side-columns-mutants.mjs 3 9                these
 *   node scripts/side-columns-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/side-columns-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/side-column-cap.test.ts";
const helpers = "src/helpers/edges.ts";
const lines = "src/targets/lines.ts";
const railStops = "src/targets/rail-stops.ts";
const changes = "src/changes/edges.ts";
const insert = "src/changes/insert.ts";
const order = "src/solve/order.ts";

const COUNTED = "(e.items.length > 0 || e.column !== true)";
const ABSENT = "  if (v === undefined || v === Infinity) return Infinity;";
const ROUND = "  return Math.max(1, Math.floor(v));";
const KEEP = "    const keep = cols[cap - 1]!;\n    const rest = cols.slice(cap);";
const ITEMS = "items: [...keep.items, ...rest.flatMap((e) => e.items)]";
const CLOSED = "return sides.size === 0 ? state : { ...state, edges: closeRings(edges, sides) };";

const MUTANTS = [
  // The cap.
  {
    n: 1,
    what: "folded columns are not counted",
    patches: [[helpers, COUNTED, "((e.items.length > 0 && !e.items.every((id) => state.items[id]?.from !== undefined)) || e.column !== true)"]],
    by: [T, /folded columns count/],
  },
  {
    n: 2,
    what: "an empty declared column is not counted",
    patches: [[helpers, COUNTED, "e.items.length > 0"]],
    by: [T, /an empty declared column counts/],
  },
  {
    n: 3,
    what: "the dragged item's own column counts though the lift empties it",
    patches: [[lines, "  if (!columnRoom(c.rest, side)) return [];", "  if (!columnRoom(c.state, side)) return [];"]],
    by: [T, /the dragged item's own column does not count/],
  },
  {
    n: 4,
    what: "the count is taken over both sides together",
    patches: [[helpers, "filter((e) => e.side === side && isSideColumn(state, e) && (e.items", "filter((e) => isSideColumn(state, e) && (e.items"]],
    by: [T, /each side is counted on its own/],
  },
  {
    n: 5,
    what: "the side is full only past the cap",
    patches: [[helpers, "sideColumnCount(state, side) < sideColumnCap(state);", "sideColumnCount(state, side) <= sideColumnCap(state);"]],
    by: [T, /a full side offers no line/],
  },
  {
    n: 6,
    what: "a rail stop on a full side makes a column",
    patches: [
      [railStops, "  if (!end && !ownRail && !columnRoom(c.rest, side)) return null;\n", ""],
      [insert, "  if (!columnRoom(state0, side)) return null;\n", ""],
    ],
    by: [T, /a full side offers no rail stop/],
  },
  {
    n: 7,
    what: "an absent declaration is read as a cap",
    patches: [[helpers, ABSENT, "  if (v === Infinity) return Infinity;"]],
    by: [T, /no cap: as 26\.12\.11/],
  },
  // The reading.
  {
    n: 8,
    what: "0 reads as no cap",
    patches: [[helpers, ABSENT, "  if (v === undefined || v === Infinity || v === 0) return Infinity;"]],
    by: [T, /the reading of 0/],
  },
  {
    n: 9,
    what: "2.9 reads as 3",
    patches: [[helpers, ROUND, "  return Math.max(1, Math.round(v));"]],
    // 2.5 rounds up too, and is read before 2.9.
    by: [T, /the reading of 2\.[59]/],
  },
  {
    n: 10,
    what: "any number reads as 1",
    patches: [[helpers, ROUND, "  return 1;"]],
    by: [T, /the reading of 2/],
  },
  // The merge.
  {
    n: 11,
    what: "the outermost column takes the extras when max is above 1",
    patches: [[changes, KEEP, "    const keep = cols[0]!;\n    const rest = cols.slice(cap);"]],
    by: [T, /the max − 1 outermost are unchanged/],
  },
  {
    n: 12,
    what: "the inner items go before the column's own",
    patches: [[changes, ITEMS, "items: [...rest.flatMap((e) => e.items), ...keep.items]"]],
    by: [T, /its own items first/],
  },
  {
    n: 13,
    what: "the absorbed columns are taken in reverse ring order",
    patches: [[changes, ITEMS, "items: [...keep.items, ...[...rest].reverse().flatMap((e) => e.items)]"]],
    by: [T, /its own items first, then the others' by ring/],
  },
  {
    n: 14,
    what: "the rings are not closed up",
    patches: [[changes, CLOSED, "return sides.size === 0 ? state : { ...state, edges };"]],
    by: [T, /the rings are closed up/],
  },
  {
    n: 15,
    what: "max left out is 1 though the state declares 2",
    patches: [[changes, "const cap = max === undefined ? (declared === Infinity ? 1 : declared) : capOf(max);", "const cap = max === undefined ? 1 : capOf(max);"]],
    by: [T, /max left out: the declared cap/],
  },
  {
    n: 16,
    what: "the merge stops one column early",
    patches: [[changes, KEEP, "    const keep = cols[cap - 1]!;\n    const rest = cols.slice(cap, -1);"]],
    by: [T, /each side holds at most max columns/],
  },
  {
    n: 17,
    what: "the merge stops one column late",
    patches: [[changes, KEEP, "    const keep = cols[Math.max(0, cap - 2)]!;\n    const rest = cols.slice(Math.max(1, cap - 1));"]],
    by: [T, /each side holds at most max columns/],
  },
  {
    n: 18,
    what: "an item's used is reset",
    patches: [[changes, CLOSED, "return sides.size === 0 ? state : { ...state, items: Object.fromEntries(Object.entries(state.items).map(([k, v]) => [k, { ...v, used: 0 }])), edges: closeRings(edges, sides) };"]],
    by: [T, /no item changes, its used and kept included/],
  },
  {
    n: 19,
    what: "only one side is merged",
    patches: [[changes, "  for (const side of [\"left\", \"right\"] as const) {\n    const cols = edges.filter(", "  for (const side of [\"left\"] as const) {\n    const cols = edges.filter("]],
    by: [T, /the right side merged too/],
  },
  // The fold order.
  {
    n: 20,
    what: "within a side the outer ring folds first whatever the ages",
    patches: [
      [
        order,
        "  Number(a.kept) - Number(b.kept) || a.age - b.age || finite(a.edge.ring, 0) - finite(b.edge.ring, 0);",
        "  Number(a.kept) - Number(b.kept) || (a.edge.side === b.edge.side ? finite(a.edge.ring, 0) - finite(b.edge.ring, 0) : 0) || a.age - b.age || finite(a.edge.ring, 0) - finite(b.edge.ring, 0);",
      ],
    ],
    by: [T, /the fold order follows use across one side's columns/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
