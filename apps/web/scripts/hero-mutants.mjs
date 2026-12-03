// The home hero's recorded run glides (src/demos/hero.ts simulateRun) and its red controls: each mutant breaks the run
// the way a jump would come back, and a named assertion of scripts/hero.test.mjs has to fail on it. Run with the
// repository's runner for node tests (scripts/node-mutants.mjs), from this app's folder:
//
//   node scripts/hero-mutants.mjs            every mutant
//   node scripts/hero-mutants.mjs control    none: the test as it is, all green
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runNodeMutants } from "../../../scripts/node-mutants.mjs";

const TEST = "scripts/hero.test.mjs";
const hero = "src/demos/hero.ts";

const MUTANTS = [
  {
    n: 1,
    what: "no frame shows the panel before its target: the target comes in the tick that added it",
    patches: [[hero, "  clock.frame();\n", ""]],
    by: [TEST, /the run glides/],
  },
];

runNodeMutants({ folder: resolve(dirname(fileURLToPath(import.meta.url)), ".."), mutants: MUTANTS });
