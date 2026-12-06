/**
 * The windows the property "A new column's lane is hit on its line" reads: the one-layout sweep's windows
 * (`./one-layout-windows`, the just-declared ones included) and the two host scenes (values A / B,
 * `./gives-way-last-scenes`) at 700 to 1100 px in 10 px steps, with and without Findings declared to give way last, each
 * panel held, with the layout as solved as `previous`; and the host-shaped windows (`hostWindows`).
 */
import { solve, type DockState } from "../src";
import { PANELS, SCENES, sceneAt } from "./gives-way-last-scenes";
import { FLUSH, INSET, kitState } from "./kit-window";
import { sweepWindows, type SweepWindow } from "./one-layout-windows";

/** A window of the property: a sweep window, and which group it is counted in. */
export interface HitWindow extends SweepWindow {
  readonly group: "sweep" | "scene" | "host";
}

/** The host scenes' windows, 492 of them. */
export function sceneWindows(): HitWindow[] {
  const out: HitWindow[] = [];
  const options = { endReach: 24, emptyLanes: "real" } as const;
  for (const scene of SCENES)
    for (let width = 700; width <= 1100; width += 10)
      for (const declared of [false, true]) {
        const state = sceneAt(scene, width, declared ? { declare: ["findings"] } : {});
        const previous = solve(state);
        for (const p of PANELS) out.push({ group: "scene", name: `scene ${scene} at ${width}${declared ? ", Findings declared" : ""}, ${p}`, state, dragged: p, options, previous });
      }
  return out;
}

/**
 * The windows shaped like real hosts: a column of two panels on the left, one of them held (the other column holds one
 * panel), flush and inset, with and without a rail drop strip, at 1000 to 1400 px. Here a new-column line's zone is
 * shorter than the column it lies in (the strip, or the held panel's own place, takes the rest), so a column's lane is
 * hit in more than one rect. 24 of them.
 */
export function hostWindows(): HitWindow[] {
  const out: HitWindow[] = [];
  for (const [shape, k] of [
    ["flush", FLUSH],
    ["inset", INSET],
  ] as const)
    for (const strip of [false, true])
      for (const W of [1000, 1200, 1400]) {
        const state: DockState = { ...kitState(k, { W, H: 800 }), ...(strip ? { railDrop: { panel: { railStripWidth: 32 } } } : {}) };
        const previous = solve(state);
        for (const p of ["pages", "notes"]) out.push({ group: "host", name: `${shape} host at ${W}${strip ? ", rail strip" : ""}, ${p}`, state, dragged: p, options: {}, previous });
      }
  return out;
}

/** Every window: the sweep's, the scenes', then the host-shaped ones. */
export function hitWindows(): HitWindow[] {
  return [...sweepWindows().map((w): HitWindow => ({ ...w, group: "sweep" })), ...sceneWindows(), ...hostWindows()];
}
