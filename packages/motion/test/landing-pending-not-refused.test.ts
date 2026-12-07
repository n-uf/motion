/**
 * "Can't go here" is a fact about the place, never about timing. Past the corner hold (`exit + path`, 52 px from the held
 * lane's hit area, sticky to `exit + path - spot`, 46 px) the frame inside a touching lane not yet entered is pending in
 * that lane: refused with `pending` set, so a host shows no tag; the held lane is kept but holds no spot, so a release goes
 * home; the pending lane's guide shows, not the held lane's. Every distance is measured to the nearest hit rect.
 *
 * The window: an 800 × 600 stage. A 12 px strip lane (a new-column line's, x 248–260) is held; beside it a column lane
 * (x 260–520) touches it, and another column lane (x 520–800) touches that one but not the strip. Each column's panel is
 * a blocked rect within its own lane. Below the lanes (y 500–600) is open content, and its right end (x 600–800) a refused
 * place.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../src/shapes";
import { createLandingModel, type LandingFrame, type LandingLane, type LandingModel, type LandingRegions } from "../src/drag";
import { guided, listed, NEAR } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const strictlyIn = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

const STRIP: LandingLane = { id: "strip", rect: rect(248, 0, 12, 500), axis: "y", spots: [{ id: "strip/s", along: [0, 500], landing: rect(248, 0, 12, 500), home: true }], refused: [] };
const LEFT1: LandingLane = {
  id: "left-1",
  rect: rect(260, 0, 260, 500),
  axis: "y",
  spots: [
    { id: "left-1/top", along: [0, 250], landing: rect(260, 0, 260, 250) },
    { id: "left-1/bottom", along: [250, 500], landing: rect(260, 250, 260, 250) },
  ],
  refused: [],
};
const LEFT2: LandingLane = { id: "left-2", rect: rect(520, 0, 280, 500), axis: "y", spots: [{ id: "left-2/top", along: [0, 500], landing: rect(520, 0, 280, 250) }], refused: [] };
const REGIONS: LandingRegions = {
  lanes: [STRIP, LEFT1, LEFT2],
  refused: [rect(600, 500, 200, 100)],
  content: rect(0, 0, 800, 600),
  blocked: [rect(260, 0, 260, 500), rect(520, 0, 280, 500)],
  stage: rect(0, 0, 800, 600),
};
const LIFT: Point = { x: 254, y: 40 };
const float = (p: Point): Rect => rect(p.x - 50, p.y - 20, 100, 40);

interface Run {
  readonly m: LandingModel;
  readonly frames: { p: Point; t: number; f: LandingFrame }[];
}
/** The window with a bar lane along the foot of the strip and the column (y 500–540): it touches the strip. */
const WITH_FOOT: LandingRegions = {
  ...REGIONS,
  lanes: [...REGIONS.lanes, { id: "foot", rect: rect(248, 500, 272, 40), axis: "x", spots: [{ id: "foot/s", along: [248, 520], landing: rect(248, 500, 272, 40) }], refused: [] }],
};
/** The window with the column refusing the item along y 300–400 (its own refused stretch). */
const COLUMN_REFUSES: LandingRegions = {
  ...REGIONS,
  lanes: REGIONS.lanes.map((l) =>
    l.id === "left-1"
      ? {
          ...l,
          spots: [
            { id: "left-1/top", along: [0, 300], landing: rect(260, 0, 260, 250) },
            { id: "left-1/bottom", along: [400, 500], landing: rect(260, 250, 260, 250) },
          ],
          refused: [{ along: [300, 400] }],
        }
      : l,
  ),
};
/** A model lifted in the strip (its home), and the frames of `points` played at `hz`. */
function lifted(preview = NEAR, regions = REGIONS): Run {
  const m = createLandingModel({ ...listed(regions, float), home: { lane: "strip", spot: "strip/s" }, lift: LIFT, preview });
  return { m, frames: [{ p: LIFT, t: 0, f: m.update(LIFT, 0) }] };
}
/** On from the run's last point to `to` at `speed` px/ms, a sample every `1000 / hz` ms. */
function glide(run: Run, to: Point, speed: number, hz = 125): Run {
  const last = run.frames.at(-1)!;
  const dt = 1000 / hz;
  const len = Math.hypot(to.x - last.p.x, to.y - last.p.y);
  const n = Math.max(1, Math.ceil(len / (speed * dt)));
  for (let k = 1; k <= n; k++) {
    const p = { x: last.p.x + ((to.x - last.p.x) * k) / n, y: last.p.y + ((to.y - last.p.y) * k) / n };
    const t = last.t + (len / speed) * (k / n);
    run.frames.push({ p, t, f: run.m.update(p, t) });
  }
  return run;
}
/** A slant of `deg` below the x axis from the lift, until x reaches `x` or y leaves the lanes. */
const slantTo = (deg: number, x: number): Point => {
  const tan = Math.tan((deg * Math.PI) / 180);
  const dx = Math.min(x - LIFT.x, (480 - LIFT.y) / tan);
  return { x: LIFT.x + dx, y: LIFT.y + dx * tan };
};
/** The point lies inside a lane's hits and outside its refused stretches: a place that takes something. */
const takes = (p: Point): boolean =>
  REGIONS.lanes.some((l) => (l.hits ?? [l.rect]).some((r) => strictlyIn(r, p)) && !l.refused.some((s) => (l.axis === "x" ? p.x : p.y) >= s.along[0] && (l.axis === "x" ? p.x : p.y) <= s.along[1]));
