/**
 * @n-uf/placement/strip: a strip of columns side by side, each with its own width, that scrolls where they run past the
 * area. No split tree and no ratio: a column is as wide as it says, and a drop moves the others along instead of squeezing
 * them. A column holds one pane, or several stacked as tabs.
 *
 * `scrollingStrip(options)` is its model for `placementDrag` of `@n-uf/placement/solver`, which gives the drag: home, one
 * layout per held place, the zone map and the hold, at the host's scroll. `placementConformance` of
 * `@n-uf/placement/testing` runs its properties. Stands on the solver entry and the root alone. Pure: no DOM, no time.
 *
 * See docs/placement.md, Entry: strip.
 */
export { scrollingStrip } from "./strip";
export type { Strip, StripColumn, StripOptions, StripPlace, StripRefusal } from "./types";
