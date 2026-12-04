/**
 * `lanes()` is remembered per state, dragged item and options (src/lanes.ts, `baseOf`), as a property over test
 * windows of three kinds and sizes, every item dragged, with options that change the answer, asked in a seeded order on
 * one state:
 *
 * - **the memo never changes the answer:** each call gives what the same call gives on a fresh copy of the state
 *   (nothing remembered yet), whatever was asked of the state before it.
 * - **remembered:** the same state, item and options asked again give the very same lanes.
 */
import { describe, expect, it } from "vitest";
import { solve, type DockLaneOptions, type DockState } from "../src";
import { lanes } from "../src/lanes";
import { WINDOW_A, WINDOW_B, WINDOW_BARE, winState } from "../src/testing/windows";

/** A seeded generator (mulberry32), so every run walks the same paths. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The windows: three kinds at three sizes. */
const STATES: { name: string; state: DockState }[] = [
  ["A", WINDOW_A],
  ["B", WINDOW_B],
  ["bare", WINDOW_BARE],
].flatMap(([name, spec]) => [240, 300, 420].map((size) => ({ name: `${name as string} ${size}`, state: winState(spec as typeof WINDOW_A, { size }) })));

/** Options that each change some answer: none, no pitched spots, pitched stretches, a previous layout. */
const optionsFor = (state: DockState): { name: string; o: DockLaneOptions }[] => [
  { name: "none", o: {} },
  { name: "pitch 0", o: { pitch: 0 } },
  { name: "pitched", o: { stretchPositions: "pitched" } },
  { name: "previous", o: { previous: solve(state) } },
];

/** A call's answer as plain data (a fresh copy's answer is built anew). */
const plain = (x: unknown): unknown => JSON.parse(JSON.stringify(x)) as unknown;

describe("lanes() remembered, as a property", () => {
  it("each call gives what it gives on a fresh copy of the state, whatever was asked before; the same call again gives the same lanes", () => {
    STATES.forEach(({ name, state }, w) => {
      const next = seeded(4100 + w);
      const options = optionsFor(state);
      const calls = Object.keys(state.items).flatMap((id) => options.map((opt) => ({ id, opt })));
      for (let i = calls.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [calls[i], calls[j]] = [calls[j]!, calls[i]!];
      }
      for (const { id, opt } of calls) {
        const got = lanes(state, id, opt.o);
        const fresh = lanes(structuredClone(state), id, opt.o);
        expect(plain(got), `${name}: ${id} with ${opt.name} as on a fresh copy`).toEqual(plain(fresh));
        expect(lanes(state, id, opt.o).lanes, `${name}: ${id} with ${opt.name} remembered`).toBe(got.lanes);
      }
    });
  });
});
