/**
 * Docking's drag and motion's landing model: two shapes, one rule. Neither package's source imports the other (motion is
 * a development dependency here), so this file is where their fit is held, both ways: what docking gives
 * (`DockRegions`, `DockDrag`) is what the model takes, and what the model gives back (held places, guide refs, releases,
 * frames) is what docking takes. The type checker checks the shapes (`pnpm typecheck`), the tests a real drag.
 */
import { createLandingModel, type LandingFrame, type LandingGeometry, type LandingGuideRef, type LandingHeld, type LandingLane, type LandingOptions, type LandingRegions, type LandingRelease, type LandingSpot } from "@n-uf/motion/drag";
import { describe, expect, it } from "vitest";
import { dockDrag, solve, type DockDrag, type DockGuideFrame, type DockGuideRef, type DockHeld, type DockLane, type DockRegions, type DockSpot } from "../src";
import { windowState } from "./fixture";
import { guided } from "./landing-model";

/** Compiles only when `A` is assignable to `B`. */
type Assignable<A extends B, B> = A;

/** Docking to motion: a drag's regions and the drag itself are the model's options as they are. */
export type DockingFitsMotion = [
  Assignable<DockRegions, LandingRegions>,
  Assignable<DockLane, LandingLane>,
  Assignable<DockSpot, LandingSpot>,
  Assignable<DockDrag, LandingGeometry>,
  // The whole of the model's options, not only its geometry: `createLandingModel({ ...drag, preview })` is the wiring.
  Assignable<DockDrag, LandingOptions>,
  Assignable<DockDrag["home"], LandingOptions["home"]>,
];

/** Motion to docking: the model's held places, guide refs, releases and frames are what docking reads. */
export type MotionFitsDocking = [
  Assignable<LandingHeld, DockHeld>,
  Assignable<LandingGuideRef, DockGuideRef>,
  Assignable<LandingRelease, Parameters<DockDrag["after"]>[0]>,
  Assignable<LandingFrame, DockGuideFrame>,
];

describe("a drag is what the landing model reads", () => {
  const s = windowState();
  const drag = dockDrag(s, "tools", { previous: solve(s) });

  it("a window's drag feeds the landing model as it is, and its frames and releases go back to it", () => {
    const model = createLandingModel({ ...drag, preview: guided("all") });
    const f = model.update({ x: 1, y: 1 }, 0);
    expect(drag.regions.lanes.length).toBeGreaterThan(0);
    expect(Array.isArray(drag.guides(f))).toBe(true);
    const r = model.release({ x: 1, y: 1 }, 0);
    expect(drag.after(r)).toBeTruthy();
  });

  it("a spot the model holds is one docking lands: the frame's landing is that held place's", () => {
    let held = 0;
    for (const lane of drag.regions.lanes) {
      for (const spot of lane.spots) {
        const along = (spot.along[0] + spot.along[1]) / 2;
        const p = lane.axis === "x" ? { x: along, y: lane.rect.y + lane.rect.height / 2 } : { x: lane.rect.x + lane.rect.width / 2, y: along };
        const model = createLandingModel({ ...drag, preview: guided("all") });
        let frame = model.update(p, 0);
        for (let t = 8; t <= 800; t += 8) frame = model.update(p, t);
        if (frame.held?.kind !== "spot") continue;
        held++;
        expect(frame.landing, spot.id).toEqual(drag.after(frame.held).landing);
        expect(drag.landingOf(frame.held), spot.id).toEqual(frame.landing);
      }
    }
    expect(held).toBeGreaterThan(0);
  });
});
