/**
 * The panel gestures P1 to P9 (and their variants) as rows, on window A with the left and right columns 300 px
 * wide (stored sizes): Pages above Annotations in the left column, Findings in the right, all open, 1120 x 800. P10 on:
 * ./rows-float-gestures.
 *
 * An app's drag steps map onto the gesture grammar like this: `lift(id)` is a `press` and a `move` (a `move` with a place
 * lifts); `to(target)` is a `move` to a `place`; `toPoint` a `move` to a `point`; `hold` a `hold`; `drop` a `release`;
 * `escape` a `key` Escape; `press(id)` a `press` and a `release`; `scroll(dy)` a `scroll`; the commands are `click`s on
 * the item's controls (`close`, `open`, `float`, `dock`) or on a "Move to ›" row (`place`). A negative expectation ("no
 * target is offered here") is a `move` to a point and a layout with no slot: the held item is out of the layout.
 */
import { rect as r } from "@n-uf/placement";
import type { DockState } from "../index";
import { g } from "./gestures";
import type { CaseRow } from "./types";
import { form } from "./world";
import { WINDOW_A, WINDOW_B, winState, type WinSpec } from "./windows";

/** Window A at the size the rows play it. */
export const win = (o: Parameters<typeof winState>[1] = {}): DockState => winState(WINDOW_A, { size: 300, ...o });

/**
 * The widest stage at which a window's left column (one card) no longer fits beside the content and the right rail:
 * padding, the card's least width, the gaps, `contentMin` and the rail, less a step. P9's width is the least of A's and
 * B's, so its column folds into the rail in either window (a host plays the row at its own window's numbers).
 */
const foldsBelow = (w: WinSpec): number => 2 * w.pad + w.card.min + 2 * w.gap + w.contentMin.width + w.rail;
const BOTH_RAILS_W = Math.min(foldsBelow(WINDOW_A), foldsBelow(WINDOW_B)) - 12;

/** A fixed status line across the bottom, 8 px: it takes groups, so a panel dragged over it is refused there. */
function withStatusBar(s: DockState): DockState {
  return {
    ...s,
    edges: [...s.edges, { id: "statusbar", side: "bottom", ring: 0, span: "full", accepts: ["group"], items: ["status"], cross: { min: 8, max: 8, rail: 8 } }],
    items: { ...s.items, status: { id: "status", kind: "title", used: 0, fixed: true, forms: { row: [form("row", 80, 160, 8, { grows: true })] } } },
  };
}

const RIGHT_EDGE = 1108;
/**
 * Past a column's outer edge, in the window's 12 px inset: the rail stop holds the outer 10 px from the window's edge,
 * so the new column's line is reached 1 px past the column (11 px from the window's edge).
 */
const LINE_OUT = 1;

