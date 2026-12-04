/**
 * The frame loop's phases (src/clock/frame-loop.ts) as a property, over seeded schedules: tasks queued before a frame
 * in any phase, and follow-ups each task queues while it runs, in any phase, a few levels deep.
 *
 * - **its own phase:** every task runs once, in the phase it was queued for.
 * - **in order:** within a frame the phases run input, update, layout, write.
 * - **when:** a task queued outside a frame runs in the next frame; a follow-up for the phase running or a later one
 *   runs in the same frame, one for an earlier phase in the frame after.
 */
import { describe, expect, it } from "vitest";
import { createFakeClock, createFrameLoop, PHASES, type Phase } from "../src/clock";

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
const pick = (next: () => number, n: number): number => Math.floor(next() * n);

interface Ran {
  readonly id: number;
  readonly queued: Phase;
  readonly ranIn: Phase;
  readonly frame: number;
  /** The frame it was due in. */
  readonly due: number;
}

const SEEDS = 200;

describe("frame loop phases, as a property", () => {
  it("every task runs once, in its own phase, in phase order, in the frame it is due", () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const next = seeded(seed);
      const clock = createFakeClock();
      const loop = createFrameLoop({ clock });
      const ran: Ran[] = [];
      let queued = 0;
      let frameNow = 0;

      /** Queue a task for `phase`, due in frame `due`, which may queue follow-ups `depth` levels down. */
      const queue = (phase: Phase, due: number, depth: number): void => {
        const id = queued++;
        loop.schedule(phase, (frame) => {
          ran.push({ id, queued: phase, ranIn: frame.phase, frame: frame.index, due });
          if (depth === 0) return;
          for (let k = pick(next, 3); k > 0; k--) {
            const later = PHASES[pick(next, PHASES.length)]!;
            const earlier = PHASES.indexOf(later) < PHASES.indexOf(frame.phase);
            queue(later, frame.index + (earlier ? 1 : 0), depth - 1);
          }
        });
      };

      for (let round = 0; round < 3; round++) {
        for (let k = 1 + pick(next, 5); k > 0; k--) queue(PHASES[pick(next, PHASES.length)]!, frameNow, 3);
        clock.frame();
        frameNow++;
      }
      for (let k = 0; k < 4; k++) {
        clock.frame();
        frameNow++;
      }

      expect(ran.length, `seed ${seed}: every task ran once`).toBe(queued);
      expect(new Set(ran.map((r) => r.id)).size, `seed ${seed}: every task ran once`).toBe(queued);
      for (const r of ran) {
        expect(r.ranIn, `seed ${seed}: task ${r.id} ran in its own phase`).toBe(r.queued);
        expect(r.frame, `seed ${seed}: task ${r.id} (${r.queued}) ran in the frame it was due`).toBe(r.due);
      }
      for (let i = 1; i < ran.length; i++) {
        const [a, b] = [ran[i - 1]!, ran[i]!];
        if (a.frame !== b.frame) continue;
        expect(PHASES.indexOf(b.ranIn) >= PHASES.indexOf(a.ranIn), `seed ${seed}: phases in order in frame ${a.frame}`).toBe(true);
      }
    }
  });
});
