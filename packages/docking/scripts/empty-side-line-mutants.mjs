/**
 * The rule "A side's one line is hit over its drawn box, less the rail" (src/lanes/zones.ts: `newColumnHit`) and its
 * properties, with its red controls: each mutant breaks one part of the rule, and a named assertion has to fail on it:
 * of test/empty-side.test.ts ("An empty side docks as in 26.12.13") or of test/new-column-hit.test.ts (clause 1). Run
 * with the repository's mutant runner (scripts/mutants.mjs).
 *
 * Mutants 1 and 4, and `control`, run the first half of that property's windows only (test/empty-side.test.ts), on
 * purpose: the second half (test/empty-side-2.test.ts) is the same check over other windows, split off only so the sweep
 * runs in two parts, and one failing window is enough to kill a mutant. The second half is held green by the sweep
 * itself (`docking-sweep-*` in nuf.yaml), not by this script's `control`.
 *
 *   node scripts/empty-side-line-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/empty-side-line-mutants.mjs 2                  these
 *   node scripts/empty-side-line-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/empty-side-line-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

/** The property's first half of the windows (see above). */
const E = "test/empty-side.test.ts";
const N = "test/new-column-hit.test.ts";
const zones = "src/lanes/zones.ts";
const build = "src/lanes/build.ts";

const WHICH = "  if (first?.line?.column !== null) return lineZone(list, seen, drawn);";
const BOX = "  return lessRail([drawn], seen.rails[place.side], drawn);";

const CUT = '    return first?.target.place.kind === "column" && first.line?.column !== null ? lineZone(list!, seen, l.rect) : [];';

const MUTANTS = [
  {
    n: 1,
    what: "A side's one line narrowed to its zone again",
    patches: [[zones, WHICH, "  return lineZone(list, seen, drawn);"]],
    by: [E, /^a release at every probe point of an empty side's box commits what 26\.12\.13 commits: /, /clause 1:/],
  },
  {
    n: 2,
    what: "A line beside a seen column widened to its box",
    patches: [[zones, WHICH, "  if (first?.line === undefined) return lineZone(list, seen, drawn);"]],
    by: [N, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 3,
    what: "The rail hit as part of a side's one line",
    patches: [[zones, BOX, "  return [drawn, ...(railDrawn(seen.rails[place.side]) ? subtract(seen.rails[place.side]!.rect, drawn) : [])];"]],
    by: [N, /^hit where offered: /, /clause 1:/],
  },
  {
    n: 4,
    what: "A side's one line cuts its zone from a column that draws nothing",
    patches: [[build, CUT, '    return first?.target.place.kind === "column" ? lineZone(list!, seen, l.rect) : [];']],
    by: [E, /^a release at every probe point of an empty side's box commits what 26\.12\.13 commits: /, /clause 1:/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS.map((m) => ({ bail: 0, ...m })), property: E });
