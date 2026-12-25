/** The layout `solve` gives: every rect a host draws, and what it noted; with the options of a solve. */
import type { Rect, Side } from "@n-uf/placement";
import type { StackFit, StackFormKind, StackNote } from "@n-uf/placement/stack";
import type { Kind, Orient, Zone } from "./item";
import type { DockKeepClearLayout } from "./state";

/** An item as laid out. */
export interface DockItemLayout {
  /** Stage px. An item in the » menu has the menu entry's rect. */
  readonly rect: Rect;
  readonly kind: Kind;
  /**
   * The axis it lies along, for every item: a placed item's edge's (a bar's items lie along a row, a column's and a
   * rail's along a column, whatever form they took: a bar's icons form is a row), a float's orient. `form` indexes the
   * forms of this axis. Hosts read it here, never from `formKind`.
   */
  readonly axis: Orient;
  /**
   * The form it took: an index into the forms of its axis, always one of the host's forms, the one the host draws the
   * item in. In an edge's » that is the item's own menu form; in a rail's » (a side's rail strip, or a column drawn as a
   * rail) its tile, the form it is drawn in once out of the », since the » form there is docking's own; a rail member with
   * no tile reports the form it starts in. `formKind` is that form's kind, with one exception: a side's rail member with
   * no tile is drawn as a square of the rail's width (a tile docking makes for it, not a host form), and reports
   * `formKind: "rail"` beside the `form` it starts in.
   */
  readonly form: number;
  readonly formKind: StackFormKind;
  /** Docked: its edge and zone. */
  readonly edge?: string;
  readonly zone?: Zone;
  readonly floating?: boolean;
  /**
   * It lies in a » (an edge's or a rail's), at the » entry's rect. A host tells "in a »" by this, never by
   * `formKind === "menu"`: a rail's » member reports its tile. Lifted, it is held at the nearest form at or before `form`
   * that isn't a menu form, and its home is the » entry.
   */
  readonly inMenu?: boolean;
  /** A rail tab (its column is a rail). */
  readonly tab?: boolean;
  /** A closed item shown as a rail tab (`railShowsClosed`). */
  readonly closed?: boolean;
  readonly fixed?: boolean;
  /** Drawn as a segment of this side's rail (its column is folded). */
  readonly rail?: "left" | "right";
  /**
   * Drawn in its title rail form (`StackForm.title`) on a rail of this side: a column drawn as a rail or the side's rail
   * strip. The host turns the title to run along the rail and reads it toward the content: on the left from bottom to
   * top (turned −90°), on the right from top to bottom (+90°), the count at the title's end.
   */
  readonly railTitle?: "left" | "right";
  /** Drawn as a title bar riding on this column (`handFold: "ride"`). */
  readonly rides?: string;
  /** Its column folded: by hand (every member folded) or by give-way. */
  readonly folded?: "hand" | "auto";
  /**
   * Why this item is drawn smaller than its first form, read from the state's own state, never inferred from the rects:
   * `"hand"` when it is folded by hand (`DockItem.from` over 0, which `foldItem` sets), `"auto"` when it gave way (a form
   * below the one it started in, by length or width, a » menu entry included: the same word `folded` uses for a column
   * folded by give-way). Absent when the item shows its first form, is closed, or lies in an icons-only edge in the form
   * that edge gives it. By hand wins: a hand-folded item that gave way further is `"hand"`, since expanding it
   * (`foldItem(state, id, false)`) is the user's to do, so a host shows "Expand" for `"hand"` only. A float is only ever
   * folded by hand. `folded` is about the item's column; this one is about the item.
   */
  readonly foldedBy?: "hand" | "auto";
  /** A `wrap` form: the word indexes per row (the words wrap beside the grip, a hanging indent). */
  readonly rows?: readonly (readonly number[])[];
  /** Its grip: a `wrap` form's lead cell at the start of row one, or a form's `grip` strip (an icons strip's, on top). */
  readonly grip?: Rect;
  /**
   * The control ids the form it took leaves out (`StackForm.hides`), empty when it hides none or sits in a » menu: a host
   * draws a "+N" control with them. `form` already names the variant.
   */
  readonly hidden: readonly string[];
  /**
   * The chosen form's `StackForm.tiers`: each shown control's tier by control id, for a group whose forms `controlLadder`
   * generated; absent for a hand-written form, a `fold`, a `menu` and a » menu entry. Each is always a valid index into
   * the control's own `tiers`. A host draws each control at `tiers[id]` and leaves out the `hidden` ones.
   */
  readonly tiers?: Readonly<Record<string, number>>;
}

