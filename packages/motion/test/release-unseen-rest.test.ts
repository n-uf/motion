/**
 * A rest no frame drew counts for nothing at the release. Both drag models take a release point that differs from the
 * last frame's as one more sample; that sample is no frame. When it comes the hand's rest gap (40 ms, or `pause` when
 * that is less) or more after the last frame, it counts where the pointer went and none of the time between: a slow
 * page docks late, on the next frame it draws, never on a rest it never drew. Under the gap a release sample is a
 * sample like any.
 *
 * Generated frame timelines (seeded): legs at 0.05 to 3 px/ms over an empty rail beside a column that takes nothing,
 * frames 8 to 50 ms apart with some 60 to 200 ms stalls, the last frame a move; then a release a crawl (up to 3 px)
 * from the last frame's point, `U` ms later (exactly the gap, or up to 400 ms). The properties:
 *
 * - P1 (landing): the release lands in no lane and at no spot the last frame didn't hold (the item's own place aside).
 * - P2 (landing): with a frame at the last point `k` ms into the rest and `U - k` under the gap, the release lands as a
 *   frame at the release point would (the rule changes nothing under the gap).
 * - P2b (landing): with that frame and `U - k` at the gap or more, P1 holds against it.
 * - P3 (drag intent): the release lands on a spring-loaded target only if the last frame's landing was it.
 * - P4 (drag intent): as P2. P4b: as P2b, for P3.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../src/shapes";
import { createDragIntent, createLandingModel, type DragTarget, type LandingFrame, type LandingGates, type LandingLane, type LandingModel, type LandingRegions, type LandingRelease } from "../src/drag";
import { listed } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const START: Point = { x: 25, y: 614 };
const GAP = 40;

/** An empty rail over a column that takes nothing, a bar under it, the content to the right. */
const regions = (): LandingRegions => {
  const bottom: LandingLane = { id: "bottom", rect: rect(0, 599, 868, 31), axis: "x", spots: [{ id: "bottom/home", along: [0, 868], landing: rect(8, 599, 362, 31) }], refused: [] };
  const rail: LandingLane = { id: "rail-left", rect: rect(0, 0, 30, 599), axis: "y", spots: [{ id: "rail-left/start", along: [0, 599], landing: rect(0, 242, 30, 121) }], refused: [] };
  return { lanes: [bottom, rail], refused: [], content: rect(0, 0, 868, 599), blocked: [rect(12, 12, 220, 575)], stage: rect(0, 0, 868, 630) };
};
const landingModel = (gates?: Partial<LandingGates>): LandingModel => createLandingModel({ ...listed(regions()), home: { lane: "bottom", spot: "bottom/home" }, lift: START, ...(gates ? { gates } : {}) });
const verdict = (r: LandingRelease): string => (r === null ? "home" : r.kind === "float" ? "float" : r.home ? "own" : `${r.lane}|${r.spot}`);

function seeded(seed: number): () => number {
  let s = seed * 7919 + 17;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}
const between = (rnd: () => number, a: number, b: number): number => a + (b - a) * rnd();
const whole = (rnd: () => number, a: number, b: number): number => Math.floor(between(rnd, a, b + 1));

/** A frame timeline: each frame's point and (whole ms) time, the last one a move. */
function timeline(rnd: () => number, start: Point, target: () => Point): { p: Point; t: number }[] {
  const frames: { p: Point; t: number }[] = [{ p: start, t: 0 }];
  let at = start;
  let t = 0;
  const legs = whole(rnd, 2, 5);
  for (let leg = 0; leg < legs; leg++) {
    const to = target();
    const v = between(rnd, 0.05, 3);
    const length = Math.hypot(to.x - at.x, to.y - at.y);
    const from = at;
    let done = 0;
    while (done < length) {
      // Frames 8 to 50 ms apart; one in eight a slow page's stall of 60 to 200 ms.
      const dt = rnd() < 0.125 ? whole(rnd, 60, 200) : whole(rnd, 8, 50);
      t += dt;
      done = Math.min(length, done + v * dt);
      at = { x: from.x + ((to.x - from.x) * done) / length, y: from.y + ((to.y - from.y) * done) / length };
      frames.push({ p: at, t });
    }
  }
  return frames;
}