const tagged = (f: LandingFrame): boolean => f.region === "refused" && f.pending === undefined;
const say = (p: Point, f: LandingFrame): string => `${Math.round(p.x)},${Math.round(p.y)} ${f.region} lane ${f.lane ?? "-"} spot ${f.spot ?? "-"} pending ${f.pending ?? "-"}`;
const guideLanes = (f: LandingFrame): string[] => f.guides.map((g) => g.lane);

describe("glide-never-refused: a slow glide off a held strip into the column beside it", () => {
  it("at 0.2 and 0.3 px/ms, 125 and 60 Hz, slants of 15 to 75°: no frame over a place that takes something says \"Can't go here\"", () => {
    let stretches = 0;
    for (const speed of [0.2, 0.3])
      for (const hz of [125, 60])
        for (const deg of [15, 30, 45, 60, 75]) {
          const { frames } = glide(lifted(), slantTo(deg, 500), speed, hz);
          const bad = frames.filter(({ p, f }) => takes(p) && tagged(f)).map(({ p, f }) => say(p, f));
          expect(bad, `${speed} px/ms, ${hz} Hz, ${deg}°`).toEqual([]);
          // Each frame is pending in the column, or holds a spot.
          const other = frames.filter(({ p, f }) => takes(p) && f.spot === null && f.pending === undefined).map(({ p, f }) => say(p, f));
          expect(other, `${speed} px/ms, ${hz} Hz, ${deg}° (pending or a spot)`).toEqual([]);
          if (frames.some(({ f }) => f.lane === "strip" && f.pending === "left-1")) stretches++;
        }
    // Not vacuous: the shallow slants cross the pending stretch (the column's slow path needs 40 px along y).
    expect(stretches, "glides through the pending stretch").toBeGreaterThanOrEqual(8);
  });
});

