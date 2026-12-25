/**
 * `targets(state, dragged, { previous, endReach, floatSize })`: every drop target for one dragged item, in the shape
 * `@n-uf/motion/drag` takes (`id`, `priority`, `hit`, `slot?`, `free?`). Each target's `after(point, grab)` is the state
 * a release there commits and its layout, `solve(after.state, { previous })`: the host draws every item from that layout
 * during the preview (C22), so the preview is the result by construction.
 *
 * One model makes every docked target and refusal: **edge → zones → slots → tiles**, then one ordered
 * filter.
 *
 * - **Edges.** Every edge, empty or occupied, and two virtual edges per side: the column lines and the rail.
 * - **Zones.** Each edge's start, center and end zones have an extent along it. Where items keep their length and the
 *   zones only align them (bars, compact rails, side toolbar bars) the extents are the edge's thirds; where items fill
 *   the edge (panel columns) a zone's extent is the span the solver gives it: a plain column is one zone, a tray column
 *   its panels' span and its tray's (`EDGE_KINDS`, the only data keyed on the kind of edge). The outer extents reach
 *   `endReach` past the edge's ends.
 * - **The seen geometry.** Every tile is laid in one layout: the committed one, the item in place, as the user sees it
 *   (lines, zone extents, ownership, bands). A place counts in the state with the item lifted (a gap's `at`, a column's
 *   or rail's `ring`); its `after` is the solved drop. An edge the lift deletes offers nothing: the item's own column
 *   collapses into home. A zone where items keep their length reaches over the cards seen in it.
 * - **Slots.** A zone's insertion lines (`gap:<edge>:<zone>:<at>`; on an edge with no members at all a zone has one,
 *   `strip:<edge>:<zone>`). The item's own place is an interval, its own rect along the edge (its » entry in the menu):
 *   home. The home slot's line lies at both ends of it, so the gaps right beside it are home's (the same move).
 * - **Tiles.** A zone's extent split halfway between its slots' lines (lines that lie past the extent are spread into
 *   it); the own interval keeps exactly its length. Panel bodies don't split the tiling: clipping takes them out, and a
 *   slot whose tile is all body has no room. Across: the edge's thickness (the larger of seen and after the drop), an
 *   empty edge's strip depth (`DockEdge.strip`, default 24, inward), a compact rail's `RAIL_REACH` further inward.
 * - **Filter**, in order: (i) the edge and zone take the kind (`accepts`, `zoneAccepts`), and an empty side column opens
 *   only through its start zone; (ii) the drop fits (C29: no » entry, no new overflow or `too-wide`, every fixed item
 *   keeps its form, place and least length, a title bar's title its natural width with the toolbar in its first form;
 *   the slot covers no chrome or reserved rect). A slot (i) or (ii) removes is a refusal over its own tile, with that
 *   reason (`refusals()`). (iii) Space ownership and clipping (`EDGE_KINDS`): owned > virtual > overreach. A zone's
 *   room loses its reserved rects and what edges ranked before it own (in `solve`'s laying order); a zone with no room,
 *   or a slot with none in reach, isn't offered. Each tile's owned part is cut clear of the tiles before it, of what
 *   outranks its edge, of its panel bodies, of every fixed item that doesn't grow and of the chrome; clipping changes a
 *   slot's shape, never who owns it, so every piece left is the slot's (`hits`, `hit` the largest); then the virtual
 *   edges take what no edge owns; then each overreach takes what is left and joins its owned part where it meets it
 *   whole. Refused places own nothing: they take what the surviving tiles and the other edges' seen rects leave. A
 *   stretch is owned by what the user sees there; if the owner has no slot there, it refuses. Slots that are the same
 *   move are one (home's, where one of them is home). (iv) `blocked` rects are `none:<i>`.
 *
 * Ids: `gap:<edge>:<zone>:<at>` (priority 2), `strip:<edge>:<zone>` (2), `column:<side>:<ring>` (2), `rail:<side>:<ring>`
 * (1), `none:<i>` (1), `float:<id>` (3, free). A slot that would put the item back where it is keeps its id with place
 * `home` (no slot, nothing committed); `home:<id>` (1) is emitted too, over the same tile (its own rect when no slot is
 * its home), for hosts that read it. A floating item has no home: a move inside its own rect is a float move.
 *
 * - `column:<side>:<ring>`: a new column on each column line of a side whose `state.columns[side]` takes the kind
 *   (outside the outermost open column, between two, inside the innermost; on a side with none, at the content's
 *   edge), up to `COLUMN_REACH` px each way (two lines nearer than that meet halfway), only where the new column shows
 *   open (elsewhere refused).
 * - `rail:<side>:<ring>`: docking folded into a side's rail (its rail and its template take the kind), before each
 *   folded column's segments and after the last, or, with no rail shown, the outer `RAIL_EDGE` px from the side's
 *   outer edge (the window's, an inset's strip included; flush after the side's outside bars), landing where the rail
 *   lands (`DockLayout.railPlaces`). A tile of a column folded into the rail, held, also has that column's gaps (`gap:`),
 *   to move among its own tiles (over its column's own run of tiles only), and its rail stops are home's, with the rest
 *   of the rail. The outermost column line's zone
 *   starts where it ends. For a kind with a rail
 *   drop policy (`DockState.railDrop`), the side's rail is a drop strip instead, spring-loaded, owning its rect
 *   (`./rail-strip`); on a side with no declared rail, its rail is its outermost column that takes the kind,
 *   drawn as a rail once the item docks in it folded.
 * - `float:<id>`: when `floatKinds` lists the kind, the whole plane: the landing is the float with the pointer holding
 *   it at `grab` (default its middle), in the stage and clear of the docked items, the bars and the chrome while the
 *   pointer is still on it there; where no clear place keeps it under the pointer, it lies at the hand over what it
 *   covers, marked `stays` (kept inside the stage only, on every later solve). Its orient:
 *   `options.floatOrient`, else its float's, else the item's (`floatOrientOf`). Its size: `options.floatSize`, else its
 *   float's size where it lands in the orient that float is in, else `floatSizeOf` for the orient it lands in.
 *
 * `stops(state, id)` orders the places (no home, no none) for "Move to ›" and the arrow keys: every place the item lands,
 * whether or not the pointer reaches it (the pointer takes the nearest landing, so a place may have no hit of its own).
 *
 * A dropped item counts as just used (`markUsed`). An unknown or closed item has no targets; a fixed item has none either,
 * but on an edge that `moves: "side"` (an anchor): `side:<other side>` (2), over the place its edge takes there
 * (`setSide`), and `home:<id>` over its own rect (`./anchor`).
 *
 * The phases live beside this file: `kinds` (`EDGE_KINDS`), `model` (the shapes), `filter` (the drag's context and
 * filter ii), `edges`, `lines` and `rail-stops` (generation), `ownership`, `tile-edge`, `landings` and `clip` (filter iii
 * and clipping), `emit` (the tiles as targets and refusals), `float` (the float target), `generate` (one generation, all
 * of it) and `stops` (their order for menus and keys).
 */
