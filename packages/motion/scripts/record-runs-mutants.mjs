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
  {
    n: 3,
    what: "a step's `after` frames are not run: every retarget lands in the tick of the target before it",
    patches: [[runs, "    for (let f = 0; f < (step.after ?? 0); f++) fake.frame();\n", ""]],
    by: [TEST, /retarget after a drawn frame: retarget mid-flight a retarget 1/],
  },
  {
    n: 4,
    what: "resize retargets in its first target's tick again (the step's frames after the retarget, not before)",
    patches: [[runs, "{ after: 8, do: (_m, i) => i.a.moveTo(rect(20, 30, 60, 220)) }", "{ do: (_m, i) => i.a.moveTo(rect(20, 30, 60, 220)), frames: 8 }"]],
    by: [TEST, /a frame before it acts: resize step 1/],
  },
];

await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