describe("pending-frame: past the corner hold, inside a touching lane not yet entered", () => {
  /** 15° at 0.3 px/ms, 125 Hz, to 70 px past the strip: 18 px along the column, its gate not passed. */
  const stretch = (preview = NEAR, regions = REGIONS): Run => glide(lifted(preview, regions), slantTo(15, 330), 0.3);

  it("every field reads as the table says, and a release goes home", () => {
    const run = stretch();
    const { p, f } = run.frames.at(-1)!;
    expect(f.region, "region").toBe("refused");
    expect(f.pending, "pending").toBe("left-1");
    expect(f.lane, "lane").toBe("strip");
    expect(f.spot, "spot").toBeNull();
    expect(f.held, "held").toBeNull();
    expect(f.landing, "landing").toBeNull();
    expect(f.room, "room").toBe(false);
    expect(f.shift, "shift").toBe(false);
    expect(f.guides, "guides").toEqual([{ lane: "left-1", held: { kind: "spot", lane: "left-1", spot: "left-1/top", point: p } }]);
    expect(run.m.release(p, run.frames.at(-1)!.t), "release").toBeNull();
  });

  it("under \"all\" every lane's guide shows: the pending lane's for where it would land, the others for the screen", () => {
    const { p, f } = stretch(guided("all")).frames.at(-1)!;
    expect(f.guides, "guides").toEqual([
      { lane: "strip", held: null },
      { lane: "left-1", held: { kind: "spot", lane: "left-1", spot: "left-1/top", point: p } },
      { lane: "left-2", held: null },
    ]);
  });

  it("way out 1: the touching lane is entered by its own gate (the slow path), and its room opens", () => {
    const run = glide(stretch(), slantTo(15, 440), 0.3);
    const f = run.frames.at(-1)!.f;
    expect([f.region, f.lane, f.spot, f.room, f.pending], "entered").toEqual(["lane", "left-1", "left-1/top", true, undefined]);
  });

  it("way out 2: back within 46 px of the strip's hits, the held spot returns along the strip and `pending` clears", () => {
    const run = stretch();
    const y = run.frames.at(-1)!.p.y;
    glide(run, { x: 296, y }, 0.3);
    const at = run.frames.at(-1)!;
    expect([at.f.region, at.f.lane, at.f.spot, at.f.pending, at.f.room], "back").toEqual(["lane", "strip", "strip/s", undefined, true]);
    // Sticky: it returns only within 46 px of the strip's hits (x ≤ 306), not at 52.
    const first = run.frames.findIndex(({ f }, i) => i > 0 && f.spot !== null && run.frames[i - 1]!.f.pending === "left-1");
    expect(first, "the spot returns").toBeGreaterThan(0);
    expect(run.frames[first]!.p.x - 260, "returns within exit + path - spot").toBeLessThanOrEqual(46);
    // (Not sooner: the first frame within 46 px, the glide's 2.4 px steps.)
    expect(run.frames[first]!.p.x - 260, "not sooner").toBeGreaterThan(46 - 2.5);
    expect(run.m.release(at.p, at.t), "release").toMatchObject({ kind: "spot", lane: "strip", spot: "strip/s" });
  });

  it("over the touching lane's own refused stretch it takes nothing: refused with nothing pending (the tag), no guide, and a release goes home", () => {
    // A fling down the column (no path counts, no slide above 2 px/ms) to the middle of its refused stretch, y 350.
    const run = glide(stretch(NEAR, COLUMN_REFUSES), { x: 330, y: 350 }, 3);
    const { p, f } = run.frames.at(-1)!;
    expect([f.region, f.lane, f.spot, f.pending, f.held, f.room], "over the column's refused stretch").toEqual(["refused", "strip", null, undefined, null, false]);
    expect(f.guides, "no guide over a place that takes nothing").toEqual([]);
    expect(run.m.release(p, run.frames.at(-1)!.t), "release").toBeNull();
    // Back off the refused stretch into the column, it is pending there again.
    glide(run, { x: 330, y: 420 }, 3);
    expect(run.frames.at(-1)!.f.pending, "off the refused stretch").toBe("left-1");
  });

  it("over two overlapping touching lanes, one on its refused stretch: the other is pending, its guide shows, and a release goes home", () => {
    // A bar lane across the column (y 280–420) touches the strip; under the pointer at y 350 the column refuses, the bar doesn't.
    const regions: LandingRegions = {
      ...COLUMN_REFUSES,
      lanes: [...COLUMN_REFUSES.lanes, { id: "band", rect: rect(260, 280, 260, 140), axis: "x", spots: [{ id: "band/s", along: [260, 520], landing: rect(260, 280, 260, 140) }], refused: [] }],
    };
    // A fling down the column (no path counts, no slide above 2 px/ms) into the overlap.
    const run = glide(stretch(NEAR, regions), { x: 330, y: 350 }, 3);
    const { p, t, f } = run.frames.at(-1)!;
    expect([f.region, f.lane, f.spot, f.pending, f.held, f.room], "over the overlap").toEqual(["refused", "strip", null, "band", null, false]);
    expect(f.guides, "the band's guide").toEqual([{ lane: "band", held: { kind: "spot", lane: "band", spot: "band/s", point: p } }]);
    expect(run.m.release(p, t), "release").toBeNull();
  });

  it("way out 3: into another lane not entered, it is pending there; into open content, the float; over a refused place, refused; past the stage, nowhere", () => {
    // Along x only, so the column's slow path never counts: into the next column, which doesn't touch the strip. The
    // strip is let go (`lane` null), the next column pending.
    const next = stretch();
    glide(next, { x: 560, y: next.frames.at(-1)!.p.y }, 0.3);
    const n = next.frames.at(-1)!;
    expect([n.f.region, n.f.lane, n.f.pending, n.f.held, n.f.landing, n.f.room], "another lane, not touching the strip").toEqual(["refused", null, "left-2", null, null, false]);
    expect(n.f.lane, "the strip let go").toBeNull();
    expect(guideLanes(n.f), "another lane's guide").toEqual(["left-2"]);
    expect(next.m.release(n.p, n.t), "another lane's release").toBeNull();
    // A fling down into a lane that touches the strip (a bar along its foot): the hold goes on (`lane` kept), and that
    // lane is the pending one.
    const foot = glide(stretch(NEAR, WITH_FOOT), { x: 330, y: 520 }, 3);
    const ft = foot.frames.at(-1)!;
    expect([ft.f.region, ft.f.lane, ft.f.spot, ft.f.pending, ft.f.held, ft.f.room], "another lane, touching the strip").toEqual(["refused", "strip", null, "foot", null, false]);
    expect(guideLanes(ft.f), "the touching lane's guide").toEqual(["foot"]);
    expect(foot.m.release(ft.p, ft.t), "the touching lane's release").toBeNull();
    // A fling down out of the column (no path counts, no slide above 2 px/ms) into open content: the float.
    const open = stretch();
    glide(open, { x: 330, y: 540 }, 3);
    const o = open.frames.at(-1)!;
    expect([o.f.region, o.f.lane, o.f.pending, o.f.held?.kind], "open content").toEqual(["open", null, undefined, "float"]);
    expect(open.m.release(o.p, o.t)?.kind, "the float's release").toBe("float");
    // A fling onto the refused place: refused, nothing pending (the host's tag).
    const refused = stretch();
    glide(refused, { x: 700, y: 560 }, 3);
    const r = refused.frames.at(-1)!;
    expect([r.f.region, r.f.lane, r.f.pending], "a refused place").toEqual(["refused", null, undefined]);
    // Past the stage by more than `edge`: nowhere.
    const gone = stretch();
    glide(gone, { x: 330, y: 700 }, 3);
    expect(gone.frames.at(-1)!.f.region, "past the stage").toBe("nowhere");
  });
});

