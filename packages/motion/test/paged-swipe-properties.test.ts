/** The paged swipe's finger rules, on generated paths: a claimed start, and a scroll that never pages. */
import { describe, expect, it } from "vitest";
import { PAGED_SWIPE_DEFAULTS, PAGED_SWIPE_IDLE, pagedSwipeReducer, type PagedSwipeConfig, type PagedSwipeInput, type PagedSwipeState } from "../src/gestures";

/** A small seeded generator, so a failure names its seed. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Path {
  readonly events: readonly PagedSwipeInput[];
  /** The index of every `scrolled` event. */
  readonly scrolls: readonly number[];
}

/** One finger's path: a start, 2 to 20 moves of any shape, an end; `scrolled` events sprinkled in at `scrollShare`. */
function fingerPath(random: () => number, options: { claimed: boolean; scrollShare: number; t0: number }): Path {
  const events: PagedSwipeInput[] = [];
  const scrolls: number[] = [];
  let t = options.t0;
  let x = 100 + random() * 600;
  let y = 100 + random() * 400;
  events.push({ type: "touch-start", x, y, t, claimed: options.claimed });
  const moves = 2 + Math.floor(random() * 19);
  for (let i = 0; i < moves; i += 1) {
    t += 4 + random() * 30;
    x += (random() - 0.5) * 160;
    y += (random() - 0.5) * 60;
    if (random() < options.scrollShare) {
      scrolls.push(events.length);
      events.push({ type: "scrolled", t });
    }
    events.push({ type: "touch-move", x, y, t, canScrollFurther: random() < 0.1 });
  }
  t += random() < 0.5 ? 5 : 150;
  events.push({ type: "touch-end", t });
  return { events, scrolls };
}

const CONTEXT: PagedSwipeInput = { type: "context", hasPrev: true, hasNext: true, size: 400 };
const CONFIGS: readonly PagedSwipeConfig[] = [PAGED_SWIPE_DEFAULTS, { ...PAGED_SWIPE_DEFAULTS, band: true }, { ...PAGED_SWIPE_DEFAULTS, wrap: true, commitFraction: 0.1 }];

/** Every phase the path passes through, and whether it committed. */
function replay(events: readonly PagedSwipeInput[], config: PagedSwipeConfig, from: PagedSwipeState): { phases: string[]; committed: boolean; state: PagedSwipeState } {
  let state = from;
  const phases: string[] = [];
  let committed = false;
  for (const event of events) {
    state = pagedSwipeReducer(state, event, config);
    phases.push(state.phase);
    if (state.phase === "settling" && state.outcome === "commit") committed = true;
  }
  return { phases, committed, state };
}

describe("paged swipe, a finger's rules on generated paths", () => {
  it("a claimed start never arms, whatever follows", () => {
    for (let seed = 1; seed <= 400; seed += 1) {
      const random = rng(seed);
      const config = CONFIGS[seed % CONFIGS.length]!;
      const from = pagedSwipeReducer(PAGED_SWIPE_IDLE, CONTEXT, config);
      const { phases } = replay(fingerPath(random, { claimed: true, scrollShare: 0, t0: 1000 }).events, config, from);
      expect(phases.every((phase) => phase === "idle"), `seed ${seed}`).toBe(true);
    }
  });

  it("a path during which something scrolled commits nothing, nor one that starts within idle after a scroll", () => {
    let sawCommitWithout = false;
    for (let seed = 1; seed <= 600; seed += 1) {
      const random = rng(seed);
      const config = CONFIGS[seed % CONFIGS.length]!;
      const from = pagedSwipeReducer(PAGED_SWIPE_IDLE, CONTEXT, config);
      const path = fingerPath(random, { claimed: false, scrollShare: 0.15, t0: 1000 });
      // The same path without its scrolls, so the property is not vacuous.
      const clean = path.events.filter((event) => event.type !== "scrolled");
      if (replay(clean, config, from).committed) sawCommitWithout = true;
      if (path.scrolls.length > 0) expect(replay(path.events, config, from).committed, `seed ${seed}`).toBe(false);
      // A scroll that ended just before the finger went down.
      const scrolledJustBefore = pagedSwipeReducer(from, { type: "scrolled", t: 1000 - random() * (config.idle - 1) }, config);
      expect(replay(clean, config, scrolledJustBefore).committed, `seed ${seed} (rest)`).toBe(false);
    }
    expect(sawCommitWithout).toBe(true);
  });
});
