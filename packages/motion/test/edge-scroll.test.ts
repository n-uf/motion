/**
 * `edgeScrollStep` and `edgeScrollDepth`: an item held near either end of a box whose content runs past it moves the
 * content toward that end, linearly with the depth into the end zone (`min(24, length / 4)` px), at 800 px/s at full
 * depth, clamped to `[0, maxOffset]`; nothing moves in the middle, off the box, or when the content fits.
 */
import { describe, expect, it } from "vitest";
import { EDGE_SCROLL_DEFAULTS, edgeScrollDepth, edgeScrollStep } from "../src/drag";
import type { Rect } from "../src/shapes";

/** A rail 14 px wide and 300 px tall at (10, 20): its content moves top to bottom. */
const box: Rect = { x: 10, y: 20, width: 14, height: 300 };
const at = (y: number) => ({ x: 17, y });

describe("edgeScrollDepth", () => {
  it("is 0 in the middle, rises linearly from a zone's inner edge to the box's end, and is signed by the end", () => {
    expect(EDGE_SCROLL_DEFAULTS).toEqual({ zone: 24, zoneShare: 0.25, speed: 800 });
    expect(edgeScrollDepth(box, "y", at(170))).toBe(0);
    expect(edgeScrollDepth(box, "y", at(20 + 24))).toBe(0);
    expect(edgeScrollDepth(box, "y", at(20 + 12))).toBeCloseTo(-0.5, 9);
    expect(edgeScrollDepth(box, "y", at(20))).toBe(-1);
    expect(edgeScrollDepth(box, "y", at(320 - 6))).toBeCloseTo(0.75, 9);
    expect(edgeScrollDepth(box, "y", at(320))).toBe(1);
  });
  it("is 0 off the box, along it or across it", () => {
    expect(edgeScrollDepth(box, "y", at(19))).toBe(0);
    expect(edgeScrollDepth(box, "y", at(321))).toBe(0);
    expect(edgeScrollDepth(box, "y", { x: 9, y: 310 })).toBe(0);
    expect(edgeScrollDepth(box, "y", { x: 25, y: 310 })).toBe(0);
  });
  it("a short box's zones are a quarter of its length; the x axis reads left to right", () => {
    const short: Rect = { x: 0, y: 0, width: 40, height: 10 };
    expect(edgeScrollDepth(short, "x", { x: 35, y: 5 })).toBeCloseTo(0.5, 9);
    expect(edgeScrollDepth(short, "x", { x: 10, y: 5 })).toBe(0);
    expect(edgeScrollDepth(short, "x", { x: 0, y: 5 })).toBe(-1);
  });
});

describe("edgeScrollStep", () => {
  it("follows offset + depth × 800 × dt / 1000 on 16 ms frames, within 0.5 px a step, and stops at the clamp", () => {
    const max = 200;
    let offset = 0;
    const p = at(320 - 10); // 14 px into the bottom zone: depth 14 / 24
    for (let i = 0; i < 60; i++) {
      const next = edgeScrollStep(box, "y", p, offset, max, 16);
      const want = Math.min(max, offset + ((14 / 24) * 800 * 16) / 1000);
      expect(Math.abs(next - want)).toBeLessThanOrEqual(0.5);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThanOrEqual(max);
      offset = next;
    }
    expect(offset, "at the clamp").toBe(max);
    expect(edgeScrollStep(box, "y", p, max, max, 16), "the clamp holds").toBe(max);
    expect(edgeScrollStep(box, "y", at(20), 0, max, 16), "at the start with nothing above").toBe(0);
    expect(edgeScrollStep(box, "y", at(20), 100, max, 16)).toBeCloseTo(100 - 12.8, 9);
  });
  it("moves nothing in the middle, off the box, with content that fits, or with no time", () => {
    expect(edgeScrollStep(box, "y", at(170), 50, 200, 16)).toBe(50);
    expect(edgeScrollStep(box, "y", { x: 30, y: 315 }, 50, 200, 16)).toBe(50);
    expect(edgeScrollStep(box, "y", at(315), 0, 0, 16)).toBe(0);
    expect(edgeScrollStep(box, "y", at(315), 50, 200, 0)).toBe(50);
    expect(edgeScrollStep(box, "y", at(315), 50, 200, Number.NaN)).toBe(50);
    expect(edgeScrollStep(box, "y", at(170), 250, 200, 16), "an offset past the content comes back clamped").toBe(200);
  });
  it("the ramp is linear in depth, not eased, and the speed is a tunable", () => {
    const d = (y: number) => edgeScrollStep(box, "y", at(y), 0, 1000, 1000);
    expect(d(320 - 18)).toBeCloseTo(800 * 0.25, 6);
    expect(d(320 - 12)).toBeCloseTo(800 * 0.5, 6);
    expect(d(320 - 6)).toBeCloseTo(800 * 0.75, 6);
    expect(edgeScrollStep(box, "y", at(320), 0, 1000, 1000, { speed: 100 })).toBe(100);
  });
});
