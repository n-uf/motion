/**
 * @n-uf/placement/solver: a drag over any layout model. A model that divides an area between panes (a split tree, panes in
 * an order, a strip that scrolls) says how it lays a state out, which places a dragged pane may take and what a release on
 * each commits: a `PlacementSolver`. `placementDrag(state, subject, { solver, area })` gives the rest, the same for every
 * model: the lift, the base (the subject released), home (the gap that leaves), `after(place)`, the one layout a frame
 * holding the place draws and a release there commits, and `hit("lift" | "base")`, which place the pointer is over: the
 * zone map fixed at the lift, the one hold rule, and what is refused.
 *
 * `@n-uf/placement/tiling` has the split tree's solver (`splitSolver`) and the order layouts' (`orderSolver`),
 * `@n-uf/placement/strip` a scrolling strip's (`scrollingStrip`); `placementConformance` of `@n-uf/placement/testing` runs
 * the properties of a drag on any solver, a host's own included. Stands on the root alone and knows no model. Pure: no
 * DOM, no time.
 *
 * See docs/placement.md, Entry: solver.
 */
export { placementDrag } from "./drag";
export { PLACEMENT_HIT_DEFAULTS, placementHit, type PlacementMap } from "./hit";
export { rectShape } from "./polygon";
export type {
  PlaceCandidates,
  PlacementBasis,
  PlacementContext,
  PlacementDrag,
  PlacementDragOptions,
  PlacementHeld,
  PlacementHit,
  PlacementHitOptions,
  PlacementHold,
  PlacementLaid,
  PlacementLayout,
  PlacementPreview,
  PlacementRead,
  PlacementRefusal,
  PlacementSolver,
  PlacementStack,
  PlacementSubject,
  PlacementWithheld,
  PlaceTarget,
  PlaceZone,
} from "./types";
