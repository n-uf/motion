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
 * 2. **One each.** No place has two guides (the pieces of one guide are one guide: a cut piece `~c1` / `~l1`, a second box
 *    `~2`, a refused stretch's piece `#1`; a striped end is its box's), and no other place's guide lies on home's rect.
 * 3. **Home once.** Home's guide (its emptied column's box where the lift emptied the column, else the held panel's own
 *    slot) is drawn exactly once in every frame whose pointer does not hold home, on either side of the held panel.
 * 4. **The pointer's place is its landing.** The place the pointer holds (a spot other than home) is drawn as the
 *    landing, so it has no guide, in Outline too, where the window is drawn at rest and the landing lies in another
 *    layout: its guide would be drawn twice, there and as the landing.
 * 5. **Only the pointer's place leaves.** During a drag the guides are the marks less the held place's own: the held
 *    lane's guides are the ones it draws with the held place's rule aside (the lane named by home, whose marks all
 *    stay), less exactly the marks of the place the pointer holds; no other lane loses a place. (Where a lane's one place
 *    is the held one, an empty bar's free stretch, it draws no guide: `guides-empty-bar.test.ts`.)
 *
 * The toolbar windows (bars and toolbar rails, from the guide-continuity corpus) run only clauses 2, 4 and 5: a toolbar's
 * spots slide along a free stretch and its home is a stretch, so clauses 1 and 3 are read over panel drags only.
 */
import { describe, expect, it } from "vitest";
import type { Rect } from "@n-uf/placement";
import { dockDrag, solve, type DockDrag, type DockGuideRef, type DockLaneOptions, type DockState } from "../src";
import { WINDOW_A, WINDOW_B, winState } from "../src/testing/windows";
import { FLUSH, INSET, kitState } from "./kit-window";
import { modelOver } from "./landing-model";
import { windows as liftWindows } from "./lift-windows";
import { hostWindows } from "./new-column-hit-windows";

interface Win {
  readonly name: string;
  readonly state: DockState;
  readonly dragged: string;
  readonly options: DockLaneOptions;
  /**
   * A toolbar window (bars and toolbar rails): a toolbar's spots slide along a free stretch and its home is a stretch, so
   * only the clauses that hold of every place read it: one guide each and the pointer's place is its landing.
   */
  readonly toolbars?: true;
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
  // The toolbar windows (bars, toolbar rails, columns) the guide-continuity sweeps lift in: toolbars' places have striped ends.
  for (const w of liftWindows()) out.push({ name: w.name, state: w.state, dragged: w.dragged, options: w.options, toolbars: true });
  // The window a host captured for the defect: 1440 x 900, Pages alone in the outer left column, Annotations beside it, Findings
  // on the right; Pages lifted and glided over Annotations' lower part.
  {
    const state = kitState(INSET, { W: 1440, H: 900, left: [["pages"], ["annotations"]], right: [["findings"]] });
    const { notes, ...items } = state.items;
    out.push({ name: "host capture 1440x900", state: { ...state, items: { ...items, annotations: { ...notes!, id: "annotations" } } }, dragged: "pages", options: {} });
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
const markPlace = (id: string, lane: string): string => `${lane} ${placeName(id, lane)}`;
/**
 * A mark's place name: its id less the lane, the mark's kind and the suffixes of its pieces (a cut piece `~c1`, `~l1`, a
 * second box `~2`, a refused stretch's piece `#1`). A striped end (`hatch`) is its place's box's, so it goes by the
 * place too (`:before` / `:after` name the box's end).
 */
const placeName = (id: string, lane: string): string => {
  const pieces = (s: string): string => s.replace(/(?:~[cl]?\d+|#\d+)+$/, "");
  const rest = id.slice(lane.length + 1);
  const name = pieces(rest.replace(/^(line|box|hatch)\//, ""));
  return rest.startsWith("hatch/") ? pieces(name.replace(/:(before|after)$/, "")) : name;
};
const sameRect = (a: Rect, b: Rect): boolean => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) < 0.5;
/** A guide as one: its id less its pieces' suffixes (a hatch is a cue inside its box, not a guide of its own). */
const guideOf = (id: string): string => id.replace(/(?:~[cl]?\d+|#\d+)+$/, "");
/** The place a spot is: the same key as its guide's. */
const spotPlace = (spot: string, lane: string): string => {
  if (spot === `${lane}/start`) return `${lane} ^|$`;
  const edge = spot.slice(lane.length + 1).replace(/^(start|end)\//, "");
  return `${lane} ${(spot.startsWith(`${lane}/start/`) || spot.startsWith(`${lane}/end/`) ? edge : spot).replace(/@slide$/, "")}`;
};

/** What a sweep found: the counts it covered, and each clause's failures (the first of each is shown). */
interface Result {
  windows: number;
  frames: number;
  homeFrames: number;
  guides: number;
  places: string[];
  one: string[];
  home: string[];
  heldFrames: number;
  held: string[];
  /** Clause 5: frames whose held lane lost a mark by the held place's rule, and its failures. */
  leftFrames: number;
  left: string[];
}

export function sweep(w: Win, room: "model" | "rest", r: Result): void {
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
      const at = `${w.name}, ${room}, (${x},${Math.round(y)})`;
      r.frames++;
      r.guides += gs.length;
      const seen = new Map<string, Set<string>>();
      for (const g of gs) {
        const place = markPlace(g.id, g.lane);
        if (!w.toolbars && !places.has(place)) r.places.push(`${at}: ${g.id} is no place of the drag`);
        if (!seen.has(place)) seen.set(place, new Set());
        if (g.kind !== "hatch") seen.get(place)!.add(guideOf(g.id));
      }
      for (const [place, ids] of seen) if (ids.size > 1) r.one.push(`${at}: ${place} is drawn as ${[...ids].join(" and ")}`);
      // Home's rect is drawn by home's guide alone: no other place's guide lies on it (a second guide under another key).
      if (!w.toolbars && homePlace)
        for (const h of gs.filter((g) => g.kind !== "hatch" && markPlace(g.id, g.lane) === homePlace))
          for (const o of gs) if (o.kind !== "hatch" && markPlace(o.id, o.lane) !== homePlace && sameRect(o.rect, h.rect)) r.one.push(`${at}: ${o.id} is drawn on home's rect (${h.id})`);
      // The pointer's place is its landing: no guide (home is another matter: its guide stays, shown as home).
      if (f.held?.kind === "spot" && !(home && f.held.spot === home.spot)) {
        r.heldFrames++;
        if (seen.has(spotPlace(f.held.spot, f.held.lane))) r.held.push(`${at}: the pointer's place ${f.held.spot} is drawn as a guide too`);
        // Only the pointer's place leaves: the same frame with the held lane named by home (whose marks all stay) is
        // the guides with the held place's rule aside; the held lane's guides are those less exactly its marks.
        if (home) {
          const heldSpot = f.held.spot;
          const lane = f.held.lane;
          const heldPlace = spotPlace(heldSpot, lane);
          const named: DockGuideRef[] = f.named.map((g) => (g.lane === lane && g.held?.kind === "spot" && g.held.spot === heldSpot ? { ...g, held: { kind: "spot", spot: home.spot, point: { x, y } } } : g));
          const aside = drag.guides({ held: f.held, room: room === "rest" ? false : f.room, guides: named });
          const want = aside.filter((g) => g.lane === lane && markPlace(g.id, g.lane) !== heldPlace).map((g) => g.id);
          const got = gs.filter((g) => g.lane === lane).map((g) => g.id);
          if (aside.some((g) => g.lane === lane && markPlace(g.id, g.lane) === heldPlace)) r.leftFrames++;
          if (JSON.stringify(got) !== JSON.stringify(want)) r.left.push(`${at}, held ${heldSpot}: ${lane} draws ${JSON.stringify(got)}, its marks less the held place's are ${JSON.stringify(want)}`);
          const placesOf = (ms: readonly { id: string; lane: string }[]) => new Set(ms.filter((g) => g.lane !== lane).map((g) => markPlace(g.id, g.lane)));
          const others = placesOf(gs);
          for (const p of placesOf(aside)) if (!others.has(p)) r.left.push(`${at}, held ${heldSpot}: another lane's place ${p} is dropped`);
        }
      }
      // (With the room open and the pointer in home, the held panel is drawn over it: nothing is drawn there.)
      const holdsHome = !!home && f.held?.kind === "spot" && f.held.spot === home.spot && room === "model" && f.room;
      if (!w.toolbars && homePlace && !holdsHome) {
        r.homeFrames++;
        if (!seen.has(homePlace)) r.home.push(`${at}, held ${f.held?.kind ?? "nothing"}: home (${homePlace}) is not drawn`);
      }
    }
}

const results = new Map<string, Result>();
export function resultOf(room: "model" | "rest"): Result {
  let r = results.get(room);
  if (!r) {
    r = { windows: 0, frames: 0, homeFrames: 0, guides: 0, places: [], one: [], home: [], heldFrames: 0, held: [], leftFrames: 0, left: [] };
    for (const w of windows()) {
      r.windows++;
      sweep(w, room, r);
    }
    results.set(room, r);
  }
  return r;
}

describe.each([
  ["rest", "Outline (the window at rest)"],
  ["model", "the frame's own room"],
] as const)("Under All, home is one place, drawn once: %s", (room, what) => {
  it(`1. places only (${what})`, () => {
    const r = resultOf(room);
    expect(r.places.slice(0, 8), "places only: a guide is no place of the drag").toEqual([]);
  });
  it(`2. one each (${what})`, () => {
    const r = resultOf(room);
    expect(r.one.slice(0, 8), "one each: a place has two guides").toEqual([]);
  });
  it(`3. home once (${what})`, () => {
    const r = resultOf(room);
    expect(r.home.slice(0, 8), "home once: home's guide is not drawn").toEqual([]);
    // The sweep is not empty: the windows, the frames and the frames that ask for home's guide.
    expect([r.windows > 100, r.frames > 20000, r.homeFrames > 15000, r.guides > 100000]).toEqual([true, true, true, true]);
  });
  it(`4. the pointer's place is its landing (${what})`, () => {
    const r = resultOf(room);
    expect(r.held.slice(0, 8), "pointer's place: it has a guide as well as its landing").toEqual([]);
    expect(r.heldFrames, "pointer's place: frames that hold a place").toBeGreaterThan(1000);
  });
  it(`5. only the pointer's place leaves (${what})`, () => {
    const r = resultOf(room);
    expect(r.left.slice(0, 8), "only the pointer's place leaves: another mark is dropped").toEqual([]);
    if (room === "rest") expect(r.leftFrames, "only the pointer's place leaves: frames where it left").toBeGreaterThan(100);
  });
});
