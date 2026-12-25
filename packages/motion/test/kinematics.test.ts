/**
 * What both drag models read of a pointer (src/drag/kinematics.ts): the rect tests, the lift zone, the clamp, and the
 * smoothed speed the intent aims by. The hand's speed has its own test (hand-speed.test.ts).
 */
import { describe, expect, it } from "vitest";
import { clampInto, createAimSpeed, distanceTo, HAND_SPEED, inLiftZone, inRect, RELEASE_STALE_MS } from "../src/drag/kinematics";

const box = { x: 10, y: 20, width: 100, height: 50 };

describe("rects", () => {
  it("inRect holds the edges, grown or shrunk by the margin", () => {
    expect(inRect(box, { x: 110, y: 70 })).toBe(true);
    expect(inRect(box, { x: 110.5, y: 70 })).toBe(false);
    expect(inRect(box, { x: 115, y: 75 }, 5)).toBe(true);
    expect(inRect(box, { x: 12, y: 40 }, -5)).toBe(false);
  });

  it("distanceTo is 0 inside, else the straight way to the nearest edge", () => {
    expect(distanceTo(box, { x: 50, y: 40 })).toBe(0);
    expect(distanceTo(box, { x: 113, y: 74 })).toBe(5);
  });

  it("clampInto lands exactly on the edge, and leaves a point inside where it is", () => {
    expect(clampInto(box, { x: 500, y: -500 })).toEqual({ x: 110, y: 20 });
    expect(clampInto(box, { x: 50, y: 40 })).toEqual({ x: 50, y: 40 });
  });

  it("the lift zone holds its edge", () => {
    expect(inLiftZone({ x: 16, y: 0 }, { x: 0, y: 0 }, 16)).toBe(true);
    expect(inLiftZone({ x: 16.01, y: 0 }, { x: 0, y: 0 }, 16)).toBe(false);
  });
});

describe("time", () => {
  it("one stale gap for both models", () => {
    expect(RELEASE_STALE_MS).toBe(40);
    expect(HAND_SPEED.gap).toBe(RELEASE_STALE_MS);
  });
});

describe("createAimSpeed", () => {
  it("averages each reading with the one before", () => {
    const s = createAimSpeed(50);
    s.push({ x: 0, y: 0 }, 0, true);
    expect(s.speed).toBe(0);
    s.push({ x: 10, y: 0 }, 10, true);
    expect(s.speed, "half of 1 px/ms").toBe(0.5);
    s.push({ x: 20, y: 0 }, 20, true);
    expect(s.speed, "half of 0.5 and of 1").toBe(0.75);
  });

  it("reads over the window only, and falls while the pointer rests", () => {
    const s = createAimSpeed(50);
    for (let t = 0; t <= 50; t += 10) s.push({ x: t, y: 0 }, t, true);
    const moving = s.speed;
    for (let t = 60; t <= 200; t += 10) s.push({ x: 50, y: 0 }, t, true);
    expect(s.speed).toBeLessThan(moving / 100);
  });

  it("a sample no frame drew leaves the speed, and a restart keeps it until the next reading", () => {
    const s = createAimSpeed(50);
    s.push({ x: 0, y: 0 }, 0, true);
    s.push({ x: 10, y: 0 }, 10, true);
    s.push({ x: 400, y: 0 }, 10, false);
    expect(s.speed).toBe(0.5);
    s.restart();
    expect(s.speed).toBe(0.5);
    s.push({ x: 900, y: 0 }, 20, true);
    expect(s.speed, "the first sample after a restart reads no way moved").toBe(0.25);
  });
});
