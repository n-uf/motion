/**
 * @n-uf/docking/drag: everything a host reads to drag an item. `dockDrag(state, dragged, options)` is the drag of one item:
 * its lanes, places and refusals as seen (`regions`) and the one layout of each held place (`after(held)`); `lanes`,
 * `targets`, `refusals` and `stops` give the parts on their own (a menu's places, the arrow keys, a pick rule). With them
 * the grab (`DockGrab`: where the pointer holds the item), the target ids and their codec, which zones of an edge take a
 * kind, and the constants of strips, bands, spots and marks.
 *
 * The state, its changes and `solve` are the root's (`@n-uf/docking`). See docs/docking.md: Targets and refusals, Lanes,
 * One layout, and Entry: drag.
 */
export { dockDrag, type DockAfter, type DockDrag, type DockGuideFrame, type DockGuideRef, type DockHeld, type DockLaneMark } from "./dock-drag";
export type { DockGrab, DockGrabForm, DockGrabNote, DockGrabPlace } from "../grab";
export { edgeTakes, heldRect, namesZone, zonesTaking, zoneTakes, type ZoneDecl } from "../helpers";
export { parseTargetId, placeTargetId, targetId, virtualEdgeId, type ColumnSide, type PlaceLike, type TargetIdParts } from "../ids";
export {
  HATCH_EDGE,
  HATCH_END,
  lanes,
  SPOT_PITCH,
  type DockLane,
  type DockLaneOptions,
  type DockMark,
  type DockRegions,
  type DockSpot,
  type EmptyLanes,
  type LaneRefusal,
  type LaneSlide,
} from "../lanes";
export { DEFAULT_HIT_BAND, DEFAULT_RAIL_MAGNET, DEFAULT_STRIP, EDGE_ROOM_HOLD, RAIL_STRIP_MIN } from "../model";
export { refusals, refusalTargets, reservedRect, stops, targets, type DockDrop, type DockDropOptions, type DockRefusal, type DockRefusalTarget, type DropPlace, type DropResult } from "../targets";
