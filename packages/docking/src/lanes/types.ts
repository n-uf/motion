/** The lanes' public shapes: lanes, their spots and marks, the regions a landing model reads, and the options. */
import type { Axis, Rect, Size } from "@n-uf/placement";
import type { DockGrab } from "../grab";
import type { DockDrop, DockDropOptions, DockRefusal } from "../targets";

/**
 * A sliding spot's range (`DockLaneOptions.stretchPositions: "free"`): where the landing's start may lie along the lane,
 * from flush against the neighbor before the stretch to flush against the one after it, and the starts it snaps to.
 */
export interface LaneSlide {
  readonly from: number;
  readonly to: number;
  /**
   * Its two ends, the item's own place where it lies here, and every other dock that lands inside, in order. Each is a
   * start that commits what lies there (a taken-over dock as it is), so none is dropped for lying near another, except
   * within twice the snap distance of the item's own place, where home wins.
   */
  readonly snaps: readonly number[];
  /** How near a snap point the landing's start snaps to it, px (`DockLaneOptions.snapDistance`). */
  readonly snapDistance: number;
  /**
   * The grain of a start that snaps to nothing, px: a multiple of `step` (whole px, 1) within `[from, to]`. The one rule
   * `target.after`, a landing model's frame and its release all read, so the frame shows what the drop commits:
   * with `c = clamp(raw, from, to)`, the start is the nearest snap point within `snapDistance` of `c`, else
   * `clamp(round(c / step) * step, from, to)`.
   */
  readonly step: number;
}

/** One place a drop in a lane lands. */
export interface DockSpot {
  /**
   * Stable across solves: `<lane>/<zone>/<item before or ^>|<item after or $>`; an empty edge's `<lane>/<zone>`; a
   * pitched spot `…@<pitches from its neighbor>`; a sliding spot `<lane>/<zone>/<before>|<after>@slide`, named by the
   * stretch; a virtual lane's `<lane>/line` or `<lane>/end`.
   */
  readonly id: string;
  /** Its stretch of the lane, along the lane's axis, inside the lane's range. */
  readonly along: readonly [number, number];
  /** Where the item lands (its rect after the drop). */
  readonly landing: Rect;
  /** The drop: its place and `after()` (the layout after it, the room). */
  readonly target: DockDrop;
  /**
   * The item's own place (a release there changes nothing). A spot's `target.place` is the dock at the spot's listed
   * landing (on the item's own sliding spot its own zone, index and `space`); a sliding spot commits through
   * `target.after(point, grab)`, and the landing release's `home` and `at` say where, never the place kind.
   */
  readonly home?: true;
  /** A spot at a pitch over a free stretch (`DockItem.space`). */
  readonly pitched?: true;
  /**
   * A free stretch as one sliding spot (`stretchPositions: "free"`): its drop lands where the pointer holds it, the
   * landing's start at the pointer less the grab along the lane (the grab in the form the item takes in the stretch;
   * where the landing there lies in another form, aimed once more with the grab in that form, never again), clamped to
   * `[from, to]` and snapped within `snapDistance`, and `target.after(point, grab)` commits that (a dock keeping the
   * `space` that puts it there). Its `landing` is the one at
   * the stretch's point nearest the item's own place (that place where it lies here), else at its start.
   */
  readonly slide?: LaneSlide;
  /**
   * Where its drop draws every item other than the held one, as a key: a change between two spots with the same key
   * moves only the held item; between two with different keys it reflows the window.
   */
  readonly others: string;
}

/** A stretch of a lane that takes no drop of the item, at least the item's length (a shorter one joins its spots). */
export interface LaneRefusal {
  readonly along: readonly [number, number];
  readonly reason: DockRefusal["reason"];
}

/**
 * A place guide's mark, in the lane's layout as drawn: a `line` across the lane between two items that touch (no room
 * between them but the edge's own gap; as thick as their gap allows, up to 2 px, so zero where they meet and the host
 * strokes it), a `box` over free room the item lands in, and a `hatch` over the part of a neighbor that gives way.
 * Where the free room is shorter than the item (a lane's end, a gap between items wider than the edge's gap), the spot
 * there is drawn as it lands: a box over the free room and a hatch over the rest of its landing (the edge of the
 * neighbor that will move), the two together the landing; with no free room at a lane's end, the hatch alone. A box
 * over another edge's docked items (an empty side rail over a column's outer strip) is a hatch there too: they move
 * aside when the lane opens. Never a box or a line over an item drawn there, nor anything over the held one; nothing in
 * a refused stretch; no two edge lanes' marks overlap (at a corner a lane not drawn gives way to a drawn one, and
 * between two not drawn the bar owns it; a virtual lane, a new column's line or a declared rail, is drawn over what it
 * would push). Marks lie in one layout: as seen the lifted item is drawn nowhere, so its own place is free room in its
 * lane; in a held place's layout (`after(held)`) every lane's marks lie in that layout, the held item where it draws it.
 */
export interface DockMark {
  /**
   * Stable while the items either side stay: `<lane>/line/<before>|<after>`, `<lane>/box/<before>|<after>` (`#<n>` for a
   * stretch's later pieces; `:before` or `:after` for the room beside the held item), `<lane>/hatch/<before>|<after>`
   * (`~2` for the second side), `^` and `$` at the lane's ends; a virtual lane's `<lane>/box/<spot id>`. Key a drawing by
   * it.
   */
  readonly id: string;
  readonly kind: "line" | "box" | "hatch";
  readonly rect: Rect;
  /**
   * A box's striped end (`hatch`, `HATCH_END`): the neighbor at that end that gives way when the item lands in the room
   * (it moves away, leaves the lane, or steps down to a shorter form). Data for a host and tests; nothing to show.
   */
  readonly givesWay?: string;
}