/** An edge as laid out. */
export interface DockEdgeLayout {
  readonly side: Side;
  readonly ring: number;
  /** Stage px: the strip it takes (zero across when nothing is drawn in it). */
  readonly rect: Rect;
  /** Its size across. */
  readonly cross: number;
  /** Its » entry and the items in it, or null. */
  readonly menu: { readonly rect: Rect; readonly items: readonly string[] } | null;
  /**
   * Its items in the edge's order: the zones in order (start, center, end), then the order within each zone, the order
   * `solve` lays them in. Exactly the ids `DockLayout.items` draws for this edge (`DockItemLayout.edge`): an item in the
   * » menu keeps its place (`menu.items` names those, so a host wanting the docked ones filters them out), a rail tab is
   * listed, and a closed item is left out (unless it shows as a rail tab). A column folded into its rail or riding lists
   * its members in zone order. Never sort rects to learn it.
   */
  readonly items: readonly string[];
  /** The ids drawn as rail tabs, in order (empty unless the column is a rail). */
  readonly tabs: readonly string[];
  /**
   * The stack fits behind it, in stack-local px: `stack` is the one drawn, `free` the first fit (before `size` or the
   * rail re-solved it). `solve`'s `previous` reads both; a host needs neither.
   */
  readonly stack: StackFit;
  readonly free: StackFit;
  /** A dynamic column folded into its side's rail (its rect is zero wide there): by hand or by give-way. */
  readonly folded?: "hand" | "auto";
  /** Shrunk by give-way below the size across it asks for: a column's width, a bar's height (`DockEdge.giveWay`). */
  readonly shrunk?: boolean;
  /** Riding on this column (its rect is the bars'). */
  readonly rides?: string;
}

/**
 * A side's rail as laid out. Its members (each folded column's items) are one stack along the rail: titles step down to
 * tiles first; then, within one level, the tiles that give way first go into a » at its end, as on a bar, and come back
 * in exact reverse. Every drawn tile is whole. Every member is in `segments` or in `menu.items`, never both.
 */
export interface DockRailLayout {
  readonly rect: Rect;
  /** The members drawn on the rail, one each, in ring order (each folded column's in zone order). A member in the » has none. */
  readonly segments: readonly { readonly id: string; readonly edge: string; readonly rect: Rect }[];
  /**
   * Its » entry (stage px: the rail's width, `RailSpec.menu.main` long, flush with the rail's end) and the members in it
   * in rail order, or null while every member is drawn: the same shape as an edge's `menu`. A host draws the key at
   * `rect` and lists `items`, each like its tile.
   */
  readonly menu: { readonly rect: Rect; readonly items: readonly string[] } | null;
  /** The members' fit along the rail, in rail-local px: `solve`'s `previous` reads it; a host needs it not. */
  readonly stack: StackFit;
}

/**
 * Why the layout looks as it does:
 * - a stack's note with its `edge` (`form-down`, `to-menu`, `too-wide`, `no-forms`, `overflow`);
 * - `unknown-item`: an id in an edge or a float that `items` lacks (left out);
 * - `twice`: an item placed in two places (the first in cut order wins, edges before floats);
 * - `float-clamped`, `float-moved`: a float was moved into the stage, or clear of what it would cover;
 * - `float-covers`: no clear place exists, and it covers the least it can.
 * - `column-shrunk`, `column-folded`, `kept-folded`: give-way by `contentMin.width`, in give-way order;
 * - `bar-shrunk`, `bar-folded`: give-way by `contentMin.height`, in give-way order: a top or bottom bar with `giveWay`
 *   shrank across (`from`, `to`), or its items stepped to the next form that fits (a panel's title bar);
 * - `content-narrow`, `content-short`: the content is still under `contentMin` (overlay bars count against the height).
 *   With `contentMin.chromeWidth`, `content-narrow`'s `min` is `contentMin.width` less what chrome takes within its
 *   allowance; a host that says "needs at least …" reads `contentMin.width`, not the note's `min`.
 * - `no-column-room`: not even one column at its minimum fits beside `contentMin.width` (`layout.columnRoom` false):
 *   `width` is the room the stage leaves, `need` the content's minimum plus that column and its gutter.
 * - `content-changed`: under `previous`, `content` is not the rect `previous.content` was (`from`, `to`). A host refits
 *   its zoom only on this note.
 * - `no-vertical-form`: an item left out of a vertical place (a rail, a vertical float) because only `wrap` forms are
 *   left to it (vertical means icons: give a word group an `icons` form).
 * - `show-in-ignored`: a hidden edge's `showIn` names the edge itself, no edge, another hidden edge or a dynamic
 *   column; its items are left out as if it named none.
 */
