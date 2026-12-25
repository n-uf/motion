/**
 * Layout motion's rebase, "the frame the rects are measured in moved, and nothing moved on screen"
 * (src/layout/motion.ts and its items, src/layout/item.ts, with the settle's translate in src/values/step.ts), and its
 * red controls: each mutant breaks one part of the rule, and a named assertion of test/layout-rebase.test.ts has to fail
 * on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/rebase-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/rebase-mutants.mjs 2 6        these
 *   node scripts/rebase-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const REBASE = "test/layout-rebase.test.ts";
const motion = "src/layout/motion.ts";
const item = "src/layout/item.ts";
/** The settle's translate, which moves the value and the target together. */
const step = "src/values/step.ts";

const MOVE = "        part.rebase(x, y);\n";
const NO_PIXEL = "a rebase changes no pixel";

const MUTANTS = [
  {
    n: 1,
    what: "a rebase marks the rects seen",
    patches: [[motion, MOVE, `${MOVE}        unseen.delete(id);\n`]],
    by: [REBASE, /a jumped rect stays unseen/],
  },
  {
    n: 2,
    what: "a rebase marks the rects unseen",
    patches: [[motion, MOVE, `${MOVE}        unseen.set(id, onDraw ? null : ended());\n`]],
    by: [REBASE, /a seen rect stays seen/],
  },
  {
    n: 3,
    what: "a rebase resets the velocity",
    patches: [[step, "      this.goal[i] = this.goal[i]! + d[i]!;\n    }\n", "      this.goal[i] = this.goal[i]! + d[i]!;\n    }\n    this.v.fill(0);\n"]],
    by: [REBASE, /the velocity is kept/],
  },
  {
    n: 4,
    what: "a rebase leaves the target behind",
    patches: [[step, "      this.goal[i] = this.goal[i]! + d[i]!;\n", ""]],
    by: [REBASE, new RegExp(`${NO_PIXEL}: target on screen`)],
  },
  {
    n: 5,
    what: "a rebase leaves the box behind",
    patches: [[item, "      box = { x: box.x - dx, y: box.y - dy, width: box.width, height: box.height };\n      drawable.layOut(box);\n", ""]],
    by: [REBASE, new RegExp(`${NO_PIXEL}: (box|drawn box|box laid out) on screen`)],
  },
  {
    n: 6,
    what: "a rebase moves the box but does not lay it out",
    patches: [[item, "      drawable.layOut(box);\n      if (host.mark) host.mark(id);", "      if (host.mark) host.mark(id);"]],
    by: [REBASE, /the moved box reaches the drawable/],
  },
  {
    n: 7,
    what: "batched, the draw is left to a later frame (no write asked for)",
    patches: [[motion, 'if (onDraw && moved && !ticking && !rebasing) rebasing = loop.schedule("write", wroteRebase);', ""]],
    by: [REBASE, /a batched rebase asks for a frame to write it/],
  },
  {
    n: 8,
    what: "a zero rebase lays out and draws",
    patches: [[motion, "      if (x === 0 && y === 0) return;\n", ""]],
    by: [REBASE, /a zero rebase lays out nothing/],
  },
  {
    n: 9,
    what: "except is ignored",
    patches: [[motion, "        if (except.has(id)) continue;\n", ""]],
    by: [REBASE, /except leaves the item's numbers untouched/],
  },
  {
    n: 10,
    what: "dispose leaves a pending rebase write queued",
    patches: [[motion, "      rebasing?.();\n      rebasing = null;\n", "      rebasing = null;\n"]],
    by: [REBASE, /dispose cancels a pending rebase write/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
