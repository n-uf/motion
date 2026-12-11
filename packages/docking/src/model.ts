/**
 * The state's shapes: one model of a whole window. A state is a stage (the window's inner rect), the edges along its
 * sides (bars and columns, each a stack of items), the items, the floats above the content, and the rects (`keepClear`) that
 * floats and drop zones keep clear of. `solve(state)` turns it into a `DockLayout`: every rect a host draws.
 *
 * Plain data in and out, nothing module-global: two windows on one page are two states. No words, no time, no DOM.
 * What the shapes tell on their own (an edge's axis, an item's zone and forms, how it floats) is in `./helpers`.
 */
import type { Rect, Side, Size } from "@n-uf/placement";
import type { CrossLimits, StackFit, StackForm, StackFormKind, StackNote } from "@n-uf/placement/stack";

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
   * Its forms along a column and along a row (a bar), largest first, as `./stack` takes them. An item with no forms for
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
   * beside the content). Left out, the rule is the old one: not closed, not fixed, its first column form is `open`,
   * `header` or `rail`. It overrides that either way: `false` on a side strip (a narrow column that only moves the
   * content aside and is no panel card) leaves the inset off while it is open alone; `true` on an item whose first form
   * is none of those kinds counts it. A closed or fixed item never counts. A declaration of the state like `pushable`:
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
   * of its forms' `rank` (`./stack`), so a host may still rank single forms. Give the controls that must stay out of the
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

