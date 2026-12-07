/**
 * The lane share: no distance that reaches into a lane is more than `laneShare` (a third) of that lane's thickness. The
 * held lane's exit margin into a lane that touches it, and the depth gate, are both capped by it, so the first third of
 * a lane still belongs to the lane you came from and from there on a still pointer is in the new lane.
 *
 * The layout: a lane `other` px thick over a held lane (a toolbar's strip) it touches, the stage's top edge above the
 * first or 60 px of open content. The drag lifts at the held lane's middle; `d` is how far past the held lane's edge the
 * pointer lies, into the other lane. "Uncapped" is the same model with the share at `Infinity`, which caps nothing.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../src/shapes";
import { createLandingModel, LANDING_GATES, LANDING_MARGINS, LANDING_TOUCH_MARGINS, type LandingFrame, type LandingLane, type LandingMargins, type LandingRegions } from "../src/drag";
import { listed, NEAR } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const W = 1240;

interface Lay {
  /** The other lane's thickness, px. */
  readonly other: number;
  /** The held lane's thickness, px. */
  readonly held: number;
  /** The other lane lies against the stage's top edge. */
  readonly onEdge: boolean;
  /** A gap between the two lanes, px (they touch within 1). */
  readonly gap?: number;
  /** The other lane refuses the item all along. */
  readonly refuses?: boolean;
  /** More lanes. */
  readonly extra?: readonly LandingLane[];
}

/** The regions, and the held lane's top edge: `d` px into the other lane is `y = edge - d`. */
function lay(l: Lay): { regions: LandingRegions; edge: number; top: number } {
  const top = l.onEdge ? 0 : 60;
  const edge = top + l.other + (l.gap ?? 0);
  const lane: LandingLane = {
    id: "lane",
    axis: "x",
    rect: rect(0, top, W, l.other),
    refused: l.refuses ? [{ along: [0, W] }] : [],
    spots: l.refuses ? [] : [{ id: "lane/s", along: [0, W], landing: rect(600, top, 102, Math.max(1, l.other)) }],
  };
  const held: LandingLane = { id: "held", axis: "x", rect: rect(0, edge, W, l.held), refused: [], spots: [{ id: "held/home", along: [0, W], landing: rect(380, edge, 102, l.held), home: true }] };
  return { top, edge, regions: { lanes: [lane, ...(l.extra ?? []), held], refused: [], content: rect(0, 0, W, 700), blocked: [], stage: rect(0, 0, W, 700) } };
}

type Sample = readonly [t: number, x: number, y: number];
const model = (l: Lay, margins?: Partial<LandingMargins>, lift?: Point) => {
  const { regions, edge } = lay(l);
  return createLandingModel({ ...listed(regions), home: { lane: "held", spot: "held/home" }, lift: lift ?? { x: 400, y: edge + l.held / 2 }, preview: NEAR, ...(margins ? { margins } : {}) });
};
/** Every frame of `samples`, played in order. */
function play(l: Lay, samples: readonly Sample[], margins?: Partial<LandingMargins>, lift?: Point): LandingFrame[] {
  const m = model(l, margins, lift);
  return samples.map(([t, x, y]) => m.update({ x, y }, t));
}
/** From `from` to `to` at `speed` px/ms, a sample every 16 ms (the first point not repeated), starting after `t0`. */
function go(from: Point, to: Point, speed: number, t0: number): Sample[] {
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (speed * 16)));
  return Array.from({ length: n }, (_, i) => [t0 + 16 * (i + 1), from.x + ((to.x - from.x) * (i + 1)) / n, from.y + ((to.y - from.y) * (i + 1)) / n] as const);
}
const stay = (p: Point, ms: number, t0: number): Sample[] => Array.from({ length: Math.ceil(ms / 16) }, (_, i) => [t0 + 16 * (i + 1), p.x, p.y] as const);
const end = (s: readonly Sample[]): { t: number; p: Point } => ({ t: s.at(-1)![0], p: { x: s.at(-1)![1], y: s.at(-1)![2] } });

/** Lifted at the held lane's middle, moved straight up at `speed` (default 0.1 px/ms: still steps) to `d` px into the other lane, then still 240 ms. */
function restAt(l: Lay, d: number, margins?: Partial<LandingMargins>, speed = 0.1): LandingFrame[] {
  const { edge } = lay(l);
  const lift = { x: 400, y: edge + l.held / 2 };
  const s: Sample[] = [[0, lift.x, lift.y]];
  s.push(...go(lift, { x: 400, y: edge - d }, speed, 0));
  s.push(...stay({ x: 400, y: edge - d }, 240, end(s).t));
  return play(l, s, margins, lift);
}
const last = (f: readonly LandingFrame[]): LandingFrame => f.at(-1)!;
/** The first `d` (a multiple of `step`, up to the other lane's far side) at which a still pointer is in the other lane. */
function letGo(l: Lay, step = 1, margins?: Partial<LandingMargins>): number | null {
  for (let d = step; d <= l.other; d += step) if (last(restAt(l, d, margins)).lane === "lane") return d;
  return null;
}

