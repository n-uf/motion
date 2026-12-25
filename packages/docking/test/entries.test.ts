/**
 * The package's entries: `@n-uf/docking/drag` and `@n-uf/docking/storage` hold what a drag reads and what keeps a state across
 * reloads. The root gives every one of their names too, the same thing, until it drops them. (That the built package and
 * both export maps have the entries: scripts/check-dist.mjs. The types: `pnpm typecheck`.)
 */
import { describe, expect, it } from "vitest";
import * as drag from "@n-uf/docking/drag";
import * as storage from "@n-uf/docking/storage";
import * as root from "../src";

/** Compiles only when the two types are one. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const TYPES: readonly true[] = [
  true satisfies Same<drag.DockDrag, root.DockDrag>,
  true satisfies Same<drag.DockLaneOptions, root.DockLaneOptions>,
  true satisfies Same<drag.ColumnSide, root.ColumnSide>,
  true satisfies Same<drag.DockGrab, root.DockGrab>,
  true satisfies Same<storage.DockStateRead, root.DockStateRead>,
  true satisfies Same<storage.StoredDockState, root.StoredDockState>,
];

describe("the entries", () => {
  it("the root still gives every name of the drag and storage entries, the same thing under it", () => {
    for (const [entry, names] of [
      ["drag", drag],
      ["storage", storage],
    ] as const)
      for (const [name, value] of Object.entries(names)) expect((root as Record<string, unknown>)[name], `${entry}: ${name}`).toBe(value);
  });

  it("drag gives the drag's functions and constants, storage the two that store and read; `ZONES` stays the root's", () => {
    expect(Object.keys(drag).sort()).toEqual(
      ["DEFAULT_HIT_BAND", "DEFAULT_RAIL_MAGNET", "DEFAULT_STRIP", "EDGE_ROOM_HOLD", "HATCH_EDGE", "HATCH_END", "RAIL_STRIP_MIN", "SPOT_PITCH", "dockDrag", "edgeTakes", "heldRect", "lanes", "namesZone", "parseTargetId", "placeTargetId", "refusalTargets", "refusals", "reservedRect", "stops", "targetId", "targets", "virtualEdgeId", "zoneTakes", "zonesTaking"].sort(),
    );
    expect(Object.keys(storage).sort()).toEqual(["readDockState", "storeDockState"]);
    expect(root.ZONES).toEqual(["start", "center", "end"]);
  });
});