/** A crawl from `p`: 0.5 to 3 px in any direction. */
const crawl = (rnd: () => number, p: Point): Point => {
  const a = between(rnd, 0, 2 * Math.PI);
  const d = between(rnd, 0.5, 3);
  return { x: p.x + d * Math.cos(a), y: p.y + d * Math.sin(a) };
};
/** The unseen time: exactly the gap one time in four, else up to 400 ms (whole ms). */
const unseenMs = (rnd: () => number, gap: number): number => (rnd() < 0.25 ? gap : whole(rnd, gap, 400));

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);

describe("landing model: a rest no frame drew counts for nothing at the release", () => {
  /** A point over the rail, the column beside it or the bar, where a crawl after a rest would enter a lane. */
  const target = (rnd: () => number) => (): Point => (rnd() < 0.6 ? { x: between(rnd, 2, 40), y: between(rnd, 20, 590) } : { x: between(rnd, 2, 300), y: between(rnd, 20, 625) });
  const drive = (seed: number) => {
    const rnd = seeded(seed);
    const frames = timeline(rnd, START, target(rnd));
    return { rnd, frames, last: frames[frames.length - 1]! };
  };
  const play = (frames: readonly { p: Point; t: number }[], gates?: Partial<LandingGates>): LandingModel => {
    const m = landingModel(gates);
    for (const f of frames) m.update(f.p, f.t);
    return m;
  };
  /** The release holds no lane or spot `frame` didn't (the item's own place aside). */
  const heldBy = (r: LandingRelease, frame: LandingFrame): boolean => r === null || r.kind === "float" || r.home || (r.lane === frame.lane && r.spot === frame.spot);

  it("P1: over generated timelines a crawl after an unseen rest lands nothing the last frame didn't hold", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const m = play(frames);
      const frame = m.frame;
      const u = unseenMs(rnd, GAP);
      const at = crawl(rnd, last.p);
      const r = m.release(at, last.t + u);
      expect(heldBy(r, frame), `P1 landing seed ${seed}: last frame ${frame.region} ${frame.lane}/${frame.spot}, released ${verdict(r)} after ${u} ms`).toBe(true);
    }
  });

  it("P2: a frame drawn less than the gap before the release changes nothing (the release reads as a frame there)", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const u = whole(rnd, GAP, 400);
      const k = whole(rnd, u - GAP + 1, u - 1);
      const at = crawl(rnd, last.p);
      const m = play(frames);
      m.update(last.p, last.t + k);
      const twin = play(frames);
      twin.update(last.p, last.t + k);
      twin.update(at, last.t + u);
      expect(verdict(m.release(at, last.t + u)), `P2 landing seed ${seed}: frame at ${k}, release at ${u}`).toBe(verdict(twin.release(at, last.t + u)));
    }
  });

  it("P2b: a frame drawn in the rest, then the gap or more unseen: the crawl lands nothing that frame didn't hold", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const k = whole(rnd, 1, 120);
      const u = k + unseenMs(rnd, GAP);
      const m = play(frames);
      const frame = m.update(last.p, last.t + k);
      const r = m.release(crawl(rnd, last.p), last.t + u);
      expect(heldBy(r, frame), `P2b landing seed ${seed}: frame at ${k} ${frame.region} ${frame.lane}, released ${verdict(r)} at ${u}`).toBe(true);
    }
  });

  // A flick up the rail from the bar to (14, 301), its last frame at 112 ms; nothing drawn after it.
  const flick = (): LandingModel => {
    const m = landingModel();
    m.update(START, 0);
    for (let i = 1; i <= 7; i++) m.update({ x: 25 - (11 * i) / 7, y: 614 - (313 * i) / 7 }, 16 * i);
    return m;
  };
  for (const d of [1, 2, 3])
    it(`after a flick and 159 ms no frame drew, a release ${d} px away goes home, as a still one does`, () => {
      const m = flick();
      expect(m.frame.lane, "the flick's last frame holds the bar").toBe("bottom");
      expect(verdict(m.release({ x: 14, y: 301 + d }, 271)), `P1 landing example: a ${d} px release after an unseen rest`).toBe("home");
      expect(verdict(flick().release({ x: 14, y: 301 }, 271)), "a still release after it").toBe("home");
    });

  it("a release with no frame before it is the lift's own sample", () => {
    expect(verdict(landingModel().release({ x: 14, y: 301 }, 500)), "P1 landing example: a release before any frame").toBe("home");
  });
  it("after a blind release sample the model reads samples again", () => {
    const m = flick();
    m.release({ x: 14, y: 302 }, 271);
    expect(m.update({ x: 14, y: 303 }, 341).lane, "P1 landing example: a crawl frame after the release enters the rail").toBe("rail-left");
  });

  it("a rest a frame drew docks: the frame shows the rail, and a release 1 px away lands there", () => {
    const m = flick();
    expect(m.update({ x: 14, y: 301 }, 192).lane, "P2 landing example: the frame 80 ms into the rest enters the rail").toBe("rail-left");
    expect(verdict(m.release({ x: 14, y: 302 }, 271)), "P2 landing example: released after it").toBe("rail-left|rail-left/start");
  });

  // Up into open space, then across into the rail's band at 1 px/ms (no fling, no slide along it): every step too fast
  // for the column's first-slow-step rule, so the last frame (at `end`) has the rail pending, not entered.
  const across = (gates?: Partial<LandingGates>) => {
    const m = landingModel(gates);
    m.update(START, 0);
    let t = 0;
    for (let i = 1; i <= 20; i++) m.update({ x: 25 + (275 * i) / 20, y: 614 - (314 * i) / 20 }, (t += 16));
    for (let i = 1; i <= 18; i++) m.update({ x: 300 - (286 * i) / 18, y: 300 }, (t += 16));
    return { m, end: t };
  };
  it("at exactly the gap after the last frame the release's crawl counts nothing; just under it, it is a sample like any", () => {
    const { m, end } = across();
    expect([m.frame.lane, m.frame.pending], "the last frame has the rail pending").toEqual([null, "rail-left"]);
    expect(verdict(m.release({ x: 14, y: 301 }, end + GAP)), "P1 landing example: a crawl exactly the gap after the last frame").toBe("home");
    const under = across();
    expect(verdict(under.m.release({ x: 14, y: 300.2 }, under.end + GAP - 1)), "under the gap: a still step enters the rail").toBe("rail-left|rail-left/start");
  });
  it("with `pause` under 40 ms the gap is `pause`", () => {
    const { m, end } = across({ pause: 30 });
    expect(verdict(m.release({ x: 14, y: 301 }, end + 35)), "P1 landing example: 35 ms unseen with a 30 ms pause").toBe("home");
  });

  // A slow slide up a rail beside open content (no column), from the bar it touches: too shallow for the still gate
  // (5 px deep), short of the 40 px path and slide. A crawl over the gap at about the hand's speed reads as frames the
  // host lost (the hand stays steady), so only the rule keeps it out of the slide's count.
  it("a crawl after an unseen rest adds nothing to a slide into a touching lane", () => {
    const open = (): LandingRegions => ({ ...regions(), blocked: [] });
    const make = () => {
      const m = createLandingModel({ ...listed(open()), home: { lane: "bottom", spot: "bottom/home" }, lift: START });
      m.update(START, 0);
      for (let i = 1; i <= 28; i++) m.update({ x: 25, y: 614 - 1.92 * i }, 16 * i);
      return m;
    };
    expect(make().frame.lane, "the slide's last frame still holds the bar").toBe("bottom");
    expect(verdict(make().release({ x: 25, y: 614 - 1.92 * 28 - 3 }, 448 + GAP)), "P1 landing example: a crawl into the slide's count").not.toBe("rail-left|rail-left/start");
  });

  // A bar of two spots that reflow (their `others` differ), the first the item's own and wide enough that its landing
  // never trails by `trail` near the boundary: a fast slide past the boundary keeps it until a slow step.
  it("a crawl after an unseen rest is no slow step along a held lane: a reflowing spot change waits", () => {
    const bar: LandingLane = {
      id: "bar",
      rect: rect(0, 599, 868, 31),
      axis: "x",
      spots: [
        { id: "a", along: [0, 200], landing: rect(8, 599, 200, 31), others: "1", home: true },
        { id: "b", along: [200, 868], landing: rect(210, 599, 150, 31), others: "2" },
      ],
      refused: [],
    };
    const make = () => {
      const m = createLandingModel({ ...listed({ lanes: [bar], refused: [], content: rect(0, 0, 868, 599), blocked: [], stage: rect(0, 0, 868, 630) }), home: { lane: "bar", spot: "a" }, lift: START });
      m.update(START, 0);
      for (let i = 1; i <= 12; i++) m.update({ x: 25 + (190 * i) / 12, y: 614 }, 16 * i);
      return m;
    };
    expect(make().frame.spot, "the slide's last frame keeps the first spot").toBe("a");
    const r = make().release({ x: 216, y: 614 }, 192 + 100);
    expect(r?.kind === "spot" ? r.spot : null, "P1 landing example: the spot after a crawl 100 ms no frame drew").toBe("a");
  });
});

