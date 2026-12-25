/** The names of a tiling hit's properties, and what a run over them reports. See ./hit. */
import type { PropertyCount } from "../../harness";

/** The properties, by name (each is a key of `TilingHitConformance.counts`). */
export const TILING_HIT_PROPERTIES = [
  /** The targets after any sequence of frames are the ones built at the lift; with nothing held the place at a point is the same before and after holding every other place. */
  "fixed-map",
  /** The place at a point is the one a second copy of the rule names: home inside its rect, a part over the body, a slot over its part, else the pane's region; a refused zone falls to the one beneath; a place that gives the lift back is home. */
  "zone-rule",
  /** A still pointer changes nothing: the same point again reads the same frame. */
  "stillness",
  /**
   * A path within the edge measure of the held zone's visible part, or inside its pane (not over home) within the travel
   * measure of where it was taken, never changes the place; and a point past both (over home's rim on the base included,
   * where a zone runs on beneath home) reads the zone map, unless the map's place there names a pane drawn as a strip at
   * the lift and in the frame drawn for the place (a pane you see folded takes no drop).
   */
  "hold-measures",
  /** A straight sweep meets each place but home (which shows nothing) at most once. */
  "one-pass",
  /** A place on the map is offered exactly when `after(place).refusal` is null (a side the run-neighbor rule removed is neither); over a refused zone nothing is held and the refusal is named. */
  "existence",
  /** Every place whose release gives the lift back reads as home, and its release commits the lift tree (never for a subject folded at the lift: any drop opens it). */
  "lift-equals-home",
  /** With no hold: lift basis, the mark contains the pointer and lies inside the target pane as drawn; base basis, the landing contains the pointer for every insert and join (swaps whose landing lies beside the pointer are counted, not failed). */
  "shown-under-pointer",
  /** At every frame of a gesture a release commits `after(held)`, else the lift tree; the base basis draws `after(held)` for a held place, the lift at home, the base with nothing held. */
  "shown-equals-landed",
  /**
   * Among panes with the subject's bounds across its run, a side takes an insert exactly when that insert gives a new
   * arrangement, neither the lift's nor the swap's; a pane with other bounds across (a fixed length) keeps its sides.
   * Where a side takes none, no insert of that side is offered: the facing side's band reads home
   * (`neighbor-facing-band`), the far side's strip the swap. A second copy judges it from the lift tree and the lift
   * rects only, never the basis, and both bases are checked against it, so a pane has the same sides on both.
   */
  "new-arrangement-sides",
  /**
   * For every lift and every run neighbor of the subject whose facing side gives the lift back: every point of its
   * facing band (the facing end of its swap rectangle, as deep as the pane's edge band there and never more than a
   * quarter of the pane along the run; off parts and rails) reads home, the same place as the lift rect (a hold at home
   * stays the very same hold there), and a release there commits the lift tree; every other point of its swap rectangle
   * reads the swap (nothing where the swap is refused); and home reaches no deeper than a quarter of the pane along the
   * run, so the swap keeps the rest. The library's own tests keep floors on it: neighbors along each axis, on each side of the subject,
   * short ones and tab groups.
   */
  "neighbor-facing-band",
  /** Every zone of every pane is convex: the midpoint of two points in one zone is in it too. */
  "zones-convex",
  /**
   * Room does not move the map: the same drag with every room check passing (no least size) has the same sides on every
   * pane, every point reads the same place where both are live, and where a place is refused the point falls to the
   * target beneath (nothing, or a part's pane body), never to a neighboring zone.
   */
  "room-free-map",
  /**
   * Under a fold, a painted strip is read as painted and moves nothing, in every frame: for each hold and the frame drawn
   * for it (the lift on the lift basis; on the base basis the base with nothing held, the lift at home, `after(held)`),
   * every point of that frame's rail boxes (edges included) reads `folded` with that rail and the pane painted there
   * (`paintedSpines` at the drag's rail offsets), null in a gap; the frame stays (the lift basis holds nothing, the base
   * basis keeps the hold), a second step changes nothing, a release gives what the frame shows, nothing is refused, and
   * with nothing held there is no place (the rails that take no place are those of the frame drawn for the hold).
   */
  "spine-no-place",
  /**
   * Under a fold, on the lift basis, a pane the lift draws open and the base folds (the named case) is a target, and
   * every place on it is refused `folded`: the pointer over it holds nothing and names the refused place.
   */
  "named-case-refused",
  /**
   * For every zone withheld by the adapter (`drag.after(held).refusal?.code === "withheld"`): at uncovered sample points
   * with `{ shown: null }`, `placeAt` and `hold(null, p)` are null, `read` reports `{ held: null, refused: held, mark:
   * null }`, `drawn` is `base` on the base basis and `lift` on the lift basis, and `release` commits the lift tree.
   */
  "withheld-refused",
] as const;

export type TilingHitProperty = (typeof TILING_HIT_PROPERTIES)[number];

/** A conformance run, as `tilingConformance`'s, and the rows the ruling counts rather than fails. */
export interface TilingHitConformance {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly counts: Readonly<Record<TilingHitProperty, PropertyCount>>;
  /**
   * The rows the ruling counts rather than fails, all on the base basis, where a frame draws the landed layout. Two
   * kinds of row, three counters: a swap whose landing lies beside the pointer, and an insert or join that moves other
   * panes, of which some also land beside the pointer.
   */
  readonly reported: {
    /** A held swap whose landing does not contain the pointer: the partner moved at the lift, and the swap is hit at its base rect. */
    readonly swapsBeside: number;
    /** An insert or join whose layout moves a pane other than its target (a floor, a fixed length, a master split laid out anew). */
    readonly insertsMoveOthers: number;
    /** Of `insertsMoveOthers`, the ones whose landing does not contain the pointer. */
    readonly insertsMoveOthersBeside: number;
  };
}

/**
 * The run neighbors `neighbor-facing-band` checked a point of the facing band on, per lift and basis: the library's
 * own test floors. Along each axis of the run (`x`, `y`), before and after the subject in it, short ones (at most 64 px
 * along the run, little more than a title bar) and tab groups. @internal
 */
export interface TilingHitFacingBands {
  readonly x: number;
  readonly y: number;
  readonly before: number;
  readonly after: number;
  readonly short: number;
  readonly group: number;
}
