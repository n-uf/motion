/**
 * The windows the property "A new column's lane is hit on its line" reads: the one-layout sweep's windows
 * (`./one-layout-windows`, the just-declared ones included) and the two host scenes (values A / B,
 * `./gives-way-last-scenes`) at 700 to 1100 px in 10 px steps, with and without Findings declared to give way last, each
 * panel held, with the layout as solved as `previous`.
 */
import { solve } from "../src";
import { PANELS, SCENES, sceneAt } from "./gives-way-last-scenes";
import { sweepWindows, type SweepWindow } from "./one-layout-windows";

/** A window of the property: a sweep window, and which group it is counted in. */
export interface HitWindow extends SweepWindow {
  readonly group: "sweep" | "scene";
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

/** Every window: the sweep's, then the scenes'. */
export function hitWindows(): HitWindow[] {
  return [...sweepWindows().map((w): HitWindow => ({ ...w, group: "sweep" })), ...sceneWindows()];
}
