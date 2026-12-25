/**
 * `solve(state, { previous })`: the whole window's layout from one state.
 *
 * 1. **The cut.** Reserved edges cut the stage from the outside in: first the full-span bars (top, then bottom, each
 *    by ring), across the stage's whole width; then the columns (left, then right, by ring), down the height the full
 *    bars left; then the `between` bars, across the width the columns left. What remains is `content`. Overlay edges
 *    are cut the same way from a copy of the content, so they lie over it without shortening it; an overlay bar
 *    with `span: "full"` set by name runs across the full bars' width, over the columns too, at the content's top or
 *    bottom.
 * 2. **Each edge is a stack** (`fitStack`): a column along the height it gets, a bar along the width, with each item's
 *    `forms.column` or `forms.row`. Items are taken in zone order (start, center, end); `fixed` items keep their form;
 *    closed items take no room. In a column, group forms take their own width (`ownCross`). The edge's thickness is
 *    the stack's cross size; an edge with nothing in it takes none.
 * 3. **Rail and size.** A column in which nothing sets the width is a rail: its items with a `rail` form are re-solved
 *    in it and listed as `tabs` (closed ones too with `railShowsClosed`). Otherwise, with `DockEdge.size`, the column is
 *    re-solved at the user's size, clamped to `[max(cross.min, the widest open setter's cross.min), cross.max]`.
 * 4. **Zones.** When the items leave spare length (nothing grows), start items pack from the start, end items from the
 *    end (before the » entry) and center items sit centered on the edge's middle, moved only as far as they must to
 *    stay between the other two zones. On a bar (an edge that keeps lengths), a movable item in a form that grows takes
 *    the free span: the zones are laid with every growing item at its natural length, then each free stretch goes to
 *    the movable growers in the zones beside it (`zoneStarts` in `./draft`).
 * 5. **Floats** are fitted inside the stage, clear of every docked item (fixed ones and » entries included), every bar
 *    and the chrome rects (`fitFloat`): the fixed ones, and the ones anchored to the content (`AnchoredKeepClear`),
 *    resolved once here, with the edges and the content final (`./keep-clear`). An anchored float sits flush
 *    with that side or corner of `content` first, and keeps clear of every float with a rect of its own and of the
 *    anchored floats floated before it (`since`, then id) too, where room exists; the stacking order plays no part, so
 *    `raiseFloat` reshapes nothing. A float with `from` over 0 is its bar: its form's natural length along its
 *    `orient`, its other size kept.
 *
 * 6. **Dynamic columns** (`DockEdge.column`, on a side with `DockState.rails[side]`): while the content is narrower than
 *    `contentMin.width` (after `inset` and a `gutter` after each side edge and rail), they give way a tier at a time:
 *    first the columns holding no panel the host declared last (`givesWayLast`), then the ones that do. Within a tier
 *    they shrink toward their minimum (the edge's `cross.min` and the widest open setter's), then fold whole into their
 *    side's one rail, unkept before kept, the oldest newest use first, the outer first, the left first. A column whose
 *    members are all folded by hand goes to the rail too, or with `handFold: "ride"` and one member it rides as a title
 *    bar over the side's first open column, at its width, taking none. The rail lies just outside the side's first
 *    column, its segments (each member's `rail` form) in ring order.
 * 7. **Bars by height** (`DockEdge.giveWay` on a top or bottom bar): while the content is shorter than `contentMin.height`
 *    (overlay bars counted), those bars shrink across toward their minimum, then fold one by one to their items' next
 *    form that fits across; the state is laid out again under the caps this gives each bar (`barGiveWay`).
 *
 * `previous` (the layout before) gives each edge's fits to `fitStack` as `previous`, so a change of ages alone (a press)
 * changes no rect; columns folded or shrunk by give-way stay so while the content still fits, and room coming back
 * unfolds them in the reverse of give-way order. Pure: the same state always lays out the same.
 *
 * The phases live beside this file: `order` (the laying order), `edge` (one edge's stack), `draft` (drawing an edge),
 * `bars`, `bar-giveway` (bars by height), `insets`, `sides`, `columns` (give-way), `rails` (folded columns), `floats`
 * and `notes`. A layout is plain data and says all a later solve needs: nothing is remembered about the object itself, so
 * a cloned or stored layout reads as the one it was made from.
 */
import { rect, type Rect } from "@n-uf/placement";
import { keepClearFor, viewOf } from "../helpers";
import { checkEdgeIds } from "../ids";
import type { DockState, DockLayout, DockNote, SolveOptions } from "../model";
import { barGiveWay } from "./bar-giveway";
import { cutEdge } from "./bars";
import { createDraft, type StackInputs } from "./draft";
import { layFloats } from "./floats";
import { resolveKeepClear } from "./keep-clear";
import { insetOf, insideInset } from "./insets";
import { contentNotes } from "./notes";
import { finite, isSide, px } from "./order";
import { laySides } from "./sides";