/** A small seeded generator, so a failure names its seed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SPEEDS = [0.08, 0.15, 0.3, 0.8, 1.5, 3];
/**
 * The first sample from `from` on that lies strictly inside `r` and ends a slow, settled step, as the gates read one: its
 * step from the last sample that moved is at most `stepSpeed` (across a gap of 40 ms or more, a crawl of at most 3 px),
 * and no step of known speed in the `pause` ms before it was faster than `slideSpeed`. Infinity when none.
 */
function firstSlowSettledIn(s: readonly Sample[], from: number, r: Rect): number {
  const steps: { t: number; v: number }[] = [];
  let moved = 0;
  for (let i = 1; i < s.length; i++) {
    const [t, x, y] = s[i]!;
    const [t0, x0, y0] = s[moved]!;
    if (x === x0 && y === y0) continue;
    const d = Math.hypot(x - x0, y - y0);
    const v = t - t0 >= 40 && d > 3 ? Infinity : d / (t - t0);
    steps.push({ t, v });
    moved = i;
    const inside = x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height;
    // (A step of unknown speed, across a gap, is no fling.)
    const settled = steps.every((st) => st.t < t - LANDING_GATES.pause || !Number.isFinite(st.v) || st.v <= LANDING_GATES.slideSpeed);
    if (i >= from && inside && v <= LANDING_GATES.stepSpeed && settled) return i;
  }
  return Infinity;
}
/**
 * A seeded drive inside the two lanes: lifted at the held lane's middle, then 3 to 6 legs to points in either lane (most
 * of them in the other lane's first `exit + 4` px), each at a speed from a still creep to a fling, some with a rest.
 */
function drive(l: Lay, rnd: () => number, exit: number): Sample[] {
  const { edge, top } = lay(l);
  const lift = { x: 400, y: edge + l.held / 2 };
  const s: Sample[] = [[0, lift.x, lift.y]];
  let at = lift;
  const legs = 3 + Math.floor(rnd() * 4);
  for (let k = 0; k < legs; k++) {
    const near = rnd() < 0.7;
    const y = near ? edge - rnd() * Math.min(l.other, exit + 4) : top + rnd() * (edge + l.held - top);
    const to = { x: 200 + rnd() * 800, y: Math.min(Math.max(y, top + 0.01), edge + l.held - 0.01) };
    s.push(...go(at, to, SPEEDS[Math.floor(rnd() * SPEEDS.length)]!, end(s).t));
    at = to;
    if (rnd() < 0.5) s.push(...stay(at, 20 + rnd() * 200, end(s).t));
  }
  return s;
}
const SETS = [
  { name: "mouse", margins: LANDING_MARGINS },
  { name: "touch", margins: LANDING_TOUCH_MARGINS },
] as const;
const uncapped = (m: LandingMargins): Partial<LandingMargins> => ({ ...m, laneShare: Infinity });
/** The first frame index at which the held lane is let go, or Infinity. */
const firstLetGo = (f: readonly LandingFrame[]): number => {
  const i = f.findIndex((x) => x.lane !== "held");
  return i < 0 ? Infinity : i;
};

