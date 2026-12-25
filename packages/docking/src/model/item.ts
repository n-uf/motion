/** An item: its kind, the forms it can take and where it wants to lie, and the float it lies in above the content. */
import type { Rect, Side, Size } from "@n-uf/placement";
import type { StackForm } from "@n-uf/placement/stack";

/** The host's kinds of item, such as "panel" and "group". An edge takes only the kinds it lists. */
export type Kind = string;

/** `Side` and `Axis` are placement's, re-exported here: left and right edges are columns (they run down); top and bottom edges are bars (they run across). */
export type { Axis, Side } from "@n-uf/placement";
export const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];

/** Where an item sits along its edge: packed from the start, centered in the spare length, or packed from the end. */
export type Zone = "start" | "center" | "end";
export const ZONES: readonly Zone[] = ["start", "center", "end"];

/** A float that follows the content: flush with that side or corner of `layout.content` until a drop gives it a real rect. */
export type FloatAnchor =
  | "content-top-left"
  | "content-top"
  | "content-top-right"
  | "content-right"
  | "content-bottom-right"
  | "content-bottom"
  | "content-bottom-left"
  | "content-left";
export const FLOAT_ANCHORS: readonly FloatAnchor[] = ["content-top-left", "content-top", "content-top-right", "content-right", "content-bottom-right", "content-bottom", "content-bottom-left", "content-left"];

/**
 * An anchor with an offset: flush with `at`'s side or corner of the content, then `dx` px to the right and `dy` px down
 * (negative: left, up; default 0). It still follows the content, so a host stores "the top-right corner, 12 px down"
 * rather than a pixel position.
 */
export interface FloatAnchorOffset {
  readonly at: FloatAnchor;
  readonly dx?: number;
  readonly dy?: number;
}

/** Where an anchored float sits: an anchor's name, or one with an offset. */
export type FloatAnchorAt = FloatAnchor | FloatAnchorOffset;

/** Along which axis an item lies: a column runs down, a row (a bar) runs across. */
export type Orient = "column" | "row";

