/**
 * The conformance runs of a tiling drag, its layout half (./layout) and its hit half (./hit), on any `TilingTree`
 * adapter. `@n-uf/placement/testing` is their entry; `/tiling` still names them for one release (../deprecated).
 */
export { TILING_HIT_PROPERTIES, type TilingHitConformance, type TilingHitProperty } from "./hit-properties";
export { tilingHitConformance, tilingHitConformanceRun } from "./hit";
export { liftable, TILING_PROPERTIES, tilingConformance, type TilingConformance, type TilingProperty } from "./layout";
export { tilingSubjects } from "../split-solver";
