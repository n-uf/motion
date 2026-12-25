/**
 * "Can't go here" only over a place that takes nothing, and every distance measured to the nearest hit rect
 * (src/drag/landing/), with its red controls: each mutant breaks one part of the rule, and a named assertion of
 * test/landing-pending-not-refused.test.ts has to fail on it (mutant 5: of docking's test/line-glide-pending.test.ts, a
 * host window's glide). Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/pending-not-refused-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/pending-not-refused-mutants.mjs 2          these
 *   node scripts/pending-not-refused-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const TEST = "test/landing-pending-not-refused.test.ts";
const choose = "src/drag/landing/choose.ts";
const guides = "src/drag/landing/guides.ts";

/** The host-window replay in docking: its files are relative to packages/docking. */
const REPLAY = "test/line-glide-pending.test.ts";
const chooseFromDocking = "../motion/src/drag/landing/choose.ts";

const PENDING = "if (!spot && !inLane(held, p)) {";
const DISTANCE = "const d = distanceToLane(held, p);";
const GUIDE = 'if ((region === "lane" || region === "refused") && s.laneId && !s.farHeld) {';
const STRETCH = "inLane(l, p) && !(far && overRefusedStretch(l, p)));";

const MUTANTS = [
  {
    n: 1,
    what: "the far refusal restored: past the corner hold nothing is pending, so a host shows its tag",
    patches: [[choose, PENDING, "if (!spot && !far && !inLane(held, p)) {"]],
    by: [TEST, /px\/ms, \d+ Hz, \d+°/, /glide-never-refused/],
  },
  {
    n: 2,
    what: "the corner hold measured from the held lane's rect, not its hit area",
    patches: [[choose, DISTANCE, "const d = distanceTo(held.rect, p);"]],
    by: [TEST, /54 px past/, /measure-from-hits/],
  },
  {
    n: 3,
    what: "the held lane keeps its guide past the corner hold",
    patches: [[guides, GUIDE, 'if ((region === "lane" || region === "refused") && s.laneId) {']],
    by: [TEST, /\d at \d+,\d+ refused lane strip/, /held-guide-follows-spot/],
  },
  {
    n: 4,
    what: "past the corner hold, the touching lane's own refused stretch is pending (no tag over a place that takes nothing)",
    patches: [[choose, STRETCH, "inLane(l, p));"]],
    by: [TEST, /over the column's refused stretch/, /pending-frame/],
  },
  {
    n: 5,
    what: "the far refusal restored, on the host window's glide off a new column's line",
    packagePath: "packages/docking",
    patches: [[chooseFromDocking, PENDING, "if (!spot && !far && !inLane(held, p)) {"]],
    by: [REPLAY, /pending in the column/, /glide-never-refused/],
  },
];

await runMutants({ startVitest, packagePath: "packages/motion", mutants: MUTANTS });
