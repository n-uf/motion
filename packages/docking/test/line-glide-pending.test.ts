/**
 * glide-never-refused, on a host's window: a panel rests on the new column's line beside a docked column (it enters the
 * line), then glides at the lab's 0.48 px/ms (8 px a 16.67 ms frame) into that column. Past the line's corner hold
 * (52 px from its hits) the column has not been entered yet (its slow path needs 40 px along it): every such frame is
 * pending in the column, so the host shows no "Can't go here", and a release there goes home. Before, those frames were
 * refused with nothing pending, for about 270 ms. The window is a host kit's, captured at the lift
 * (`fixtures/line-glide-capture.json`), its item ids renamed to plain words.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createLandingModel, type LandingFrame } from "@n-uf/motion/drag";
import type { Point, Rect } from "@n-uf/placement";
import { dockDrag, type DockLaneOptions, type DockLayout, type DockState } from "../src";

const here = dirname(fileURLToPath(import.meta.url));
const capture = JSON.parse(readFileSync(join(here, "fixtures", "line-glide-capture.json"), "utf8")) as {
  dragged: string;
  scene: DockState;
  options: DockLaneOptions & { previous: DockLayout; grab: Point };
};
/** The new column's line between the docked column and the page (x 312–334), and the column (Pages, x 12–312). */
const LINE = "column:left:left-0:inner";
const COLUMN = "left-0";
/** The x the panel rests at on the line, as the host's probe drove it. */
const LINE_X = 322;

const strictlyIn = (r: Rect, p: Point): boolean => p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

interface Sample {
  readonly t: number;
  readonly p: Point;
  readonly f: LandingFrame;
}

/** The host's path: a 12 px lift, an 80 ms hold, to the middle, 320 ms, onto the line, 400 ms, into Pages, 480 ms. */
function replay(stopAt = Infinity) {
  const { scene, options, dragged } = capture;
  const pages = options.previous.items["pages"]!.rect;
  const own = options.previous.items[dragged]!.rect;
  const grab = options.grab;
  const press: Point = { x: own.x + grab.x, y: own.y + grab.y };
  const to: Point = { x: pages.x + pages.width / 2, y: pages.y + pages.height * 0.1 };
  const dt = 16.67;
  const drag = dockDrag(scene, dragged, options);
  const m = createLandingModel({ ...drag, lift: press });
  const samples: Sample[] = [];
  let t = 0;
  let at = press;
  const step = () => {
    if (t <= stopAt) samples.push({ t, p: at, f: m.update(at, t) });
  };
  const glide = (b: Point) => {
    const a = at;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
    for (let i = 1; i <= n; i++) {
      at = { x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n };
      t += dt;
      step();
    }
  };
  const hold = (ms: number) => {
    for (const end = t + ms; t < end; ) {
      t += dt;
      step();
    }
  };
  step();
  const d = Math.hypot(to.x - at.x, to.y - at.y) || 1;
  glide({ x: at.x + ((to.x - at.x) / d) * 12, y: at.y + ((to.y - at.y) / d) * 12 });
  hold(80);
  glide({ x: (press.x + to.x) / 2 + 60, y: (press.y + to.y) / 2 });
  hold(320);
  glide({ x: LINE_X, y: to.y });
  hold(400);
  glide(to);
  hold(480);
  return { m, samples, lanes: drag.regions.lanes };
}

describe("glide-never-refused: off a new column's line into the docked column beside it (a host's window)", () => {
  it("past the line's corner hold every frame is pending in the column, never refused with nothing pending, and a release there goes home", () => {
    const { samples, lanes } = replay();
    /** The point lies in a lane's hits and outside its refused stretches. */
    const takes = (p: Point): boolean =>
      lanes.some((l) => (l.hits.length > 0 ? l.hits : [l.rect]).some((r) => strictlyIn(r, p)) && !l.refused.some((s) => (l.axis === "x" ? p.x : p.y) >= s.along[0] && (l.axis === "x" ? p.x : p.y) <= s.along[1]));
    const say = ({ t, p, f }: Sample) => `t ${Math.round(t)} at ${Math.round(p.x)},${Math.round(p.y)}: ${f.region} lane ${f.lane ?? "-"} spot ${f.spot ?? "-"} pending ${f.pending ?? "-"}`;
    // Not vacuous: the rest enters the line, and the glide crosses the stretch past its hold before the column is entered.
    const onLine = samples.findIndex((s) => s.f.lane === LINE && s.f.spot !== null);
    expect(onLine, "the rest enters the line").toBeGreaterThan(0);
    const stretch = samples.slice(onLine).filter((s) => s.f.lane === LINE && s.f.spot === null);
    expect(stretch.length, "frames past the line's corner hold").toBeGreaterThan(8);
    expect(stretch.filter((s) => s.f.pending !== COLUMN).map(say), "pending in the column").toEqual([]);
    expect(samples.filter((s) => takes(s.p) && s.f.region === "refused" && s.f.pending === undefined).map(say), "no tag over a place that takes the panel").toEqual([]);
    // A release in that stretch goes home.
    const mid = stretch[Math.floor(stretch.length / 2)]!;
    const cut = replay(mid.t);
    expect(cut.m.release(mid.p, mid.t), `release at ${say(mid)}`).toBeNull();
  });
});