import type { Rect, Target } from "@n-uf/placement";
import type { DockState } from "../model";
import { generate } from "./generate";
import type { ColumnLine, DockDrop, DockDropOptions, DockRefusal, TileRange } from "./model";

export { landedLayout, reservedRect, solveLanded, zoneExtents } from "./edges";
export { liftIn, soundness } from "./filter";
export { withGrab } from "./given-grab";
export { opensEmpty } from "./kinds";
export type { ColumnLine, DropResult, DropPlace, DockRefusal, DockDrop, DockDropOptions } from "./model";
export { stops } from "./stops";
export { vanishedSideBarLine } from "./lines";

export function targets(state: DockState, dragged: string, options: DockDropOptions = {}): DockDrop[] {
  return generate(state, dragged, options).targets;
}

/** What one generation gives `lanes()` (internal to the package): the targets and refusals, and the line each new column's or side bar's target lies on. */
export function targetsAndRefusals(state: DockState, dragged: string, options: DockDropOptions = {}): { targets: DockDrop[]; refusals: DockRefusal[]; places: DockDrop[]; lines: ReadonlyMap<string, ColumnLine> } {
  const g = generate(state, dragged, options);
  return { targets: g.targets, refusals: g.refusals, places: g.places ?? [], lines: g.lines ?? new Map() };
}