describe("held-guide-follows-spot: the held lane's guide goes with its spot", () => {
  it("past the corner hold the strip shows no guide and the column's does; back within 46 px, spot and guide return in the same frame", () => {
    for (const speed of [0.2, 0.3]) {
      const run = glide(lifted(), slantTo(15, 340), speed);
      glide(run, { x: 290, y: run.frames.at(-1)!.p.y }, speed);
      const pend = run.frames.filter(({ f }) => f.pending === "left-1" && f.lane === "strip");
      expect(pend.length, `${speed}: frames in the pending stretch`).toBeGreaterThan(10);
      for (const { p, f } of pend) expect(guideLanes(f), `${speed} at ${say(p, f)}`).toEqual(["left-1"]);
      // Wherever the strip holds a spot, its guide shows, standing for that spot.
      for (const { p, f } of run.frames.filter(({ f }) => f.lane === "strip" && f.spot !== null))
        expect(f.guides, `${speed} at ${say(p, f)}`).toEqual([{ lane: "strip", held: f.held }]);
      // The frame the spot returns on is the frame its guide returns on.
      const i = run.frames.findIndex(({ f }, k) => k > 0 && f.spot !== null && run.frames[k - 1]!.f.pending === "left-1");
      expect(i, `${speed}: the spot returns`).toBeGreaterThan(0);
      expect(guideLanes(run.frames[i]!.f), `${speed}: its guide with it`).toEqual(["strip"]);
    }
  });
});

