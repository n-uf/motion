/**
 * "A rest no frame drew counts for nothing at the release" (src/drag/landing/, src/drag/intent/) and its red controls:
 * each mutant breaks one part of the rule, and a named assertion of test/release-unseen-rest.test.ts has to fail on it.
 * Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/release-rest-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/release-rest-mutants.mjs 2 9        these
 *   node scripts/release-rest-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST = "test/release-unseen-rest.test.ts";
/** The landing model: its release, the sample it takes, and the lane and spot that sample holds. */
const landing = "src/drag/landing/model.ts";
const sample = "src/drag/landing/sample.ts";
const choose = "src/drag/landing/choose.ts";
const intent = "src/drag/intent/model.ts";

const FLAG = "s.unseen = !!last && time - last.t >= c.handGap;";
const STEP = "const step = s.unseen ? Infinity : hand.step;";
const COUNTS = "const counts = !s.unseen && hand.steady && hand.speed <= gates.slideSpeed;";
const ALONG = "const spot = far ? null : along(c, s, held, p, step);";
const STAMP = "s.unseen = !!s.lastPoint && time - s.lastT >= RELEASE_STALE_MS;";
const SPEED = "s.speed.push(p, t, !s.unseen);";
const RESET = "        } finally {\n          s.unseen = false;\n        }";

const MUTANTS = [
  {
    n: 1,
    what: "landing: the release's sample counts the unseen time (the old rule)",
    patches: [[landing, FLAG, "s.unseen = false;"]],
    by: [TEST, /P1 landing/],
  },
  {
    n: 2,
    what: "landing: every release sample is blind, under the gap too",
    patches: [[landing, FLAG, "s.unseen = !!last;"]],
    by: [TEST, /P2 landing/],
  },
  {
    n: 3,
    what: "landing: exactly the gap is no unseen rest",
    patches: [[landing, FLAG, "s.unseen = !!last && time - last.t > c.handGap;"]],
    by: [TEST, /P1 landing example: a crawl exactly the gap/],
  },
  {
    n: 4,
    what: "landing: the blind sample still adds to a slide",
    patches: [[sample, COUNTS, "const counts = hand.steady && hand.speed <= gates.slideSpeed;"]],
    by: [TEST, /P1 landing example: a crawl into the slide's count/],
  },
  {
    n: 5,
    what: "landing: the unseen time measured from the last move, not the last frame",
    patches: [[landing, FLAG, "s.unseen = !!last && !!s.moved && time - s.moved.t >= c.handGap;"]],
    by: [TEST, /P2 landing/],
  },
  {
    n: 6,
    what: "landing: any frame since the move makes the rest count, up to the release",
    patches: [[landing, FLAG, "s.unseen = !!last && !!s.moved && s.moved.t === last.t && time - last.t >= c.handGap;"]],
    by: [TEST, /P2b landing/],
  },
  {
    n: 7,
    what: "landing: the gap is 40 ms whatever `pause` is",
    patches: [[landing, FLAG, "s.unseen = !!last && time - last.t >= 40;"]],
    by: [TEST, /P1 landing example: 35 ms unseen/],
  },
  {
    n: 8,
    what: "landing: a spot along the held lane reads the hand's step, not the blind one",
    patches: [[choose, ALONG, "const spot = far ? null : along(c, s, held, p, s.unseen ? s.hand.step : step);"]],
    by: [TEST, /P1 landing example: the spot after a crawl/],
  },
  {
    n: 9,
    what: "landing: the blind sample's step left as the hand read it",
    patches: [[sample, STEP, "const step = hand.step;"]],
    by: [TEST, /P1 landing/],
  },
  {
    n: 10,
    what: "intent: the release's sample stamped at its own time (the old rule)",
    patches: [[intent, STAMP, "s.unseen = false;"]],
    by: [TEST, /P3 intent/],
  },
  {
    n: 11,
    what: "intent: every release sample stamped at the last frame's time, under the gap too",
    patches: [[intent, STAMP, "s.unseen = !!s.lastPoint;"]],
    by: [TEST, /P4 intent/],
  },
  {
    n: 12,
    what: "intent: exactly the gap is no unseen rest",
    patches: [[intent, STAMP, "s.unseen = !!s.lastPoint && time - s.lastT > RELEASE_STALE_MS;"]],
    by: [TEST, /P3 intent example: exactly the gap/],
  },
  {
    n: 13,
    what: "intent: the stamped sample reads its move as made in no time (the aim ends, a target no frame showed lands)",
    patches: [[intent, SPEED, "s.speed.push(p, t, true);"]],
    by: [TEST, /P5 intent example/],
  },
  {
    n: 14,
    what: "landing: a release with no frame before it reads the last frame's time",
    patches: [[landing, FLAG, "s.unseen = time - last!.t >= c.handGap;"]],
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
