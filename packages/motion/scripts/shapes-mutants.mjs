/**
 * The value shapes (src/shapes.ts: a value's components, made back into a value, and component-wise equality) and
 * their red controls: each mutant breaks one part of the rule, and a named assertion of test/shapes.test.ts has to
 * fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/shapes-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/shapes-mutants.mjs 2 3        these
 *   node scripts/shapes-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const SHAPES = "test/shapes.test.ts";
const shapes = "src/shapes.ts";

const MUTANTS = [
  {
    n: 1,
    what: "a vector's components are all copied from its first",
    patches: [[shapes, "out[i] = (value as Vector)[i]!;", "out[i] = (value as Vector)[0]!;"]],
    by: [SHAPES, /seed \d+: round trip/],
  },
  {
    n: 2,
    what: "two vectors are compared by their first components only",
    patches: [[shapes, "if (u[i] !== v[i]) return false;", "if (u[0] !== v[0]) return false;"]],
    by: [SHAPES, /seed \d+: differs with component [1-9]\d* moved/],
  },
  {
    n: 3,
    what: "two rects are compared without their heights",
    patches: [[shapes, " && p.height === q.height;", ";"]],
    by: [SHAPES, /seed \d+: differs with component 3 moved/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