describe("landing: no distance into a lane is more than a third of its thickness", () => {
  it("the cap only lets go sooner: on seeded drives, never a frame later than without it", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const l: Lay = { other: 6 + Math.round(rnd() * 108) / 2, held: 6 + Math.round(rnd() * 108) / 2, onEdge: rnd() < 0.5 };
      const s = drive(l, rnd, set.margins.exit);
      const lift = { x: s[0]![1], y: s[0]![2] };
      const capped = firstLetGo(play(l, s, set.margins, lift));
      const plain = firstLetGo(play(l, s, uncapped(set.margins), lift));
      expect(capped, `seed ${seed} ${set.name} ${JSON.stringify(l)}`).toBeLessThanOrEqual(plain);
    }
  });

  it("touching lanes never pass through the float: no seeded drive inside the two lanes has an open-space frame", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const l: Lay = { other: 6 + Math.round(rnd() * 108) / 2, held: 6 + Math.round(rnd() * 108) / 2, onEdge: rnd() < 0.5 };
      const f = play(l, drive(l, rnd, set.margins.exit), set.margins);
      expect(f.findIndex((x) => x.region === "open"), `seed ${seed} ${set.name} ${JSON.stringify(l)}`).toBe(-1);
    }
  });

  it("from a third on: a still pointer anywhere in a lane's middle third enters it, its Near guide shown, from 6 px thick up", () => {
    const failing: string[] = [];
    for (const set of SETS)
      for (const onEdge of [true, false])
        for (let other = 6; other <= 60; other += 0.5) {
          const l: Lay = { other, held: 40, onEdge };
          for (const d of [other / 3 + 0.25, other / 2, (2 * other) / 3]) {
            const f = last(restAt(l, d, set.margins));
            if (f.lane !== "lane" || f.region !== "lane" || f.guides.map((g) => g.lane).join() !== "lane") failing.push(`${set.name} ${other} px${onEdge ? " on the edge" : ""} at ${d.toFixed(2)}: ${f.lane} ${f.region}`);
          }
        }
    expect(failing).toEqual([]);
  });

  it("the hold into a lane is a third of its thickness, at most `exit`: entered the first whole px past it", () => {
    for (const set of SETS)
      for (const other of [9, 12, 18, 20, 24, 25, 27, 28, 30, 36, 40, 48, 60]) {
        const cap = Math.min(set.margins.exit, other / 3);
        expect(letGo({ other, held: 40, onEdge: true }, 1, set.margins), `${set.name} ${other} px`).toBe(Math.floor(cap) + 1);
      }
  });

  it("no cliff in thickness: the hold never shrinks as a lane grows, and moves by no more than its share of a step", () => {
    let before: number | null = null;
    for (let other = 6; other <= 48; other += 0.25) {
      const now = letGo({ other, held: 40, onEdge: true }, 0.25);
      expect(now, `${other} px`).not.toBeNull();
      if (before !== null) {
        expect(now!, `${other} px`).toBeGreaterThanOrEqual(before);
        // The measure's own resolution (0.25) plus a third of the 0.25 px step.
        expect(now! - before, `${other} px`).toBeLessThanOrEqual(0.25 + 0.25 / 3 + 1e-9);
      }
      before = now;
    }
    expect(before).toBe(12.25);
  });

  it("the other lane's thickness, never the held one's: a thin held lane holds its full `exit` into a thick neighbour", () => {
    for (const set of SETS)
      for (const held of [12, 16, 20, 24])
        for (const other of set.name === "mouse" ? [36, 40, 48] : [48, 60]) {
          const l: Lay = { other, held, onEdge: true };
          const exit = set.margins.exit;
          expect(last(restAt(l, exit, set.margins)).lane, `${set.name} held ${held} beside ${other}`).toBe("held");
          expect(last(restAt(l, exit + 0.5, set.margins)).lane, `${set.name} held ${held} beside ${other}`).toBe("lane");
        }
  });

  it("a thick lane keeps today's hold: with both lanes 36 px or more (48 for touch), seeded drives give the same frames uncapped", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const floor = set.margins.exit * 3;
      const l: Lay = { other: floor + Math.round(rnd() * 48) / 2, held: floor + Math.round(rnd() * 48) / 2, onEdge: rnd() < 0.5 };
      // Drives that rest and slide slowly in the other lane's first `exit + 4` px, where a thinner lane's cap would act.
      const s = drive(l, rnd, set.margins.exit);
      const lift = { x: s[0]![1], y: s[0]![2] };
      expect(play(l, s, set.margins, lift), `seed ${seed} ${set.name} ${JSON.stringify(l)}`).toEqual(play(l, s, uncapped(set.margins), lift));
    }
  });

  it("open space keeps `exit`: leaving the held lane into open space, it holds to exactly 12 px", () => {
    const l: Lay = { other: 0, held: 28, onEdge: false, gap: 60 };
    // A lane of no thickness above: nothing to enter, so above the held lane is open content.
    expect(last(restAt(l, 12)).lane).toBe("held");
    expect(last(restAt(l, 12.5)).region).toBe("open");
  });

  it("a lane that doesn't touch the held one gets no cap: the held lane holds its full `exit` across it, never through the float", () => {
    for (const gap of [2, 4, 8]) {
      const l: Lay = { other: 9, held: 28, onEdge: false, gap };
      for (let d = gap + 0.5; d <= 12; d += 0.5) {
        const f = restAt(l, d);
        expect(f, `gap ${gap} at ${d}`).toEqual(restAt(l, d, uncapped(LANDING_MARGINS)));
        expect(last(f).lane, `gap ${gap} at ${d}`).toBe("held");
      }
    }
  });

  it("a lane under 12 px: entered at its middle, and the full `exit` still holds past it, with no open frame before 12 px", () => {
    const l: Lay = { other: 9, held: 28, onEdge: false };
    expect(last(restAt(l, 4.5)).lane).toBe("lane");
    // A brisk pass (no still step, no path along) through it and 3 px beyond, without a rest: held all the way.
    const f = restAt(l, 12, undefined, 0.3).slice(0, -16);
    expect(f.every((x) => x.lane === "held" && x.region !== "open")).toBe(true);
  });

  it("overlaps read the thinnest: at a corner the margin is a third of the thinner lane, and the lane entered is one whose own gate passes", () => {
    // A 30 px title lane over the held strip and a 15 px rail down the left side, over both: at the corner (x 0-15,
    // y 0-30) the pointer is inside the title lane and the rail, both touching the strip.
    const rail: LandingLane = { id: "rail", axis: "y", rect: rect(0, 0, 15, 700), refused: [], spots: [{ id: "rail/s", along: [0, 700], landing: rect(0, 300, 15, 102) }] };
    const l: Lay = { other: 30, held: 28, onEdge: true, extra: [rail] };
    const at = (x: number, d: number, margins?: Partial<LandingMargins>): LandingFrame => {
      const s: Sample[] = [[0, 600, 44]];
      s.push(...go({ x: 600, y: 44 }, { x, y: 44 }, 0.3, 0));
      s.push(...go({ x, y: 44 }, { x, y: 30 - d }, 0.3, end(s).t));
      s.push(...stay({ x, y: 30 - d }, 240, end(s).t));
      return last(play(l, s, margins, { x: 600, y: 44 }));
    };
    // The rail's third is 5 px: within it the strip holds; past it the rail, whose 5 px depth a still pointer has.
    expect(at(5, 4.5).lane).toBe("held");
    expect(at(5, 6).lane).toBe("rail");
    expect(at(5, 6).region).toBe("lane");
    // Uncapped, 6 px in is still the strip's.
    expect(at(5, 6, uncapped(LANDING_MARGINS)).lane).toBe("held");
  });

  it("at a corner of lanes 24 px or more, the cap changes when a lane is entered, never which", () => {
    const rail: LandingLane = { id: "rail", axis: "y", rect: rect(0, 0, 26, 700), refused: [], spots: [{ id: "rail/s", along: [0, 700], landing: rect(0, 300, 26, 102) }] };
    const l: Lay = { other: 30, held: 28, onEdge: true, extra: [rail] };
    for (const x of [3, 8, 13, 20])
      for (const d of [13, 16, 20, 26]) {
        const s: Sample[] = [[0, 600, 44]];
        s.push(...go({ x: 600, y: 44 }, { x, y: 44 }, 0.3, 0));
        s.push(...go({ x, y: 44 }, { x, y: 30 - d }, 0.1, end(s).t));
        s.push(...stay({ x, y: 30 - d }, 240, end(s).t));
        const lift = { x: 600, y: 44 };
        const entered = (f: readonly LandingFrame[]): string | null => f.find((x) => x.lane !== "held")?.lane ?? null;
        expect(entered(play(l, s, undefined, lift)), `${x}, ${d}`).toBe(entered(play(l, s, uncapped(LANDING_MARGINS), lift)));
      }
  });

  it("a fast pass still enters nothing: brisk and flung paths across a thin lane give the same lanes as uncapped", () => {
    for (const set of SETS)
      for (const onEdge of [true, false])
        for (let other = 6; other <= 36; other += 3)
          for (const speed of [0.3, 0.8, 1.5, 3]) {
            const l: Lay = { other, held: 28, onEdge };
            // Up through the lane and 30 px past it, no rest; and stopping in its zone (between a third and `exit`).
            for (const to of [other + 30, Math.min(other, set.margins.exit)]) {
              const capped = restAt(l, to, set.margins, speed).slice(0, -15).map((x) => x.lane);
              expect(capped, `${set.name} ${other} px ${speed} px/ms to ${to}`).toEqual(restAt(l, to, uncapped(set.margins), speed).slice(0, -15).map((x) => x.lane));
              expect(capped.includes("lane"), `${set.name} ${other} px ${speed} px/ms to ${to}`).toBe(false);
            }
          }
  });

  it("stillness: a still pointer's frames settle and stay, at every depth, exactly on the third included", () => {
    for (const other of [12, 20, 24, 27, 30]) {
      const l: Lay = { other, held: 28, onEdge: false };
      for (const d of [other / 6, other / 3 - 0.5, other / 3, other / 3 + 0.5, other / 2, other - 1]) {
        const f = restAt(l, d, undefined, 0.3);
        // After the approach and a pause (60 ms) of rest, every frame equals the one before.
        const still = f.slice(-10);
        for (let i = 1; i < still.length; i++) expect(still[i], `${other} px at ${d}`).toEqual(still[i - 1]);
      }
    }
  });

  it("no flicker before entry: a brisk wobble of ±1.5 px about the third keeps the held lane on every frame", () => {
    for (const other of [12, 18, 24, 27]) {
      const l: Lay = { other, held: 28, onEdge: true };
      const { edge } = lay(l);
      const cap = other / 3;
      const s: Sample[] = [[0, 400, edge + 14]];
      s.push(...go({ x: 400, y: edge + 14 }, { x: 400, y: edge - cap }, 0.3, 0));
      // A 3 px leg every 8 ms: 0.375 px/ms, twice a still step (a leg every 16 ms would be exactly one, and rightly
      // enter). The first leg goes back toward the held lane, so no half-swing leg crosses the third.
      for (let k = 0; k < 24; k++) s.push([end(s).t + 8, 400, edge - cap + (k % 2 ? -1.5 : 1.5)]);
      expect(play(l, s).map((x) => x.lane), `${other} px`).toEqual(s.map(() => "held"));
    }
  });

  it("no ping-pong on the way back: from the thin lane, a wobble with rests about the strip's own third changes lane at most once", () => {
    const l: Lay = { other: 24, held: 28, onEdge: true };
    const { edge } = lay(l);
    const s: Sample[] = [[0, 400, edge + 14]];
    s.push(...go({ x: 400, y: edge + 14 }, { x: 400, y: 12 }, 0.1, 0));
    s.push(...stay({ x: 400, y: 12 }, 240, end(s).t));
    const inTitle = s.length;
    // Back down into the strip, about the title lane's margin into it (a third of 28: 9.33 px past the title lane).
    for (let k = 0; k < 16; k++) {
      s.push(...go(end(s).p, { x: 400, y: edge + 28 / 3 + (k % 2 ? 1.5 : -1.5) }, 0.3, end(s).t));
      s.push(...stay(end(s).p, 100, end(s).t));
    }
    const lanes = play(l, s).map((x) => x.lane);
    expect(lanes[inTitle - 1]).toBe("lane");
    const back = lanes.slice(inTitle - 1);
    expect(back.filter((x, i) => i > 0 && x !== back[i - 1]).length).toBeLessThanOrEqual(1);
  });

  it("a thin lane that refuses: a rest in its middle third shows the refusal, not the held lane's landing", () => {
    for (const other of [12, 18, 24]) {
      const f = last(restAt({ other, held: 28, onEdge: true, refuses: true }, other / 2));
      expect([f.lane, f.region, f.landing, f.held], `${other} px`).toEqual(["lane", "refused", null, null]);
    }
  });

  it("home near the press: a rest in the held lane within the lift zone stays home, whatever the share", () => {
    for (const laneShare of [1e-6, 1 / 3, 1, Infinity]) {
      const l: Lay = { other: 9, held: 28, onEdge: true };
      const { edge } = lay(l);
      const lift = { x: 400, y: edge + 2 };
      const s: Sample[] = [[0, lift.x, lift.y], ...go(lift, { x: 404, y: edge + 0.5 }, 0.1, 0)];
      s.push(...stay(end(s).p, 240, end(s).t));
      const f = last(play(l, s, { ...LANDING_MARGINS, laneShare }, lift));
      expect([f.lane, f.spot], `share ${laneShare}`).toEqual(["held", "held/home"]);
    }
  });

  it("a degenerate lane caps nothing: a lane of no thickness touching the held one leaves the full `exit`", () => {
    const flat: LandingLane = { id: "flat", axis: "x", rect: rect(0, 74, W, 0), refused: [], spots: [{ id: "flat/s", along: [0, W], landing: rect(600, 74, 102, 1) }] };
    const l: Lay = { other: 0, held: 28, onEdge: false, gap: 15, extra: [flat] };
    // The held lane's edge is at y 75: the flat lane lies 1 px above it, the pointer rests on it.
    const f = restAt(l, 1);
    expect(f).toEqual(restAt(l, 1, uncapped(LANDING_MARGINS)));
    expect(last(f).lane).toBe("held");
  });

  it("the option reaches the model, and a share that isn't a positive number takes the default", () => {
    const l: Lay = { other: 24, held: 40, onEdge: true };
    expect(letGo(l, 1, { laneShare: 0.25 })).toBe(7);
    expect(letGo(l, 1, { laneShare: 0.5 })).toBe(13);
    for (const laneShare of [0, -1, Number.NaN, undefined]) expect(letGo(l, 1, { laneShare }), String(laneShare)).toBe(9);
    // The touch margins carry the same third: min(16, 8).
    expect(LANDING_TOUCH_MARGINS.laneShare).toBe(LANDING_MARGINS.laneShare);
    expect(letGo(l, 1, LANDING_TOUCH_MARGINS)).toBe(9);
  });

  it("the corner hold stays `exit + path` (52 px) from the held lane's hit area, though a thin touching lane caps the margin into it", () => {
    // A 28 px bar along the top, held; a 24 px rail down the left over its end (its third: 8 px). A fling down the rail
    // enters nothing; just under 52 px past the bar it is still the bar's, past 52 px the bar holds no spot and the rail
    // is pending.
    const bar: LandingLane = { id: "bar", axis: "x", rect: rect(0, 0, W, 28), refused: [], spots: [{ id: "bar/home", along: [0, W], landing: rect(0, 0, 102, 28), home: true }] };
    const rail: LandingLane = { id: "rail", axis: "y", rect: rect(0, 0, 24, 700), refused: [], spots: [{ id: "rail/s", along: [0, 700], landing: rect(0, 300, 24, 102) }] };
    const regions: LandingRegions = { lanes: [bar, rail], refused: [], content: rect(0, 0, W, 700), blocked: [], stage: rect(0, 0, W, 700) };
    const flung = (past: number): LandingFrame => {
      const m = createLandingModel({ ...listed(regions), home: { lane: "bar", spot: "bar/home" }, lift: { x: 12, y: 14 } });
      m.update({ x: 12, y: 14 }, 0);
      const to = 28 + past;
      const n = Math.ceil((to - 14) / 40);
      let f = m.frame;
      for (let i = 1; i <= n; i++) f = m.update({ x: 12, y: 14 + ((to - 14) * i) / n }, 16 * i);
      return f;
    };
    expect([flung(50).lane, flung(50).region]).toEqual(["bar", "lane"]);
    expect([flung(56).lane, flung(56).region, flung(56).spot, flung(56).pending]).toEqual(["bar", "refused", null, "rail"]);
  });

  it("only a touching lane caps: a thin lane that doesn't touch the held one, under the pointer with a thick touching one, caps nothing", () => {
    // A 40 px touching lane over the held strip, and inside it a 9 px lane ending 3 px short of the strip (not touching).
    const { edge } = lay({ other: 40, held: 28, onEdge: false });
    const thin: LandingLane = { id: "thin", axis: "x", rect: rect(0, edge - 12, W, 9), refused: [], spots: [{ id: "thin/s", along: [0, W], landing: rect(600, edge - 12, 102, 9) }] };
    const l: Lay = { other: 40, held: 28, onEdge: false, extra: [thin] };
    for (const d of [4, 6, 8, 10, 12]) {
      const f = restAt(l, d);
      expect(f, `at ${d}`).toEqual(restAt(l, d, uncapped(LANDING_MARGINS)));
      expect(last(f).lane, `at ${d}`).toBe("held");
    }
  });

  it("the depth gate holds its edge: a still pointer exactly a third deep in a thin lane, come from open space, enters it", () => {
    // An 18 px lane off the edge, 40 px of open space under it, then the held strip: out of the strip into the open, then
    // up into the lane to exactly 6 px above its lower side (12 below its upper), and still.
    const l: Lay = { other: 18, held: 28, onEdge: false, gap: 40 };
    const { edge, top } = lay(l);
    const lift = { x: 400, y: edge + 14 };
    const s: Sample[] = [[0, lift.x, lift.y], ...go(lift, { x: 400, y: top + 18 - 6 }, 0.3, 0)];
    s.push(...stay(end(s).p, 240, end(s).t));
    const f = last(play(l, s, undefined, lift));
    expect([f.lane, f.region]).toEqual(["lane", "lane"]);
  });
});