describe("drag intent: a rest no frame drew counts for nothing at the release", () => {
  const HOME = rect(400, 400, 50, 50);
  const strip: DragTarget = { id: "strip", priority: 1, hit: rect(0, 0, 30, 600), arm: "dwell", slot: rect(0, 0, 30, 100) };
  const above: DragTarget = { id: "above", priority: 2, hit: rect(100, 0, 200, 300), slot: rect(100, 0, 200, 300) };
  const below: DragTarget = { id: "below", priority: 2, hit: rect(100, 300, 200, 300), slot: rect(100, 300, 200, 300) };
  const TARGETS = [strip, above, below];
  const from: Point = { x: 425, y: 425 };
  const intent = () => createDragIntent<DragTarget>({ home: HOME });
  const target = (rnd: () => number) => (): Point => (rnd() < 0.6 ? { x: between(rnd, 2, 28), y: between(rnd, 10, 590) } : { x: between(rnd, 2, 400), y: between(rnd, 10, 590) });
  const drive = (seed: number) => {
    const rnd = seeded(seed + 1000);
    const frames = timeline(rnd, from, target(rnd));
    return { rnd, frames, last: frames[frames.length - 1]! };
  };
  const play = (frames: readonly { p: Point; t: number }[]) => {
    const i = intent();
    let landing: DragTarget | null = null;
    for (const f of frames) landing = i.update(f.p, f.t, TARGETS).landing;
    return { i, landing };
  };

  it("P3: over generated timelines a crawl after an unseen rest arms nothing the last frame didn't", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const { i, landing } = play(frames);
      const u = unseenMs(rnd, GAP);
      const r = i.release(crawl(rnd, last.p), last.t + u, TARGETS);
      expect(r?.arm !== "dwell" || landing?.id === r.id, `P3 intent seed ${seed}: last frame lands ${landing?.id ?? "none"}, released on ${r?.id ?? "none"} after ${u} ms`).toBe(true);
    }
  });

  it("P4: a frame drawn less than the gap before the release changes nothing (the release reads as a frame there)", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const u = whole(rnd, GAP, 400);
      const k = whole(rnd, u - GAP + 1, u - 1);
      const at = crawl(rnd, last.p);
      const a = play(frames).i;
      a.update(last.p, last.t + k, TARGETS);
      const twin = play(frames).i;
      twin.update(last.p, last.t + k, TARGETS);
      twin.update(at, last.t + u, TARGETS);
      expect(a.release(at, last.t + u, TARGETS)?.id ?? null, `P4 intent seed ${seed}: frame at ${k}, release at ${u}`).toBe(twin.release(at, last.t + u, TARGETS)?.id ?? null);
    }
  });

  it("P4b: a frame drawn in the rest, then the gap or more unseen: the crawl arms nothing that frame didn't", () => {
    for (const seed of SEEDS) {
      const { rnd, frames, last } = drive(seed);
      const k = whole(rnd, 1, 120);
      const u = k + unseenMs(rnd, GAP);
      const { i } = play(frames);
      const landing = i.update(last.p, last.t + k, TARGETS).landing;
      const r = i.release(crawl(rnd, last.p), last.t + u, TARGETS);
      expect(r?.arm !== "dwell" || landing?.id === r.id, `P4b intent seed ${seed}: frame at ${k} lands ${landing?.id ?? "none"}, released on ${r?.id ?? "none"} at ${u}`).toBe(true);
    }
  });

  // A slow slide from the target above into the one below, frames 60 ms apart (a slow page): the last frame still shows
  // the one above, the pointer past its band in the one below. A crawl after an unseen rest keeps the last frame's aim,
  // so it lands where a still release does: never on a target no frame showed because its move read as made in no time.
  it("a crawl after an unseen rest keeps the last frame's aim: it lands the target shown, as a still release does", () => {
    const slide = () => {
      const i = intent();
      let t = 0;
      i.update(from, t, TARGETS);
      for (let k = 1; k <= 8; k++) i.update({ x: 425 - (225 * k) / 8, y: 425 - (225 * k) / 8 }, (t += 16), TARGETS);
      for (let k = 0; k < 10; k++) i.update({ x: 200, y: 200 }, (t += 16), TARGETS);
      let last = i.update({ x: 200, y: 200 }, (t += 16), TARGETS);
      for (let y = 212; y <= 320; y += 12) last = i.update({ x: 200, y }, (t += 60), TARGETS);
      return { i, last, t };
    };
    const { i, last, t } = slide();
    expect([last.shown?.id, i.state.current?.id], "the last frame shows the target above, the one below current").toEqual(["above", "below"]);
    expect(slide().i.release({ x: 200, y: 320 }, t + 300, TARGETS)?.id, "a still release lands the target shown").toBe("above");
    expect(i.release({ x: 200, y: 321 }, t + 300, TARGETS)?.id, "P5 intent example: a 1 px crawl after an unseen rest").toBe("above");
  });

  // Into the strip from home, the last frame at 176 ms inside it, not armed (200 ms of dwell).
  const into = () => {
    const i = intent();
    i.update(from, 0, TARGETS);
    for (let k = 1; k <= 10; k++) i.update({ x: 425 - 41 * k, y: 425 - 10 * k }, 16 * k, TARGETS);
    const last = i.update({ x: 15, y: 325 }, 176, TARGETS);
    return { i, last };
  };
  it("after 300 ms no frame drew, a release 1 px away lands nowhere, as a still one does", () => {
    const { i, last } = into();
    expect(last.landing, "the last frame lands nowhere").toBeNull();
    expect(i.release({ x: 15, y: 326 }, 476, TARGETS)?.id ?? null, "P3 intent example: a 1 px release after an unseen rest").toBeNull();
    expect(into().i.release({ x: 15, y: 325 }, 476, TARGETS)?.id ?? null, "a still release after it").toBeNull();
  });
  it("at exactly the gap the release's own dwell counts nothing; a frame that drew the dwell arms it", () => {
    // (the dwell started at 160 ms, where the drive entered the strip: 180 ms of it drawn by the frame at 340)
    const { i } = into();
    expect(i.update({ x: 15, y: 325 }, 340, TARGETS).landing, "the frame at 340 ms is short of the dwell").toBeNull();
    expect(i.release({ x: 15, y: 326 }, 340 + GAP, TARGETS)?.id ?? null, "P3 intent example: exactly the gap after a frame short of the dwell").toBeNull();
    const drawn = into().i;
    expect(drawn.update({ x: 15, y: 325 }, 400, TARGETS).landing?.id, "P4 intent example: the frame past the dwell arms the strip").toBe("strip");
    expect(drawn.release({ x: 15, y: 326 }, 476, TARGETS)?.id, "P4 intent example: released after it").toBe("strip");
  });
});
