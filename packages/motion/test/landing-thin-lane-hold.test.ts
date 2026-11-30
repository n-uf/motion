/**
 * A held lane's exit margin beside a thin lane. A toolbar lifted in a 28 px strip and brought up, slowly, into a thin
 * title lane that touches the strip, then held still at that lane's middle, enters the title lane. The strip's exit
 * margin (12 px) reaches at most a third of the title lane's thickness into it: with the full 12 px, the middle of a
 * 24 px title lane (12 px past the strip) would still be the strip's, and the title lane's guide would never show there.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../src/shapes";
import { createLandingModel, LANDING_MARGINS, type LandingFrame, type LandingLane, type LandingRegions } from "../src/drag";
import { listed, NEAR } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const STRIP = 28;

/**
 * A title lane `thick` px thick over a 28 px strip, the content under both. `onEdge`: the title lane lies against the
 * stage's top edge (as a window's title bar does); else 60 px of open content lie above it.
 */
function layout(thick: number, onEdge: boolean): { regions: LandingRegions; top: number } {
  const top = onEdge ? 0 : 60;
  const width = 1240;
  const title: LandingLane = { id: "title", axis: "x", rect: rect(0, top, width, thick), refused: [], spots: [{ id: "title/s", along: [0, width], landing: rect(600, top, 102, thick) }] };
  const strip: LandingLane = { id: "strip", axis: "x", rect: rect(0, top + thick, width, STRIP), refused: [], spots: [{ id: "strip/home", along: [0, width], landing: rect(380, top + thick, 102, STRIP), home: true }] };
  return {
    top,
    regions: { lanes: [title, strip], refused: [], content: rect(0, 0, width, 700), blocked: [], stage: rect(0, 0, width, 700) },
  };
}

/** Lifted at the strip's middle, moved up slowly (0.1 px/ms, a frame every 16 ms) to `y`, then held still 240 ms. */
function restAt(thick: number, onEdge: boolean, y: number): LandingFrame {
  const { regions, top } = layout(thick, onEdge);
  const lift = { x: 400, y: top + thick + STRIP / 2 };
  const m = createLandingModel({ ...listed(regions), home: { lane: "strip", spot: "strip/home" }, lift, preview: NEAR });
  let t = 0;
  m.update(lift, t);
  const steps = Math.max(1, Math.ceil((lift.y - y) / 1.6));
  for (let i = 1; i <= steps; i++) m.update({ x: 400, y: lift.y + ((y - lift.y) * i) / steps }, (t += 16));
  for (let i = 0; i < 15; i++) m.update({ x: 400, y }, (t += 16));
  return m.frame;
}

/** How far past the strip's edge a still pointer first enters the title lane, px (whole px), or null: never inside it. */
function letGo(thick: number, onEdge: boolean): number | null {
  const { top } = layout(thick, onEdge);
  for (let d = 1; d <= thick; d++) if (restAt(thick, onEdge, top + thick - d).lane === "title") return d;
  return null;
}

describe("landing: a held lane's exit margin beside a thin lane", () => {
  it("the strip holds into the title lane a third of its thickness, at most its exit margin (12 px)", () => {
    expect(LANDING_MARGINS.exit).toBe(12);
    // On the stage's edge the title lane's depth counts only from the strip's side, and the depth gate is capped as the
    // margin is: the first whole px past min(12, thickness / 3) enters (the margin holds its own edge).
    for (const thick of [18, 20, 24, 25, 28, 36, 40]) expect(letGo(thick, true), `${thick} px`).toBe(Math.floor(Math.min(12, thick / 3)) + 1);
  });

  it("a toolbar held still at the middle of a 24 px title lane enters it, and its Near guide shows", () => {
    const f = restAt(24, true, 12);
    expect([f.region, f.lane]).toEqual(["lane", "title"]);
    expect(f.guides.map((g) => g.lane)).toEqual(["title"]);
  });

  it("the same at the middle of every title lane 16 to 40 px thick, on the stage's edge or not", () => {
    const failing: string[] = [];
    for (const onEdge of [true, false])
      for (let thick = 16; thick <= 40; thick += 2) {
        const { top } = layout(thick, onEdge);
        const f = restAt(thick, onEdge, top + thick / 2);
        if (f.lane !== "title") failing.push(`${thick} px${onEdge ? " on the edge" : ""}: held ${f.lane}`);
      }
    expect(failing).toEqual([]);
  });
});