export interface DockItem {
  readonly id: string;
  readonly kind: Kind;
  /**
   * Its forms along a column and along a row (a bar), largest first, as `@n-uf/placement/stack` takes them. An item with no forms for
   * an axis can't be laid out along it (`no-forms`).
   */
  readonly forms: { readonly column?: readonly StackForm[]; readonly row?: readonly StackForm[] };
  /** How recently it was used: the smaller, the longer ago, the sooner it gives way. */
  readonly used: number;
  /** Kept: in each step of give-way it goes after every item that isn't: it shrinks after them and folds after
   *  them. It still shrinks before any column folds. */
  readonly kept?: boolean;
  /**
   * Folded by hand when 1 or more (`foldItem` sets it to 1; default unset): it starts at its first folded form (a panel's
   * `header`, a group's `fold`) among the forms of the axis it lies along, never one step down the ladder, and give-way
   * steps down from there. A stored value past that form keeps its place (a state stored with a later form). With no
   * folded form on that axis it draws unfolded (`canFold`). A float folded by hand is drawn as its bar: that form's
   * natural length, at the float's place.
   */
  readonly from?: number;
  /**
   * Reserved room: a title, window controls, a page readout. It never changes form (it keeps `forms[from]`), is never
   * reordered, never dragged, and no hit or slot covers it. Its length may shrink to its form's `main.min` and grow
   * with spare room when the form `grows`; window controls have `min` equal to `natural`. With `stepping` it keeps only
   * the reserved place and changes form like any item.
   */
  readonly fixed?: boolean;
  /**
   * A fixed item that still takes steps (read only with `fixed`; `StackItem.stepping`): it is never dragged, reordered
   * or dropped before, and no hit or slot covers it, but it steps through its own forms (a `controlLadder`), folds and
   * goes into its edge's » menu by the usual give-way order, and comes back in exact reverse, as a movable item with the
   * same forms, `used`, `kept` and `priority` would. It never holds for the title rule; a drop beside it may step it,
   * never squeeze it under its form's `main.min`, and never move it from its place in the order. A declaration of the
   * state like `pushable`: `readDockState` takes it from `base`, `storeDockState` never writes it.
   */
  readonly stepping?: boolean;
  /**
   * A fixed item that yields: a movable item dropped after it in its zone may push it inward along the zone. Left out,
   * a fixed item at a zone's anchor (window controls at a bar's end) keeps its place, so no gap after it is offered; a
   * fixed item with `pushable` at the anchor (a state or page cell at a title bar's end) lets the gap after the run be a
   * stop, a place a toolbar homed after it can be put back in. It keeps its order among the fixed items: no gap is
   * offered between two `pushable` items. The rule is "a movable item dropped beside me, on my anchor's side, may push
   * me inward", so in the start zone it is the mirror: the gap before a run of `pushable` items at the edge's start (a
   * title at a title bar's start) is a stop, and a drop there pushes them inward. A declaration of the state like
   * `DockEdge.zoneAccepts`: `readDockState` takes it from `base`, `storeDockState` never writes it.
   */
  readonly pushable?: boolean;
  /**
   * Whether it counts as a docked panel for `DockState.insetWhen: "docked"` (the inset applies only while one is docked
   * beside the content). Left out, the rule is the old one: not closed, not fixed, its first column form a
   * panel's (`formPanel`: `open`, `header` or `rail`). It overrides that either way: `false` on a side strip (a narrow
   * column that only moves the content aside and is no panel card) leaves the inset off while it is open alone; `true` on
   * an item whose first form is no panel's counts it. A closed or fixed item never counts. A declaration of the state like `pushable`:
   * `readDockState` takes it from `base`, `storeDockState` never writes it.
   */
  readonly countsAsDocked?: boolean;
  /** Closed: it keeps its place in its edge (or its float rect) but takes no room and has no targets. */
  readonly closed?: boolean;
  /**
   * Its zone (default start): the item's own, not its edge's. It lies there where its edge takes its kind there, else in
   * the first zone that does (`zoneIn`). Only a drop that names a zone (a gap in a zone, `moveTo` with `zone`) on an edge
   * offering a choice (`namesZone`: more than one of its zones takes the kind) sets it.
   */
  readonly align?: Zone;
  /**
   * Free space it keeps on its zone's open side, px: before it in a start zone, after it in an end zone (none in a center
   * zone), out of the edge's spare length, so an item dropped partway along a free stretch of a bar stays there. When
   * items ask for more than the spare length, each gets its share. A dock move sets it (`DockPlace.space`) or clears it.
   */
  readonly space?: number;
  /**
   * Its give-way priority in its edge (default: the edge's `priority`, else 0). When an edge runs short, items step down
   * their forms (row, wrap in a column, icons, then the edge's » menu) lowest priority first, ties to the one used longest
   * ago; room coming back brings them up in the exact reverse order, each to its remembered form. It adds to every one
   * of its forms' `rank` (`@n-uf/placement/stack`), so a host may still rank single forms. Give the controls that must stay out of the
   * menu the highest priority.
   */
  readonly priority?: number;
  /**
   * The length a person asked it to have along its edge, px, per axis: `column` for an item in a side column, `row` for
   * one in a bar (default none; `StackLengths` in `@n-uf/placement/stack`). While it is in a form that grows, `solve`
   * hands it to the edge's stack, which reads it in place of the form's natural: spare length goes in proportion to the
   * asked lengths, a short edge interpolates toward the least. It is per axis, so an item moved to an edge of the other
   * axis never reads it, and it travels with the item when it moves, closes and reopens. It is in ask units, not drawn
   * px: with room to spare a drawn size is the ask times the shared scale, or its least when that is more (a 0 is no length). `resizeBetween` and `resetBetween` set it for
   * the pair only; `resetLengths` clears it; `storeDockState` keeps it. A state that declares none lays
   * out exactly as before.
   */
  readonly lengths?: { readonly column?: number; readonly row?: number };
  /**
   * Its size as a float, per orient: `floatAt` with no rect uses the one for the orient it floats in, and a float drop or
   * a hand resize sets it for the orient the float is in, so a float turned to the other orient (`orientFloat`) takes that
   * orient's size and, turned back, its own again. Without one for an orient, a float takes its first form's natural size
   * along that orient (`floatSizeOf`), or `DEFAULT_FLOAT_SIZE` when that form is sized by hand (a form that grows and
   * shows a body, a panel's card).
   */
  readonly floatSizes?: { readonly row?: Size; readonly column?: Size };
  /**
   * Which of its forms it uses as a float when the float names no `orient` (`floatOrientOf`). Default: the axis of its
   * first form, the first of `forms.row` / `forms.column` it declares (a group declared row first floats as a row).
   */
  readonly floatOrient?: Orient;
  /**
   * The least a float of it is shrunk to: a float larger than the region floats lie in is laid out at
   * `max(floatMin, min(its size, the region))` each way. A floor wider than the region keeps it at the region's left
   * edge; one taller than the stage keeps it at the stage's top and runs past its bottom. A folded float (its header
   * form) keeps its height. Without it, a shrink stops at the form's own minimums.
   */
  readonly floatMin?: Size;
  /**
   * The most a float of it is laid out at, each way (optional, the same shape as `floatMin`, never under it): a larger
   * float rect is drawn at this size, its top-left corner kept (a folded float keeps its bar's height), and `fitResize`
   * stops a resize here (`"max"`).
   */
  readonly floatMax?: Size;
}

export interface DockFloat {
  readonly id: string;
  /** Its rect in stage px (it never scrolls with the content). With `anchor`, only its size counts. */
  readonly rect: Rect;
  /** Follow the content's side or corner (with an offset, `{ at, dx?, dy? }`) until a drop gives it a real rect. */
  readonly anchor?: FloatAnchorAt;
  /** Which of the item's forms it uses (default: the item's `floatOrientOf`). */
  readonly orient?: Orient;
  /**
   * When it was floated, or last placed by the hand over an anchored float, as a sequence: `floatAt` and `moveTo(…,
   * { kind: "float" })` give a newly floated item one more than the largest `since` among the state's floats (1 when
   * there are none), and so do a drop at a rect and `resizeFloat` whose new rect lies over an anchored float as drawn;
   * a drop or resize that stays clear of every anchored float, re-anchoring a float that already floats (no rect),
   * `raiseFloat` and `markUsed` keep it. The earlier (smaller `since`, missing counting as 0; among anchored floats then the smaller
   * id) wins the place both want, so a float the hand just placed or grown over an anchored float wins over it.
   */
  readonly since?: number;
  /**
   * The hand left it over content: no clear place kept it under the pointer at its drop, so it lies where the hand put
   * it. `solve` only keeps it inside the stage, never moves it beside what it covers (a `float-covers` note says what
   * it covers). The float target's drop decides it again each time
   * (`DockDrop.after`); `floatAt` with a rect clears it, `resizeFloat`, `orientFloat`, `raiseFloat` and `markUsed` keep
   * it. Ignored with `anchor`.
   */
  readonly stays?: true;
}
