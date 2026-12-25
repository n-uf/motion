/**
 * ./tiling, `paneRegionShapes` on every subset of sides (`zones-convex-all-subsets`): each polygon convex, together the
 * whole pane and no more, each the region `paneRegion` names; and the zones the split tree and the strip list for a drag.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../index";
import { placementDrag } from "../src/solver";
import { PANE_SIDES, paneRegion, paneRegionShapes, type PaneRegion, type PaneRegionOptions } from "../src/tiling";
import { AREA, splitModels, stripModels } from "./solver-fixture";
import { seeded } from "./tiling-fixture";

const SUBSETS = Array.from({ length: 16 }, (_, bits) => PANE_SIDES.filter((_side, i) => bits & (1 << i)));
const turnsOf = (shape: readonly Point[]): number[] =>
  shape.map((b, i) => {
    const a = shape[(i + shape.length - 1) % shape.length]!;
    const c = shape[(i + 1) % shape.length]!;
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  });
const signedArea = (shape: readonly Point[]): number => shape.reduce((sum, a, i) => sum + a.x * shape[(i + 1) % shape.length]!.y - shape[(i + 1) % shape.length]!.x * a.y, 0) / 2;
/** Whether every corner turns one way, the same as the polygon goes: no inward corner and no crossed edges. */
const convex = (shape: readonly Point[]): boolean => shape.length >= 3 && turnsOf(shape).every((t) => t * Math.sign(signedArea(shape)) >= -1e-6);
const strictlyIn = (shape: readonly Point[], p: Point): boolean => {
  const way = Math.sign(signedArea(shape));
  return shape.every((a, i) => {
    const b = shape[(i + 1) % shape.length]!;
    return way * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) > 1e-6 * Math.hypot(b.x - a.x, b.y - a.y);
  });
};

function* panes(seed: number, count: number, least: number): Generator<{ pane: Rect; options: PaneRegionOptions }> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const pane = { x: rnd() * 40 - 20, y: rnd() * 40 - 20, width: least + rnd() * 500, height: least + rnd() * 400 };
    yield { pane, options: { center: 0.1 + rnd() * 0.75, ...(rnd() < 0.3 ? { centerX: 0.56 } : {}), ...(rnd() < 0.3 ? { centerMin: rnd() * 60 } : {}), ...(rnd() < 0.4 ? { pixelRatio: 2 } : {}) } };
  }
}

describe("zones-convex-all-subsets", () => {
  it("all 16 subsets of the sides: every polygon has three corners or more, an area, and turns one way", () => {
    expect(new Set(SUBSETS.map((s) => s.join())).size, "zones-convex-all-subsets: the subsets").toBe(16);
    let checked = 0;
    for (const { pane, options } of panes(1, 300, 90)) {
      for (const sides of SUBSETS) {
        const shapes = paneRegionShapes(pane, { ...options, sides });
        for (const region of ["center", ...PANE_SIDES] as const) {
          const shape = shapes[region];
          if (region !== "center" && !sides.includes(region)) {
            expect(shape, `zones-convex-all-subsets: ${region} is left out`).toEqual([]);
            continue;
          }
          checked++;
          expect(Math.abs(signedArea(shape)), `zones-convex-all-subsets: ${region} of [${sides.join()}] has an area`).toBeGreaterThan(1e-3);
          expect(convex(shape), `zones-convex-all-subsets: ${region} of [${sides.join()}] is convex: ${JSON.stringify(shape)}`).toBe(true);
        }
      }
    }
    expect(checked).toBe(300 * (16 + 32));
  });

  it("they cover the pane and nothing past it, down to panes narrower than the center's least", () => {
    for (const { pane, options } of panes(2, 400, 1)) {
      for (const sides of SUBSETS) {
        const shapes = Object.values(paneRegionShapes(pane, { ...options, sides }));
        const total = shapes.reduce((sum, shape) => sum + Math.abs(signedArea(shape)), 0);
        expect(total / (pane.width * pane.height), `zones-convex-all-subsets: the areas of [${sides.join()}] add up to the pane's`).toBeCloseTo(1, 9);
        for (const p of shapes.flat()) {
          expect(p.x >= pane.x - 1e-9 && p.x <= pane.x + pane.width + 1e-9 && p.y >= pane.y - 1e-9 && p.y <= pane.y + pane.height + 1e-9, `zones-convex-all-subsets: a corner of [${sides.join()}] lies past the pane`).toBe(true);
        }
      }
    }
  });

  it("a point inside a polygon is in the region of that name, on every subset", () => {
    const rnd = seeded(3);
    const met: Partial<Record<PaneRegion, number>> = {};
    for (const { pane, options } of panes(4, 400, 1)) {
      for (const sides of SUBSETS) {
        const shapes = paneRegionShapes(pane, { ...options, sides });
        for (let i = 0; i < 12; i++) {
          const p = { x: pane.x + rnd() * pane.width, y: pane.y + rnd() * pane.height };
          const holding = (["center", ...PANE_SIDES] as const).filter((region) => shapes[region].length > 0 && strictlyIn(shapes[region], p));
          if (holding.length === 0) continue;
          const region = paneRegion(pane, p, null, { ...options, sides });
          expect(holding, `zones-convex-all-subsets: [${sides.join()}] at ${JSON.stringify(p)} of ${JSON.stringify(pane)}`).toEqual([region]);
          met[region] = (met[region] ?? 0) + 1;
        }
      }
    }
    for (const region of ["center", ...PANE_SIDES] as const) expect(met[region], `zones-convex-all-subsets: points in ${region}`).toBeGreaterThan(500);
  });

  it("every zone the split tree and the strip list for a drag is convex, gone sides and home bands included", () => {
    let zones = 0;
    let bands = 0;
    for (const { solver, states } of [...splitModels, ...stripModels]) {
      const listed = states.flatMap((state) =>
        solver.subjects(state).flatMap((subject) => {
          const drag = placementDrag(state, subject, { solver, area: AREA });
          return (["lift", "base"] as const).flatMap((basis) => solver.candidates(drag, basis).zones);
        }),
      );
      for (const zone of listed) {
        if (Math.abs(signedArea(zone.shape)) < 1e-3) continue;
        zones++;
        if (zone.place === null) bands++;
        expect(convex(zone.shape), `zones-convex-all-subsets: ${JSON.stringify(zone)}`).toBe(true);
      }
    }
    expect(zones, "zones-convex-all-subsets: zones seen").toBeGreaterThan(2000);
    expect(bands, "zones-convex-all-subsets: home bands seen").toBeGreaterThan(20);
  });
});
