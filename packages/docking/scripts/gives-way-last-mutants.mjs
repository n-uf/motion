/**
 * The give-way tiers (`DockState.givesWayLast`: src/solve/columns.ts, the reading `holds` in src/solve/order.ts, the
 * store in src/store.ts) and the property "The declared give last", with its red controls: each mutant breaks one part
 * of the rule, and a named assertion of test/gives-way-last.test.ts has to fail on it. Run with the repository's
 * mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/gives-way-last-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/gives-way-last-mutants.mjs 3 6                these
 *   node scripts/gives-way-last-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/gives-way-last-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/gives-way-last.test.ts";
const columns = "src/solve/columns.ts";
const store = "src/store.ts";

const LAST = "      last: holds(state, visible, (_, id) => declared.has(id)),";
const GATE = "      if (tierOpen && c.last) continue;";
const TIER = "    const tierOpen = firstOpen(auto);";
const FIRST = "  const firstOpen = (auto: ReadonlySet<Col>): boolean => foldOrder.some((c) => !c.last && !auto.has(c));";
const STAYS ="      const stays = was.some((c) => c.last) && firstOpen(new Set(was)) ? was.filter((c) => !c.last) : was;";
const STORED = "  return {\n    v: 1,\n    edges: state.edges.map(";

const MUTANTS = [
  {
    n: 1,
    what: "Declaration ignored: a declared column shrinks and folds with the rest (26.12.12)",
    patches: [[columns, LAST, "      last: false,"]],
    by: [T, /declared give last, clause 1/, /clause 1 holds/],
  },
  {
    n: 2,
    what: "Fresh only: the tier holds on a fresh solve, not under previous",
    patches: [[columns, TIER, "    const tierOpen = previous === undefined && firstOpen(auto);"]],
    by: [T, /declared give last, clause 1/, /clause 1 holds/],
  },
  {
    n: 3,
    what: "Held by previous: a panel declared between two solves leaves the layout as it was",
    patches: [[columns, STAYS, "      const stays = was;"]],
    by: [T, /held by previous/],
  },
  {
    n: 4,
    what: "Two readings: the tier reads every panel in the column where the fold order reads any",
    patches: [[columns, LAST, "      last: visible.length > 0 && visible.every((id) => declared.has(id)),"]],
    by: [T, /two readings/],
  },
  {
    n: 5,
    what: "Per side: a declared column shrinks while an undeclared column on the other side is open",
    patches: [[columns, GATE, "      if (c.last && foldOrder.some((x) => !x.last && !auto.has(x) && x.side === c.side)) continue;"]],
    by: [T, /per side/],
  },
  {
    n: 6,
    what: "Never shrinks: a declared column goes to the rail from full width",
    patches: [[columns, GATE, "      if (c.last) continue;"]],
    by: [T, /declared give last, clause 2/, /clause 2 holds/],
  },
  {
    n: 7,
    what: "kept leaks into the tier: a kept, undeclared column is treated as declared",
    patches: [[columns, LAST, "      last: holds(state, visible, (item, id) => declared.has(id) || item.kept === true),"]],
    by: [T, /kept leaks into the tier/],
  },
  {
    n: 8,
    what: "Stored: storeDockState writes the declaration",
    patches: [[store, STORED, "  return {\n    v: 1,\n    ...(state.givesWayLast ? { givesWayLast: state.givesWayLast } : {}),\n    edges: state.edges.map("]],
    by: [T, /stored/],
  },
  {
    n: 9,
    what: "holds reads closed items: a column whose declared panel is closed is in the last tier",
    patches: [[columns, LAST, "      last: holds(state, d.owned.get(edge)!, (_, id) => declared.has(id)),"]],
    by: [T, /: closed/, /closed declared panel/],
  },
  {
    n: 10,
    what: "The gate counts hand-folded columns: a column folded whole by hand holds the last tier back",
    patches: [[columns, FIRST, "  const firstOpen = (auto: ReadonlySet<Col>): boolean => [...foldOrder, ...cols.filter((c) => c.hand)].some((c) => !c.last && !auto.has(c));"]],
    by: [T, /hand-folded columns hold the declared one/, /folded whole by hand holds no tier open/],
  },
];

// No early stop: a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
