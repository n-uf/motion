/**
 * Lanes: the geometry of a docking drag for a landing model (`@n-uf/motion/drag`'s `createLandingModel`).
 *
 * A lane is one edge that takes the held item (a bar, a rail, a column) or a virtual one (a new column's line, a
 * declared rail). Its spots are the places a drop there lands, in order along it: before, between and after its items,
 * and, on a bar or a toolbar rail, one sliding spot per free stretch between items, which lands exactly where the hand
 * holds it (`DockSpot.slide`; `stretchPositions: "free"`, the default); with `stretchPositions: "pitched"`, spots at a
 * fixed pitch over those stretches instead (`SPOT_PITCH`), so a toolbar lands close to the hand. Each spot keys where its drop draws the other items (a change between two spots
 * with the same key moves only the held item), and each lane carries its place guides' marks in the layout as drawn.
 * Each spot has a stretch of the lane that picks it. In a panel column, between two spots that share a neighbor (the
 * item `Y` in `X|Y` and `Y|Z`), the boundary is that item's middle as drawn (with a spot held, in that spot's own layout:
 * `dockDrag`'s `spotsOf`, so a column takes a panel by halves of what is seen). On a bar or a toolbar rail, and between any two
 * other spots, it is halfway across the gap between their landings, each in its own layout, so the pointer is at the
 * landing it picks and a toolbar moved along an occupied lane stays at the hand. On a bar or a toolbar rail, two landings
 * that overlap (spots a pitch apart, the pointer inside both) are cut where the item is held (`options.grab`, read in each
 * landing's own form): halfway between the points the pointer would hold in each, so a pointer back at its press point picks the item's own place
 * however far from its middle it was pressed; landings apart are cut halfway across their gap whatever the grab. Cuts are
 * kept inside the lane and in order. The spots come from the same generation and filter as `targets()`, so a spot's
 * landing is exactly what its drop commits. Spot ids are keyed by the lane, zone and neighboring items, so they survive
 * the window resizing and most items opening or moving; virtual lanes are keyed by the column they lie beside, not
 * their ring. Remembered per state and options. The one layout of each held place of the drag (a held frame and its commit)
 * is `dockDrag`'s (../drag), built on these.
 *
 * `base` holds the raw spots, `build` makes them, `lane` cuts a lane's stretches by the aim order, `zones` says where it
 * is hit, `stretches`, `sliding` and `side-bars` make the spots over free room, `marks` and `settle` the place guides,
 * and `drawn` lays both over a held place's layout.
 */
import { grabKey } from "../grab";
import type { DockLayout, DockState } from "../model";
import type { DockDrop } from "../targets";
import type { Base } from "./base";
import { build } from "./build";
import type { DockLaneOptions, DockRegions } from "./types";

export { SPOT_PITCH } from "../aim";
export { marksIn, spotsIn, type LaneMarks } from "./drawn";
export { HATCH_END } from "./marks";
export { HATCH_EDGE, marksLess } from "./settle";
export type { DockLane, DockLaneOptions, DockMark, DockRegions, DockSpot, EmptyLanes, LaneRefusal, LaneSlide } from "./types";
export { drawnIn } from "./zones";

const memo = new WeakMap<DockState, Map<string, Base>>();
const previousIds = new WeakMap<DockLayout, number>();
let nextPrevious = 1;
/** The options as a key: by value, `previous` by identity, a grab function by identity (`grabKey`); `onGrabNote` not at all. */
function keyOf(dragged: string, o: DockLaneOptions): string {
  const { previous, grab, ...rest } = o;
  let p = 0;
  if (previous) {
    if (!previousIds.has(previous)) previousIds.set(previous, nextPrevious++);
    p = previousIds.get(previous)!;
  }
  return `${dragged}\u0000${p}\u0000${JSON.stringify(rest)}\u0000${JSON.stringify(grabKey(grab))}`;
}

/**
 * The lanes and regions of a drag of `dragged`: every lane that takes it with its spots and stretches, the refused
 * places outside lanes, the content and what blocks it, the stage, the float region, the item's size and the float
 * target, each lane's marks as seen (at rest, the held item drawn nowhere). Remembered per state and options (`previous`
 * by identity). A held frame's lanes are `dockDrag(...).after(held)`'s (../drag).
 */
export function lanes(state: DockState, dragged: string, options: DockLaneOptions = {}): DockRegions {
  const base = baseOf(state, dragged, options);
  return { ...base.regions, lanes: base.lanes };
}

/** The drag's base, remembered per state and options (`previous` by identity). Internal to the package. */
export function baseOf(state: DockState, dragged: string, options: DockLaneOptions = {}): Base {
  const key = keyOf(dragged, options);
  let perState = memo.get(state);
  if (!perState) memo.set(state, (perState = new Map<string, Base>()));
  let base = perState.get(key);
  if (!base) perState.set(key, (base = build(state, dragged, options)));
  return base;
}

/** The raw spot `id` of the drag (internal): its lane, its target, and the layout its drop draws at rest. */
export function rawSpot(base: Base, id: string): { readonly lane: string; readonly target: DockDrop; readonly layout: DockLayout; readonly home?: true; readonly slide?: boolean } | null {
  for (const [lane, list] of base.raws) {
    const r = list.find((x) => x.id === id);
    if (r) return { lane, target: r.target, layout: r.layout, ...(r.home ? { home: true as const } : {}), ...(r.slide ? { slide: true } : {}) };
  }
  return null;
}
