/** An edge: a bar or a column along a side of the stage, the templates new ones are made from, and a side's rails. */
import type { Side } from "@n-uf/placement";
import type { CrossLimits } from "@n-uf/placement/stack";
import type { Kind, Zone } from "./item";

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