/**
 * The same cap over a place that takes nothing: a bar `thick` px over the held lane that is no lane at all (a full title
 * bar), only a blocked or a refused rect. Where no touching lane lies under the pointer, the held lane's hold reaches at
 * most a third into such a rect that touches it; open space, and a rect that doesn't touch it, keep the full `exit`.
 */
interface Bar {
  readonly thick: number;
  readonly held: number;
  readonly onEdge: boolean;
  readonly kind: "blocked" | "refused";
  /** Open space between the bar and the held lane, px. */
  readonly gap?: number;
}
function layBar(b: Bar): { regions: LandingRegions; edge: number; top: number; bar: Rect } {
  const top = b.onEdge ? 0 : 60;
  const edge = top + b.thick + (b.gap ?? 0);
  const bar = rect(0, top, W, b.thick);
  const held: LandingLane = { id: "held", axis: "x", rect: rect(0, edge, W, b.held), refused: [], spots: [{ id: "held/home", along: [0, W], landing: rect(380, edge, 102, b.held), home: true }] };
  const regions: LandingRegions = { lanes: [held], refused: b.kind === "refused" ? [bar] : [], blocked: b.kind === "blocked" ? [bar] : [], content: rect(0, 0, W, 700), stage: rect(0, 0, W, 700) };
  return { regions, edge, top, bar };
}
function playIn(regions: LandingRegions, samples: readonly Sample[], margins?: Partial<LandingMargins>): LandingFrame[] {
  const lift = { x: samples[0]![1], y: samples[0]![2] };
  const m = createLandingModel({ ...listed(regions), home: { lane: "held", spot: "held/home" }, lift, preview: NEAR, ...(margins ? { margins } : {}) });
  return samples.map(([t, x, y]) => m.update({ x, y }, t));
}
/** Lifted at the held lane's middle, up still-slow to `d` px past its edge, then still 240 ms. */
function barRest(b: Bar, d: number): Sample[] {
  const { edge } = layBar(b);
  const lift = { x: 400, y: edge + b.held / 2 };
  const s: Sample[] = [[0, lift.x, lift.y], ...go(lift, { x: 400, y: edge - d }, 0.1, 0)];
  s.push(...stay({ x: 400, y: edge - d }, 240, end(s).t));
  return s;
}
/** A seeded drive inside the bar, the gap and the held lane, as `drive` does it for two lanes. */
function barDrive(b: Bar, rnd: () => number, exit: number): Sample[] {
  const { edge, top } = layBar(b);
  const lift = { x: 400, y: edge + b.held / 2 };
  const s: Sample[] = [[0, lift.x, lift.y]];
  let at = lift;
  const legs = 3 + Math.floor(rnd() * 4);
  for (let k = 0; k < legs; k++) {
    const y = rnd() < 0.7 ? edge - rnd() * (exit + 4) : top + rnd() * (edge + b.held - top);
    const to = { x: 200 + rnd() * 800, y: Math.min(Math.max(y, top + 0.01), edge + b.held - 0.01) };
    s.push(...go(at, to, SPEEDS[Math.floor(rnd() * SPEEDS.length)]!, end(s).t));
    at = to;
    if (rnd() < 0.5) s.push(...stay(at, 20 + rnd() * 200, end(s).t));
  }
  return s;
}
const KINDS = ["blocked", "refused"] as const;

