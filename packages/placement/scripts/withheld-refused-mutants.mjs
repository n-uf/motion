/**
 * Host-withheld drag places (`ops.swap` / `beside` / `join` returning `null` → `{ code: "withheld" }` in
 * src/tiling/drag.ts and src/tiling/hit.ts), and their red controls: each mutant breaks one part of the rule, and a
 * named assertion in test/tiling-withheld.test.ts has to fail on it. Run with the repository's mutant runner
 * (scripts/mutants.mjs):
 *
 *   node scripts/withheld-refused-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/withheld-refused-mutants.mjs 1 3        these
 *   node scripts/withheld-refused-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST_FILE = "test/tiling-withheld.test.ts";
const drag = "src/tiling/drag.ts";
const hit = "src/tiling/hit.ts";

const MUTANTS = [
  {
    n: 1,
    what: "withheld (a): null from ops.* falls back to lift.tree with refusal: null",
    patches: [
      [
        drag,
        'if (changed === null) return refused(held, { code: "withheld" });',
        "if (changed === null) return { ...lift, held, refusal: null, landing: liftRect, moved: [], opened: [], closed: [] };",
      ],
    ],
    by: [TEST_FILE, /withheld-refused: tilingConformance failed/, /withheld-refused holds across swap, beside and join/],
  },
  {
    n: 2,
    what: "withheld (b): withheld evaluated before self / folded / missing / still / join",
    patches: [
      [
        drag,
        `    const early = refusalBefore(held);
    if (early) return refused(held, early);
    const changed =
      held.kind === "swap"
        ? ops.swap(tree, subject, held.at)
        : held.kind === "beside"
          ? ops.beside(base.tree, subject, held.at, held.side, { kind: "half" })
          : ops.join!(base.tree, subject, held.at, held.index);
    if (changed === null) return refused(held, { code: "withheld" });`,
        `    const changed =
      held.kind === "swap"
        ? ops.swap(tree, subject, held.at)
        : held.kind === "beside"
          ? ops.beside(base.tree, subject, held.at, held.side, { kind: "half" })
          : ops.join
            ? ops.join(base.tree, subject, held.at, held.index)
            : null;
    if (changed === null) return refused(held, { code: "withheld" });
    const early = refusalBefore(held);
    if (early) return refused(held, early);`,
      ],
    ],
    by: [TEST_FILE, /precedence: self beats withheld/, /higher-precedence refusals/],
  },
  {
    n: 3,
    what: "withheld (c): fit evaluated before withheld on tight areas",
    patches: [
      [
        drag,
        'if (changed === null) return refused(held, { code: "withheld" });',
        `if (held.kind === "beside") {
      const target = base.layout.get(held.at);
      const split = ops.split(tree);
      if (target && split) {
        const dimension = held.side === "left" || held.side === "right" ? "width" : "height";
        const needs = options.min(subjectKey, split)[dimension];
        if (target[dimension] / 2 < needs) return refused(held, { code: "fit", pane: subjectKey, dimension, needs, gets: target[dimension] / 2 });
      }
    }
    if (changed === null) return refused(held, { code: "withheld" });`,
      ],
    ],
    by: [TEST_FILE, /withheld beats fit: conformance failed/, /withheld beats fit on tight areas/],
  },
  {
    n: 4,
    what: "withheld (d): goneSides ignores null from changeOf (removes withheld sides instead of keeping them refused)",
    patches: [
      [
        hit,
        `        const sides = ([facing, far] as const).filter((side) => {
          const arr = gives.get(side);
          return arr !== null && (arr === liftArrangement || (swap !== null && arr === swap));
        });`,
        `        const sides = ([facing, far] as const).filter((side) => {
          const arr = gives.get(side);
          return arr === null || arr === liftArrangement || arr === swap;
        });`,
      ],
    ],
    by: [TEST_FILE, /run-neighbor facing-only conformance/, /all 3 run-neighbor withholding cases/],
  },
  {
    n: 5,
    what: "withheld (e): drop the live(p) guard in homeLike(p) (home sticks over withheld zones)",
    patches: [
      [
        hit,
        "v = live(p) && (after(p.held).tree === lift.tree || arrangementOf(after(p.held).tree) === liftArrangement);",
        "v = after(p.held).tree === lift.tree || arrangementOf(after(p.held).tree) === liftArrangement;",
      ],
    ],
    by: [TEST_FILE, /home hold must not stick over withheld zone/, /withheld places are excluded from homePieces/],
  },
  {
    n: 6,
    what: "withheld (changeOf guard): remove refusalBefore guard in changeOf so ops is called on still/folded run neighbors",
    patches: [[drag, "if (refusalBefore(held) !== null) return null;", ""]],
    by: [TEST_FILE, /changeOf guard: ops never called on still run neighbor/, /higher-precedence refusals/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS });
