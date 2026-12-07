/**
 * "Can't go here" only over a place that takes nothing, and every distance measured to the nearest hit rect
 * (src/drag/landing.ts), with its red controls: each mutant breaks one part of the rule, and a named assertion of
 * test/landing-pending-not-refused.test.ts has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/pending-not-refused-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/pending-not-refused-mutants.mjs 2          these
 *   node scripts/pending-not-refused-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST = "test/landing-pending-not-refused.test.ts";
const landing = "src/drag/landing.ts";

const PENDING = "if (!s && !inLane(held, p)) {";
const DISTANCE = "const d = distanceToLane(held, p);";
const GUIDE = 'if ((region === "lane" || region === "refused") && laneId && !farHeld) {';

const MUTANTS = [
  {
    n: 1,
    what: "the far refusal restored: past the corner hold nothing is pending, so a host shows its tag",
    patches: [[landing, PENDING, "if (!s && !far && !inLane(held, p)) {"]],
    by: [TEST, /px\/ms, \d+ Hz, \d+°/, /glide-never-refused/],
  },
  {
    n: 2,
    what: "the corner hold measured from the held lane's rect, not its hit area",
    patches: [[landing, DISTANCE, "const d = distanceTo(held.rect, p);"]],
    by: [TEST, /54 px past/, /measure-from-hits/],
  },
  {
    n: 3,
    what: "the held lane keeps its guide past the corner hold",
    patches: [[landing, GUIDE, 'if ((region === "lane" || region === "refused") && laneId) {']],
    by: [TEST, /\d at \d+,\d+ refused lane strip/, /held-guide-follows-spot/],
  },
];

await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