describe("landing: the hold reaches at most a third into a place that takes nothing beside the held lane", () => {
  it("inside a thin blocked or refused rect, past a third of its thickness, the frame is refused, never the held lane", () => {
    for (const kind of KINDS)
      for (const set of SETS)
        for (const thick of [12, 15, 18, 20, 24, 27, 30, 33]) {
          const b: Bar = { thick, held: 28, onEdge: true, kind };
          const { edge } = layBar(b);
          const cap = Math.min(set.margins.exit, thick / 3);
          // Up through the whole bar and back down, still-slow: every frame past the cap is refused.
          const lift = { x: 400, y: edge + 14 };
          const s: Sample[] = [[0, lift.x, lift.y], ...go(lift, { x: 400, y: 0.5 }, 0.1, 0)];
          s.push(...go(end(s).p, lift, 0.1, end(s).t));
          const fs = playIn(layBar(b).regions, s, set.margins);
          fs.forEach((f, i) => {
            const d = edge - s[i]![2];
            if (d > cap + 1e-9) expect([f.lane, f.region], `${kind} ${set.name} ${thick} px at ${d.toFixed(2)}`).toEqual([null, "refused"]);
          });
          // A still pointer: within the cap the held lane holds, past it the refusal shows.
          for (let d = 0.5; d <= thick; d += 0.5) {
            const f = last(playIn(layBar(b).regions, barRest(b, d), set.margins));
            const want = d <= cap ? "held" : null;
            expect(f.lane, `${kind} ${set.name} ${thick} px, still at ${d}`).toBe(want);
            if (want === null) expect(f.region, `${kind} ${set.name} ${thick} px, still at ${d}`).toBe("refused");
          }
        }
  });

  it("the cap only lets go sooner: on seeded drives beside a blocked or refused rect, never a frame later than without it", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const b: Bar = { thick: 6 + Math.round(rnd() * 108) / 2, held: 6 + Math.round(rnd() * 108) / 2, onEdge: rnd() < 0.5, kind: KINDS[Math.floor(rnd() * 2)]! };
      const s = barDrive(b, rnd, set.margins.exit);
      const { regions } = layBar(b);
      expect(firstLetGo(playIn(regions, s, set.margins)), `seed ${seed} ${set.name} ${JSON.stringify(b)}`).toBeLessThanOrEqual(firstLetGo(playIn(regions, s, uncapped(set.margins))));
    }
  });

  it("never through the float: on seeded drives every frame over a thin place that takes nothing is the held lane's or refused", () => {
    // (Back in the held lane after a let-go, a frame not yet entered is the float, as it is past the full `exit`: the
    // lane's own entry, not this rule.)
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const b: Bar = { thick: 6 + Math.round(rnd() * 60) / 2, held: 6 + Math.round(rnd() * 108) / 2, onEdge: rnd() < 0.5, kind: KINDS[Math.floor(rnd() * 2)]! };
      const s = barDrive(b, rnd, set.margins.exit);
      const { regions, top, edge } = layBar(b);
      playIn(regions, s, set.margins).forEach((f, i) => {
        const y = s[i]![2];
        if (y >= top && y < edge) expect(f.lane === "held" || (f.lane === null && f.region === "refused"), `seed ${seed} ${set.name} ${JSON.stringify(b)} frame ${i}: ${f.lane} ${f.region}`).toBe(true);
      });
    }
  });

  it("open space keeps the full `exit`: a thin rect that doesn't touch the held lane caps nothing, in the gap or inside it", () => {
    for (const kind of KINDS)
      for (const gap of [2, 4, 8]) {
        const b: Bar = { thick: 15, held: 28, onEdge: false, kind, gap };
        for (let d = 1; d <= 12; d++) {
          const s = barRest(b, d);
          const { regions } = layBar(b);
          const f = playIn(regions, s);
          expect(f, `${kind} gap ${gap} at ${d}`).toEqual(playIn(regions, s, uncapped(LANDING_MARGINS)));
          expect(last(f).lane, `${kind} gap ${gap} at ${d}`).toBe("held");
        }
      }
  });

  it("a rect of 36 px or more (48 with the touch margins) keeps today's frames on seeded drives", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const least = set.margins.exit * 3;
      // (The held lane 24 px or more: a thinner one's own depth gate is capped, the first rule, which this one isn't about.)
      const b: Bar = { thick: least + Math.round(rnd() * 80) / 2, held: 24 + Math.round(rnd() * 80) / 2, onEdge: rnd() < 0.5, kind: KINDS[Math.floor(rnd() * 2)]! };
      const s = barDrive(b, rnd, set.margins.exit);
      const { regions } = layBar(b);
      expect(playIn(regions, s, set.margins), `seed ${seed} ${set.name} ${JSON.stringify(b)}`).toEqual(playIn(regions, s, uncapped(set.margins)));
    }
  });

  it("a rect past the held lane's end is measured along it: a column's long remainder keeps the full `exit`, a thin one caps it", () => {
    // A 32 px column lane (12,12 32×98) and under its end a blocked rect as wide as the column, `long` px down. The
    // pointer reaches into it along the column: the hold is capped by a third of its length, never of its 32 px width.
    const column: LandingLane = { id: "held", axis: "y", rect: rect(12, 12, 32, 98), refused: [], spots: [{ id: "held/home", along: [12, 110], landing: rect(12, 12, 32, 98), home: true }] };
    const under = (long: number): LandingRegions => ({ lanes: [column], refused: [], blocked: [column.rect, rect(12, 110, 32, long)], content: rect(0, 0, W, 700), stage: rect(0, 0, W, 700) });
    const down = (d: number): Sample[] => {
      const lift = { x: 28, y: 61 };
      const s: Sample[] = [[0, lift.x, lift.y], ...go(lift, { x: 28, y: 110 + d }, 0.1, 0)];
      s.push(...stay({ x: 28, y: 110 + d }, 240, end(s).t));
      return s;
    };
    for (const set of SETS)
      for (const long of [18, 24, 30, 477]) {
        const cap = Math.min(set.margins.exit, long / 3);
        for (let d = 0.5; d <= Math.min(long, set.margins.exit + 2); d += 0.5) {
          const f = playIn(under(long), down(d), set.margins);
          const say = `${set.name} ${long} px long, still ${d} past the end`;
          expect(last(f).lane, say).toBe(d <= cap ? "held" : null);
          if (long >= set.margins.exit * 3) expect(f, say).toEqual(playIn(under(long), down(d), uncapped(set.margins)));
        }
      }
  });

  it("across a blocked gutter between two columns, from leaving the first to entering the second, never the float; the entry never later", () => {
    // Two columns over panels that take nothing (each lane's rect blocked), a gutter `g` px wide between them, blocked
    // too. Lifted in the first, a drive across the gutter (every step under half its width, so the crossing is seen in it)
    // to the second's middle, and a rest there. Without the cap a gutter of 12 px or less let the first column hold to
    // the second's edge, and the second's band, not entered yet, carried the float.
    const column = (id: string, x: number, width: number, home: boolean): LandingLane => ({
      id,
      axis: "y",
      rect: rect(x, 12, width, 575),
      refused: [],
      spots: [{ id: `${id}/s`, along: [12, 587], landing: rect(x, 12, width, 360), ...(home ? { home: true } : {}) }],
    });
    const regionsOf = (g: number): LandingRegions => {
      const a = column("held", 12, 32, true);
      const b = column("next", 44 + g, 220, false);
      return { lanes: [a, b], refused: [], blocked: [a.rect, rect(44, 0, g, 700), b.rect], content: rect(0, 0, W, 700), stage: rect(0, 0, W, 700) };
    };
    const across = (g: number, rnd: () => number): Sample[] => {
      const lift = { x: 28, y: 100 + rnd() * 300 };
      const s: Sample[] = [[0, lift.x, lift.y]];
      const pace = Math.min(SPEEDS[Math.floor(rnd() * SPEEDS.length)]!, g / 2 / 16);
      let at = lift;
      if (rnd() < 0.5) {
        // A stop inside the gutter, anywhere across it, with a rest.
        const mid = { x: 44 + rnd() * g, y: at.y + (rnd() - 0.5) * 40 };
        s.push(...go(at, mid, pace, end(s).t));
        s.push(...stay(mid, 20 + rnd() * 200, end(s).t));
        at = mid;
      }
      const to = { x: 44 + g + 110, y: at.y + (rnd() - 0.5) * 60 };
      s.push(...go(at, to, pace, end(s).t));
      s.push(...stay(to, 240, end(s).t));
      return s;
    };
    const entryOf = (fs: readonly LandingFrame[]): number => fs.findIndex((f) => f.lane === "next");
    let floatedBefore = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = seeded(seed);
      const set = SETS[seed % 2]!;
      const g = 2 + Math.round(rnd() * 76) / 2;
      const s = across(g, rnd);
      const regions = regionsOf(g);
      const fs = playIn(regions, s, set.margins);
      const left = firstLetGo(fs);
      const entry = entryOf(fs);
      const say = `seed ${seed} ${set.name} gutter ${g}`;
      expect(entry, `${say}: the second column is entered`).toBeGreaterThan(left);
      for (let i = left; i < entry; i++) expect(fs[i]!.region, `${say} frame ${i}`).not.toBe("open");
      const plain = playIn(regions, s, uncapped(set.margins));
      // The entry: where it was when the full hold stopped short of the second column (a gutter at least `exit` wide);
      // with a narrower gutter the full hold reached into the second column, and the cap can only let it in sooner.
      // A gutter at least `exit` wide is a refused place the pointer leaves the first column into: refusal holds no lane
      // shut, so the entry is that frame, or earlier on the first slow, settled step inside the second column, never
      // on another frame.
      if (g >= set.margins.exit) {
        const firstSlow = firstSlowSettledIn(s, left, regions.lanes[1]!.rect);
        expect([entryOf(plain), ...(firstSlow < entryOf(plain) ? [firstSlow] : [])], `${say}: the entry frame`).toContain(entry);
      } else expect(entry, `${say}: the entry frame`).toBeLessThanOrEqual(entryOf(plain));
      if (plain.slice(firstLetGo(plain), entryOf(plain)).some((f) => f.region === "open")) floatedBefore++;
    }
    // (The property bites: without the cap some of these crossings carried the float.)
    expect(floatedBefore).toBeGreaterThan(0);
  });

  it("a touching lane under the pointer rules: a thin refused rect inside a thick touching lane leaves the lane's own margin", () => {
    // A 40 px touching lane over the held strip (its third, 13.3, leaves the full 12), and over its lower 18 px a refused rect.
    const l: Lay = { other: 40, held: 28, onEdge: false };
    const { regions, edge } = lay(l);
    const withRect: LandingRegions = { ...regions, refused: [rect(0, edge - 18, W, 18)] };
    for (const d of [4, 6, 8, 10, 12]) {
      const s = barRest({ thick: 40, held: 28, onEdge: false, kind: "refused" }, d);
      const f = playIn(withRect, s);
      expect(f, `at ${d}`).toEqual(playIn(withRect, s, uncapped(LANDING_MARGINS)));
      expect(last(f).lane, `at ${d}`).toBe("held");
    }
  });
});
