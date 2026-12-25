/**
 * @n-uf/docking: where panels and toolbars dock. A `DockState` holds a window's stage, its edges (bars and columns along
 * its sides, each a stack of items), the items, the floats above the content and the rects they keep clear of
 * (`keepClear`). `solve(state)` gives every rect a host draws. The changes are pure and named with their object
 * (`openItem`, `foldItem`, `resizeEdge`, ...), and `dividers` and its verbs trade length between panels. A state and a
 * layout are plain values: a clone, or one stored and read back, gives the same results. No time, no DOM, nothing
 * module-global.
 *
 * Dragging is `@n-uf/docking/drag` (`dockDrag`, `lanes`, `targets`), keeping a state across reloads
 * `@n-uf/docking/storage` (`storeDockState`, `readDockState`), and the conformance rows and their runners
 * `@n-uf/docking/testing`. The root still exports the first two entries' names, deprecated.
 *
 * It is built on `@n-uf/placement`'s general layer (`@n-uf/placement/stack`: the edge cut, the edge fit and the float
 * fit) and never imports `@n-uf/motion`.
 *
 * Constants: `DEFAULT_FLOAT_SIZE`; `SIDES` and `ZONES` list the sides and zones in order.
 *
 * See docs/docking.md: The dock state, Solving, Changes, Targets and refusals, Lanes, One layout, Storage, and Entry: root.
 */
export {
  DEFAULT_FLOAT_SIZE,
  FLOAT_ANCHORS,
  RAIL_MODES,
  RAIL_VISIBILITIES,
  SIDES,
  ZONES,
  type ColumnTemplate,
  type SideBarTemplate,
  type DockEdge,
  type FloatAnchor,
  type FloatAnchorAt,
  type FloatAnchorOffset,
  type RailDropPolicy,
  type RailMode,
  type RailSpec,
  type RailVisibility,
  type DockRailLayout,
  type Kind,
  type Orient,
  type DockState,
  type KeepClear,
  type AnchoredKeepClear,
  type KeepClearRegion,
  type DockKeepClearLayout,
  type DockEdgeLayout,
  type DockFloat,
  type DockItem,
  type DockItemLayout,
  type DockLayout,
  type DockNote,
  type DockNoteCode,
  type Axis,
  type Side,
  type SolveOptions,
  type Zone,
  type ZoneAccepts,
} from "./model";
export { anchorName, declaresFloatSizes, floatOrientOf, floatSizeOf, isAnchoredKeepClear, isOutsideSideBar, isSideBar, isSideColumn, railDrawn, railModeOf, sideColumnCap, zoneIn } from "./helpers";
export type { ColumnSide } from "./ids";
export { solve } from "./solve";
export { dividers, resetBetween, resetLengths, resizeBetween, type DockDivider } from "./dividers";
export {
  canFold,
  closeItem,
  dockHome,
  floatAt,
  foldItem,
  homeFor,
  keepItem,
  liftItem,
  markUsed,
  mergeSideColumns,
  moveTo,
  openItem,
  orientFloat,
  raiseFloat,
  resizeEdge,
  resizeFloat,
  setRailMode,
  setSide,
  type ColumnPlace, type DockPlace, type FloatPlace, type Place, type RailPlace, type SideBarPlace } from "./changes";
export { fitResize, type FloatResize, type ResizeEdges, type ResizeLimit } from "./float-resize";

/** @deprecated Import these from `@n-uf/docking/storage`: they leave the root in a later release. */
export { readDockState, storeDockState, type DockStateRead, type StoredDockState, type StoredDockStateEdge, type StoredDockStateFloat, type StoredDockStateItem } from "./store";

/** @deprecated Import these from `@n-uf/docking/drag`: they leave the root in a later release. */
export {
  DEFAULT_HIT_BAND,
  DEFAULT_RAIL_MAGNET,
  DEFAULT_STRIP,
  dockDrag,
  EDGE_ROOM_HOLD,
  edgeTakes,
  HATCH_EDGE,
  HATCH_END,
  heldRect,
  lanes,
  namesZone,
  parseTargetId,
  placeTargetId,
  RAIL_STRIP_MIN,
  refusals,
  refusalTargets,
  reservedRect,
  SPOT_PITCH,
  stops,
  targetId,
  targets,
  virtualEdgeId,
  zonesTaking,
  zoneTakes,
  type DockAfter,
  type DockDrag,
  type DockDrop,
  type DockDropOptions,
  type DockGrab,
  type DockGrabForm,
  type DockGrabNote,
  type DockGrabPlace,
  type DockGuideFrame,
  type DockGuideRef,
  type DockHeld,
  type DockLane,
  type DockLaneMark,
  type DockLaneOptions,
  type DockMark,
  type DockRefusal,
  type DockRefusalTarget,
  type DockRegions,
  type DockSpot,
  type DropPlace,
  type DropResult,
  type EmptyLanes,
  type LaneRefusal,
  type LaneSlide,
  type PlaceLike,
  type TargetIdParts,
  type ZoneDecl,
} from "./drag";
