/**
 * The recorder's layout runs glide (record/layout-runs.ts) and their red controls: each mutant breaks the runs the way
 * a jump would come back, and a named assertion of test/record-runs.test.ts has to fail on it. Run with the
 * repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/record-runs-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/record-runs-mutants.mjs 1          this one
 *   node scripts/record-runs-mutants.mjs control    none: the test as it is, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST = "test/record-runs.test.ts";
const runs = "record/layout-runs.ts";

const MUTANTS = [
  {
    n: 1,
    what: "no first paint: the targets come in the tick that added the items",
    patches: [[runs, "  fake.frame();\n  for (const step of run.steps) {", "  for (const step of run.steps) {"]],
    by: [TEST, /glides: a is drawn between/],
  },
  {
    n: 2,
    what: "the samples' times are the clock's, so a jump after an idle gap reads as a long glide",
    patches: [[runs, "Math.min(e.t - last[e.draw]!, FRAME)", "e.t - last[e.draw]!"]],
    by: [TEST, /an idle gap counts as one frame/],
  },
];

await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
