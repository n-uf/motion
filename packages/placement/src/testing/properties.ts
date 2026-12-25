/** The names of the properties every solver's drag has, and what a run over them reads and reports. See ./placement. */
import type { PropertyCount } from "../harness";
import type { PlacementDragOptions, PlacementHitOptions, PlacementLayout, PlacementRefusal } from "../solver";

/** The properties, by name (each is a key of `PlacementConformance.counts`). */
export const PLACEMENT_PROPERTIES = [
  /** `after(null)` is the lift itself: its state, its layout, nothing refused, landing where the subject was drawn. */
  "home-is-lift",
  /** Home is the subject's lift rect when the release takes an open pane away (a pane alone, a whole stack), else null. */
  "home-is-the-gap",
  /** Home lies only over base panes whose rect changed when the subject was released. */
  "home-over-changed",
  /** An accepted place's layout is its state laid out anew, and its landing the subject's rect there: what a frame draws is what a release commits. A refused place carries the lift. */
  "one-layout",
  /** The base holds none of the subject, and every accepted state holds the lift's keys, each once. */
  "subject-once",
  /** A whole stack moves as one: after any change its members are in one stack, in their order. Required where the solver has stacks. */
  "stack-moves-whole",
  /** The same place gives the same object, and the drag never changes the state it is given. */
  "nothing-changes",
  /** Where the solver gives no preview the place is refused `withheld` with the lift, over its zone nothing is held and the read names it. Required where the solver says it `withholds`. */
  "withheld-refused",
  /** The targets and zones are the ones built at the lift, whatever was held, and the solver lists the same ones again. */
  "fixed-map",
  /** The place at a point is the one a brute-force reading of the solver's zones gives: the lowest layer's, the first in the list, a refused one falling to its own group's beneath; one that gives the lift back is home. No two zones of a group's layer overlap. */
  "zone-rule",
  /** A still pointer changes nothing, and away and back reads as if nothing had been held. */
  "stillness",
  /** A held place stays within the edge measure of where its zone shows, and within the travel measure inside its own group; past both the point reads the map. Two zones in no group are never kept by the travel measure. */
  "hold-measures",
  /** A straight sweep meets each place but home at most once, unless a zone over it came between. */
  "one-pass",
  /** A place on the map is one whose preview is not refused; over a refused zone nothing is held and the refusal is named. */
  "existence",
  /** Every place whose preview has the lift's arrangement reads home across its zone, and a release there commits the lift. */
  "lift-equals-home",
  /** At every frame a release commits the held place's preview, else the lift; the base basis draws that preview, the lift at home, the base with nothing held; the lift basis draws the lift. */
  "shown-equals-landed",
  /** Every zone is a convex polygon: three corners or more, an area, and all its turns one way. A zone of no area (a side with no depth) is passed over. */
  "zones-convex",
  /** Every zone lies on a target the solver lists, inside its hit. */
  "zones-on-targets",
  /** Content that runs past the area reads the same wherever it is scrolled: a point reads what the content under it reads, and nothing is taken outside the area. Required where a layout has `content`. */
  "scroll-moves-the-content",
  /** What a frame paints that takes no drop holds nothing on the lift basis and keeps the hold on the base basis. Required where a layout closes a pane. */
  "inert-moves-nothing",
] as const;

export type PlacementProperty = (typeof PLACEMENT_PROPERTIES)[number];

/** What `placementConformance` reads: the model and the stage as a drag takes them, and how the run goes. The run scrolls the content itself. */
export interface PlacementConformanceOptions<S, K, P, L extends PlacementLayout<K> = PlacementLayout<K>, R extends PlacementRefusal = PlacementRefusal>
  extends Pick<PlacementDragOptions<S, K, P, L, R>, "solver" | "area"> {
  /** The hold's measures, as the host's hit has them. */
  readonly hit?: PlacementHitOptions;
  /** The seed of the run's points and paths. Default 1. */
  readonly seed?: number;
  /** How many failures to put in words. Default 20. */
  readonly limit?: number;
  /**
   * The properties that have to be checked at least once: one that never was fails the run, so a run that proved nothing
   * cannot pass. Default: every property but the ones a solver need not have, and of those each one this solver declares
   * (`stackOf`, `withholds`) or shows (`content`, a closed pane). Pass a list for states that cannot show them all.
   */
  readonly require?: readonly PlacementProperty[];
}

/** A conformance run: whether every property held and every required one was checked, the first failures in words, and the checks per property. */
export interface PlacementConformance {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly counts: Readonly<Record<PlacementProperty, PropertyCount>>;
}