export type DockNote =
  | ({ readonly edge: string } & StackNote)
  | { readonly code: "unknown-item"; readonly id: string }
  | { readonly code: "twice"; readonly id: string }
  | { readonly code: "float-clamped" | "float-moved" | "float-covers"; readonly id: string }
  | { readonly code: "column-shrunk"; readonly edge: string; readonly from: number; readonly to: number }
  | { readonly code: "column-folded" | "kept-folded"; readonly edge: string }
  | { readonly code: "bar-shrunk"; readonly edge: string; readonly from: number; readonly to: number }
  | { readonly code: "bar-folded"; readonly edge: string }
  | { readonly code: "no-column-room"; readonly width: number; readonly need: number }
  | { readonly code: "content-narrow"; readonly width: number; readonly min: number }
  | { readonly code: "content-short"; readonly height: number; readonly min: number }
  | { readonly code: "content-changed"; readonly from: Rect; readonly to: Rect }
  | { readonly code: "no-vertical-form"; readonly id: string; readonly edge?: string }
  | { readonly code: "no-icons-form"; readonly id: string; readonly edge: string }
  | { readonly code: "show-in-ignored"; readonly edge: string };
export type DockNoteCode = DockNote["code"];

export interface DockLayout {
  /** Every item drawn (closed items only when shown as rail tabs). */
  readonly items: Readonly<Record<string, DockItemLayout>>;
  readonly edges: Readonly<Record<string, DockEdgeLayout>>;
  /** What is left for the content (the pages). Overlay edges lie over it. */
  readonly content: Rect;
  /** The floats drawn, in stacking order (the last on top). */
  readonly floats: readonly string[];
  /** The rails shown (a side with a folded column). Hosts draw these. */
  readonly rails: Readonly<Partial<Record<"left" | "right", DockRailLayout>>>;
  /**
   * Where each side's rail lies, or would lie were one shown, for every side that has a rail (`DockState.rails`), drawn or
   * not: the place a drop into the rail lands (`targets` reads it). Hosts draw `rails`, never `railPlaces`.
   */
  readonly railPlaces: Readonly<Partial<Record<"left" | "right", Rect>>>;
  /**
   * With `contentMin` and a dynamic column (or, before any exists, a `columns` template): whether one column at its
   * minimum fits beside the content's minimum (`false` with a `no-column-room` note). Anchors and rails don't count:
   * every column can fold into its rail. A host shows its narrow fallback (one panel over the content) while it is `false`.
   */
  readonly columnRoom?: boolean;
  /**
   * The state's anchored keep-clear rects ({@link AnchoredKeepClear}) resolved in this layout, in the state's order, each
   * with its `id`; one whose region is empty has none. Only with a state that declares one: a state with fixed rects
   * only has no `keepClear` here. A host draws an anchored strip from it.
   */
  readonly keepClear?: readonly DockKeepClearLayout[];
  readonly notes: readonly DockNote[];
}

export interface SolveOptions {
  /**
   * The layout the state had before: each edge's fit goes to `fitStack` as `previous`, so a press reshapes nothing. An
   * item docked now that was closed or absent then has just opened. Opened beside items that stayed open in its edge, it
   * counts as the newest (its largest form while it fits; the others give way by the usual rules) and its column is
   * weighed anew. A closed item is not a removed one: opened into an edge whose items were all closed, it comes back as
   * it was, with its age, and its column's folds (kept while it was closed) apply again.
   */
  readonly previous?: DockLayout;
  /** Edge or item ids solved without `previous` (an edge, or the edges holding the item; a column weighed anew). */
  readonly fresh?: readonly string[];
}
