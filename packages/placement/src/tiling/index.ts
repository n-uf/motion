/**
 * @n-uf/placement/tiling: panes that divide an area between them, with no overlap. Two models:
 *
 * - **Order layouts** (`masterStack`, `columns`, `grid`): panes in order, a rect each. `masterStack` takes a master
 *   count and side. A drop reorders: the dragged pane is inserted at an index (`orderTargets`). `orderSolver` is one of
 *   them as a model of `@n-uf/placement/solver`, whose `placementDrag` drags its panes.
 * - **The split tree** (`Split`, `layoutSplitTree`): each node splits its rect in two, the middle of
 *   the gutter (gap plus handle) at the ratio; options read a host's floors and fixed lengths, and a split with an id
 *   reports its box, ratio and divider. `decideSplit` is one split's decision (what each side lands at), and
 *   `splitNeed` the least a tree lands at. `naturalRatios` gives the ratios of a first layout from what each pane asks
 *   for, and `splitLeast` the least length a tree works at, from its panes' least sizes. A split may lay its panes out
 *   as master and stack. A drop splits a pane on a side or swaps with it (`paneTargets`, `paneRegion`, `dropOnPane`);
 *   `layOutChange` lays out and judges any change, so what can fit does, and `layOutExpand` opens collapsed panes as
 *   the layout stores them (`dropFits` is the fit rule of two panes, for a host's own projected layout);
 *   `splitFromOrder` builds dwindle (split along the longer side). With a `fold` (`SplitFold`), `layoutSplitTree` folds
 *   a split that cannot keep its panes on their fold floors: one side open, the other a spine (`spines`, `folds`);
 *   `paintedSpines` gives where a rail's segments are painted at the host's offsets.
 *
 * A drag of a pane or a stack has one layout per held place: `tilingDrag(tree, subject, { ops, area, min })` over a
 * `TilingTree` adapter (the host's tree and changes; `splitTreeOps` is the reference one over `StackedSplit`) gives
 * the base (the tree with the subject released), home (the gap the release leaves) and `after(held)`, what a release
 * there commits and a frame holding it draws. Its hit half, `hit("lift" | "base")`, is built once at the lift on that one
 * layout: targets in `@n-uf/motion/drag`'s shape, the one hold rule, and a reader of the intent's frame. It is
 * `placementDrag` of `@n-uf/placement/solver` over the split tree's solver (`splitSolver`), in the tiling's words.
 * `tilingConformance` and `tilingHitConformance` of `@n-uf/placement/testing` run its properties on a host's own adapter.
 *
 * `neighbor` finds the nearest pane in a direction from a map of rects. Both models give root `Target`s, for
 * `@n-uf/motion/drag`. `masterRatio` and `masterCount` are the master area's clamps, for a host that lays out its own.
 * `Rect` is the root's type, re-exported. `giveWay` floats the newest pane while one breaks its minimum. Pure: no DOM, no time.
 *
 * See docs/placement.md, Entry: tiling (the hit half: "A tiling drag's hit half").
 */
export type { Rect } from "../geometry";
export { columns, grid, masterCount, masterRatio, masterStack, type MasterOptions, type OrderLayout, type OrderOptions, type TileOptions } from "./order";
export { dropOnPane, panesOf, removePane, splitFromOrder, splitPane, swapPanes, type Split } from "./split";
export { dropFits, type DropFitsOptions, type DropOptions, type DropVerdict, type LeastSize } from "./drop";
export { layOutChange, layOutExpand, type TilingChange, type TilingChangeJudged, type TilingChangeOptions, type TilingCollapsed, type TilingExpand } from "./change";
export { splitNeed, type FixedLength, type MaxSize, type MinLength, type SplitGeometry, type SplitLayout, type SplitOptions } from "./layout";
// eslint-disable-next-line @typescript-eslint/no-deprecated -- the alias stays on the entry for one release
export { layoutSplit, layoutSplitTree, type FoldingSplitOptions } from "./tree-layout";
export { naturalRatios, splitLeast, type NaturalRatiosOptions, type NaturalSize } from "./natural";
export type { SplitFold, SplitFoldGeometry } from "./fold";
export { paintedSpines, type FoldedLayout, type RailOffset } from "./painted";
export { decideSplit, type SplitDecision, type SplitSide, type SplitStep } from "./split-decision";
export { PANE_REGION_DEFAULTS, PANE_SIDES, paneCenter, paneRegion, paneRegionShapes, type PaneCenter, type PaneRegion, type PaneRegionOptions } from "./regions";
export {
  TILING_HIT_DEFAULTS,
  type TilingBasis,
  type TilingFolded,
  type TilingHit,
  type TilingHitFrame,
  type TilingHitIntent,
  type TilingHitOptions,
  type TilingHitRead,
  type TilingHitTarget,
  type TilingHold,
  type TilingMark,
} from "./hit";
export { splitSolver, type SplitPlace, type SplitPlacementLayout, type SplitZoneOptions, type TilingHitRegions } from "./split-solver";
export { orderSolver, type OrderPlace, type OrderSolverOptions } from "./order-solver";
export { orderTargets,paneTargets, type OrderTarget, type PaneTarget, type PaneTargetsOptions } from "./targets";
export { giveWay } from "./give-way";
export {
  tilingDrag,
  type TilingAfter,
  type TilingDrag,
  type TilingDragOptions,
  type TilingFit,
  type TilingHeld,
  type TilingLaidOut,
  type TilingMove,
  type TilingPart,
  type TilingRefusal,
  type TilingSize,
  type TilingStack,
  type TilingSubject,
  type TilingTree,
} from "./drag";
export { splitTreeOps, type SplitTreeOpsOptions, type StackedSplit } from "./reference";
export { neighbor, type Direction } from "./neighbor";
// The names of `@n-uf/placement/testing` that were here, for one release.
export * from "./deprecated";
