/**
 * The panel gestures P10 to P16 as rows, on window A as in ./rows-panel-gestures (whose grammar they follow): floats, a
 * press that is no use, kinds, opening and docking again, and the stops for the keyboard. P16: the window's edges, on a
 * flush window B.
 */
import { rect as r } from "@n-uf/placement";
import type { DockState } from "../index";
import { g } from "./gestures";
import { win } from "./rows-panel-gestures";
import type { CaseRow } from "./types";
import { form } from "./world";
import { WINDOW_B, winState } from "./windows";

/** A flush window (window B), 1440 x 900, hand folds riding: the window-edge rows (P16). */
const FLUSH_W = 1440;
const flush = (): DockState => winState(WINDOW_B, { width: FLUSH_W, height: 900, handFold: "ride" });

/** A fixed window title bar across the top, 28 px (a title that shrinks to 80 and grows). */
function withTitle(s: DockState): DockState {
  return {
    ...s,
    edges: [{ id: "titlebar", side: "top", ring: 0, span: "full", accepts: ["group"], items: ["window-title"], cross: { min: 28, max: 28, rail: 28 } }, ...s.edges],
    items: { ...s.items, "window-title": { id: "window-title", kind: "title", used: 0, fixed: true, forms: { row: [form("row", 80, 160, 28, { grows: true })] } } },
  };
}

/** A bar of tools across the bottom, 28 to 60 px: it takes groups only, and its one group can be lifted. */
function withToolsBar(s: DockState): DockState {
  return {
    ...s,
    edges: [...s.edges, { id: "tools-bar", side: "bottom", ring: 0, span: "full", accepts: ["group"], items: ["tools"], cross: { min: 28, max: 60 } }],
    items: { ...s.items, tools: { id: "tools", kind: "group", used: 0, forms: { row: [form("stacked", 60, 120, 28), form("icons", 40, 40, 28), form("menu", 0, 0, 0)] } } },
  };
}

