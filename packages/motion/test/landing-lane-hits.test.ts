/**
 * A lane is hit in its `hits`: every measure of the pointer reads the hit area, never the rect the lane is drawn in.
 * Over a 1000 × 800 stage with one column's lane drawn at x 100–400, hit in that rect less a cut:
 *
 * - **notch:** the cut is x 100–130, y 300–500 (a zone shorter than the column): inside the cut the pointer is in no
 *   lane, beside it the depth is measured from the cut, and a held lane lets go past `exit` into it;
 * - **strip:** the cut is x 100–130 the full height, and a panel that takes nothing lies across the whole drawn column
 *   (x 100–400, y 350–450): the panel lies within the lane (its `rect`), so a still pointer just beside the cut is not
 *   taken by the rule over a refused place; nor over the notch, where a panel from x 110 reaches past the piece the
 *   pointer is in;
 * - **seam:** no cut, the same area given as two rects meeting at x 250: where they meet there is no side.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../src/shapes";
import { createLandingModel, type LandingFrame, type LandingRegions } from "../src/drag";
import { listed } from "./listed-geometry";

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
const STAGE = rect(0, 0, 1000, 800);
const COLUMN = rect(100, 0, 300, 800);

function regions(hits: readonly Rect[], blocked: readonly Rect[] = []): LandingRegions {
  return {
    lanes: [
      {
        id: "column",
        rect: COLUMN,
        hits,
        axis: "y",
        spots: [
          { id: "column/a", along: [0, 400], landing: rect(100, 0, 300, 200) },
          { id: "column/b", along: [400, 800], landing: rect(100, 400, 300, 200) },
        ],
        refused: [],
      },
    ],
    refused: [],
    content: rect(0, 0, 1000, 800),
    blocked,
    stage: STAGE,
  };
}
const NOTCH = [rect(100, 0, 30, 300), rect(100, 500, 30, 300), rect(130, 0, 270, 800)];
const STRIP = [rect(130, 0, 270, 800)];
const SEAM = [rect(100, 0, 150, 800), rect(250, 0, 150, 800)];
const PANEL = rect(100, 350, 300, 100);

/** From the press point at 600,400: fast to each stop in turn, resting 240 ms (30 still frames) at each; the last frame. */
function restAt(r: LandingRegions, stops: readonly Point[]): LandingFrame {
  const m = createLandingModel({ ...listed(r) });
  let t = 0;
  let at: Point = { x: 600, y: 400 };
  let f = m.update(at, t);
  for (const to of stops) {
    const a = at;
    const n = Math.max(1, Math.ceil(Math.hypot(to.x - a.x, to.y - a.y) / 4.8));
    for (let k = 1; k <= n; k++) f = m.update((at = { x: a.x + ((to.x - a.x) * k) / n, y: a.y + ((to.y - a.y) * k) / n }), (t += 8));
    for (let k = 0; k < 30; k++) f = m.update(at, (t += 8));
  }
  return f;
}

describe("a lane is hit in its hits", () => {
  it("inside the cut the pointer is in no lane", () => {
    const f = restAt(regions(NOTCH), [{ x: 115, y: 400 }]);
    expect([f.lane, f.pending ?? null], "hits: inside").toEqual([null, null]);
  });

  it("beside the cut the depth is measured from it", () => {
    // 3 px from the cut, 33 px from the drawn rect's side: a still pointer there is not yet 8 px deep.
    const f = restAt(regions(NOTCH), [{ x: 133, y: 400 }]);
    expect([f.lane, f.pending], "hits: depth").toEqual([null, "column"]);
  });

  it("a held lane lets go past exit into the cut", () => {
    // Entered deep in the column, then 25 px into the cut (past `exit`, 12 px, from the hit area; inside the drawn rect).
    const f = restAt(regions(NOTCH), [
      { x: 300, y: 400 },
      { x: 105, y: 400 },
    ]);
    expect(f.lane, "hits: hold").toBe(null);
  });

  it("a panel across the drawn column lies within the lane", () => {
    // Over the panel, 3 px beside a full-height cut: the panel lies within the lane's `rect` (though it reaches past the
    // outline of its hits, which starts at the cut), so nothing reaches past the lane and the still pointer, 3 px deep,
    // is not taken.
    const f = restAt(regions(STRIP, [PANEL]), [{ x: 133, y: 400 }]);
    expect([f.lane, f.pending], "hits: within").toEqual([null, "column"]);
  });

  it("a panel past the piece the pointer is in, within the drawn rect, lies within the lane", () => {
    // A panel from x 110 over the notched lane lies within its `rect`, though it reaches past the piece the pointer is in
    // (x 130–400): nothing reaches past the lane, and the still pointer is not taken.
    const f = restAt(regions(NOTCH, [rect(110, 350, 290, 100)]), [{ x: 133, y: 400 }]);
    expect([f.lane, f.pending], "hits: within").toEqual([null, "column"]);
  });

  it("where two of a lane's own hit rects meet there is no side", () => {
    // 3 px past the seam at x 250, 147 px from the nearest side: deep enough.
    const f = restAt(regions(SEAM), [{ x: 253, y: 400 }]);
    expect(f.lane, "hits: seam").toBe("column");
  });

  it("a lane that gives no hit rects is hit in its rect", () => {
    // `hits: []` reads as absent: the lane is hit in its `rect`, so a pointer 15 px in from the drawn side is in the lane
    // (where the notch's cut would leave it in none), as it would be with no `hits` at all.
    const stops: Point[] = [
      { x: 300, y: 400 },
      { x: 115, y: 400 },
    ];
    const empty = regions([]);
    const { hits: _hits, ...plain } = empty.lanes[0]!;
    const none = restAt(empty, stops);
    const absent = restAt({ ...empty, lanes: [plain] }, stops);
    expect(none.lane, "hits: empty").toBe("column");
    expect([none.lane, none.spot], "hits: empty = absent").toEqual([absent.lane, absent.spot]);
  });
});