export { layKeys, pushes, type LayKey } from "./order";

/** A solve with the stack inputs its layout was fitted from (internal: an input holds a function, so it is no layout's). */
interface Solved {
  readonly layout: DockLayout;
  readonly inputs: StackInputs;
}

export function solve(given: DockState, options: SolveOptions = {}): DockLayout {
  return solveWithInputs(given, options).layout;
}

/** `solve`, with the input each edge's and each side rail's stack was fitted from: what a divider verb re-solves. */
export function solveWithInputs(given: DockState, options: SolveOptions = {}): Solved {
  checkEdgeIds(given);
  // A hidden edge is not part of the window: the layout is the shown state's, its items placed nowhere, or in the edge
  // its `showIn` names.
  const { view: shown, ignored } = viewOf(given);
  const lay = (caps: ReadonlyMap<string, number>, gave: readonly DockNote[] = []): Solved => layOut(shown, options, caps, gave);
  const first = lay(new Map());
  const way = barGiveWay(shown, first.layout, (caps) => lay(caps).layout);
  const { layout, inputs } = way ? lay(way.caps, way.notes) : first;
  return { inputs, layout: ignored.length === 0 ? layout : { ...layout, notes: [...layout.notes, ...ignored.map((edge): DockNote => ({ code: "show-in-ignored", edge }))] } };
}

/** `area`'s top and height on `over`'s left and width. */
const withHeightOf = (area: Rect, over: Rect): Rect => rect(over.x, area.y, over.width, area.height);

/** One pass of the layout under height give-way's `caps`, its notes (`gave`) before the content's. */
function layOut(given: DockState, options: SolveOptions, caps: ReadonlyMap<string, number>, gave: readonly DockNote[]): Solved {
  const d = createDraft(given, options, caps);
  const { state, order } = d;
  const stage = rect(finite(state.stage.x, 0), finite(state.stage.y, 0), px(state.stage.width), px(state.stage.height));
  const { inset, docked } = insetOf(d);
  const reserved = order.filter((e) => e.mode !== "overlay");
  // A full top or bottom bar outside the inset lies at the window's edge, full width; the inset follows it.
  const outsideBar = (e: (typeof order)[number]): boolean => !isSide(e) && e.span !== "between" && e.outsideInset === true;
  let outer = stage;
  for (const e of reserved) if (outsideBar(e)) outer = cutEdge(d, e, outer, true);
  let area = insideInset(outer, inset);
  for (const e of reserved) if (!isSide(e) && e.span !== "between" && !outsideBar(e)) area = cutEdge(d, e, area, true);
  // The width the full bars run across, before the columns: an overlay bar with `span: "full"` lies over the columns too.
  const wide = area;
  area = laySides(d, reserved.filter(isSide), area, { inset, gutter: px(state.gutter), docked, outer });
  for (const e of reserved) if (!isSide(e) && e.span === "between") area = cutEdge(d, e, area, true);
  const content = area;
  let over = content;
  for (const e of order) {
    if (e.mode !== "overlay") continue;
    // An overlay bar lies over the content unless it asks for the full width by name: one with no `span` keeps the
    // content's width, as it always has.
    if (isSide(e) || e.span !== "full") over = cutEdge(d, e, over, true);
    // `span: "full"`: across the full bars' width (the window's, with `outsideInset`), over the content's height left so
    // far.
    else {
      const across = e.outsideInset === true ? outer : wide;
      over = withHeightOf(cutEdge(d, e, rect(across.x, over.y, across.width, over.height), true), over);
    }
  }
  for (const n of gave) {
    d.notes.push(n);
    if (n.code === "bar-shrunk" && d.edges[n.edge]) d.edges[n.edge] = { ...d.edges[n.edge]!, shrunk: true };
  }
  contentNotes(d, content);
  // The anchored keep-clear rects: once, here, with the edges and the content final, before the floats.
  const keepClear = resolveKeepClear(state, content);
  const floats = layFloats(d, stage, content, inset, keepClearFor(state, { keepClear }, "floats"));
  const { items, edges, rails, railPlaces, columnRoom, notes, inputs } = d;
  return { inputs, layout: { items, edges, content, floats, rails, railPlaces, ...(columnRoom !== undefined ? { columnRoom } : {}), ...(keepClear ? { keepClear } : {}), notes } };
}
