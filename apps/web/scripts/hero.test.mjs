// The home hero's recorded run (src/demos/hero.ts simulateRun) glides: the first frame after the start is between
// where the panel was and its target, no frame jumps, and the run passes its own checks. Layout motion glides only from
// a place a frame has shown, so a run that gave the target in the tick that added the panel would draw a jump and the
// hero's scope would show it (run: npm test; red controls: node scripts/hero-mutants.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerTsHooks } from "../../../scripts/ts-hooks.mjs";

registerTsHooks();
const { simulateRun } = await import("../src/demos/hero.ts");
const { SETTLE_TEMPO } = await import("@n-uf/motion");
const { checkNoJumps } = await import("@n-uf/motion/testing");

const KEYS = ["x", "y", "width", "height"];
const panel = { x: 0, y: 0, width: 120, height: 64 };
// The server's run (HeroScope.astro) and the island's (a measured pad: other sizes, some sides alike, either way).
const SHAPES = {
  "the server's run": [panel, { x: 300, y: 120, width: 120, height: 72 }],
  "along x only": [panel, { x: 260, y: 0, width: 120, height: 64 }],
  "back to the start": [{ x: 300, y: 120, width: 120, height: 72 }, panel],
  "a wider pad": [panel, { x: 180, y: 40, width: 220, height: 96 }],
};

for (const [tempo, omega] of Object.entries(SETTLE_TEMPO))
  for (const [shape, [from, to]] of Object.entries(SHAPES))
    test(`the hero's run glides: ${shape}, ${tempo}`, () => {
      const { samples, report } = simulateRun(from, to, omega);
      assert.ok(samples.length > 2, `the run glides: it drew ${samples.length - 1} frames after the start`);
      const first = samples[1].rect;
      for (const k of KEYS) {
        if (from[k] === to[k]) continue;
        const lo = Math.min(from[k], to[k]), hi = Math.max(from[k], to[k]);
        assert.ok(first[k] > lo && first[k] < hi, `the run glides: its first frame's ${k} is ${first[k]}, not between ${from[k]} and ${to[k]}`);
      }
      assert.deepEqual(checkNoJumps(samples.map((s) => ({ ...s, target: to })), omega).failures, [], "no frame jumps");
      assert.ok(report.ok, `the run passes its checks: ${JSON.stringify(report.checks)}`);
    });

test("a run that doesn't move passes as it stands", () => {
  const { report } = simulateRun(panel, panel, SETTLE_TEMPO.default);
  assert.ok(report.ok);
});
