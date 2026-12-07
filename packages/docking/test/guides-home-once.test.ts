/**
 * The property "Under All, home is one place, drawn once": with `placeGuides: "all"`, the guides a frame draws are the
 * frame's places, one guide each, and home is one of them, drawn exactly once while the pointer does not hold it. The
 * lines either side of the held panel's own slot are no places and are drawn on neither side of the pointer.
 *
 * Over the host-shaped windows (a column of two panels or a lone panel in a column, each held, flush and inset, with and
 * without a rail strip, at 1000 to 1400 px) and the document windows (`../src/testing/windows`, the same panels in
 * other columns), with the pointer swept over the whole stage (over each lane, over the next column, over the other
 * side and over open space), in Outline (its guides are cut in the window at rest: `room: false`) and with the room
 * the model opens (`room` as the frame has it):
 *
 * 1. **Places only.** Every guide a frame draws stands for a place of the drag's lanes (a spot, or the emptied column's
 *    one place): no line beside the held panel's own slot, no mark of another place.
 * 2. **One each.** No place has two guides (the pieces of one cut guide, `~c` and `~l` ids, are one guide).
 * 3. **Home once.** Home's guide (its emptied column's box where the lift emptied the column, else the held panel's own
 *    slot) is drawn exactly once in every frame whose pointer does not hold home, on either side of the held panel.
 */
import { describe, expect, it } from "vitest";
import { dockDrag, solve, type DockDrag, type DockDragOptions, type DockState } from "../src";
import { WINDOW_A, WINDOW_B, winState } from "../src/testing/windows";
import { FLUSH, INSET, kitState } from "./kit-window";
import { modelOver } from "./landing-model";
import { hostWindows } from "./new-column-hit-windows";

interface Win {
  readonly name: string;
  readonly state: DockState;
  readonly dragged: string;
  readonly options: DockDragOptions;
}

/** The host-shaped windows, a lone panel in a column too, and the document windows with the same drags. */
export function windows(): Win[] {
  const out: Win[] = hostWindows().map((w) => ({ name: w.name, state: w.state, dragged: w.dragged, options: w.options }));
  for (const [shape, k] of [
    ["flush", FLUSH],
    ["inset", INSET],
  ] as const)
    for (const W of [1000, 1200, 1400])
      for (const left of [[["pages"], ["notes"]], [["notes"], ["pages"]], [["pages", "notes"], ["findings"]], [["findings"]]])
        for (const right of [[["findings"]], [["notes"], ["findings"]], []]) {
          const ids = [...left.flat(), ...right.flat()];
          if (new Set(ids).size !== ids.length) continue;
          const state = kitState(k, { W, H: 800, left, right });
          for (const p of ids) out.push({ name: `${shape} ${W} ${JSON.stringify(left)}|${JSON.stringify(right)}, ${p}`, state, dragged: p, options: {} });
        }
  for (const [shape, spec] of [
    ["A", WINDOW_A],
    ["B", WINDOW_B],
  ] as const)
    for (const width of [900, 1120, 1440])
      for (const columns of [
        { left: [["pages", "annotations"]], right: [["findings"]] },
        { left: [["pages"], ["annotations"]], right: [["findings"]] },
        { left: [["annotations"], ["pages"]], right: [["findings"]] },
        { left: [["annotations", "findings"], ["pages"]], right: [] },
        { left: [["pages"]], right: [["annotations"], ["findings"]] },
      ])
        for (const p of ["pages", "annotations", "findings"]) {
          const state = winState(spec, { width, columns });
          if (state.items[p]) out.push({ name: `window ${shape} ${width} ${JSON.stringify(columns.left)}|${JSON.stringify(columns.right)}, ${p}`, state, dragged: p, options: {} });
        }
  return out;
}

/** The place a guide mark stands for: its lane and what its id says after the lane's and the mark's kind (a cut piece is its guide's). */
const markPlace = (id: string, lane: string): string => {
  const base = id.replace(/~(c|l)\d*$/, "");
  const rest = base.slice(lane.length + 1).replace(/^(line|box|hatch)\//, "");
  return `${lane} ${rest}`;
};
/** The place a spot is: the same key as its guide's. */
const spotPlace = (spot: string, lane: string): string => {
  if (spot === `${lane}/start`) return `${lane} ^|$`;
  const edge = spot.slice(lane.length + 1).replace(/^(start|end)\//, "");
  return `${lane} ${spot.startsWith(`${lane}/start/`) || spot.startsWith(`${lane}/end/`) ? edge : spot}`;
};

interface Stats {
  windows: number;
  frames: number;
  homeFrames: number;
  guides: number;
}
function sweep(w: Win, room: "model" | "rest", stats: Stats, fail: (why: string) => void): void {
  const drag: DockDrag = dockDrag(w.state, w.dragged, { ...w.options, previous: solve(w.state) });
  const home = drag.home;
  const places = new Set(drag.regions.lanes.flatMap((l) => l.spots.map((s) => spotPlace(s.id, l.id))));
  const homePlace = home ? spotPlace(home.spot, home.lane) : null;
  const m = modelOver(drag, { preview: { mode: "outline", placeGuides: "all" } });
  const { width, height } = w.state.stage;
  let t = 1000;
  for (let x = 6; x < width; x += 14)
    for (const y of [height * 0.07, height * 0.4, height * 0.75]) {
      const f = m.update({ x, y }, (t += 40));
      const gs = room === "rest" ? drag.guides({ held: f.held, room: false, guides: f.named }) : f.guides;
      stats.frames++;
      stats.guides += gs.length;
      const seen = new Map<string, Set<string>>();
      for (const g of gs) {
        const place = markPlace(g.id, g.lane);
        if (!places.has(place)) fail(`${w.name} ${room} (${x},${y}): ${g.id} is no place of the drag`);
        if (!seen.has(place)) seen.set(place, new Set());
        seen.get(place)!.add(g.id.replace(/~(c|l)\d*$/, ""));
      }
      for (const [place, ids] of seen) if (ids.size > 1) fail(`${w.name} ${room} (${x},${y}): ${place} is drawn as ${[...ids].join(" and ")}`);
      const holdsHome = !!home && !!f.held && f.held.kind === "spot" && f.held.spot === home.spot && room === "model" && f.room;
      if (homePlace && !holdsHome) {
        stats.homeFrames++;
        if (!seen.has(homePlace)) fail(`${w.name} ${room} (${x},${y}) held ${JSON.stringify(f.held?.kind)}: home (${homePlace}) is not drawn`);
      }
    }
}

describe("Under All, home is one place, drawn once", () => {
  const wins = windows();
  for (const room of ["rest", "model"] as const)
    it(`places only, one each, home once: ${room === "rest" ? "Outline (the window at rest)" : "the frame's own room"}`, () => {
      const stats: Stats = { windows: 0, frames: 0, homeFrames: 0, guides: 0 };
      const failures: string[] = [];
      for (const w of wins) {
        stats.windows++;
        sweep(w, room, stats, (why) => failures.push(why));
      }
      expect(failures.slice(0, 12)).toEqual([]);
      expect(stats.windows).toBeGreaterThan(100);
      expect(stats.frames).toBeGreaterThan(20000);
      expect(stats.homeFrames).toBeGreaterThan(15000);
    });
});