describe("measure-from-hits: the corner hold ends 52 px from the nearest hit rect", () => {
  const W = 868;
  /** A bottom bar drawn far taller than it is hit (`rect` y 400–630, hit y 599–630), and a rail over each end. */
  const regions = (hits: readonly Rect[]): LandingRegions => {
    const bar: LandingLane = { id: "bar", rect: rect(0, 400, W, 230), hits, axis: "x", spots: [{ id: "bar/home", along: [0, W], landing: rect(8, 599, 362, 31), home: true }], refused: [] };
    const left: LandingLane = { id: "rail-left", rect: rect(0, 0, 30, 599), axis: "y", spots: [{ id: "rail-left/s", along: [0, 599], landing: rect(0, 242, 30, 121) }], refused: [] };
    const right: LandingLane = { id: "rail-right", rect: rect(W - 30, 0, 30, 599), axis: "y", spots: [{ id: "rail-right/s", along: [0, 599], landing: rect(W - 30, 242, 30, 121) }], refused: [] };
    return { lanes: [bar, left, right], refused: [], content: rect(0, 0, W, 599), blocked: [], stage: rect(0, 0, W, 630) };
  };
  /** Flung up the rail at `x` from the bar to `past` px above the bar's hit area (at most 40 px a 16 ms frame: no entry). */
  const flung = (hits: readonly Rect[], x: number, past: number): LandingFrame => {
    const m = createLandingModel({ ...listed(regions(hits)), home: { lane: "bar", spot: "bar/home" }, lift: { x, y: 614 }, preview: NEAR });
    m.update({ x, y: 614 }, 0);
    const to = 599 - past;
    const n = Math.ceil((614 - to) / 40);
    let f = m.frame;
    for (let i = 1; i <= n; i++) f = m.update({ x, y: 614 - ((614 - to) * i) / n }, 16 * i);
    return f;
  };
  const read = (f: LandingFrame) => [f.region, f.lane, f.spot, f.pending ?? null];

  it("a lane whose rect is far wider than its hits: the hold reads the hits", () => {
    const hits = [rect(0, 599, W, 31)];
    expect(read(flung(hits, 15, 50)), "50 px past the hits").toEqual(["lane", "bar", "bar/home", null]);
    expect(read(flung(hits, 15, 54)), "54 px past the hits").toEqual(["refused", "bar", null, "rail-left"]);
  });

  it("a lane hit in two rects: the hold reads the nearest one", () => {
    const hits = [rect(0, 599, 300, 31), rect(W - 300, 599, 300, 31)];
    for (const x of [15, W - 15]) {
      const rail = x < W / 2 ? "rail-left" : "rail-right";
      expect(read(flung(hits, x, 50)), `${rail}: 50 px past its nearest hit rect`).toEqual(["lane", "bar", "bar/home", null]);
      expect(read(flung(hits, x, 54)), `${rail}: 54 px past its nearest hit rect`).toEqual(["refused", "bar", null, rail]);
    }
  });
});
