/**
 * A stack's » entry (src/stack/layout.ts): null, or holding the items placed in it, never empty. Each mutant breaks
 * that, and a named assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/stack-menu-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/stack-menu-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const SQUEEZE = "test/stack-squeeze.test.ts";
const layout = "src/stack/layout.ts";

const MUTANTS = [
  {
    n: 1,
    what: "the » entry is drawn with no item in it",
    patches: [[layout, "const menu: StackMenu | null = inside.length > 0 ? {", "const menu: StackMenu | null = inside.length >= 0 ? {"]],
    by: [SQUEEZE, /a » entry holds at least one item/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS, property: null });
