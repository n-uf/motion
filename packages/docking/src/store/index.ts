/**
 * The state's stored form. `storeDockState(state)` gives plain JSON-safe data; `readDockState(data, base)` reads it back over
 * `base` (the host's state as it starts: its item definitions, edges, kinds and stage) and never throws.
 *
 * ```ts
 * interface StoredDockState {
 *   v: 1;
 *   edges: { id: string; side: Side; ring: number; items: string[]; size?: number; column?: true; sideBar?: true }[];
 *   floats: { id: string; x: number; y: number; width: number; height: number; orient?: "row" | "column"; anchor?: FloatAnchor | { at: FloatAnchor; dx?: number; dy?: number }; since?: number; stays?: true }[];
 *   items: Record<string, { used: number; kept?: true; from?: number; closed?: true; align?: "center" | "end"; space?: number; lengths?: { column?: number; row?: number }; floatSizes?: { row?: { width: number; height: number }; column?: { width: number; height: number } } }>;
 *   railModes?: { left?: "titles" | "icons"; right?: "titles" | "icons" };
 * }
 * ```
 *
 * Nothing about kinds, forms or limits is stored: those are the host's (`base`). An edge is matched by its id: its
 * side, ring and limits come from `base`, its order of items and its `size` from the store; a static edge stored on
 * the other side of its axis is moved there (`setSide`, as its side's outermost edge). Dynamic columns
 * (`column: true`) are the store's: one `base` lacks is made from `base.columns[side]`, its ring is the stored one, and
 * columns left empty are deleted, the rings closed up. `DockEdge.hidden` is view state, not stored: the host decides it
 * each time it builds the state (from the window's width, say). A hidden edge's items are stored like any edge's;
 * `hidden` itself is not written, and read back it comes from `base` only (a stored `hidden` is ignored and listed as
 * `edge:<id>:hidden`). `DockEdge.showIn` is the same: never written, from `base` only, a stored one listed as
 * `edge:<id>:showIn`; the items a hidden edge lends are stored in it, as they are. No float has a pinned field: one
 * an old store has is listed and ignored.
 *
 * Reading is lenient: anything but an object of version 1 gives `base` back with the reason in `error`. Inside one,
 * whatever can't be used is dropped and listed in `dropped` (an unknown edge `edge:<id>`, an unknown or repeated item,
 * an item an edge doesn't accept `edge:<edge>:<id>`, a fixed item in another edge than `base`'s `edge:<edge>:<id>`, a
 * float of a kind that doesn't float `float:<id>`, a bad field `item:<id>:<field>`, an unknown top-level field
 * `<field>`). A stored edge's order is kept exactly, fixed items where the store put them (in their own edge); a fixed
 * item the store lacks goes back to its base place (trailing ones last). An item the store places nowhere goes where
 * `base` has it, before a stored trailing run of fixed items.
 * A float's rect is clamped into the stage on read; its anchor, with any offset, is kept as stored (an anchored float
 * lies by its anchor, so the clamp never turns it into a pixel position). An unusable anchor is dropped
 * (`float:<id>:anchor`), and so is a bad offset field (`float:<id>:anchor:dx`, `float:<id>:anchor:<field>`). A float's
 * `since` is kept as stored; one that isn't a number from 0 to `Number.MAX_SAFE_INTEGER` is dropped (`float:<id>:since`).
 * A float's `stays` (left over content by the hand) is kept on a float with no anchor; anything but `true` is dropped
 * (`float:<id>:stays`).
 * An item's asked lengths (`DockItem.lengths`) are stored per axis; one entry that isn't a number over 0 (a 0 is no length, so it is not stored), or an axis that
 * isn't `row` or `column`, is dropped (`item:<id>:lengths:<axis>`), a `lengths` that isn't an object too
 * (`item:<id>:lengths`). A store from before has none, and an item then reads with none whatever `base` had: the store
 * is the state's own.
 * A float's size is stored per orient (`floatSizes`); one entry that isn't a size, or an orient that isn't `row` or
 * `column`, is dropped (`item:<id>:floatSizes:<orient>`).
 *
 * An older store of version 1 is migrated as it is read (`./migrate`), and `migrated` lists each field rewritten, so a host
 * knows to store the state again; what is written is always today's shape. The one such field is an item's single
 * `floatSize`, from before sizes were kept per orient: it reads as `floatSizes` for the orient its float is in (the item's
 * own orient where it floats nowhere), so the size never follows the float to the other orient; a docked item keeps it
 * for its next float-out (`item:<id>:floatSize` in `migrated`). Where the store gives that orient a size too, that one
 * stands. On a float whose store declares no `floatSizes` the old size is dropped (`item:<id>:floatSize` in `dropped`):
 * such a float is framed at its stored rect, which the size would replace.
 */
export { readDockState, type DockStateRead } from "./read";
export { storeDockState, type StoredDockState, type StoredDockStateEdge, type StoredDockStateFloat, type StoredDockStateItem } from "./write";
