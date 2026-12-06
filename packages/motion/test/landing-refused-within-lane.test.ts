/**
 * Refusal holds no lane shut only where what the pointer was on the way in is refused: a refused frame outside every
 * lane. A refused rect lying within a lane (a bar's own refused rect, inside its band) is the lane's, as the rule over a
 * refused place reads it: a pointer that comes slowly from open space into the band over it enters the lane by the
 * lane's own gates, on the frame it did before that rule reached past a refused place (the still gate, `depth` in).
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "../src/shapes";
import { createLandingModel, LANDING_GATES, type LandingLane, type LandingRegions } from "../src/drag";
import { listed, NEAR } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

describe("landing: a refused rect within a lane is no refused place on the way in", () => {
  const bar: LandingLane = { id: "bar", axis: "x", rect: rect(100, 300, 400, 24), refused: [], spots: [{ id: "bar/s", along: [100, 500], landing: rect(100, 300, 120, 24) }] };
  const regions: LandingRegions = { lanes: [bar], refused: [rect(200, 300, 100, 24)], blocked: [], content: rect(0, 0, 800, 700), stage: rect(0, 0, 800, 700) };

  it("approached slowly from open space, the band over it is entered `depth` in, not on its first slow step", () => {
    const m = createLandingModel({ ...listed(regions, (p) => rect(p.x, p.y, 120, 24)), lift: { x: 250, y: 240 }, preview: NEAR });
    let t = 0;
    let y = 240;
    m.update({ x: 250.5, y: y + 0.5 }, t);
    let entry: number | null = null;
    // 1 px every 8 ms (0.125 px/ms: slow, and still by `stillSpeed`), down into the band.
    for (; y < 316; y++) {
      const f = m.update({ x: 250.5, y: y + 0.5 }, (t += 8));
      if (f.lane === "bar" && entry === null) entry = y + 0.5;
    }
    expect(entry, "the entry: the first point `depth` px inside the band").toBe(300 + LANDING_GATES.depth + 0.5);
  });
});