export interface DockEdge {
  readonly id: string;
  readonly side: Side;
  /** 0 is the outermost on its side (a title bar outside a toolbar). */
  readonly ring: number;
  /**
   * Top and bottom bars only: across the whole stage (`"full"`, the default) or between the side columns
   * (`"between"`). Left and right edges ignore it. An overlay bar (`mode: "overlay"`) lies over the content, between
   * the columns, unless it sets `span: "full"` by name: then it runs across the full bars' width, over the side columns
   * too. Left out on an overlay bar, it means the content's width, as it always has.
   */
  readonly span?: "full" | "between";
  /** The kinds a drop may bring here. Deny by default: an empty list takes nothing (an anchor). */
  readonly accepts: readonly Kind[];
  /** Ids in order, fixed and closed items included. */
  readonly items: readonly string[];
  /** The size it may take across (a column's width, a bar's height), and the rail width when nothing sets it. */
  readonly cross: CrossLimits;
  /** `"overlay"` lies over the content instead of shortening it (default `"reserved"`). */
  readonly mode?: "reserved" | "overlay";
  readonly gap?: number;
  readonly pad?: { readonly start?: number; readonly end?: number };
  /** The » entry's length along the edge. */
  readonly menu?: { readonly main: number };
  /**
   * The user's size across (a column dragged wider), clamped to `[max(cross.min, the widest open setter's cross.min),
   * cross.max]`, so an open item's `cross.min` wins over a smaller size. Used only while an item sets the cross size.
   */
  readonly size?: number;
  /** A column drawn as a rail (nothing in it sets its width) shows its closed items too, as tabs marked `closed`. */
  readonly railShowsClosed?: boolean;
  /**
   * An icons-only edge (a thin rail of vertical toolbars along a window side): its items take only their `icons` form
   * (and the » menu after it), stacked, each grip the divider. An item with no `icons` form is left out
   * (`no-icons-form`).
   */
  readonly compact?: boolean;
  /**
   * The kinds each zone takes, narrowing `accepts`: with it, a zone not listed takes nothing. A panel column with
   * `{ start: ["panel"], end: ["group"] }` has its panels at the top and a tray of toolbars at its foot (the end zone, one
   * toolbar per row): a toolbar in the tray takes only its `wrap` or `icons` form (never the menu), and the panels give
   * way first. An empty edge offers each third of its strip only to the kinds that third's zone takes (the others are
   * refusals). A group never opens such a column on its own: an empty side column offers its strip only to the kinds
   * its start zone takes (a panel gets its top third; a group none, the rail's instead).
   */
  readonly zoneAccepts?: ZoneAccepts;
  /**
   * The zones the edge has, in any order (default all three). `["start"]` makes it one stack along its whole length, as
   * a side rail drawn in order: its whole length offers the start zone's gaps, ordered by position along it, with no
   * center or end gaps and no refusal of a kind it takes; a drop on it names no zone (`namesZone`), so the item keeps
   * its own `align`; and an item whose `align` names a zone it doesn't have lies in its zone (`zoneIn`), its stored
   * `align` unchanged (so it is back in its own zone when lent to a bar through `showIn`). Two zones (`["start", "end"]`)
   * split the length between them as three split it in thirds, the boundary at the middle, moved past the cards seen in
   * them. Setting `zones`, even to all three, always splits the length evenly among its zones (each boundary then moved
   * past the cards seen on either side); leaving it out keeps the edge kind's own spans, a column's as the solver lays
   * its zones out. Entries that aren't zones and repeats are ignored; a list with no zone counts as all three. With
   * `zoneAccepts`, a zone takes a kind only where both say so. Like `zoneAccepts`, a declaration: never stored, from
   * `base` on `readDockState`.
   */
  readonly zones?: readonly Zone[];
  /** The drop strip's depth while the edge is empty, px (default {@link DEFAULT_STRIP}). */
  readonly strip?: number;
  /**
   * How a gap's hit runs along the edge. The gaps always split the edge halfway between neighboring insertion lines, so
   * free space and short items (a toolbar, a closed or folded panel) are covered end to end. A number: over an open
   * item's body only (a panel), the hit narrows to a band that many px around the line, so the middle of a panel is no
   * gap and the pointer falls through to the float target, or to none. `"middle"`: no band, so panels are split too.
   * Default {@link DEFAULT_HIT_BAND}.
   */
  readonly hitBand?: number | "middle";
  /**
   * `"side"`: a static edge whose fixed item (an anchor: page thumbnails) the user may drag to the other side of the
   * edge's axis. `targets` then offers that item one target, `side:<other side>`, over the place the edge takes there
   * (`setSide`); its own place is home. Left out, a fixed item has no targets.
   */
  readonly moves?: "side";
  /**
   * `true`: the user may fold this edge's fixed items (an anchor) by hand, like a panel: `foldItem(state, id, true)` shows
   * it in its rail form, `foldItem(state, id, false)` reopens it, and `storeDockState` / `readDockState` keep it folded.
   * Left out, `foldItem` leaves a fixed item as it is.
   */
  readonly foldable?: boolean;
  /**
   * A dynamic column (left and right only): made by a drop on a column line, deleted when it holds no item, folded whole
   * into its side's rail by give-way (`DockState.contentMin`) or when every member is folded by hand. Its `accepts`,
   * `cross`, `gap`, `pad`, `menu`, `zoneAccepts` and `hitBand` come from `DockState.columns[side]` when the changes make it;
   * with no `hitBand` of its own it reads the template's. Mutually exclusive with `sideBar`.
   */
  readonly column?: boolean;
  /**
   * A dynamic side toolbar bar (left and right only): made by a drop on a vertical side-bar boundary from
   * `DockState.sideBars[side]`, deleted when it holds no item (`prune`). Never folds into the side's rail, never counts
   * against `sideColumnCap`, and counts as chrome under `contentMin.chromeWidth`. Mutually exclusive with `column`.
   */
  readonly sideBar?: boolean;
  /**
   * An anchor edge (a left or right edge that takes nothing, holding a fixed item such as a thumbnail strip) lies outside
   * `DockState.inset` and the gutter: at the window's side, the inset after it, toward the content. A full top or bottom bar
   * with it lies at the window's edge, full width, the inset after it; the side edges then run between such bars (an
   * anchor through the inset beside them). On a left or right side, from the window's side inward: its toolbar bars
   * with it (`isOutsideSideBar`), the side's rail, its anchors, the inset, the columns.
   */
  readonly outsideInset?: boolean;
  /**
   * A static left or right edge that gives way like a dynamic column: it shrinks toward its minimum, then folds whole
   * into its side's rail, in give-way order with the columns (its items' ages). It is never deleted.
   *
   * On a top or bottom bar (reserved or overlay), it gives way by height: while the content is shorter than
   * `contentMin.height` (overlay bars counted), such bars shrink across toward their minimum (`cross.min`, and each
   * open item's form's `cross.min`), then fold, their items stepping to the next form that fits across (a panel's
   * title bar), unkept before kept, the oldest newest use first, the outer first (`bar-shrunk`, `bar-folded`). Room
   * coming back undoes it in reverse. A bar never draws an item thinner across than its form's `cross.min`.
   */
  readonly giveWay?: boolean;
  /**
   * The default give-way priority of its items (`DockItem.priority` wins; default 0): a title bar given a lower one has
   * its toolbars step down before an item moved in from another bar would.
   */
  readonly priority?: number;
  /**
   * Hidden: kept in the state with its items, but not in the window (a bar a host doesn't draw, a rail it has turned
   * off). View state: the host decides it each time it builds the state, and the store never writes it. A hidden edge
   * takes no room, and everything else lays out exactly as if it weren't in the state; `solve` leaves it and its items
   * out of the layout (no `edges[id]`, no `items[id]`, as for an item placed nowhere), so nothing reads a rect of it.
   * Its items take no part in give-way or folds. It has no targets and no refusals for any kind, no keyboard stops, and
   * its items have none either (dragging one gives nothing); `moveTo` into it is refused as into an edge that doesn't
   * take the kind. Its items stay in it, and `storeDockState` / `readDockState` keep them. A column a drop makes never takes a
   * hidden edge's id; where a drop makes or removes a column on its side, the side is numbered again with the hidden
   * edge back at its own place. Side columns, rails and bars alike. With `showIn`, its items show elsewhere instead.
   */
  readonly hidden?: boolean;
  /**
   * Where a hidden edge's items show while it is hidden: the id of another static edge, shown. Its items are laid out, targeted
   * and stopped as if they sat in that edge after its own items (`solve` reports them there), each that edge takes the
   * kind of, in its own zone where that edge takes it there, else in the first that does; a fixed item, or one whose
   * kind that edge takes nowhere, is left out as without `showIn`. They stay in the hidden edge in the state: a drop that
   * commits a move of one takes it out, to the drop's place; its home, and any drop of another item, leaves them where
   * they are. A moved item keeps its stored zone, unless the drop names one (a gap). `canFold`, `foldItem` and the hand
   * fold read a lent item along the edge it is drawn in. View state like `hidden`: the store never writes it. Naming the
   * edge itself, no edge, another hidden edge, a dynamic column (`column: true`), or a dynamic side bar
   * (`sideBar: true`: drops make and delete those) is ignored (`show-in-ignored`). No effect on an edge that isn't hidden.
   */
  readonly showIn?: string;
}