/**
 * `refusals(state, dragged, options?)`: the places a drop of `dragged` is refused, so a host can say so at the pointer
 * ("Can't go here"; the place itself is never drawn) instead of showing a slot elsewhere: each slot the filter removed, over its own tile,
 * `not-accepted` where the edge or zone doesn't take the kind, `no-room` where the drop wouldn't fit along the edge, `too-thick` where no form of the item fits across it (the bar is thinner than every form but the » menu's). An edge that takes
 * the kind in no zone is one refusal over its drawn rect (fixed items included) less what targets own; every refusal
 * lies in the stage, a zone's inside its edge's ends. A release over a refusal commits nothing: the item goes home.
 */
export function refusals(state: DockState, dragged: string, options: DockDropOptions = {}): DockRefusal[] {
  return generate(state, dragged, options).refusals;
}

/**
 * A refusal in the pick's shape: `refuse: true`, which ranks it at `REFUSAL_RANK` (after every target of priority 1 and
 * 2, so a target wins wherever the two meet or overlap, before the float). Its `priority` is 2 for a pick rule that
 * doesn't know refusals.
 */
export interface DockRefusalTarget extends Target {
  readonly refuse: true;
  readonly refusal: DockRefusal;
}

/**
 * `refusalTargets(refusals)`: each refusal as a target for `@n-uf/motion/drag`'s drag intent (`refuse: true`, its
 * pieces as `hits`). Pass them with the targets: the intent never holds or shows one, a release over one lands nowhere,
 * and the frame's `refused` says which the pointer is over (`refused.refusal` is the `DockRefusal`).
 */
export function refusalTargets(list: readonly DockRefusal[]): DockRefusalTarget[] {
  return list.map((r) => ({ id: r.id, priority: 2, hit: r.hit, ...(r.hits ? { hits: r.hits } : {}), ...(r.bounds ? { bounds: r.bounds } : {}), refuse: true, refusal: r }));
}

/**
 * `targetZones(state, dragged, options?)`: each docked target's zone by id, the space it may grow to its minimum hit in
 * (its tiles with its edge tiled on its own). For the property check.
 */
export function targetZones(state: DockState, dragged: string, options: DockDropOptions = {}): ReadonlyMap<string, readonly Rect[]> {
  return generate(state, dragged, options).zones ?? new Map();
}

/**
 * `columnLinesOf(state, dragged, options?)`: the line each new column's and each new side bar's target lies on, by the
 * target's id. For the property checks.
 */
export function columnLinesOf(state: DockState, dragged: string, options: DockDropOptions = {}): ReadonlyMap<string, ColumnLine> {
  return generate(state, dragged, options).lines ?? new Map();
}

/**
 * `lostSlots(state, dragged, options?)`: the ids of slots the filter kept, with room in their zone, that end with no hit.
 * Expected on a bar or a toolbar rail: a gap whose landing is never the nearest to any pointer has no hit, and stays a
 * place and a stop (`stops`). Elsewhere none: the property check holds it at zero.
 */
export function lostSlots(state: DockState, dragged: string, options: DockDropOptions = {}): string[] {
  return generate(state, dragged, options).lost;
}

/**
 * `tileSlides(state, dragged, options?)`: the sliding ranges the tiles cut places over free room from, per edge and
 * neighbors (`slideRange`, the one `lanes()` slides its spots over). For the property check.
 */
export function tileSlides(state: DockState, dragged: string, options: DockDropOptions = {}): readonly (TileRange & { readonly edge: string })[] {
  return generate(state, dragged, options).slides ?? [];
}
