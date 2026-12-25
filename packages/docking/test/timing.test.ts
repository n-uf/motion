/**
 * A timing guard for `targets()`: over the property check's generated windows, every drag of every item, how many solves of
 * its window one call is worth. A ratio, not milliseconds: a shared CI runner with every core taken is several times slower
 * than a laptop and varies by half from run to run, and `solve`, timed beside each call, slows by the same.
 *
 * - The median call is worth 22 to 28 solves, alone or with three busy processes to a core. The bound of 40 catches a drag
 *   that does its work twice (49), on any machine.
 * - The 95th percentile is 50 to 65 alone and up to 160 on such a machine, since one interrupted `solve` of some 30 µs moves
 *   its call's ratio. The bound of 250 catches a window kind whose drags get several times slower, not a small slowdown.
 * - What slows `solve` slows both and leaves the ratios as they are: the bound in milliseconds is for that. It is wide too (2
 *   to 3 ms on a laptop, 9 to 13 on a loaded runner).
 *
 * Each call is timed three times and its least taken.
 */
import { describe, expect, it } from "vitest";
import { solve, type DockState } from "../src";
import { targets } from "../src/drag";
import { modelState } from "./model-window";

const timed = (f: () => unknown): number => {
  const t0 = performance.now();
  f();
  return performance.now() - t0;
};
const quantile = (xs: readonly number[], q: number): number => [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))]!;

describe("targets() timing", () => {
  it("one call is worth under 40 solves in the median and 250 at the 95th percentile, over the generated windows", () => {
    const calls: [DockState, string][] = [];
    for (let seed = 1; seed <= 120; seed++) {
      const s = modelState(seed);
      for (const id of Object.keys(s.items)) if (!s.items[id]!.fixed && !s.items[id]!.closed) calls.push([s, id]);
    }
    const drag = calls.map(() => Infinity);
    const one = calls.map(() => Infinity);
    for (let pass = 0; pass < 3; pass++)
      calls.forEach(([s, id], i) => {
        // (Side by side, so both see the same machine.)
        one[i] = Math.min(one[i]!, timed(() => solve(s)));
        drag[i] = Math.min(drag[i]!, timed(() => targets(s, id)));
      });
    const solves = drag.map((d, i) => d / one[i]!);
    expect(calls.length).toBeGreaterThan(500);
    expect(quantile(solves, 0.5), "solves a call is worth, median").toBeLessThan(40);
    expect(quantile(solves, 0.95), "solves a call is worth, 95th percentile").toBeLessThan(250);
    expect(quantile(drag, 0.95), "ms a call takes, 95th percentile").toBeLessThan(50);
  });
});