/** What a side's new columns are made from. */
export interface ColumnTemplate {
  readonly accepts: readonly Kind[];
  readonly cross: CrossLimits;
  readonly gap?: number;
  readonly pad?: { readonly start?: number; readonly end?: number };
  readonly menu?: { readonly main: number };
  /** The kinds each zone takes in the columns made from it (`DockEdge.zoneAccepts`). */
  readonly zoneAccepts?: ZoneAccepts;
  /**
   * How a gap's hit runs over the open panels of the columns made from it (`DockEdge.hitBand`): a band that many px about
   * each line, or `"middle"` (a drop on a panel's upper or lower half means the gap before or after it). Default
   * {@link DEFAULT_HIT_BAND}.
   */
  readonly hitBand?: number | "middle";
}

/** What a side's dynamic vertical toolbar bars are made from (`DockState.sideBars`). */
export interface SideBarTemplate {
  readonly accepts: readonly Kind[];
  readonly cross: CrossLimits;
  /** Icons-only vertical bar (`DockEdge.compact`). */
  readonly compact?: boolean;
  readonly gap?: number;
  readonly pad?: { readonly start?: number; readonly end?: number };
  readonly menu?: { readonly main: number };
  /** The kinds each zone takes in bars made from it (`DockEdge.zoneAccepts`). */
  readonly zoneAccepts?: ZoneAccepts;
  /** The zones bars made from it have (`DockEdge.zones`). */
  readonly zones?: readonly Zone[];
  /** How a gap's hit runs over items of bars made from it (`DockEdge.hitBand`). */
  readonly hitBand?: number | "middle";
  /** Default give-way priority of items in bars made from it (`DockEdge.priority`). */
  readonly priority?: number;
  /**
   * When `true`, a dynamic side bar placed outermost on its side (no non-outside-bar edge at a smaller ring) lies
   * outside `DockState.inset` (full height between outside bars, no trailing gutter). Seam and inner dynamic side bars
   * always lie inside the inset at the columns' height with `gutter`. Default `false`.
   */
  readonly outsideInset?: boolean;
}

