/** The grab every drop says it holds the item at (`DropResult.grab`). */
import type { Point } from "@n-uf/placement";
import { grabKey, grabOf, readerOf, type DockGrab } from "../grab";
import type { DockLayout, DockState } from "../model";
import { solve } from "../solve";
import { liftIn } from "./filter";
import type { DockDrop, DockDropOptions, DropResult } from "./model";

/**
 * The grab in the form a layout lays the dragged item in (`grabIn`), as the drag's own grab function reads it (`grabOf`
 * over the lift of the window as seen): what `dockDrag(...).after(held).grab` is for the same landing. Made at the first
 * read: a drag that never lands reads no lift.
 */
export function grabReader(state: DockState, dragged: string, options: DockDropOptions): GrabReader {
  const prev = options.previous ? { previous: options.previous } : {};
  const { lift } = liftIn(state, solve(state, prev), dragged, prev);
  return readerOf(lift, grabOf(lift, options.grab, options.onGrabNote), dragged, options);
}

/** The grab in the form a layout lays the item in, from the grab a drop is passed, else the drag's own (`readerOf`). */
export type GrabReader = (layout: DockLayout, grab?: DockGrab) => Point;

/**
 * `drop` with the grab in every result: a result that has one (a float's, a sliding spot's) is given back as it is, any
 * other is given back with `read` of its layout and the grab passed to `after`, once per result and grab. Each drop is
 * wrapped once, where it is made: by the generation for the targets, by `lanes()` for the spots of its own.
 */
export function withGrab(drop: DockDrop, read: GrabReader): DockDrop {
  const made = new WeakMap<DropResult, Map<string, DropResult>>();
  const out: DockDrop = {
    ...drop,
    after: (point, grab) => {
      const r = drop.after(point, grab);
      if (r.grab) return r;
      let byGrab = made.get(r);
      if (!byGrab) made.set(r, (byGrab = new Map<string, DropResult>()));
      const key = JSON.stringify(grabKey(grab));
      let g = byGrab.get(key);
      if (!g) byGrab.set(key, (g = { ...r, grab: read(r.layout, grab) }));
      return g;
    },
  };
  return out;
}