export const PANEL_GESTURE_ROWS: readonly CaseRow[] = [
  {
    id: "P1-lift-follows-and-nothing-reflows",
    title: "Lifting: the slot is the target's rect and nothing else moves",
    expect: "While Annotations is held over a gap, one slot shows and it is the rect Annotations gets after the drop; everything else is drawn where the drop leaves it.",
    group: "gestures",
    state: win(),
    gestures: [g.press("annotations"), g.to(g.gap("right-0", 1)), g.hold()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 800) }, findings: { rect: r(808, 0, 300, 394) }, annotations: { edge: "right-0", rect: r(808, 406, 300, 394) } }, columns: { left: [["pages"]], right: [["findings", "annotations"]] } },
    expectDom: [
      { attr: { "data-drag-session": "panel" }, note: "the root says a panel is dragged" },
      { select: "[data-drag-held]", count: 1, note: "the held item" },
      { select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "gap:right-0:start:1" }, note: "one slot, on the target" },
    ],
  },
  {
    id: "P2-drop-into-another-column-at-a-position",
    title: "Drop into another column at a position",
    expect: "Dropped on the end gap of the right column, Annotations lands there, on the rect the slot showed.",
    group: "gestures",
    state: win(),
    gestures: g.drag("annotations", g.gap("right-0", 1)),
    checkpoints: [{ at: 2, layout: { items: { pages: { rect: r(12, 0, 300, 800) }, findings: { rect: r(808, 0, 300, 394) }, annotations: { edge: "right-0", rect: r(808, 406, 300, 394) } } }, note: "the slot" }],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 800) }, findings: { rect: r(808, 0, 300, 394) }, annotations: { edge: "right-0", rect: r(808, 406, 300, 394) } }, columns: { left: [["pages"]], right: [["findings", "annotations"]] } },
  },
  {
    id: "P3-restore-pages-above-annotations",
    title: "Restore Pages above Annotations",
    expect: "Pages moved to the right column and dropped back on the left column's top gap is above Annotations again, as it began.",
    group: "gestures",
    state: win(),
    gestures: [...g.drag("pages", g.gap("right-0", 1)), ...g.drag("pages", g.gap("left-0", 0))],
    checkpoints: [{ at: 3, layout: { columns: { left: [["annotations"]], right: [["findings", "pages"]] }, items: { annotations: { rect: r(12, 0, 300, 800) }, pages: { rect: r(808, 406, 300, 394) } } }, note: "after the first drop" }],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
  },
  {
    id: "P4-escape-cancels",
    title: "Escape cancels",
    expect: "Escape during a drag changes nothing: the state is as it was, and no slot or held marker remains.",
    group: "gestures",
    state: win(),
    gestures: [g.press("annotations"), g.to(g.gap("right-0", 0)), g.hold(), g.escape()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
    expectDom: [
      { at: 2, select: "[data-drag-slot]", count: 1, note: "the slot while held" },
      { select: "[data-drag-slot]", count: 0, note: "no slot after Escape" },
      { select: "[data-drag-held]", count: 0, note: "no held marker after Escape" },
      { attr: { "data-drag-session": null }, note: "the session is over" },
    ],
  },
  {
    id: "P5-own-place-is-a-no-op",
    title: "Over its own place is a no-op",
    expect: "Lifted and let go over its own place, an item changes nothing, shows no slot and is never floated.",
    group: "gestures",
    state: win(),
    gestures: [g.press("annotations"), g.to(g.home), g.hold(), g.release()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
    expectDom: [{ at: 2, select: "[data-drag-slot]", count: 0, note: "no slot over its own place" }],
  },
  {
    id: "P5-gap-beside-it",
    title: "The gap beside it is its own place",
    expect: "The gap just below Annotations in its own column is its own place (home's tile, over Annotations itself): a release there changes nothing.",
    group: "gestures",
    state: win(),
    gestures: [g.press("annotations"), g.to(g.home), g.release()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
  },
  {
    id: "P5-neighbour-half-facing-it",
    title: "Over a neighbor's body there is no gap",
    expect: "Annotations let go over Pages' body, away from its edges, finds no gap (over a panel's body a gap is a band around a boundary), so it falls through to the float target: it floats, where the pointer let go, over Pages (the clear place beside Pages would put the pointer off it, so it lies at the hand). The older rule \"the neighbor half that faces it is its home\" no longer holds. This assumes the default `hitBand` (an open panel's body is no drop place): a host whose columns use `hitBand: \"middle\"` gets card halves there, and skips or marks this row.",
    group: "gestures",
    requires: { hitBand: "default" },
    state: win(),
    gestures: [g.press("annotations", { x: 20, y: 10 }), g.at(160, 200), g.hold(), g.release()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 800) }, annotations: { floating: true, rect: r(140, 190, 280, 360) } }, floats: ["annotations"], columns: { left: [["pages"]], right: [["findings"]] } },
  },
  {
    id: "P6-new-outer-column-from-outside",
    title: "A new outer column, reached from the content",
    expect: "Annotations held over the pages (the float) and then moved to the new outermost right column's line (aimed by its place, so it holds with or without a rail strip) makes the outermost column, on the slot's rect.",
    group: "gestures",
    state: win(),
    gestures: [g.press("annotations"), g.at(560, 400), g.hold(), g.to(g.column("right", 0)), g.hold(), g.release()],
    checkpoints: [{ at: 4, layout: { items: { pages: { rect: r(12, 0, 220, 800) }, annotations: { edge: "right-1", rect: r(888, 0, 220, 800) }, findings: { edge: "right-0", rect: r(576, 0, 300, 800) } }, columns: { left: [["pages"]], right: [["annotations"], ["findings"]] }, notes: { has: ["column-shrunk"] } }, note: "the preview" }],
    expectLayout: { items: { pages: { rect: r(12, 0, 220, 800) }, annotations: { edge: "right-1", rect: r(888, 0, 220, 800) }, findings: { edge: "right-0", rect: r(576, 0, 300, 800) } }, columns: { left: [["pages"]], right: [["annotations"], ["findings"]] }, notes: { has: ["column-shrunk"] } },
  },
  {
    id: "P6-outer-line-at-11-px",
    title: "With no rail strip, 11 px from the window's edge is the new-column line",
    expect:
      "Precondition: no rail drop strip (the state's `railDrop` as given: none), so the rail's own stop owns the window's outer 10 px. Let go 1 px outside the right column's outer edge (11 px from the window's edge), at 5%, 50% or 95% of the stage's height, Annotations makes the outermost column.",
    group: "gestures",
    state: win(),
    requires: { railDrop: "state" },
    gestures: [g.press("annotations"), g.at(RIGHT_EDGE + LINE_OUT, 40), g.hold(), g.at(RIGHT_EDGE + LINE_OUT, 400), g.hold(), g.at(RIGHT_EDGE + LINE_OUT, 760), g.hold(), g.release()],
    checkpoints: [2, 4, 6].map((at, i) => ({ at, layout: { items: { annotations: { edge: "right-1", rect: r(888, 0, 220, 800) } }, columns: { right: [["annotations"], ["findings"]] } }, note: ["5%", "50%", "95%"][i] })),
    expectLayout: { items: { pages: { rect: r(12, 0, 220, 800) }, annotations: { edge: "right-1", rect: r(888, 0, 220, 800) }, findings: { edge: "right-0", rect: r(576, 0, 300, 800) } }, columns: { left: [["pages"]], right: [["annotations"], ["findings"]] }, notes: { has: ["column-shrunk"] } },
  },
  {
    id: "P6-new-outer-column-from-inside",
    title: "A new outer column from inside the right column",
    expect: "The new column's line is also reachable from inside the column: Annotations over its outer edge makes the outermost column.",
    group: "gestures",
    state: win(),
    gestures: g.drag("annotations", g.column("right", 0)),
    expectLayout: { items: { pages: { rect: r(12, 0, 220, 800) }, annotations: { edge: "right-1", rect: r(888, 0, 220, 800) }, findings: { edge: "right-0", rect: r(576, 0, 300, 800) } }, columns: { left: [["pages"]], right: [["annotations"], ["findings"]] }, notes: { has: ["column-shrunk"] } },
  },
  {
    id: "P6-left-outer-edge",
    title: "A new outer column on the left",
    expect: "Findings let go on the new outermost left column's line (aimed by its place, so it holds with or without a rail strip) makes the outermost left column; the right side is then empty.",
    group: "gestures",
    state: win(),
    gestures: g.drag("findings", g.column("left", 0)),
    expectLayout: { items: { findings: { edge: "left-1", rect: r(12, 0, 220, 800) }, pages: { rect: r(244, 0, 300, 394) }, annotations: { rect: r(244, 406, 300, 394) } }, columns: { left: [["findings"], ["pages", "annotations"]], right: [] } },
  },
  {
    id: "P6-between-columns-line",
    title: "The line between two columns",
    expect: "Dropped on the new-column line at the inner end of the left side, Annotations makes a second left column.",
    group: "gestures",
    state: win(),
    gestures: g.drag("annotations", g.column("left", 1)),
    expectLayout: { items: { pages: { rect: r(12, 0, 220, 800) }, annotations: { edge: "left-1", rect: r(244, 0, 220, 800) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages"], ["annotations"]], right: [["findings"]] } },
  },
  {
    id: "P7-end-reach",
    title: "A drop just past the end of a stack is its end gap",
    expect: "A drop up to 24 px past the end of a stack is its end gap: Pages let go 14 px below the right column's last member goes last in it.",
    group: "gestures",
    state: win(),
    gestures: [g.press("pages"), g.at(958, 814), g.hold(), g.release()],
    expectLayout: { items: { annotations: { rect: r(12, 0, 300, 800) }, findings: { rect: r(808, 0, 300, 394) }, pages: { edge: "right-0", rect: r(808, 406, 300, 394) } }, columns: { left: [["annotations"]], right: [["findings", "pages"]] } },
  },
  {
    id: "P7-target-meets-a-refusal",
    title: "Where a target meets a refusal, the target wins",
    expect: "With an 8 px status line across the bottom (it takes no panels), Pages let go on the line where the right column's outer new-column line ends on the status line goes to a new outer right column: the refusal never takes a point a target holds, however small it is.",
    group: "gestures",
    state: withStatusBar(win()),
    gestures: [g.press("pages"), g.at(1098, 792), g.hold(), g.release()],
    expectLayout: { columns: { left: [["annotations"]], right: [["pages"], ["findings"]] } },
  },
  {
    id: "P7-past-a-refused-bar",
    title: "Past the window's edge beyond a refused bar, nothing is picked",
    expect: "With an 8 px status line across the bottom (it takes no panels), Findings held over the status line is refused there; moved on past the window's bottom edge (clamped onto it) it is over no drawn space: neither the refusal nor the float holds the window's edge, so nothing is picked and the drop commits nothing.",
    group: "gestures",
    state: withStatusBar(win()),
    gestures: [g.press("findings"), g.at(700, 796), g.hold(), g.at(700, 840), g.hold(), g.release()],
    checkpoints: [
      { at: 2, layout: { items: { findings: null } }, note: "over the status line: refused, the held panel out of the layout" },
      { at: 4, layout: { items: { findings: null } }, note: "past the window's edge: nothing picked" },
    ],
    expectLayout: { columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
  },
  {
    id: "P8-folded-bar-drags-like-a-card",
    title: "A folded bar drags like a card",
    expect: "Annotations folded by hand to a bar lifts and drops like a card: on the right column's top gap it lands first, still a bar, on the slot's rect.",
    group: "gestures",
    state: win({ from: { annotations: 1 } }),
    gestures: g.drag("annotations", g.gap("right-0", 0)),
    checkpoints: [{ at: 2, layout: { items: { pages: { rect: r(12, 0, 300, 800) }, annotations: { formKind: "header", edge: "right-0", rect: r(808, 0, 300, 30) }, findings: { rect: r(808, 42, 300, 758) } }, columns: { left: [["pages"]], right: [["annotations", "findings"]] } }, note: "the slot" }],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 800) }, annotations: { formKind: "header", edge: "right-0", rect: r(808, 0, 300, 30) }, findings: { rect: r(808, 42, 300, 758) } }, columns: { left: [["pages"]], right: [["annotations", "findings"]] } },
  },
  {
    id: "P9-rail-segment-on-its-own-rail",
    title: "A rail segment dropped on its own rail changes nothing",
    expect: "In a narrow window, a rail segment dropped on a rail stop (`rail:<side>:<ring>`) of its own side, even below the last segment, is home: it never splits the rail, reorders it or opens a column. It moves among its own column's tiles only through that column's gaps (`gap:<edge>:<zone>:<at>`).",
    group: "gestures",
    state: win({ width: 700 }),
    gestures: g.drag("annotations", g.rail("left")),
    expectLayout: { items: { pages: { rail: "left", rect: r(12, 0, 32, 32) }, annotations: { rail: "left", rect: r(12, 32, 32, 32) }, findings: { rect: r(388, 0, 300, 800) } }, rails: { left: ["pages", "annotations"], right: [] }, columns: { right: [["findings"]] } },
  },
  {
    id: "P9-to-the-other-rail",
    title: "A rail segment docks folded on the other rail",
    expect: `At ${BOTH_RAILS_W} px (narrow enough for both windows, A and B) the left column is folded by width into the left rail (Pages and Annotations), and Findings is folded by hand into the right rail, so both rails show. Annotations dropped on the right rail docks folded there, as a segment before Findings; Pages stays in the left rail.`,
    group: "gestures",
    requires: { rails: ["left", "right"] },
    state: win({ width: BOTH_RAILS_W, from: { findings: 1 } }),
    gestures: g.drag("annotations", g.rail("right")),
    expectLayout: { items: { pages: { rail: "left", rect: r(12, 0, 32, 32) }, annotations: { rail: "right", folded: "hand", rect: r(BOTH_RAILS_W - 44, 0, 32, 32) }, findings: { rail: "right", rect: r(BOTH_RAILS_W - 44, 32, 32, 32) } }, rails: { left: ["pages"], right: ["annotations", "findings"] } },
  },
];
