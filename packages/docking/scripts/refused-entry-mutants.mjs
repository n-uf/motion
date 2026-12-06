/**
 * The rule "Refusal holds no lane shut" just off a refused place (@n-uf/motion's landing model, src/drag/landing.ts)
 * and the property "A refused place never strands a slow pointer", with its red controls: each mutant breaks one part
 * of the rule, and a named assertion of test/refused-entry.test.ts has to fail on it. Run with the repository's mutant
 * runner (scripts/mutants.mjs):
 *
 *   node scripts/refused-entry-mutants.mjs                    every mutant (in the package's folder)
 *   node scripts/refused-entry-mutants.mjs 3 6                these
 *   node scripts/refused-entry-mutants.mjs --only "<what>"    the one with this exact name
 *   node scripts/refused-entry-mutants.mjs control            none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const T = "test/refused-entry.test.ts";
const landing = "../motion/src/drag/landing.ts";

const BRANCH = "        if (!entered && wayInRefused && lanesHere.length === 1 && Number.isFinite(step) && step <= gates.stepSpeed && settled) entered = lanesHere[0]!;";
const HELD = "    if (!zoneInLane) wayInRefused = laneId || region === \"open\" ? false : inLanes ? wayInRefused : region === \"refused\";";

const MUTANTS = [
  {
    n: 1,
    what: "Dropped: no branch, the strip beside a refused place returns",
    patches: [[landing, BRANCH, "        // (no branch)"]],
    by: [T, /refused place, clause 1/],
  },
  {
    n: 2,
    what: "From open space too: a lane is entered at once after the float",
    patches: [[landing, BRANCH, BRANCH.replace("wayInRefused &&", "(wayInRefused || previous === \"open\") &&")]],
    by: [T, /refused place, clause 5/],
  },
  {
    n: 3,
    what: "Two lanes: it fires where two or more lanes lie under the pointer",
    // Killed over motion's corner host, where two lanes truly overlap (this package's hosts have none).
    packagePath: "packages/motion",
    patches: [["src/drag/landing.ts", BRANCH, BRANCH.replace("lanesHere.length === 1", "lanesHere.length >= 1")]],
    by: ["test/refused-corner.test.ts", /^refused place, two lanes/, /refused place, two lanes/],
  },
  {
    n: 4,
    // A lift never carries a refused way in (it starts unset, and `hide()` ends it), so the mutant lets a first sample
    // stand for it too: a lift inside exactly one lane enters. The hide walk's lift sample, 3.5 px inside the column, moves.
    what: "On the lift: a first sample (its step unknown) inside exactly one lane enters",
    patches: [[landing, BRANCH, BRANCH.replace("wayInRefused &&", "(wayInRefused || from === null) &&").replace("Number.isFinite(step) && step <= gates.stepSpeed && settled", "((Number.isFinite(step) && step <= gates.stepSpeed && settled) || from === null)")]],
    by: [T, /^refused place, clause 4: /, /clause 4: a fly-through/],
  },
  {
    n: 5,
    what: "On a fast step: a fly-through opens room",
    patches: [[landing, BRANCH, BRANCH.replace(" && step <= gates.stepSpeed", "")]],
    by: [T, /refused place, clause 4/],
  },
  {
    n: 6,
    what: "Only on leaving: it fires only on the step that leaves the refused place",
    patches: [[landing, BRANCH, BRANCH.replace("wayInRefused &&", "wayInRefused && lastPending === null &&")]],
    by: [T, /refused place, clause 1/],
  },
  {
    n: 7,
    what: "Not the step in: the step that brings the pointer into the lane doesn't count",
    patches: [[landing, BRANCH, BRANCH.replace("lanesHere.length === 1 &&", "lanesHere.length === 1 && !!from && strictlyIn(lanesHere[0]!.rect, from) &&")]],
    by: [T, /refused place, clause 1/],
  },
  {
    n: 8,
    what: "Remembered: refused on the way in outlasts a lane entered and open space",
    patches: [[landing, HELD, "    if (!zoneInLane) wayInRefused = wayInRefused || region === \"refused\";"]],
    by: [T, /refused place, clause 5/],
  },
  {
    n: 9,
    what: "Plain refused: the pending lane is cleared in place of entered",
    patches: [[landing, BRANCH, BRANCH.replace("entered = lanesHere[0]!;", "lanesHere.splice(0);")]],
    by: [T, /refused place, clause 2/],
  },
  {
    n: 10,
    what: "hide() keeps the refusal: what the pointer was on the way in outlasts the view moving",
    patches: [[landing, "      wayInRefused = false;\n      farHeld = false;", "      farHeld = false;"]],
    by: [T, /^refused place, clause 4: /, /clause 4: a fly-through/],
  },
];

await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
