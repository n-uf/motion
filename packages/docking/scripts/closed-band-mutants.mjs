/**
 * The rule "A side's one line is not hit over the band of a column there that draws nothing" (src/lanes/zones.ts,
 * `lessClosedBands`) and the property "A closed column's band never opens a new column", with its red controls: each
 * mutant breaks one part of the rule, and a named assertion of test/closed-band.test.ts has to fail on it. Run with the
 * repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/closed-band-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/closed-band-mutants.mjs 2 3                these
 *   node scripts/closed-band-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/closed-band-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/closed-band.test.ts";
const lanes = "src/lanes/zones.ts";

const KEEP = "    return bands.length === 0 || pieces.length === 0 ? l : { ...l, hits: pieces };";
const SIDE = "e.id === c.id && e.side === side && e.column === true";
const CUT = "ps.flatMap((p) => subtract(p, b))";

const MUTANTS = [
  {
    n: 1,
    // The 26.12.15 regression: the line lies over the band with the column's lane, and a fast rest picks the deeper.
    what: "the side's one line is hit over a closed column's band again",
    patches: [[lanes, KEEP, "    return l;"]],
    by: [T, /clause 2: a release on a closed column's band/, /clause 2/],
  },
  {
    n: 2,
    what: "the other side's: the line is cut by the bands of the other side's columns",
    patches: [[lanes, SIDE, SIDE.replace("e.side === side", "e.side !== side")]],
    by: [T, /clause 2: a release on a closed column's band/, /clause 2/],
  },
  {
    n: 3,
    what: "half the band: only the band's left half is cut from the line",
    patches: [[lanes, CUT, "ps.flatMap((p) => subtract(p, { ...b, width: b.width / 2 }))"]],
    by: [T, /clause 2: a release on a closed column's band/, /clause 2/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
