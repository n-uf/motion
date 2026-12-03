/**
 * "A rest no frame drew counts for nothing at the release" (src/drag/landing.ts, src/drag/intent.ts) and its red
 * controls: each mutant breaks one part of the rule, and a named assertion of test/release-unseen-rest.test.ts has to
 * fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/release-rest-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/release-rest-mutants.mjs 2 9        these
 *   node scripts/release-rest-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST = "test/release-unseen-rest.test.ts";
const landing = "src/drag/landing.ts";
const intent = "src/drag/intent.ts";

const FLAG = "unseen = !!last && time - last.t >= handGap;";
const STEP = "step = unseen ? Infinity : hand.step;";
const COUNTS = "const counts = !unseen && hand.steady && hand.speed <= gates.slideSpeed;";
const ALONG = "const s = far ? null : along(held, p, step);";
const STAMP = "unseen = !!lastPoint && time - lastT >= HAND_SPEED.gap;";
const SPEED = "if (!unseen) speed = speed * 0.5";
const RESET = "        } finally {\n          unseen = false;\n        }";

const MUTANTS = [
  {
    n: 1,
    what: "landing: the release's sample counts the unseen time (the old rule)",
    patches: [[landing, FLAG, "unseen = false;"]],
    by: [TEST, /P1 landing/],
  },
  {
    n: 2,
    what: "landing: every release sample is blind, under the gap too",
    patches: [[landing, FLAG, "unseen = !!last;"]],
    by: [TEST, /P2 landing/],
  },
  {
    n: 3,
    what: "landing: exactly the gap is no unseen rest",
    patches: [[landing, FLAG, "unseen = !!last && time - last.t > handGap;"]],
    by: [TEST, /P1 landing example: a crawl exactly the gap/],
  },
  {
    n: 4,
    what: "landing: the blind sample still adds to a slide",
    patches: [[landing, COUNTS, "const counts = hand.steady && hand.speed <= gates.slideSpeed;"]],
    by: [TEST, /P1 landing example: a crawl into the slide's count/],
  },
  {
    n: 5,
    what: "landing: the unseen time measured from the last move, not the last frame",
    patches: [[landing, FLAG, "unseen = !!last && !!moved && time - moved.t >= handGap;"]],
    by: [TEST, /P2 landing/],
  },
  {
    n: 6,
    what: "landing: any frame since the move makes the rest count, up to the release",
    patches: [[landing, FLAG, "unseen = !!last && !!moved && moved.t === last.t && time - last.t >= handGap;"]],
    by: [TEST, /P2b landing/],
  },
  {
    n: 7,
    what: "landing: the gap is 40 ms whatever `pause` is",
    patches: [[landing, FLAG, "unseen = !!last && time - last.t >= HAND_SPEED.gap;"]],
    by: [TEST, /P1 landing example: 35 ms unseen/],
  },
  {
    n: 8,
    what: "landing: a spot along the held lane reads the hand's step, not the blind one",
    patches: [[landing, ALONG, "const s = far ? null : along(held, p, unseen ? hand.step : step);"]],
    by: [TEST, /P1 landing example: the spot after a crawl/],
  },
  {
    n: 9,
    what: "landing: the blind sample's step left as the hand read it",
    patches: [[landing, STEP, "step = hand.step;"]],
    by: [TEST, /P1 landing/],
  },
  {
    n: 10,
    what: "intent: the release's sample stamped at its own time (the old rule)",
    patches: [[intent, STAMP, "unseen = false;"]],
    by: [TEST, /P3 intent/],
  },
  {
    n: 11,
    what: "intent: every release sample stamped at the last frame's time, under the gap too",
    patches: [[intent, STAMP, "unseen = !!lastPoint;"]],
    by: [TEST, /P4 intent/],
  },
  {
    n: 12,
    what: "intent: exactly the gap is no unseen rest",
    patches: [[intent, STAMP, "unseen = !!lastPoint && time - lastT > HAND_SPEED.gap;"]],
    by: [TEST, /P3 intent example: exactly the gap/],
  },
  {
    n: 13,
    what: "intent: the stamped sample reads its move as made in no time (the aim ends, a target no frame showed lands)",
    patches: [[intent, SPEED, "speed = speed * 0.5"]],
    by: [TEST, /P5 intent example/],
  },
  {
    n: 14,
    what: "landing: a release with no frame before it reads the last frame's time",
    patches: [[landing, FLAG, "unseen = time - last!.t >= handGap;"]],
    by: [TEST, /Cannot read properties of null/, /a release with no frame before it/],
  },
  {
    n: 15,
    what: "landing: the blind flag outlives the release's sample",
    patches: [[landing, RESET, "        } finally {\n        }"]],
    by: [TEST, /P1 landing example: a crawl frame after the release/],
  },
];

await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
