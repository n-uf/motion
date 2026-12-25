/**
 * Layout motion's "settle from where it is drawn, once a frame has seen it" (src/layout/motion.ts) and its red
 * controls: each mutant breaks one part of the rule, and a named assertion of test/layout-seen.test.ts has to fail on
 * it. The rule reads the loop's count of frames ended (src/clock/frame-loop.ts); mutants of that count fail a named
 * assertion of test/clock.test.ts. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/seen-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/seen-mutants.mjs 2 9        these
 *   node scripts/seen-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const SEEN = "test/layout-seen.test.ts";
const CLOCK = "test/clock.test.ts";
const motion = "src/layout/motion.ts";
/** One item, which says when its drawn rect is on screen (`hold`, `glideFrom`). */
const item = "src/layout/item.ts";
/** The loop's count of frames ended, which the rule reads. */
const loopFile = "src/clock/frame-loop.ts";

const ASK = 'if (!onDraw && !seeing) seeing = loop.schedule("write", sawFrame);';
const STAMP = "unseen.set(id, onDraw ? null : ended());";
const HELD = "so a drop right after it glides.\n      host.seen(id);";
const GLID = "`from` is on screen.\n      host.seen(id);";
/** `seen` told to leave the frame asked for: the item's call passes the flag, the motion's `seen` reads it. */
const SEEN_ONLY = [motion, "  const seen = (id: string): void => {\n    unseen.delete(id);\n", "  const seen = (id: string, only?: boolean): void => {\n    unseen.delete(id);\n    if (only) return;\n"];
const seenOnly = (anchor) => anchor.replace("host.seen(id);", "(host.seen as (id: string, only: boolean) => void)(id, true);");

const MUTANTS = [
  {
    n: 1,
    what: "a target ignores that the jumped rect is not seen (today's glide)",
    patches: [[motion, "  const isUnseen = (id: string): boolean => {\n", "  const isUnseen = (id: string): boolean => {\n    return false;\n"]],
    by: [SEEN, /P1 a target before the jump was seen is placed at once/],
  },
  {
    n: 2,
    what: "an unbatched jump asks for no frame (an idle loop never sees it)",
    patches: [[motion, ASK, ""]],
    by: [SEEN, /P2 a jump asks for a frame/],
  },
  {
    n: 3,
    what: "a jump is stamped one frame late",
    patches: [[motion, STAMP, "unseen.set(id, onDraw ? null : ended() + 1);"]],
    by: [SEEN, /P2 once seen/],
  },
  {
    n: 4,
    what: "a jump counts as seen inside the frame it was made in",
    patches: [[motion, "if (at === null || at === ended()) return true;", "if (at === null) return true;"]],
    by: [SEEN, /P3 a target later in the frame the jump was made in is a jump/],
  },
  {
    n: 5,
    what: "batched, a jump is stamped when made, not when a batch writes it",
    patches: [[motion, STAMP, "unseen.set(id, ended());"]],
    by: [SEEN, /P3 batched: a jump not yet written is not seen/],
  },
  {
    n: 6,
    what: "a flush counts as a frame's end",
    patches: [[motion, "if (unseen.get(id) === null) unseen.set(id, ended());", "if (unseen.get(id) === null) unseen.set(id, ticking ? ended() : -1);"]],
    by: [SEEN, /P3 flush is not a frame/],
  },
  {
    n: 7,
    what: "hold leaves the jump unseen (the caller's word is not believed)",
    patches: [[item, HELD, "so a drop right after it glides."]],
    by: [SEEN, /P4 a jump then a hold at the same rect/],
  },
  {
    n: 8,
    what: "glideFrom leaves the jump unseen",
    patches: [[item, GLID, "`from` is on screen."]],
    by: [SEEN, /P4 glideFrom's from counts as seen/],
  },
  {
    n: 9,
    what: "every jump queues a frame task of its own",
    patches: [[motion, ASK, 'if (!onDraw) seeing = loop.schedule("write", () => sawFrame());']],
    by: [SEEN, /P6 one frame for a burst of jumps/],
  },
  {
    n: 10,
    what: "the frame that sees a jump is asked for as a movement (wake)",
    patches: [[motion, ASK, "if (!onDraw && !seeing) {\n      wake();\n      seeing = () => {};\n    }"]],
    by: [SEEN, /P6 a jump is not a movement/],
  },
  {
    n: 11,
    what: "removing the last jumped item leaves its frame asked for",
    patches: [[motion, "    if (unseen.size === 0) {\n      seeing();\n      seeing = null;", "    if (unseen.size === 0) {\n      seeing = null;"]],
    by: [SEEN, /P7 removing the last jumped item cancels the frame/],
  },
  {
    n: 12,
    what: "dispose leaves the frame asked for",
    patches: [[motion, "      unseen.clear();\n      seeing?.();\n", "      unseen.clear();\n"]],
    by: [SEEN, /P7 dispose cancels the frame/],
  },
  {
    n: 13,
    what: "under reduced motion a jump is still recorded and asks for a frame",
    patches: [[motion, "    if (reduced()) return;\n    unseen.set", "    unseen.set"]],
    by: [SEEN, /P8 no frame under reduced motion/],
  },
  {
    n: 14,
    what: "stale stamps keep the frame asked for (one motion's seen jumps hold the loop)",
    patches: [[motion, "    for (const [other, at] of unseen) if (at !== null && at !== now) unseen.delete(other);\n", ""]],
    by: [SEEN, /P10 removing the first motion's last jumped item/],
  },
  {
    n: 15,
    what: "frames are read from the stats, which a reset zeroes",
    patches: [[motion, "const ended = (): number => loop.framesEnded;", "const ended = (): number => loop.stats().frames;"]],
    by: [SEEN, /P11 once a frame has ended, a reset leaves the jump seen/],
  },
  {
    n: 16,
    what: "hold marks the jump seen but leaves its frame asked for",
    patches: [[item, HELD, seenOnly(HELD)], SEEN_ONLY],
    by: [SEEN, /P7 holding the last jumped item cancels the frame/],
  },
  {
    n: 17,
    what: "glideFrom marks the jump seen but leaves its frame asked for",
    patches: [[item, GLID, seenOnly(GLID)], SEEN_ONLY],
    by: [SEEN, /P7 gliding from the last jumped item cancels the frame/],
  },
  {
    n: 18,
    what: "the loop's reset of its stats zeroes the frames ended too",
    patches: [[loopFile, "    resetStats() {\n      frameCount = 0;", "    resetStats() {\n      framesEnded = 0;\n      frameCount = 0;"]],
    by: [CLOCK, /a reset of the stats leaves the frames ended/],
  },
  {
    n: 19,
    what: "the loop counts a frame as ended when it starts",
    patches: [
      [loopFile, "    running = true;\n", "    framesEnded++;\n    running = true;\n"],
      [loopFile, "    framesEnded++;\n    frameCount++;", "    frameCount++;"],
    ],
    by: [CLOCK, /a frame counts as ended only after its last phase/],
  },
];

// No early stop: the file's tests are quick, and a mutant has to fail the assertion it names, not the first one.
await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
