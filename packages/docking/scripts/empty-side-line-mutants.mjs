/**
 * The rule "A side's one line is hit over its drawn box, less the rail" (src/lanes.ts: `newColumnHit`) and its
 * properties, with its red controls: each mutant breaks one part of the rule, and a named assertion has to fail on it:
 * of test/empty-side.test.ts ("An empty side docks as in 26.12.13") or of test/new-column-hit.test.ts (clause 1). Run
 * with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/empty-side-line-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/empty-side-line-mutants.mjs 2                  these
 *   node scripts/empty-side-line-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/empty-side-line-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const E = "test/empty-side.test.ts";
const N = "test/new-column-hit.test.ts";
const lanes = "src/lanes.ts";

const WHICH = "  if (columnLineOf(place)?.column !== null) return lineZone(list, seen, drawn);";
const BOX = "  return lessRail([drawn], seen.rails[place.side], drawn);";

const CUT = '    return place?.kind === "column" && columnLineOf(place)?.column !== null ? lineZone(list!, seen, l.rect) : [];';

const MUTANTS = [
  {
    n: 1,
    what: "A side's one line narrowed to its zone again",
    patches: [[lanes, WHICH, "  return lineZone(list, seen, drawn);"]],
    by: [E, /^a release at every probe point of an empty side's box commits what 26\.12\.13 commits, but on the rail: /, /clause 1:/],
  },
  {
    n: 2,
    what: "A line beside a seen column widened to its box",
    patches: [[lanes, WHICH, "  if (columnLineOf(place) === undefined) return lineZone(list, seen, drawn);"]],
    by: [N, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 3,
    what: "The rail hit as part of a side's one line",
    patches: [[lanes, BOX, "  return [drawn, ...(railDrawn(seen.rails[place.side]) ? subtract(seen.rails[place.side]!.rect, drawn) : [])];"]],
    by: [N, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 4,
    what: "A side's one line cuts its zone from a column that draws nothing",
    patches: [[lanes, CUT, '    return place?.kind === "column" ? lineZone(list!, seen, l.rect) : [];']],
    by: [E, /^a release at every probe point of an empty side's box commits what 26\.12\.13 commits, but on the rail: /, /clause 1:/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS.map((m) => ({ bail: 0, ...m })), property: E });