export interface DockLane {
  /**
   * The edge's id, or a virtual lane's: a new column's line, `column:<side>:<the column it lies outside>`, or
   * `column:<side>:<the innermost column>:inner` for the line inside it, or `column:<side>:$` on a side with no column
   * seen; `rail:<side>`.
   */
  readonly id: string;
  /** Where the lane is drawn: its marks and its `hits` lie inside it. */
  readonly rect: Rect;
  /** Where the lane is hit, over the layout as seen: one or more rects inside `rect` that do not overlap, in no order. */
  readonly hits: readonly Rect[];
  /** The axis its spots run along. */
  readonly axis: Axis;
  readonly spots: readonly DockSpot[];
  readonly refused: readonly LaneRefusal[];
  /**
   * Its place guides' marks as seen: in the window as seen, the held item drawn nowhere (its own place is free room).
   * A held frame's marks, and the guides of a frame, are `dockDrag(...).after(held)` and `guides(frame)`'s (../drag).
   */
  readonly marks: readonly DockMark[];
  /**
   * Its rect is its own: a rail drop strip at the window's side (`DockState.railDrop`), which every other target of the drag
   * gives up. A landing model gives it the pointer inside it over any lane it overlaps (a flush column's edge).
   */
  readonly owns?: true;
}

/** Everything a landing model reads for one drag. */
export interface DockRegions {
  readonly lanes: readonly DockLane[];
  /** Refused places outside every lane ("Can't go here"). */
  readonly refused: readonly Rect[];
  /**
   * Where a float can land (`floatRegion`: the stage less the float insets), as a landing model's `content`: the open
   * space is it less `blocked`. So the gutter between a column and the pages is open (a release there floats), while
   * every drawn edge, docked item, chrome and drawn rail stays out of it.
   */
  readonly content: Rect;
  /** What the open space excludes: drawn edges, docked items, the chrome, a drawn declared rail, `DockState.blocked`. */
  readonly blocked: readonly Rect[];
  readonly stage: Rect;
  /** Where a float of the item may lie: the stage less the inset at its left and right (`heldRect`'s region). */
  readonly floatRegion: Rect;
  /** The held item's size as it is now. */
  readonly item: Size;
  /** The float target (its `after(point, grab)` is the float landing), or null where the item doesn't float. */
  readonly float: DockDrop | null;
  /** The drag's refusals, from the same generation as the spots (what `refusals()` gives), for a host that shows them. */
  readonly refusals: readonly DockRefusal[];
}

export interface DockLaneOptions extends DockDropOptions {
  /**
   * The pitch of a bar's free-stretch spots, px (default `SPOT_PITCH`). 0 or less turns pitched spots off. Under `"free"` it only sets the sampling step that checks a
   * stretch's range (every `pitch` px; `SPOT_PITCH` when 0 or less), never a spot of its own.
   */
  readonly pitch?: number;
  /**
   * How a free stretch on a bar or a toolbar rail offers its range of landings, from flush against the neighbor before
   * it to flush against the one after it: `"free"` (the default), one sliding spot (`DockSpot.slide`) that lands where
   * the pointer holds the item, snapped to its ends and the item's own place within `snapDistance`; `"pitched"`, a
   * spot every `pitch` px, its ends included. Either way a step comes only where the order changes (passing a
   * neighbor), cut as between any two spots.
   */
  readonly stretchPositions?: "free" | "pitched";
  /** Under `"free"`, how near a snap point a landing snaps to it, px (default 8). */
  readonly snapDistance?: number;
  /**
   * Where the pointer holds the item (what a target's `after(point, grab)` takes), constant for the drag (each grab is
   * remembered as its own options: a function by its identity, so a host keeps one closure per drag). Either a point,
   * px from its top left corner as it is now (the press's), or a function of the form the item is laid in and its size
   * there giving that point in the laid rect's own coordinates (`DockGrab`): at the item's own form and size it gives
   * the press point; `undefined` for a form leaves it to the library's twin of the press. A point is that twin: in a
   * float the press in px; on a bar or a rail, along the item's own length (its longer side as it is now) the press's
   * share, across it the middle.
   *
   * On a bar or a toolbar rail the cut between two overlapping landings lies halfway between the points the pointer
   * would hold in each (the grab in each landing's own form), kept within half a pitch of their overlap, so a pointer
   * back at its press point picks the item's own place; landings with a gap between them (either side of a long
   * neighbor) are cut halfway across it whatever the grab, so the pointer is at the landing it picks. Panel
   * columns take a panel by halves of what is drawn either way. Where another lane's band overlaps the press point (an
   * empty bar's band over a rail's end) that lane can still take the pointer first.
   */
  readonly grab?: DockGrab;
  /**
   * How an empty lane's marks draw it (an empty bar or side rail, or a virtual lane, its room not open): `"real"` (the
   * default), boxes at the size it will take, lying over what moves aside (the page, a column); `"edge"`, each a thin
   * striped strip (`HATCH_EDGE`) on its window side. Where it lands is the same either way.
   */
  readonly emptyLanes?: EmptyLanes;
}

/**
 * How a place guide draws an empty lane (an empty bar or side rail, its room not open yet): `"real"`, a box at the size
 * the lane will take, over what moves aside; `"edge"`, a thin striped strip on the lane's window side. The landing is
 * the same either way ({@link DockLaneOptions.emptyLanes}).
 */
export type EmptyLanes = "real" | "edge";