/** Per zone, the kinds it takes. */
export type ZoneAccepts = Readonly<Partial<Record<Zone, readonly Kind[]>>>;

/** How a side's rails show their items: their titles while they fit (the default), or their tiles only. */
export type RailMode = "titles" | "icons";
export const RAIL_MODES: readonly RailMode[] = ["titles", "icons"];

/**
 * A side's one rail strip: folded columns show in it as segments, in ring order. When their tiles don't fit, the tiles
 * that give way first go into a » at its end, as on a bar (`DockRailLayout.menu`).
 */
export interface RailSpec {
  /** Its width, px. */
  readonly width: number;
  /** The kinds a drop on the rail may bring (it docks folded). */
  readonly accepts: readonly Kind[];
  /** The » entry's size along the rail, px (default `@n-uf/placement`'s `DEFAULT_MENU`, 28, as for an edge). */
  readonly menu?: { readonly main: number };
}

/** When a host draws a side's rail drop strip: while an item of the kind is held (the default), always, or never. */
export type RailVisibility = "whileDragging" | "always" | "never";
export const RAIL_VISIBILITIES: readonly RailVisibility[] = ["whileDragging", "always", "never"];

/** The least width of a rail drop strip, px: a target at the window's edge stays easy to hit (Fitts's law). */
export const RAIL_STRIP_MIN = 24;
/** How far an armed rail drop strip grows inward by default, px, so a hand that wobbles once armed keeps it. */
export const DEFAULT_RAIL_MAGNET = 6;
/**
 * How long a rail target or a new-column line against the window's left or right edge holds before it shows with its
 * room, ms (`DockDrop.roomHold`, read only by a drag intent): none. It shows, with its room, on the frame the pointer enters it (an aiming pointer),
 * so a toolbar held at the window's edge never jumps away across the column and back. The cost: grazing the window's
 * edge with a held item opens its rail.
 */
export const EDGE_ROOM_HOLD = 0;

/**
 * How an item of one kind drops into a side's rail (`DockState.railDrop[kind]`): the geometry of its drop strip. Each kind
 * has its own; a kind with none keeps the rail targets as they were (immediate, no strip).
 *
 * With a policy, each side whose rail can take the kind shows one drop strip at the window's side, at the rail's real
 * width, even while the rail is empty: its targets are `rail:<side>:<ring>` with `arm: "dwell"` (spring-loading: the
 * drag intent arms them on a dwell), `armedHit` (the strip grown by `magnet`) and `strip` (the rect to draw). The strip
 * owns its rect: a drop there is the rail's once armed, the float's before. The side's rail is `DockState.rails[side]`
 * where the state declares one, else the side's outermost column that takes the kind in its start zone ("the column
 * drawn as a rail"): a drop there docks the item in it as a collapsed header, a rail tile once nothing in it sets its
 * width. The strip means "collapse it at this side": the drop is `moveTo` that side's rail, and lands wherever the
 * state shows a collapsed panel there (a rail tile, a rider bar under `handFold: "ride"`, a header); the slot is that.
 */
