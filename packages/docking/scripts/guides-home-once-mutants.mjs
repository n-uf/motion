/**
 * The rule "Under All, home is one place, drawn once" (src/drag.ts: `guides`, src/lanes.ts: `piecesLess`, `edgeMarks`)
 * and its property (test/guides-home-once.test.ts), with its red controls: each mutant breaks one part of the rule, and
 * a named clause of the property has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/guides-home-once-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/guides-home-once-mutants.mjs 2                  these
 *   node scripts/guides-home-once-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/guides-home-once-mutants.mjs control            none: the property as it is, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const P = "test/guides-home-once.test.ts";
const lanes = "src/lanes.ts";
const drag = "src/drag.ts";

const OWN_LINE = 'if (items.length > 0 && named === pair && !isRefused((a + b) / 2)) out.push({ id: `${lane}/line/${pair}`';
const HOME = 'const isHome = !!ownPlace && g.held?.kind === "spot" && g.held.spot === ownPlace.spot;';
const CROSSES = ' && c.height > EPS : c.x < r.x + r.width - EPS && r.x < c.x + c.width - EPS && c.width > EPS;';

const MUTANTS = [
  {
    n: 1,
    what: "the own line drawn on one side",
    patches: [[lanes, OWN_LINE, 'if (items.length > 0 && (named === pair || beside === "after") && !isRefused((a + b) / 2)) out.push({ id: `${lane}/line/${pair}`']],
    by: [P, /^places only: a guide is no place of the drag/, /1\. places only/],
  },
  {
    n: 2,
    what: "home's guide cut by the landing the pointer takes there, as any other lane's",
    patches: [[drag, HOME, "const isHome = false;"]],
    by: [P, /^home once: home's guide is not drawn/, /3\. home once/],
  },
  {
    n: 3,
    what: "a line along a lane takes the room of a box",
    patches: [[lanes, CROSSES, " : c.x < r.x + r.width - EPS && r.x < c.x + c.width - EPS;"]],
    by: [P, /^home once: home's guide is not drawn/, /3\. home once/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS.map((m) => ({ bail: 0, ...m })), property: P });
