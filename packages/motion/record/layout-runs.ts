/**
 * The layout motion's scripted runs: the motion recorder's `layout-frames` corpus (motion.record.ts), and the runs
 * test/record-runs.test.ts plays to hold that every run meant to glide does.
 *
 * A run adds its items, then a frame draws them where they were added (a host's first paint), then its steps play: each
 * runs its `after` frames, does its part, then runs its `frames`. Layout motion glides only from a place a frame has
 * shown: a target given before that first frame would be a jump, and the run would record a jump where it means a glide.
 * A retarget mid-flight says `after: k`, so it comes k drawn frames into the glide before it, not in that glide's tick.
 *
 * Like the recorder, this drives whatever API the commit under record has: the modules come in as arguments.
 */
import { need } from "../../../record/canon";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- the code under record has whatever API its commit has

const rect = (x: number, y: number, width: number, height: number): Any => ({ x, y, width, height });

export interface LayoutStep {
  /** Frames run before `do` (default 0): the step acts this many frames into what the steps before it started. */
  readonly after?: number;
  readonly do?: (motion: Any, items: Record<string, Any>, layout: Any) => void;
  /** Frames run after `do` (default 0). */
  readonly frames?: number;
}

export interface LayoutRun {
  readonly id: string;
  readonly add: readonly (readonly [string, Any, { shown?: boolean }?])[];
  readonly steps: readonly LayoutStep[];
  /** A pointer moves the item (1:1, any distance a frame): its frames are not a glide. */
  readonly held?: true;
}

/** Each run plays at the default tempo and at this omega. */
export const OMEGAS = [undefined, 37] as const;

export const LAYOUT_RUNS: readonly LayoutRun[] = [
  { id: "one move", add: [["a", rect(0, 0, 100, 50)]], steps: [{ frames: 0, do: (_m, i) => i.a.moveTo(rect(300, 0, 100, 50)) }, { frames: 40 }] },
  {
    id: "retarget mid-flight",
    add: [["a", rect(0, 0, 100, 100)]],
    steps: [
      { do: (_m, i) => i.a.moveTo(rect(400, 0, 100, 100)) },
      { after: 5, do: (_m, i) => i.a.moveTo(rect(380, 300, 220, 60)) },
      { after: 6, do: (_m, i) => i.a.moveTo(rect(-50, 120, 90, 300)) },
      { after: 6, do: (_m, i) => i.a.moveTo(rect(10, 10, 100, 100)) },
      { frames: 46 },
    ],
  },
  { id: "resize", add: [["a", rect(0, 0, 100, 100)]], steps: [{ do: (_m, i) => i.a.moveTo(rect(0, 0, 300, 40)) }, { after: 8, do: (_m, i) => i.a.moveTo(rect(20, 30, 60, 220)) }, { frames: 40 }] },
  { id: "show and hide", add: [["a", rect(50, 50, 120, 80), { shown: false }]], steps: [{ do: (_m, i) => i.a.show(true) }, { after: 12, do: (_m, i) => i.a.show(false) }, { frames: 30 }] },
  {
    id: "show now",
    add: [["a", rect(50, 50, 120, 80), { shown: false }]],
    steps: [{ do: (_m, i) => i.a.show(true, { now: true }) }, { after: 3, do: (_m, i) => i.a.moveTo(rect(90, 90, 120, 80)) }, { frames: 30 }],
  },
  {
    id: "three items",
    add: [["a", rect(0, 0, 100, 100)], ["b", rect(110, 0, 100, 100)], ["c", rect(220, 0, 100, 100)]],
    steps: [{ do: (_m, i) => (i.a.moveTo(rect(110, 0, 100, 100)), i.b.moveTo(rect(220, 0, 100, 100)), i.c.moveTo(rect(0, 0, 100, 100))) }, { after: 4, do: (_m, i) => i.b.moveTo(rect(0, 120, 320, 60)) }, { frames: 40 }],
  },
  {
    id: "held item",
    held: true,
    add: [["a", rect(0, 0, 200, 100)]],
    steps: [
      {
        frames: 0,
        do: (_m, i, layout) => {
          const held = need(layout?.holdItem, "holdItem")(i.a, { x: 20, y: 10 });
          for (const k of [0, 1, 2, 3, 4]) held.move?.({ x: 100 + k * 40, y: 60 + k * 10 });
        },
      },
      { frames: 30 },
    ],
  },
];

/** A played run: every lay-out and draw in order, at the fake clock's time, and the items as they were left. */
export interface PlayedRun {
  readonly log: Any[];
  readonly items: Record<string, Any>;
}

/** Play `run` on a fake clock, with `clock` the clock module and `layout` the layout module of the code under record. */
export function playLayoutRun(run: LayoutRun, clock: Any, layout: Any, omega?: number): PlayedRun {
  const fake = need(clock?.createFakeClock, "createFakeClock")();
  const loop = need(clock?.createFrameLoop, "createFrameLoop")({ clock: fake });
  const motion = need(layout?.createLayoutMotion, "createLayoutMotion")({ loop, ...(omega ? { omega } : {}) });
  const log: Any[] = [];
  const items: Record<string, Any> = {};
  for (const [name, at, options] of run.add) {
    const drawable = { layOut: (box: Any) => log.push({ t: fake.now(), layOut: name, box: { ...box } }), draw: (frame: Any) => log.push({ t: fake.now(), draw: name, frame }) };
    items[name] = motion.add(name, drawable, at, options);
  }
  // The first paint: a frame shows the items where they were added, so the steps' targets glide from there.
  fake.frame();
  for (const step of run.steps) {
    for (let f = 0; f < (step.after ?? 0); f++) fake.frame();
    step.do?.(motion, items, layout);
    for (let f = 0; f < (step.frames ?? 0); f++) fake.frame();
  }
  return { log, items };
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** An item's drawn frame, in the shape of `@n-uf/motion/testing`'s `TargetSample`. */
export interface DrawnSample {
  readonly t: number;
  readonly rect: Box;
  readonly target: Box;
}

/** One frame at 60 fps, ms. */
const FRAME = 1000 / 60;

/**
 * Each item's drawn frames as `checkNoJumps` (`@n-uf/motion/testing`) reads them: `t` is the time the motion was
 * stepped by, so a gap the loop sat idle counts as one frame (else a jump after a pause would pass as a long glide);
 * `rect` is the drawn rect; `target` is the box it was laid out in, which is the target for these runs (they move with
 * `moveTo`, which lays the item out in its target; a same-size `retarget` would keep the old box).
 */
export function drawnSamples(log: readonly Any[]): Record<string, DrawnSample[]> {
  const out: Record<string, DrawnSample[]> = {};
  const last: Record<string, number> = {};
  for (const e of log) {
    if (!e.draw) continue;
    const samples = (out[e.draw as string] ??= []);
    const prev = samples.at(-1);
    const t = prev ? prev.t + Math.min(e.t - last[e.draw]!, FRAME) : 0;
    last[e.draw] = e.t;
    samples.push({ t, rect: e.frame.drawn, target: e.frame.box });
  }
  return out;
}
