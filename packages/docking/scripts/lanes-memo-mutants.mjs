/**
 * `lanes()` remembered per state, dragged item and options (src/lanes/index.ts, `baseOf` and its key) and its red controls:
 * each mutant breaks one part of the rule, and a named assertion of test/lanes-memo.test.ts has to fail on it. Run with
 * the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/lanes-memo-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/lanes-memo-mutants.mjs 2          these
 *   node scripts/lanes-memo-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const MEMO = "test/lanes-memo.test.ts";
const lanesFile = "src/lanes/index.ts";

const KEY = "  const key = keyOf(dragged, options);\n  let perState = memo.get(state);";

const MUTANTS = [
  {
    n: 1,
    what: "the memo's key leaves the options out",
    patches: [[lanesFile, KEY, "  const key = keyOf(dragged, {});\n  let perState = memo.get(state);"]],
    by: [MEMO, /: \S+ with .+ as on a fresh copy/],
  },
  {
    n: 2,
    what: "the memo's key leaves the dragged item out",
    patches: [[lanesFile, KEY, "  const key = keyOf(\"\", options);\n  let perState = memo.get(state);"]],
    by: [MEMO, /: \S+ with .+ as on a fresh copy/],
  },
  {
    n: 3,
    what: "nothing is remembered",
    patches: [[lanesFile, "  let base = perState.get(key);\n", "  let base: Base | undefined;\n"]],
    by: [MEMO, /: \S+ with .+ remembered/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS });
