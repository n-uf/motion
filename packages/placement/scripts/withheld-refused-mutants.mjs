/**
 * Host-withheld drag places (`ops.swap` / `beside` / `join` returning `null` → `{ code: "withheld" }`: the split tree's
 * preview in src/tiling/split-solver/, the core's refusal in src/solver/), and their red controls: each mutant breaks one
 * part of the rule, and a named assertion in test/tiling-withheld.test.ts has to fail on it. Run with the repository's
 * mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/withheld-refused-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/withheld-refused-mutants.mjs 1 3        these
 *   node scripts/withheld-refused-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const TEST_FILE = "test/tiling-withheld.test.ts";
const split = "src/tiling/split-solver";
const core = "src/solver";

const MUTANTS = [
  {
    n: 1,
    what: "withheld (a): null from ops.* falls back to the lift with refusal: null",
    patches: [[core, '?? { ...lift, refusal: { code: "withheld" }, landing: null }', "?? { ...lift, refusal: null, landing }"]],
    by: [TEST_FILE, /withheld-refused: tilingConformance failed/, /withheld-refused holds across swap, beside and join/],
  },
  {
    n: 2,
    what: "withheld (b): withheld evaluated before self / folded / missing / still / join",
    patches: [
      [
        split,
        `      const early = refusalBefore(drag, place);
      if (early) return refused(early);
      const changed = changeOf(drag, place);
      if (changed === null) return null;`,
        `      const changed = place.kind === "join" && !ops.join ? null : changeOf(drag, place);
      if (changed === null) return null;
      const early = refusalBefore(drag, place);
      if (early) return refused(early);`,
      ],
    ],
    by: [TEST_FILE, /precedence: self beats withheld/, /higher-precedence refusals/],
  },
  {
    n: 3,
    what: "withheld (c): fit evaluated before withheld on tight areas",
    patches: [
      [
        split,
        "      if (changed === null) return null;\n",
        `      if (place.kind === "beside") {
        const target = base.layout.panes.get(place.at);
        const tree = ops.split(lift.state);
        if (target && tree) {
          const dimension = place.side === "left" || place.side === "right" ? "width" : "height";
          const pane = keyOf(drag.subject);
          const needs = options.min(pane, tree)[dimension];
          if (target[dimension] / 2 < needs) return refused({ code: "fit", pane, dimension, needs, gets: target[dimension] / 2 });
        }
      }
      if (changed === null) return null;
`,
      ],
    ],
    by: [TEST_FILE, /withheld beats fit: conformance failed/, /withheld beats fit on tight areas/],
  },
  {
    n: 4,
    what: "withheld (d): goneSides ignores null from changeOf (removes withheld sides instead of keeping them refused)",
    patches: [[split, "return arr !== null && (arr === liftArrangement || (swap !== null && arr === swap));", "return arr === null || arr === liftArrangement || arr === swap;"]],
    by: [TEST_FILE, /run-neighbor facing-only conformance/, /all 3 run-neighbor withholding cases/],
  },
  {
    n: 5,
    what: "withheld (e): drop the live guard in homeLike (home sticks over withheld zones)",
    patches: [[core, "(is = !carriedIn && live(place) && (", "(is = !carriedIn && ("]],
    by: [TEST_FILE, /home hold must not stick over withheld zone/, /withheld places are excluded from homePieces/],
  },
  {
    n: 6,
    what: "withheld (changeOf guard): remove refusalBefore guard in changeOf so ops is called on still/folded run neighbors",
    patches: [[split, "changeOf: (place) => (refusalBefore(drag, place) === null ? changeOf(drag, place) : null),", "changeOf: (place) => changeOf(drag, place),"]],
    by: [TEST_FILE, /changeOf guard: ops never called on still run neighbor/, /higher-precedence refusals/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
