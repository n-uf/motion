/**
 * Names that moved to `@n-uf/placement/testing`, kept on `/tiling` for one release. They are the same values: this module
 * imports the runs where they live, never the testing entry, so no runtime entry reads that one.
 */
import * as runs from "./conformance";

/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export const TILING_PROPERTIES = runs.TILING_PROPERTIES;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export type TilingProperty = runs.TilingProperty;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export type TilingConformance = runs.TilingConformance;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export const tilingConformance = runs.tilingConformance;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export const tilingSubjects = runs.tilingSubjects;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export const TILING_HIT_PROPERTIES = runs.TILING_HIT_PROPERTIES;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export type TilingHitProperty = runs.TilingHitProperty;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export type TilingHitConformance = runs.TilingHitConformance;
/** @deprecated Import it from `@n-uf/placement/testing`; the next release removes it here. */
export const tilingHitConformance = runs.tilingHitConformance;
