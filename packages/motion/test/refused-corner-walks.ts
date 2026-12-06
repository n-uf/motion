/**
 * The walks of the clause "two lanes" of the property "A refused place never strands a slow pointer"
 * (`refused-corner.test.ts`), shared with its before-and-after recorder (`scripts/refused-corner/record.mjs`), which
 * plays them on the landing model as it was before the rule "Refusal holds no lane shut" reached past a refused place.
 * The model is a parameter, so both play the same walks.
 *
 * A corner host built by hand: a 1000 × 800 stage, a column's lane (x 100–400, the stage's height) and a bar's lane
 * along the top (y 0–40, from x 100 to the stage's right edge) overlapping at the corner (x 100–400, y 0–40), and a
 * refused strip beside both (x 40–100, the stage's height: a place that takes nothing). The pointer is lifted in the
 * strip, so what it was on the way in is refused, and walked out of the strip into the corner, where two lanes lie
 * under it, at three heights inside the bar (10, 20 and 30 px), with steps of 1, 3 and 7 px (slow: 0.125, 0.25 and
 * 0.29 px/ms; fast: 0.5, 0.75 and 0.875 px/ms), half a px off the pixel grid.
 *
 * Walks: from the lift up the strip to the height, then
 * - `slow`: slow out of the strip 60 px into the corner, and rest;
 * - `fast-then-slow`: fast to 2.5 px inside the corner, slow on to 60 px, and rest;
 * - `out-back-out`: slow to 5.5 px inside the corner, slow back to the strip's middle, slow out to 60 px, and rest;
 * - `fly`: every step fast, up the strip and through to 60 px inside the corner, and rest.
 * Each comes into the corner straight from the refused strip: a walk through the column alone first would enter the
 * column there by the rule, so its frames in the corner are not the ones before (nor are they claimed to be).
 */
import type { LandingFrame, LandingModel, LandingOptions, LandingRegions } from "../src/drag";
import type { Point, Rect } from "../src/shapes";
import { listed } from "./listed-geometry";

export type CornerWalk = "slow" | "fast-then-slow" | "out-back-out" | "fly";
export const CORNER_WALKS: readonly CornerWalk[] = ["slow", "fast-then-slow", "out-back-out", "fly"];
export const CORNER_HEIGHTS = [10, 20, 30] as const;
export const CORNER_STEPS = [1, 3, 7] as const;
/** Per step size, the ms between samples: slow and fast. */
const GAP: Record<(typeof CORNER_STEPS)[number], { slow: number; fast: number }> = { 1: { slow: 8, fast: 2 }, 3: { slow: 12, fast: 4 }, 7: { slow: 24, fast: 8 } };

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

/** The corner host's regions. */
export const cornerRegions = (): LandingRegions => ({
  lanes: [
    {
      id: "column",
      rect: rect(100, 0, 300, 800),
      axis: "y",
      spots: [
        { id: "column/a", along: [0, 400], landing: rect(100, 0, 300, 200) },
        { id: "column/b", along: [400, 800], landing: rect(100, 400, 300, 200) },
      ],
      refused: [],
    },
    {
      id: "bar",
      rect: rect(100, 0, 900, 40),
      axis: "x",
      spots: [
        { id: "bar/a", along: [100, 550], landing: rect(100, 0, 120, 40) },
        { id: "bar/b", along: [550, 1000], landing: rect(600, 0, 120, 40) },
      ],
      refused: [],
    },
  ],
  refused: [rect(40, 0, 60, 800)],
  content: rect(400, 40, 600, 760),
  blocked: [],
  stage: rect(0, 0, 1000, 800),
});

export type CreateModel = (options: LandingOptions) => LandingModel;

export interface CornerPlayed {
  readonly name: string;
  /** Each frame with the lanes the pointer is strictly inside. */
  readonly frames: readonly { readonly f: LandingFrame; readonly p: Point; readonly lanes: readonly string[] }[];
}

/** One frame as a string: what a host draws and lands from it. */
export function cornerFrameKey(f: LandingFrame): string {
  const r = (v: Rect | null): string => (v ? [v.x, v.y, v.width, v.height].map((n) => n.toFixed(2)).join(",") : "-");
  const held = (h: LandingFrame["held"]): string => (h ? (h.kind === "spot" ? `${h.lane}/${h.spot}` : "float") : "-");
  return [f.region, f.lane ?? "-", f.spot ?? "-", held(f.held), r(f.landing), f.room ? "room" : "-", f.pending ?? "-", f.guides.map((g) => `${g.lane}>${held(g.held)}`).join("+")].join("|");
}

const strictlyIn = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

/** `walk` at height `y` with steps of `step` px, played on the model `create` makes. */
export function playCorner(create: CreateModel, walk: CornerWalk, y: (typeof CORNER_HEIGHTS)[number], step: (typeof CORNER_STEPS)[number]): CornerPlayed {
  const regions = cornerRegions();
  const model = create({ ...listed(regions) });
  const press = { x: 70.5, y: 400.5 };
  const yy = y + 0.5;
  const samples: { t: number; p: Point }[] = [{ t: 0, p: press }];
  let t = 0;
  let at = press;
  const go = (to: Point, fast: boolean): void => {
    const n = Math.max(1, Math.round(Math.hypot(to.x - at.x, to.y - at.y) / step));
    for (let i = 1; i <= n; i++) samples.push({ t: (t += fast ? GAP[step].fast : GAP[step].slow), p: { x: at.x + ((to.x - at.x) * i) / n, y: at.y + ((to.y - at.y) * i) / n } });
    at = to;
  };
  const into = (d: number): Point => ({ x: 100 + d, y: yy });
  const fly = walk === "fly";
  go({ x: 70.5, y: yy }, fly);
  if (walk === "slow") go(into(60.5), false);
  if (walk === "fast-then-slow") {
    go(into(2.5), true);
    go(into(60.5), false);
  }
  if (walk === "out-back-out") {
    go(into(5.5), false);
    go({ x: 70.5, y: yy }, false);
    go(into(60.5), false);
  }
  if (fly) go(into(60.5), true);
  for (let i = 0; i < 15; i++) samples.push({ t: (t += 8), p: at });
  const frames = samples.map((s) => ({ f: model.update(s.p, s.t), p: s.p, lanes: regions.lanes.filter((l) => strictlyIn(l.rect, s.p)).map((l) => l.id) }));
  return { name: `corner | ${walk} | ${y} px | ${step} px`, frames };
}

/** Every walk of the corner host. */
export function cornerSweep(create: CreateModel): CornerPlayed[] {
  return CORNER_WALKS.flatMap((w) => CORNER_HEIGHTS.flatMap((y) => CORNER_STEPS.map((s) => playCorner(create, w, y, s))));
}

/** The frames with two or more lanes under the pointer, as a string, and their count. */
export function twoLaneOf(w: CornerPlayed): { twoLane: string; twoLaneCount: number } {
  const two = w.frames.flatMap((x, i) => (x.lanes.length >= 2 ? [`${i}:${cornerFrameKey(x.f)}`] : []));
  return { twoLane: two.join("\n"), twoLaneCount: two.length };
}
