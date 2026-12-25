/**
 * @n-uf/placement/testing: the properties a drag relies on, run on a host's own model. No test runner, no DOM: each run
 * takes states and options, checks them over seeded points and paths, and gives the failures in words and the checks per
 * property, for whatever runner calls it.
 *
 * - **Any solver**: `placementConformance(states, { solver, area })` runs the properties every `PlacementSolver` has. It
 *   fails where a required one was never checked, so a run that proved nothing cannot pass.
 * - **The split tree**: `tilingConformance` (the layout half of a tiling drag) and `tilingHitConformance` (its hit half)
 *   run on a host's `TilingTree` adapter, with the properties only a split tree has: a swap's slots, a run neighbor's
 *   sides and home band, a fold's spines. `tilingSubjects` lists what a tree offers to drag.
 *
 * For tests: no other entry imports it. See docs/placement.md, Entry: testing.
 */
export { placementConformance } from "./placement";
export { PLACEMENT_PROPERTIES, type PlacementConformance, type PlacementConformanceOptions, type PlacementProperty } from "./properties";
export type { PropertyCount } from "../harness";
export {
  TILING_HIT_PROPERTIES,
  TILING_PROPERTIES,
  tilingConformance,
  tilingHitConformance,
  tilingSubjects,
  type TilingConformance,
  type TilingHitConformance,
  type TilingHitProperty,
  type TilingProperty,
} from "../tiling/conformance";
