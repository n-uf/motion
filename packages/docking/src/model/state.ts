/** The dock state: one whole window as plain data, and the rects its floats and drop zones keep clear of. */
import type { Rect, Side } from "@n-uf/placement";
import type { ColumnTemplate, DockEdge, RailDropPolicy, RailMode, RailSpec, SideBarTemplate } from "./edge";
import type { DockFloat, DockItem, Kind } from "./item";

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
   * closed or fixed and whose first column form is a panel's (`formPanel`: `open`, `header` or `rail`); the item's `countsAsDocked` overrides
   * that either way: `false` for a side strip that only moves the content aside, `true` to count an item of another
   * form). Bars, toolbar groups and an anchor never count, wherever they sit; with no panel there, the content is the
   * whole stage.
   */
  readonly insetWhen?: "always" | "docked";
  /** Space after each left or right edge and each rail that takes room, toward the content, px (default 0). */
  readonly gutter?: number;
}
