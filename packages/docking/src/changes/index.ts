/**
 * The state's pure changes. Each returns a new state and leaves the one it was given as it was; a change that can't
 * apply (an unknown item or edge, a fixed item, a kind the edge or the float layer doesn't take) returns the state
 * given, the same object, so `after === before` says nothing changed.
 *
 * - `moveTo(state, id, { edge, zone?, at })`: docks the item in that edge, before the `at`-th item of the zone (counting
 *   the zone's items without it, closed ones included), or at the zone's end. A zone named becomes the item's `align`
 *   where the edge offers a choice (`namesZone`: more than one zone takes the kind); on a one-zone edge, or with none
 *   named, the item keeps its own and docks in the zone it lies in there (`zoneIn`: its own where the edge takes it
 *   there, else the first that does). A new column, a rail and `dockHome` name none either: the item's zone is its own.
 *   `{ kind: "column", side, ring }` makes a new column from `state.columns[side]` at that ring (`Infinity`: the side's
 *   inner end, "Move to › Dock left"); `{ kind: "rail", side, ring }` does the same with the item folded by hand, so it
 *   shows in the rail (on a side with no declared rail, `DockState.rails`, its rail is its outermost column that takes the
 *   kind, "the column drawn as a rail": the item docks at the end of its start zone as a collapsed header, folded by
 *   hand, a rail tile once nothing there sets the width); `{ kind: "float", rect?, anchor? }` floats it. A dynamic column an item leaves empty is deleted
 *   and its side's rings are closed up. A column or rail place on a side that holds its cap of columns with the item
 *   lifted (`DockState.sideColumns`) changes nothing: no change makes a column past the cap.
 * - `homeFor(state, id, start)`: the place a start state gives the item, for `moveTo`.
 * - `floatAt(state, id, rect?, orient?)`: floats it on top at `rect` (its size becomes its `floatSizes` for the orient
 *   it floats in); with no rect, at its `floatSizeOf` size anchored to the content's top-right corner: its `floatSizes`
 *   for that orient, else its form's natural size along it (the float's, `orient`, else `floatOrientOf`), else the
 *   default size.
 * - `foldItem(state, id, on)`: folded by hand (`from: 1`) draws it in its folded form on the axis it lies along (a
 *   panel's `header`, a group's `fold`), and give-way steps down from there; unfolding clears `from`. Where it has no
 *   folded form (`canFold` false), folding changes nothing.
 * - `markUsed(state, id)`: the newest age. Under `previous` it reshapes nothing.
 * - `keepItem(state, id, on)`, `openItem(state, id)`, `closeItem(state, id)`, `liftItem(state, id)` (out of every edge
 *   and float).
 * - `raiseFloat(state, id)`: a float to the top of the stack; no use, no reshape.
 * - `orientFloat(state, id, orient)`: a float's axis. Its frame takes the size the new orient draws it at
 *   (`floatSizeOf`: the size kept for that orient, else the form's natural size), its place and anchor kept; turned
 *   back, it has its first orient's size again. An item that declares no `floatSizes` turns keeping its rect, as before
 *   the per-orient sizes.
 * - `resizeEdge(state, edge, size)`: the user's size across; a size that isn't a finite number clears it.
 * - `resizeFloat(state, id, rect, moving?)`: a float resized by hand, at `fitResize`'s rect (../float-resize).
 */
export { closeRings, mergeSideColumns, prune, resizeEdge, setRailMode, setSide, sideRings } from "./edges";
export { clampFloat, drawnFloatSize, floatAt, orientFloat, raiseFloat, resizeFloat, withFloatSizes } from "./float";
export { canFold, closeItem, foldItem, keepItem, markUsed, openItem } from "./items";
export { liftItem } from "./lift";
export { dockHome, homeFor, moveAmong, moveTo } from "./move";
export type { ColumnPlace, DockPlace, FloatPlace, Place, RailPlace, SideBarPlace } from "./places";
