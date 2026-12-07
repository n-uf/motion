import { describe, expect, it } from "vitest";
import type { Rect } from "../src/shapes";
import { createLandingModel, type LandingLane, type LandingRegions } from "../src/drag";
import { listed, NEAR } from "./listed-geometry";
const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });

/**
 * The hold through a touching lane is for crossing a corner. A fast flick up an empty rail from the bar under it doesn't
 * enter the rail (a fling is no entry), so the bar still holds; but far beyond it (more than `path`, 40 px, past its exit
 * margin) it holds no spot: the lane kept, no spot, no landing, the rail pending (so a host shows no "Can't go here": the
 * rail takes the item), its guide the rail's, and a release goes home.
 */
describe("landing model: past the corner hold, the frame is pending in the touching lane (fling-pending)", () => {
  const regions = (): LandingRegions => {
    const bottom: LandingLane = { id: "bottom", rect: rect(0, 599, 868, 31), axis: "x", spots: [{ id: "bottom/home", along: [0, 868], landing: rect(8, 599, 362, 31) }], refused: [] };
    const rail: LandingLane = { id: "rail-left", rect: rect(0, 0, 30, 599), axis: "y", spots: [{ id: "rail-left/start", along: [0, 599], landing: rect(0, 242, 30, 121) }], refused: [] };
    return { lanes: [bottom, rail], refused: [], content: rect(0, 0, 868, 599), blocked: [rect(12, 12, 220, 575)], stage: rect(0, 0, 868, 630) };
  };
  it("fling-pending: a flick up the rail, held 288 px from its bar, is pending in the rail with no tag, and releases home", () => {
    const m = createLandingModel({ ...listed(regions()), home: { lane: "bottom", spot: "bottom/home" }, lift: { x: 25, y: 614 }, preview: NEAR });
    m.update({ x: 25, y: 614 }, 0);
    for (let i = 1; i <= 7; i++) m.update({ x: 25 - (11 * i) / 7, y: 614 - (313 * i) / 7 }, 16 * i);
    const f = m.frame;
    expect(f.region).toBe("refused");
    expect(f.pending, "pending").toBe("rail-left"); // a host shows its "Can't go here" tag only for refused with no `pending`
    expect(f.landing).toBeNull();
    expect(f.held).toBeNull();
    expect(f.room).toBe(false);
    expect(f.guides.map((g) => g.lane), "the rail's guide").toEqual(["rail-left"]);
    expect(m.release({ x: 14, y: 301 }, 112)).toBeNull(); // goes home
    expect(f.lane).toBe("bottom");
    expect(f.spot).toBeNull();
  });

  it("the corner hold's end is sticky: a wobble of ±1.5 px at its edge (52 px past the bar) never flips lane and pending", () => {
    const m = createLandingModel({ ...listed(regions()), home: { lane: "bottom", spot: "bottom/home" }, lift: { x: 25, y: 614 } });
    m.update({ x: 25, y: 614 }, 0);
    // Flung two frames up the rail, to 51 px above the bar (y 548), then wobbling 1.5 px either way.
    m.update({ x: 25, y: 581 }, 16);
    m.update({ x: 25, y: 548 }, 32);
    const regionsSeen: string[] = [];
    for (let k = 1; k <= 24; k++) regionsSeen.push(m.update({ x: 25, y: k % 2 ? 546.5 : 549.5 }, 32 + 8 * k).region);
    const flips = regionsSeen.filter((r, i) => i > 0 && r !== regionsSeen[i - 1]).length;
    expect(flips, regionsSeen.join(" ")).toBeLessThanOrEqual(1);
    // Back well inside (within 46 px of the bar: the spot margin less), the lane holds again.
    expect(m.update({ x: 25, y: 560 }, 300).region).toBe("lane");
  });
});