export const FLOAT_GESTURE_ROWS: readonly CaseRow[] = [
  {
    id: "P10-float-keeps-its-place-and-last-size",
    title: "A float keeps its place and last size",
    expect: "Floated from the menu, Annotations leaves its column and floats at the content's top-right corner at its last float size; scrolling never moves it.",
    group: "gestures",
    state: { ...win(), items: { ...win().items, annotations: { ...win().items.annotations!, floatSizes: { column: { width: 300, height: 440 } } } } },
    gestures: [g.click("annotations", "float"), g.scroll(600)],
    expectLayout: { items: { annotations: { floating: true, edge: null, rect: r(496, 0, 300, 440) }, pages: { rect: r(12, 0, 300, 800) } }, floats: ["annotations"], columns: { left: [["pages"]] } },
    // Only a page can show that the float didn't scroll with the pages: it measures where the float is drawn.
    expectDom: [{ at: 1, item: "annotations", count: 1, rect: r(496, 0, 300, 440), note: "the float is drawn where it was after the scroll" }],
  },
  {
    id: "P10-float-moves-by-the-pointer",
    title: "A float moves by exactly the pointer's distance",
    expect: "A float lifted and let go 40 px to the right lands exactly 40 px to the right.",
    group: "gestures",
    state: win({ floats: [{ id: "annotations", rect: r(400, 100, 300, 440) }], columns: { left: [["pages"]], right: [["findings"]] } }),
    // Pressed at (50, 20) in the float; the pointer then moves from (450, 120) to (490, 120): 40 px right, no vertical move.
    gestures: [g.press("annotations", { x: 50, y: 20 }), g.at(490, 120), g.hold(), g.release()],
    expectLayout: { items: { annotations: { floating: true, rect: r(440, 100, 300, 440) } } },
  },
  {
    id: "P10-float-lands-where-held",
    title: "A float lands where the pointer lets go, as it was held",
    expect: "A float let go over the middle of the pages area lands at the pointer minus where it was held, inside the stage.",
    group: "gestures",
    state: win({ floats: [{ id: "annotations", rect: r(400, 100, 300, 440) }], columns: { left: [["pages"]], right: [["findings"]] } }),
    gestures: [g.press("annotations", { x: 50, y: 20 }), g.at(560, 400), g.hold(), g.release()],
    expectLayout: { items: { annotations: { floating: true, rect: r(508, 360, 300, 440) } } },
  },
  {
    id: "P11-a-float-never-covers-chrome",
    title: "A float never covers chrome",
    expect: "Annotations let go just under the title bar, where its grab would put its top over the bar, lands below it, clear of every bar, and the slot never covers the title.",
    group: "gestures",
    state: withTitle(win()),
    // (600, 32): 4 px under the title bar; the grab (10 px down) would put the float's top at 22, over the bar.
    gestures: [g.press("annotations", { x: 20, y: 10 }), g.at(600, 32), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { annotations: { floating: true, rect: r(528, 28, 280, 360) }, "window-title": { rect: r(12, 0, 1096, 28) }, pages: { rect: r(12, 28, 300, 772) } } }, note: "the preview, below the title bar" }],
    expectLayout: { items: { annotations: { floating: true, rect: r(528, 28, 280, 360) }, "window-title": { rect: r(12, 0, 1096, 28) }, pages: { rect: r(12, 28, 300, 772) } } },
  },
  {
    id: "P11-big-stored-float-is-clamped",
    title: "A big stored float is clamped on read and still draggable",
    expect: "A stored float larger than the stage is drawn inside it, and lifting it still offers every drop target and shows a slot.",
    group: "gestures",
    state: win({ floats: [{ id: "annotations", rect: r(0, 0, 1300, 1000) }], columns: { left: [["pages"]], right: [["findings"]] } }),
    gestures: [g.press("annotations"), g.to(g.gap("left-0", 1)), g.hold()],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { edge: "left-0", rect: r(12, 406, 300, 394) } } },
    expectDom: [{ select: "[data-drag-slot][data-drag-target]", count: 1, note: "a slot is shown" }],
  },
  {
    id: "P12-a-press-is-no-use",
    title: "A press is no use",
    expect: "A press on a header or grip, with no drag, reshapes nothing: no column swaps width, no fold changes.",
    group: "gestures",
    state: win({ width: 870 }),
    gestures: [g.press("pages"), g.release(), g.press("findings"), g.release()],
    expectLayout: { items: { pages: { rect: r(12, 0, 220, 394) }, annotations: { rect: r(12, 406, 220, 394) }, findings: { rect: r(576, 0, 282, 800) } }, notes: { hasNot: ["content-changed"] } },
  },
  {
    id: "P12b-a-press-is-no-use-by-the-stored-ages",
    title: "A press is no use, by the stored ages",
    expect: "A press on Pages' header, with no drag, changes no age: after a reload Pages is still the oldest, so in a narrow window it is the column that folds first, and the stored ages are as they began.",
    group: "gestures",
    // (624 px: narrow enough that a host whose Pages column has a smaller floor than this row's still needs the fold)
    state: win({ width: 624, columns: { left: [["pages"]], right: [["findings"]] } }),
    gestures: [g.press("pages"), g.release(), g.key("Reload")],
    expectLayout: { items: { pages: { rail: "left" }, findings: { formKind: "open", edge: "right-0" } }, rails: { left: ["pages"], right: [] } },
    expectStored: { items: { pages: { used: 1 }, findings: { used: 3 } } },
  },
  {
    id: "P13-kinds",
    title: "Targets by kind: a panel",
    expect:
      "Lifting a panel offers panel columns, rails, new-column lines and the float target, never a toolbar's gaps: over the tools bar it is refused (\"Can't go here\" at the pointer, nothing drawn on the bar), and a release there puts it back.",
    group: "gestures",
    state: withToolsBar(win()),
    gestures: [g.press("pages", { x: 20, y: 10 }), g.at(560, 780), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { pages: null, tools: { edge: "tools-bar", rect: r(12, 770, 120, 30) } }, order: { "tools-bar": ["tools"] } }, note: "refused: no target, the held item out of the layout" }],
    expectLayout: { items: { pages: { edge: "left-0", floating: false }, tools: { edge: "tools-bar", rect: r(12, 770, 120, 30) } }, order: { "tools-bar": ["tools"] }, columns: { left: [["pages", "annotations"]] } },
    expectDom: [
      { at: 2, select: "[data-drag-refusal]", count: 1, attr: { "data-drag-refusal": "refuse:tools-bar:start" }, note: "the bar's one refusal shows where the pointer is" },
      { at: 2, select: "[data-drag-slot]", count: 0, note: "no slot anywhere" },
    ],
  },
  {
    id: "P13-a-group-never-gets-panel-targets",
    title: "Targets by kind: a group",
    expect: "Lifting a group offers none of the panel columns, rails or the float (groups don't float here): held over a column, nothing is offered and no slot shows.",
    group: "gestures",
    state: withToolsBar(win()),
    gestures: [g.press("tools"), g.at(160, 200), g.hold()],
    // No target: the committed layout with Tools' place left empty, and nothing else moved (Pages stays 379 tall).
    expectLayout: { items: { tools: null, pages: { rect: r(12, 0, 300, 379) }, annotations: { rect: r(12, 391, 300, 379) }, findings: { rect: r(808, 0, 300, 770) } }, notes: { hasNot: ["content-changed"] } },
    expectDom: [{ select: "[data-drag-slot]", count: 0, note: "no slot for a group over a panel column" }],
  },
  {
    id: "P14-open-close-and-dock-at-default",
    title: "Close, open, and Dock at the default place",
    expect: "A closed item keeps its place; opening it puts it back where it was and never closes another; Float then Dock puts Pages above Annotations again.",
    group: "gestures",
    state: win(),
    gestures: [g.click("annotations", "close"), g.click("annotations", "open"), g.click("pages", "float"), g.click("pages", "dock")],
    checkpoints: [
      { at: 0, layout: { items: { annotations: null, pages: { rect: r(12, 0, 300, 800) } } }, note: "closed: out of the column" },
      { at: 1, layout: { items: { annotations: { rect: r(12, 406, 300, 394) }, pages: { rect: r(12, 0, 300, 394) } } }, note: "opened: back below Pages" },
      { at: 2, layout: { items: { pages: { floating: true, rect: r(516, 0, 280, 360) }, annotations: { rect: r(12, 0, 300, 800) } } }, note: "floated" },
    ],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
  },
  {
    id: "P14b-dock-after-a-column-id-is-reused",
    title: "Dock when a new column took a pruned column's id",
    expect:
      "Findings moved into the left column empties its right column, which goes; Pages opened in a new right column gets that column's id again. Dock then gives Findings its own column at the right side's outer end, as at the start, with Pages inside it: never a place beside Pages.",
    group: "gestures",
    state: win(),
    gestures: [g.moveTo("findings", g.gap("left-0", 2)), g.moveTo("pages", g.column("right", 0)), g.click("findings", "dock")],
    checkpoints: [{ at: 1, layout: { columns: { left: [["annotations", "findings"]], right: [["pages"]] } }, note: "Pages in a new right column" }],
    expectLayout: { columns: { left: [["annotations"]], right: [["findings"], ["pages"]] } },
  },
  {
    id: "P15-stops-for-the-keyboard",
    title: "Move to › stops",
    expect: "The places \"Move to ›\" offers for Annotations are, in this order: the left rail, a new column at the left side's outer end, the gap before Pages, a new column at its inner end, the right rail, a new column at the right side's inner end, the gaps before and after Findings, a new column at its outer end, and a float; each one moves Annotations there, and Dock puts it back.",
    group: "gestures",
    state: win(),
    gestures: [
      g.moveTo("annotations", g.column("left", 0)),
      g.click("annotations", "dock"),
      g.moveTo("annotations", g.gap("right-0", 0)),
      g.click("annotations", "dock"),
      g.moveTo("annotations", g.float),
      g.click("annotations", "dock"),
    ],
    checkpoints: [
      { at: 0, layout: { items: { annotations: { edge: "left-1", rect: r(12, 0, 220, 800) }, pages: { rect: r(244, 0, 220, 800) } } }, note: "a new column at the left side's outer end" },
      { at: 2, layout: { items: { annotations: { edge: "right-0", rect: r(808, 0, 300, 394) }, findings: { rect: r(808, 406, 300, 394) } } }, note: "before Findings" },
      { at: 4, layout: { items: { annotations: { floating: true, rect: r(516, 0, 280, 360) } } }, note: "the menu's Float: its last size, anchored to the content's top-right" },
    ],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
    expectStops: {
      item: "annotations",
      places: [
        { kind: "rail", side: "left", ring: 0 },
        { kind: "column", side: "left", ring: 0 },
        { kind: "gap", edge: "left-0", zone: "start", at: 0 },
        { kind: "column", side: "left", ring: 1 },
        { kind: "rail", side: "right", ring: 0 },
        { kind: "column", side: "right", ring: 0 },
        { kind: "gap", edge: "right-0", zone: "start", at: 0 },
        { kind: "gap", edge: "right-0", zone: "start", at: 1 },
        { kind: "column", side: "right", ring: 1 },
        { kind: "float" },
      ],
    },
  },
  {
    id: "P15-rail-stop-then-dock",
    title: "Dock after a rail stop restores the item",
    expect: "After \"Move to › rail\" (docked folded), Dock puts Annotations back where the start layout had it, open: Dock restores the item's start fold, not only its place.",
    group: "gestures",
    state: win(),
    gestures: [g.moveTo("annotations", g.rail("left", 0)), g.click("annotations", "dock"), g.moveTo("annotations", g.rail("right", 0)), g.click("annotations", "dock")],
    checkpoints: [{ at: 1, layout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { formKind: "open", edge: "left-0", rect: r(12, 406, 300, 394) } } }, note: "docked back, open" }],
    expectLayout: { items: { pages: { rect: r(12, 0, 300, 394) }, annotations: { formKind: "open", edge: "left-0", rect: r(12, 406, 300, 394) }, findings: { rect: r(808, 0, 300, 800) } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] } },
    expectStored: { items: { annotations: { from: null } } },
  },
  {
    id: "P16-first-px-left",
    title: "The window's first px is the new-column line",
    expect:
      "In a flush window with a column open on each side, Annotations held over the float mid-window, then moved to the window's first px on the left and rested there, lands in a new outer left column: the float never holds the window's edge.",
    group: "gestures",
    state: flush(),
    requires: { railDrop: "state" },
    gestures: [g.press("annotations", { x: 20, y: 10 }), g.at(FLUSH_W / 2, 400), g.hold(), g.at(0, 400), g.hold(), g.release()],
    expectLayout: { items: { annotations: { edge: "left-1", rect: r(0, 0, 200, 900) }, pages: { rect: r(200, 0, 200, 900) } }, columns: { left: [["annotations"], ["pages"]], right: [["findings"]] }, floats: [] },
  },
  {
    id: "P16-first-px-right",
    title: "The window's last px is the new-column line",
    expect: "The same on the right: Annotations rested over the float, then at the window's last px, lands in a new outer right column.",
    group: "gestures",
    state: flush(),
    requires: { railDrop: "state" },
    gestures: [g.press("annotations", { x: 20, y: 10 }), g.at(FLUSH_W / 2, 400), g.hold(), g.at(FLUSH_W - 1, 400), g.hold(), g.release()],
    expectLayout: { items: { annotations: { edge: "right-1", rect: r(FLUSH_W - 200, 0, 200, 900) }, findings: { rect: r(FLUSH_W - 400, 0, 200, 900) } }, columns: { left: [["pages"]], right: [["annotations"], ["findings"]] }, floats: [] },
  },
  {
    id: "P16-outer-reach-is-the-column-line",
    title: "The window's outer 10 px are the new-column line",
    expect:
      "With hand folds riding, the left rail can't take the drop while the left column stays open, so it owns none of the window's edge: Annotations let go 9 px in from the left lands in a new outer column, neither floating nor refused.",
    group: "gestures",
    state: flush(),
    requires: { railDrop: "state" },
    gestures: [g.press("annotations", { x: 20, y: 10 }), g.at(9, 400), g.hold(), g.release()],
    expectLayout: { items: { annotations: { edge: "left-1", rect: r(0, 0, 200, 900) } }, columns: { left: [["annotations"], ["pages"]], right: [["findings"]] }, floats: [] },
  },
  {
    id: "P16-own-column-line-is-home",
    title: "A new column where the item's own column is, is home",
    expect:
      "Findings alone in the right column, rested over the float and then over its own column: a new column holding it alone there is the same move as home, so the release changes nothing.",
    group: "gestures",
    state: flush(),
    gestures: [g.press("findings", { x: 20, y: 10 }), g.at(FLUSH_W / 2, 400), g.hold(), g.at(1300, 400), g.hold(), g.release()],
    checkpoints: [{ at: 4, layout: { items: { findings: { edge: "right-0", rect: r(FLUSH_W - 200, 0, 200, 900) } } }, note: "over its own column: back in its place" }],
    expectLayout: { items: { findings: { edge: "right-0", rect: r(FLUSH_W - 200, 0, 200, 900) }, annotations: { edge: "left-0" } }, columns: { left: [["pages", "annotations"]], right: [["findings"]] }, floats: [] },
  },
];
