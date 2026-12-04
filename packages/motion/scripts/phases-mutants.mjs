/**
 * The frame loop's phases (src/clock/frame-loop.ts: one queue per phase, run in order) and their red controls: each
 * mutant breaks one part of the rule, and a named assertion of test/frame-loop-phases.test.ts has to fail on it. Run
 * with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/phases-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/phases-mutants.mjs 2          these
 *   node scripts/phases-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const PHASES = "test/frame-loop-phases.test.ts";
const loopFile = "src/clock/frame-loop.ts";

const QUEUES = "const queues = [new Map<FrameTask, Job>(), new Map<FrameTask, Job>(), new Map<FrameTask, Job>(), new Map<FrameTask, Job>()];";

const MUTANTS = [
  {
    n: 1,
    what: "the four phases share one queue",
    patches: [[loopFile, QUEUES, "const shared = new Map<FrameTask, Job>();\n  const queues = [shared, shared, shared, shared];"]],
    by: [PHASES, /seed \d+: task \d+ ran in its own phase/],
  },
  {
    n: 2,
    what: "layout and write share one queue",
    patches: [[loopFile, QUEUES, "const late = new Map<FrameTask, Job>();\n  const queues = [new Map<FrameTask, Job>(), new Map<FrameTask, Job>(), late, late];"]],
    by: [PHASES, /seed \d+: task \d+ ran in its own phase/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
