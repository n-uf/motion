/**
 * Where a tiling hit's one hold starts (`TilingHitOptions.start`, src/tiling/hit/) and the cap the hit shows
 * (`TilingHit.cap`), and their red controls: each mutant breaks one part of the rule, and a named assertion has to fail
 * on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/tiling-hit-start-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/tiling-hit-start-mutants.mjs 2          these
 *   node scripts/tiling-hit-start-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const HIT = "test/tiling-hit.test.ts";
const FRAME = "test/tiling-fold-strip-frame.test.ts";
const hit = "src/tiling/hit";

const MUTANTS = [
  {
    n: 1,
    what: "hit start: the start is ignored",
    patches: [[hit, 'let startAtHome = options.start === "home" && home !== null;', "let startAtHome = false;"]],
    by: [HIT, /start \(from home\)/, /start: a hit made with start: "home" reads from home/],
  },
  {
    n: 2,
    what: "hit start: the start is applied again at a later read",
    patches: [[hit, "        startAtHome = false;\n", ""]],
    by: [HIT, /start \(once\)/, /start: a hit made with start: "home" reads from home/],
  },
  {
    n: 3,
    what: "hit start: home with no home starts somewhere other than nothing held",
    patches: [[hit, 'let startAtHome = options.start === "home" && home !== null;', 'let startAtHome = options.start === "home";']],
    by: [FRAME, /start \(no home\)/, /a hit made with start: "home" reads from home/],
  },
  {
    n: 4,
    what: "hit cap: the hit shows the default cap, not the one it resolved",
    patches: [[hit, "    cap: core.cap,\n", "    cap: 0.25,\n"]],
    by: [HIT, /cap: as given/, /the hit shows the cap it resolved/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
