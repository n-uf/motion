/** ./tiling, one split's decision (`decideSplit`): the ladder, step by step. */
import { describe, expect, it } from "vitest";
import { decideSplit } from "../src/tiling";
import { seeded } from "./stack-fixture";

describe("one split's decision", () => {
  it("no floors and no fixed length: the gap rule", () => {
    expect(decideSplit(1000, 10, 0.3, {}, {}), "the gap rule").toEqual({ a: 295, b: 695, ratio: 0.3, step: "ratio", divider: true });
    // A side too short for half the gutter is 0.
    expect(decideSplit(1000, 10, 0.002, {}, {}).a, "under half a gutter").toBe(0);
    // On the extent as given: an infinite one stays infinite, as it always did.
    expect(decideSplit(Number.POSITIVE_INFINITY, 10, 0.3, {}, {}).a, "an infinite extent").toBe(Number.POSITIVE_INFINITY);
  });

  it("no room: an extent under the gutter gives both sides 0", () => {
    expect(decideSplit(9, 10, 0.5, { need: 5 }, { need: 5 }), "no room").toMatchObject({ a: 0, b: 0, ratio: 0.5, step: "no-room", divider: true });
    expect(decideSplit(9, 10, 0.5, { fixed: { length: 5 } }, {}), "no room, fixed").toMatchObject({ a: 0, b: 0, step: "no-room", divider: false });
  });

  it("at an extent equal to the gutter both sides are 0: the ratio, or the squeeze where a side needs more", () => {
    expect(decideSplit(10, 10, 0.5, { need: 0 }, { need: 0 }), "needs of 0").toMatchObject({ a: 0, b: 0, step: "ratio" });
    expect(decideSplit(10, 10, 0.5, { need: 5 }, { need: 5 }), "needs of 5").toMatchObject({ a: 0, b: 0, step: "squeezed" });
  });

  it("a floor is a landed length: the ratio is clamped so each side lands at its need", () => {
    const d = decideSplit(1000, 10, 0.02, { need: 40, net: false }, { need: 0, net: false });
    expect([d.a, d.step], "first side at its need").toEqual([40, "ratio"]);
    expect(d.ratio, "ratio in effect").toBeCloseTo(45 / 1000, 12);
    // A ratio inside the bounds is left alone.
    expect(decideSplit(1000, 10, 0.3, { need: 40, net: false }, { need: 40, net: false }).ratio, "inside the bounds").toBe(0.3);
  });

  it("the net is a need of 5 % less half the gutter, in the ratio step: while the needs fit it is the 0.05..0.95 bound", () => {
    expect(decideSplit(1000, 10, 0.01, { need: 0 }, { need: 0 }).ratio, "raised to 0.05").toBeCloseTo(0.05, 12);
    expect(decideSplit(1000, 10, 0.99, { need: 0 }, { need: 0 }).ratio, "capped at 0.95").toBeCloseTo(0.95, 12);
    // With the net off, a need of 0 still keeps its half of the gutter: 0.001 is raised to 5 / 1000.
    expect(decideSplit(1000, 10, 0.001, { need: 0, net: false }, { need: 0 }).ratio, "either side's false takes it off").toBeCloseTo(0.005, 12);
    // A need larger than the room is a short room beside the net's need: the other side keeps the net's 45 px.
    const d = decideSplit(1000, 10, 0.5, { need: 2000 }, { need: 0 });
    expect([d.step, d.b], "a short room beside the net's need").toEqual(["squeezed", expect.closeTo(45, 9)]);
    // A fixed length decides with no net: its sibling with no need gets nothing.
    expect(decideSplit(1000, 10, 0.5, { need: 0, fixed: { length: 2000 } }, { need: 0 }), "no net beside a fixed length").toMatchObject({ a: 990, b: 0, step: "fixed" });
  });

  it("a split whose needs don't fit (a short room): the ratio decides between what each need leaves the other", () => {
    // The ratio's 85 px lies between 90 − 40 and 180: drawn where the ratio puts it.
    const d = decideSplit(100, 10, 0.9, { need: 180, net: false }, { need: 40, net: false });
    expect([d.a, d.b, d.step], "a short room reads the ratio").toEqual([expect.closeTo(85, 9), expect.closeTo(5, 9), "squeezed"]);
    // At ratio 0.1 the first side is held at what the second's need leaves: 90 − 40.
    expect(decideSplit(100, 10, 0.1, { need: 180, net: false }, { need: 40, net: false }).a, "a short room: no side under what its sibling's need leaves").toBeCloseTo(50, 9);
    expect(decideSplit(100, 10, 0.5, { need: 0, net: false }, { need: 200, net: false }).a, "a side with no need and the net off gets nothing").toBe(0);
  });

  it("a fixed length gives up only what its sibling needs, pixel by pixel, and comes back", () => {
    for (const extent of [470, 469, 400, 330, 321]) {
      const d = decideSplit(extent, 20, 0.9, { need: 0, fixed: { length: 300 } }, { need: 150 });
      expect(d.a, `the pin at ${extent}`).toBeCloseTo(Math.min(300, extent - 20 - 150), 9);
      expect(d.b, `the sibling at ${extent}`).toBeCloseTo(extent - 20 - d.a, 9);
      expect(d.step, `step at ${extent}`).toBe("fixed");
    }
    // A fixed side whose own need and its sibling's don't fit is a short room: the ratio decides between the needs,
    // whatever its length (0.5 × 150 − 10 = 65, within −20..100).
    const s = decideSplit(150, 20, 0.5, { need: 100, fixed: { length: 60 } }, { need: 150 });
    expect([s.a, s.step], "a short room's fixed side").toEqual([expect.closeTo(65, 9), "squeezed"]);
  });

  it("a fixed length is honoured between the two needs: no shorter than its own, no longer than its sibling's leaves", () => {
    // A length under its own need lands at the need, with room to spare.
    expect(decideSplit(1000, 20, 0.5, { need: 300, fixed: { length: 120 } }, { need: 150 }), "raised to its need").toMatchObject({ a: 300, b: 680, step: "fixed" });
    expect(decideSplit(1000, 20, 0.5, { need: 150 }, { need: 300, fixed: { length: 120 } }), "raised to its need, second").toMatchObject({ a: 680, b: 300, step: "fixed" });
    const rand = seeded(19);
    for (let i = 0; i < 2000; i += 1) {
      const E = 50 + rand() * 1500;
      const g = rand() * 30;
      const own = rand() < 0.2 ? 0 : rand() * 600;
      const other = rand() < 0.2 ? 0 : rand() * 600;
      const length = 1 + rand() * 900;
      const second = rand() < 0.5;
      const fixedSide = { need: own, fixed: { length } };
      const d = second ? decideSplit(E, g, rand(), { need: other }, fixedSide) : decideSplit(E, g, rand(), fixedSide, { need: other });
      const room = Math.max(0, E - g);
      if (own + other > room) continue;
      const mine = second ? d.b : d.a;
      const theirs = second ? d.a : d.b;
      const label = `between the needs: E ${E} g ${g} own ${own} other ${other} length ${length} ${second ? "second" : "first"}`;
      expect(mine, label).toBeCloseTo(Math.min(Math.max(length, own), room - other), 6);
      expect(mine, label).toBeGreaterThanOrEqual(own - 1e-6);
      expect(theirs, label).toBeGreaterThanOrEqual(other - 1e-6);
    }
  });

  it("a kept length is exact: cut only by its box, whatever its sibling needs", () => {
    expect(decideSplit(400, 20, 0.5, { need: 0, fixed: { length: 300, keep: true } }, { need: 150 }), "kept first").toMatchObject({ a: 300, b: 80, step: "kept" });
    expect(decideSplit(200, 20, 0.5, { fixed: { length: 300, keep: true } }, { need: 150 }), "cut by its box").toMatchObject({ a: 180, b: 0, step: "kept" });
  });

  it("a kept side decides over a fixed side that is not kept, first or second", () => {
    const d = decideSplit(500, 20, 0.5, { fixed: { length: 100 } }, { need: 200, fixed: { length: 200, keep: true } });
    expect([d.a, d.b, d.step], "the kept second side").toEqual([280, 200, "kept"]);
  });

  it("two kept lengths keep their own, the rest empty, and never run past the end", () => {
    expect(decideSplit(1000, 10, 0.5, { fixed: { length: 200, keep: true } }, { fixed: { length: 300, keep: true } }), "both fit").toMatchObject({ a: 200, b: 300 });
    expect(decideSplit(400, 10, 0.5, { fixed: { length: 200, keep: true } }, { fixed: { length: 300, keep: true } }), "cut at the end").toMatchObject({ a: 200, b: 190 });
  });

  it("either side's fixed length: an unusable first lets the second decide", () => {
    for (const length of [0, -4, Number.NaN]) expect(decideSplit(400, 20, 0.5, { fixed: { length } }, { fixed: { length: 100 } }).b, `first ${length}`).toBe(100);
  });
});
