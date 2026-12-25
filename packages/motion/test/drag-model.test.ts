/**
 * `DragModel`: both drag models fit the one shape, with nothing cast, so a host's drag loop can take either. And the
 * names a release adds beside the root's: `shapeEquals` in `./values`, the fake clock in `./testing`.
 */
import { describe, expect, expectTypeOf, it } from "vitest";
import * as clock from "../src/clock";
import {
  createDragIntent,
  createLandingModel,
  type DragFrame,
  type DragIntent,
  type DragKeys,
  type DragModel,
  type DragTarget,
  type LandingFrame,
  type LandingModel,
  type LandingRelease,
} from "../src/drag";
import type { Point } from "../src/shapes";
import * as shapes from "../src/shapes";
import * as testing from "../src/testing";
import * as values from "../src/values";

/** A host's loop over any model: the pointer's samples a frame apart, then the release at the last one. */
function drive<F, R, A extends readonly unknown[]>(model: DragModel<F, R, A>, points: readonly Point[], ...args: A): { readonly frames: readonly F[]; readonly release: R } {
  const frames = points.map((p, k) => model.update(p, k * 16, ...args));
  return { frames, release: model.release(points.at(-1)!, (points.length - 1) * 16, ...args) };
}

const rest = (p: Point, n: number): Point[] => Array.from({ length: n }, () => p);
const slot: DragTarget = { id: "slot", priority: 1, hit: { x: 0, y: 0, width: 200, height: 100 } };
const intent = (): DragIntent<DragTarget> => createDragIntent({ home: { x: 400, y: 400, width: 50, height: 50 } });
const landing = (): LandingModel => {
  const box = { x: 0, y: 0, width: 800, height: 600 };
  const lane = { id: "bar", rect: { x: 0, y: 0, width: 800, height: 40 }, axis: "x" as const, refused: [], spots: [{ id: "only", along: [0, 800] as const, landing: { x: 0, y: 0, width: 80, height: 40 } }] };
  return createLandingModel({ regions: { lanes: [lane], refused: [], content: box, blocked: [], stage: box }, landingOf: (held) => ({ x: held.point.x, y: held.point.y, width: 80, height: 40 }) });
};

describe("DragModel", () => {
  it("the drag intent and the landing model fit it by type", () => {
    expectTypeOf<DragIntent<DragTarget>>().toExtend<DragModel<DragFrame<DragTarget>, DragTarget | null, [targets: readonly DragTarget[], keys?: DragKeys]>>();
    expectTypeOf<LandingModel>().toExtend<DragModel<LandingFrame, LandingRelease, [keys?: DragKeys]>>();
    // With no arguments named, the point and the time are all a model takes: the landing model's keys are optional, an
    // intent can't do without its targets.
    expectTypeOf<LandingModel>().toExtend<DragModel<LandingFrame, LandingRelease>>();
    expectTypeOf<DragIntent<DragTarget>>().not.toExtend<DragModel<DragFrame<DragTarget>, DragTarget | null>>();
  });

  it("one loop drives either, and a release lands what the last frame says", () => {
    const at = { x: 100, y: 20 };
    const byIntent = drive(intent(), rest(at, 20), [slot]);
    expect(byIntent.frames.at(-1)?.shown?.id, "the intent's target shows").toBe("slot");
    expect(byIntent.release, "the intent's release").toBe(byIntent.frames.at(-1)?.landing);
    const byLanding = drive(landing(), [{ x: 100, y: 300 }, ...rest(at, 20)]);
    expect(byLanding.frames.at(-1)?.lane, "the landing model's lane").toBe("bar");
    expect(byLanding.release, "the landing model's release").toMatchObject({ kind: "spot", lane: "bar", spot: "only", point: at });
  });

  it("hide(time) lets go of what either holds", () => {
    const i = intent();
    drive(i, rest({ x: 100, y: 20 }, 20), [slot]);
    const l = landing();
    drive(l, [{ x: 100, y: 300 }, ...rest({ x: 100, y: 20 }, 20)]);
    const hide = (model: Pick<DragModel<unknown, unknown>, "hide">): void => model.hide(400);
    hide(i);
    hide(l);
    expect(i.state.shown, "the intent shows nothing").toBeNull();
    expect(l.update({ x: 100, y: 20 }, 416).lane, "the landing model starts outside its lanes").toBeNull();
  });
});

describe("names beside the root's", () => {
  it("shapeEquals is in ./values, the fake clock in ./testing, each the same function", async () => {
    // (The root's own are deprecated, and still there in this release.)
    const root: Record<string, unknown> = await import("../index");
    expect(values.shapeEquals).toBe(shapes.shapeEquals);
    expect(root.shapeEquals).toBe(values.shapeEquals);
    expect(testing.createFakeClock).toBe(clock.createFakeClock);
    expect(root.createFakeClock).toBe(testing.createFakeClock);
    expectTypeOf<testing.FakeClock>().toEqualTypeOf<clock.FakeClock>();
    expectTypeOf<testing.FakeClockOptions>().toEqualTypeOf<clock.FakeClockOptions>();
  });
});