export interface RailDropPolicy {
  /**
   * The strip's width, px, from the window's side inward (default: the rail's drawn width). At least
   * {@link RAIL_STRIP_MIN}; 0 turns the kind's rail docking off.
   */
  readonly railStripWidth?: number;
  /** When the host draws the strip (default `"whileDragging"`); `"never"` turns the kind's rail docking off. */
  readonly railVisibility?: RailVisibility;
  /**
   * How far the strip grows inward once armed, px (default {@link DEFAULT_RAIL_MAGNET}): the armed target's band
   * (`armedHit`). Moving out past its outer edge disarms it, and re-entering the strip needs a new full dwell.
   */
  readonly magnet?: number;
  /** Whether a float may sit inside the strip's area (default true); false keeps a float's rect clear of every strip. */
  readonly floatNearEdge?: boolean;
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

/**
 * A rect the state keeps clear of, and who keeps clear: `"all"` (the default) for floats and drop targets alike (a
 * slot or a target's landing never lies on it), `"floats"` for floats alone: their placement, drops, opening, a
 * window resize and a resize by hand keep clear of it, while the edges, give-way and every docked target ignore it (a
 * spine the host draws over a column).
 */
export type KeepClear = Rect & { readonly for?: "all" | "floats" };

/**
 * A region of the layout a keep-clear rect can be anchored to: `"content"` is `DockLayout.content`, what the cut leaves
 * for the pages (not `lanes()`' float content).
 */
export type KeepClearRegion = "content";

/**
 * A keep-clear rect anchored to a region of the layout ({@link KeepClearRegion}): `size` px deep at the region's `side`,
 * along its whole length, clamped to the region (an empty region gives no rect). `solve` resolves it once the edges
 * and the content are final, before the floats, and writes it to `DockLayout.keepClear` with its `id`, so it moves with
 * the content a drop opens or closes (an overlay strip a host draws at the content's right edge). Nothing that sizes
 * the content reads it. A declaration, like `pushable`: `readDockState` takes it from `base`, `storeDockState` never
 * writes it. A rect that truly lies in stage coordinates stays a {@link KeepClear}.
 */
export interface AnchoredKeepClear {
  readonly region: KeepClearRegion;
  readonly side: Side;
  /** How deep it is, px, from `side` into the region. */
  readonly size: number;
  /** Who keeps clear of it, as for {@link KeepClear}. */
  readonly for: "all" | "floats";
  /** The host's name for it: it comes back on its `DockLayout.keepClear` entry. */
  readonly id?: string;
  /**
   * The least region it applies in, px: while the region as solved is narrower than `width` or shorter than `height`
   * (each optional), the entry is inactive: it keeps nothing clear and is absent from `DockLayout.keepClear`, so a host
   * draws its overlay exactly when the entry is there. Read once the content is final, like the rest of the entry.
   */
  readonly minRegion?: { readonly width?: number; readonly height?: number };
}

/** An anchored keep-clear rect as laid out (`DockLayout.keepClear`). */
export interface DockKeepClearLayout {
  /** Stage px, inside its region. */
  readonly rect: Rect;
  readonly for: "all" | "floats";
  readonly id?: string;
}

export interface DockState {
  /** The window's inner rect. */
  readonly stage: Rect;
  readonly edges: readonly DockEdge[];
  readonly items: Readonly<Record<string, DockItem>>;
  /** Stacking order: the last is on top. */
  readonly floats: readonly DockFloat[];
  /** The kinds that may float. Deny by default. */
  readonly floatKinds: readonly Kind[];
  /**
   * Rects the state keeps clear of (a title the host draws itself, a status line): by default floats and drop targets
   * both; an entry with `for: "floats"` (a spine drawn over a column) only floats. See {@link KeepClear}. An entry
   * with a `region` is anchored to the layout ({@link AnchoredKeepClear}): `solve` resolves it into
   * `DockLayout.keepClear`, and every reader takes it from the layout it names.
   */
  readonly keepClear?: readonly (KeepClear | AnchoredKeepClear)[];
  /** Spots where a release cancels: `targets` gives a `none` target over each. */
  readonly blocked?: readonly Rect[];
  /** Per side (left, right): what a new column is made from. A side without one gets no new columns. */
  readonly columns?: Partial<Record<"left" | "right", ColumnTemplate>>;
  /** Per side (left, right): what a dynamic vertical toolbar bar is made from. A side without one gets no dynamic side bars. */
  readonly sideBars?: Partial<Record<"left" | "right", SideBarTemplate>>;
  /** Per side (left, right): its rail. A side without one keeps folded columns as columns. */
  readonly rails?: Partial<Record<"left" | "right", RailSpec>>;
  /**
   * Per side (left, right): how its rails show their items (default `"titles"`). It covers every rail on the side: a
   * column drawn as a rail (nothing in it sets its width) and the side's rail strip (`rails`). `"titles"` offers the
   * items' title rail forms (`StackForm.title`), each stepping down to its tile by the ladder when the rail runs short;
   * `"icons"` passes them over, so every item shows its tile. An item with no title form shows its tile either way. A
   * side needs no `rails` entry to have a mode: a column drawn as a rail reads it too. `storeDockState` keeps it.
   */
  readonly railModes?: Partial<Record<"left" | "right", RailMode>>;
  /**
   * Per item kind: how it drops into a side's rail ({@link RailDropPolicy}), keyed by the state's own kind strings.
   * Tuning one kind never changes another; a kind left out keeps the rail targets it had.
   */
  readonly railDrop?: Readonly<Partial<Record<Kind, RailDropPolicy>>>;
  /**
   * `"end"`: no drop changes an item's collapsed state. For an item arriving from elsewhere, collapsed titles are one
   * drop place over their whole length, their tiles included, after the last member: a column drawn as a rail, or on a
   * side with a declared `rails` entry the rail itself (the end of its last folded column). An open item opens that
   * column at full size, a collapsed one becomes the last tile. A tile keeps its place among its own rail's tiles. No
   * rail drop strip (`railDrop`) is offered, and on a declared rail no stop folds an open item. Absent: as before. A
   * declaration, like `zoneAccepts`: never stored.
   */
  readonly foldedColumnDrop?: "end";
  /**
   * The cap: the most columns (`isSideColumn`) a side may hold, as `sideColumnCap` reads it (every reader goes through
   * it). A side never gains a column past its cap. The count is the columns the side would hold if the dragged item were
   * dropped on another side: a folded column counts, a declared column edge counts, empty or not, and a column the lift
   * empties does not, unless it is declared. A drag offers a new-column line on a side exactly when that count is below
   * the cap; on a full side an item goes into one of its columns (by its gaps) or nowhere on that side, and a rail stop
   * there is offered only where it puts the item into a column that exists. No change function makes a column past the
   * cap from a state within it. The layout draws what the state holds: lowering the cap merges nothing, and a host that
   * lowers it calls `mergeSideColumns`, as it does when it reads a stored layout. A host declares no more column edges on
   * a side than its cap.
   *
   * Absent or `Infinity`: no cap, as before. A whole number of 1 or more: itself. Any other number: rounded down, never
   * below 1 (a cap computed from a width: 0 reads as 1, 2.5 as 2). Not a number: 1. Nothing throws.
   *
   * `"one"`: 1. **Deprecated:** declare `1`; `"one"` is removed in the first breaking release after hosts declare a
   * number. A declaration, like `foldedColumnDrop`: never stored.
   */
  readonly sideColumns?: number | "one";
  /**
   * The panels that give way last, by id. A column holding one neither shrinks nor folds while a column holding
   * none can still give way; within each group the give-way order is unchanged. Ids not in the state are ignored.
   * Absent or empty: as before. A declaration: never stored.
   *
   * A column holds a declared panel as it holds a kept item: one of the items it shows is one (a column with a
   * declared panel and an undeclared one is in the last group). The columns that can't give way (an anchor, a side
   * toolbar bar or compact rail, a static edge without `giveWay`, a column folded whole by hand, and a column that
   * shows no item) never hold the last group open.
   * Both sides are one group. Width only: bars give way by height as before.
   */
  readonly givesWayLast?: readonly string[];
  /**
   * `"nearest"`: a bar's zones (start, center, end) meet halfway between the landing rects either side of each boundary,
   * so the pointer picks the zone whose landing is nearest it. Absent: at thirds of the bar's length (each boundary moved
   * past the cards seen beside it, as now). A declaration, like `foldedColumnDrop`: never stored. It moves each zone's
   * extent, so it changes which zone a pointer picks among `targets()` (the hit areas a drag intent reads), and, since a
   * zone left with no room gets no drop, which of a bar's drops exist and where its refused stretches lie. Under a
   * landing model `lanes()` cuts between spots by their landings, not by zones: there it changes which spots and
   * refused stretches a bar has, never the rule that cuts between spots (the cuts follow whichever spots exist).
   */
  readonly barZones?: "nearest";
  /**
   * The least the content may be. While the content is narrower than `width`, columns give way a tier at a time: first
   * the columns holding no panel the host declared last (`givesWayLast`), then the ones that do. Within a tier the
   * columns shrink toward their minimum, then fold whole into their side's rail: unkept before kept, the one whose
   * newest use is oldest first, the outer first, the left first. Under `height`, a `content-short` note.
   *
   * `chromeWidth` (optional, px, at most `width`): a lower floor for chrome. The side edges that hold toolbars, not
   * panels (compact rails and side toolbar bars, `isSideBar`), may take the content down to it while the columns keep
   * their width. A static compact rail or side toolbar bar counts only where its side has a column template or a declared rail
   * to tell it from a panel column (`isSideBar`): dynamic `sideBar: true` edges always satisfy `isSideBar`; on a side with neither and no `sideBar: true`, a static bar is not chrome and gets no floor benefit.
   * A floor of 0 or less lets chrome take all the content. The columns only move aside: a toolbar rail added at an edge
   * narrows the content, not the column. Below the floor a
   * column shrinks, then folds, as without it. The columns alone still leave `width`. Chrome within that allowance is
   * quiet: a content it narrows between the two floors carries no `content-narrow`, and `columnRoom` stays true, so a
   * toolbar rail never flips a host to its narrow layout. `content-narrow` fires when the columns' own need takes the
   * content under `width` (its `min`: `width` less what chrome takes within the allowance), or once it is under the
   * floor. Width only: bars give way by `height` as before.
   */
  readonly contentMin?: { readonly width: number; readonly height: number; readonly chromeWidth?: number };
  /**
   * How a column folded by hand shows (default `"bar"`): `"bar"` sends it to its side's rail; `"ride"` draws each of its
   * members as a title bar over the first open column of its side (stacked, in zone order), at that column's width,
   * taking no width of their own.
   */
  readonly handFold?: "bar" | "ride";
  /**
   * Space kept clear inside the stage's edges, px (default 0 each). Floats are clamped into the stage less its left and
   * right (the stage's full height), and shrunk to fit that region when larger.
   */
  readonly inset?: { readonly top?: number; readonly right?: number; readonly bottom?: number; readonly left?: number };
  /**
   * When `inset` applies (default `"always"`): `"docked"` keeps it only while a panel is docked beside the content (an
   * open panel column or a rail showing panels: a left or right edge that takes something, with an item that isn't
   * closed or fixed and whose first column form is `open`, `header` or `rail`; the item's `countsAsDocked` overrides
   * that either way: `false` for a side strip that only moves the content aside, `true` to count an item of another
   * form). Bars, toolbar groups and an anchor never count, wherever they sit; with no panel there, the content is the
   * whole stage.
   */
  readonly insetWhen?: "always" | "docked";
  /** Space after each left or right edge and each rail that takes room, toward the content, px (default 0). */
  readonly gutter?: number;
}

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

/** A drop strip's depth inside the content while an edge is empty, px. */
export const DEFAULT_STRIP = 24;
/** A gap's hit over an open item's body (a panel): a band this many px around the gap's insertion line. */
export const DEFAULT_HIT_BAND = 24;
/** A float's size when neither the item nor the call gives one, px. */
export const DEFAULT_FLOAT_SIZE: Size = { width: 280, height: 360 };
