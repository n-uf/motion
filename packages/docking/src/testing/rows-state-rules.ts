/**
 * The rules the DockState builds in (C24 to C29), on the document window of `doc()`: a title bar (fixed title that grows,
 * fixed controls), a toolbar, a status bar, a left and a right column, panels (pages, findings, notes) and groups (views,
 * tools, zoom, search, marks).
 *
 * C24 and the DOM half of C26 are host rules (the root says a drag is on, nothing else reacts), so those rows are mostly
 * DOM checks; a host without a page skips them and the rest of the row (the layout while held, and after) still runs.
 */
import { rect as r } from "@n-uf/placement";
import type { DockState } from "../index";
import { g } from "./gestures";
import type { CaseRow } from "./types";
import { doc, tweakEdge } from "./world";

/** The window with only panels floating (groups don't), and its left column taking panels only. */
export const panelsOnly = (): DockState => tweakEdge({ ...doc(), floatKinds: ["panel"] }, "left", { accepts: ["panel"] });

export const RULE_ROWS: readonly CaseRow[] = [
  {
    id: "C24",
    title: "Drag isolation",
    expect: "While an item is held the root says so (data-drag-session) and only its valid targets show: one slot, on the target; the session ends with the drop.",
    group: "kinds",
    state: doc(),
    gestures: [g.press("pages"), g.to(g.gap("right", 2)), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { findings: { rect: r(940, 68, 260, 318) }, marks: { rect: r(940, 386, 84, 96) }, pages: { edge: "right", rect: r(940, 482, 260, 318) } }, order: { right: ["findings", "marks", "pages"] } }, note: "the slot" }],
    expectLayout: { items: { findings: { rect: r(940, 68, 260, 318) }, marks: { rect: r(940, 386, 84, 96) }, pages: { edge: "right", rect: r(940, 482, 260, 318) } }, order: { right: ["findings", "marks", "pages"] } },
    expectDom: [
      { at: 2, attr: { "data-drag-session": "panel" }, note: "the root carries the session while held" },
      { at: 2, select: "[data-drag-target]", count: 1, attr: { "data-drag-target": "gap:right:start:2" }, note: "only the shown target carries a target mark" },
      { at: 3, attr: { "data-drag-session": null }, note: "gone after the drop" },
      { at: 3, select: "[data-drag-target]", count: 0, note: "no target mark after the drop" },
    ],
  },
  {
    id: "C25",
    title: "Targets by kind: a panel in a toolbar",
    expect:
      "An edge takes only the kinds it lists: a panel held over the toolbar is offered no gap there and no float either: the toolbar refuses it (\"Can't go here\" at the pointer, nothing drawn on the bar), and a release there puts it back, the toolbar as it was.",
    group: "kinds",
    state: doc(),
    // (600, 50) is a real gap for a group (the toolbar's center gap): the control row below lets a group go there.
    gestures: [g.press("pages", { x: 20, y: 10 }), g.at(600, 50), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { pages: null, views: { rect: r(8, 32, 200, 36) }, tools: { rect: r(212, 32, 200, 36) }, zoom: { rect: r(992, 32, 200, 36) } }, order: { toolbar: ["views", "tools", "zoom"] } }, note: "refused: no target, the held item out of the layout" }],
    expectLayout: { items: { pages: { edge: "left", floating: false }, views: { rect: r(8, 32, 200, 36) }, tools: { rect: r(212, 32, 200, 36) }, zoom: { rect: r(992, 32, 200, 36) } }, order: { toolbar: ["views", "tools", "zoom"], left: ["pages"] } },
    expectDom: [
      { at: 2, select: "[data-drag-refusal]", count: 1, attr: { "data-drag-refusal": "refuse:toolbar:start" }, note: "the toolbar's one refusal shows where the pointer is" },
      { at: 2, select: "[data-drag-slot]", count: 0, note: "no slot anywhere" },
    ],
  },
  {
    id: "C25-control-bar",
    title: "Targets by kind: the toolbar's gap is real for a group",
    expect: "The same point, with a group held, is the toolbar's center gap: Tools lands in the toolbar's center zone. So the panel's refusal above is the kind's, not an empty spot's.",
    group: "kinds",
    state: doc(),
    gestures: [g.press("tools"), g.at(600, 50), g.hold(), g.release()],
    expectLayout: { items: { tools: { edge: "toolbar", zone: "center" } }, order: { toolbar: ["views", "tools", "zoom"] } },
  },
  {
    id: "C25b",
    title: "Targets by kind: a group in a panel-only column",
    expect: "A group held over a column that takes panels only is offered nothing: no slot, and the held group is out of the preview.",
    group: "kinds",
    state: panelsOnly(),
    gestures: [g.press("tools"), g.at(130, 76), g.hold()],
    expectLayout: { items: { tools: null, pages: { rect: r(0, 68, 260, 732) }, views: { rect: r(8, 32, 200, 36) }, zoom: { rect: r(992, 32, 200, 36) } }, order: { left: ["pages"] } },
    expectDom: [{ select: "[data-drag-slot]", count: 0, note: "no slot where the group can't land" }],
  },
  {
    id: "C25b-control-column",
    title: "Targets by kind: the column's gap is real for a panel",
    expect: "The same point, with a panel held, is the left column's top gap: Findings lands first in the column. So the group's refusal above is the kind's, not an empty spot's.",
    group: "kinds",
    state: panelsOnly(),
    gestures: [g.press("findings"), g.at(130, 76), g.hold(), g.release()],
    expectLayout: { items: { findings: { edge: "left" } }, order: { left: ["findings", "pages"] } },
  },
  {
    id: "C26a",
    title: "No slot inside a panel's area for a group",
    expect: "A group drag never draws a slot over a panel's body, where it can't land: nothing is offered there.",
    group: "kinds",
    state: panelsOnly(),
    gestures: [g.press("tools"), g.at(130, 400), g.hold()],
    expectLayout: { items: { tools: null, pages: { rect: r(0, 68, 260, 732) }, findings: { rect: r(940, 68, 260, 636) } } },
    expectDom: [{ select: "[data-drag-slot]", count: 0, note: "no slot over a panel" }],
  },
  {
    id: "C26b",
    title: "A panel drag sets the same dragging state as a group drag",
    expect: "The root carries data-drag-session with the dragged item's kind, for a panel as for a group, and it is gone after Escape.",
    group: "kinds",
    state: doc(),
    gestures: [g.press("pages"), g.at(600, 400), g.hold(), g.escape(), g.press("tools"), g.at(600, 400), g.hold(), g.escape()],
    expectLayout: { items: { pages: { rect: r(0, 68, 260, 732) }, tools: { rect: r(212, 32, 200, 36) } }, notes: { hasNot: ["content-changed"] } },
    expectDom: [
      { at: 2, attr: { "data-drag-session": "panel" }, note: "a panel is held" },
      { at: 3, attr: { "data-drag-session": null }, note: "Escape ends it" },
      { at: 6, attr: { "data-drag-session": "group" }, note: "a group is held" },
      { at: 7, attr: { "data-drag-session": null }, note: "Escape ends it" },
    ],
  },
  {
    id: "C27",
    title: "Floats never cover the bars",
    expect: "A float let go just under the toolbar, where its grab would put its top over the bar, lands clear of every bar, not on them.",
    group: "kinds",
    state: doc(),
    // (600, 72): the content, 4 px under the toolbar; the grab (10 px down) would put the float's top at 62, over the bar.
    gestures: [g.press("notes", { x: 20, y: 10 }), g.at(600, 72), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { notes: { floating: true, rect: r(580, 68, 280, 320) }, title: { rect: r(0, 0, 1116, 32) }, controls: { rect: r(1116, 0, 84, 32) } } }, note: "the preview" }],
    expectLayout: { items: { notes: { floating: true, rect: r(580, 68, 280, 320) }, title: { rect: r(0, 0, 1116, 32) }, controls: { rect: r(1116, 0, 84, 32) } } },
  },
  {
    id: "C27b",
    title: "Floats never cover chrome rects",
    expect: "A float let go over a chrome rect the host draws itself (a status line) lands clear of it.",
    group: "kinds",
    state: { ...doc(), keepClear: [r(300, 640, 600, 60)] },
    gestures: [g.press("notes", { x: 20, y: 10 }), g.at(600, 660), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { notes: { floating: true, rect: r(580, 320, 280, 320) } } }, note: "the preview" }],
    expectLayout: { items: { notes: { floating: true, rect: r(580, 320, 280, 320) } } },
  },
  {
    id: "C28",
    title: "A group in a side column takes its own size",
    expect: "A group dropped into a side column takes its own width, from the column's start, never the column's full width.",
    group: "kinds",
    state: doc(),
    gestures: g.drag("tools", g.gap("left", 0)),
    checkpoints: [{ at: 2, layout: { items: { tools: { formKind: "stacked", edge: "left", rect: r(0, 68, 84, 96) }, pages: { rect: r(0, 164, 260, 636) } }, edges: { left: { cross: 260 } }, order: { left: ["tools", "pages"] } }, note: "the slot is the group's own size" }],
    expectLayout: { items: { tools: { formKind: "stacked", edge: "left", rect: r(0, 68, 84, 96) }, pages: { rect: r(0, 164, 260, 636) } }, edges: { left: { cross: 260 } }, order: { left: ["tools", "pages"] } },
  },
  {
    id: "C29",
    title: "A bar's reserved room",
    expect:
      "A slot in the title bar opens beside the title and controls, never over them: the controls keep their place and size, and the title keeps its start and its natural width. A leading toolbar sits right after the title's natural rect.",
    group: "kinds",
    state: doc(),
    gestures: [g.press("tools"), g.to(g.gap("titlebar", 1)), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { title: { rect: r(0, 0, 160, 32) }, tools: { edge: "titlebar", rect: r(160, 0, 200, 32) }, controls: { rect: r(1116, 0, 84, 32) } }, order: { titlebar: ["title", "tools", "controls"] } }, note: "the slot, right after the title" }],
    expectLayout: { items: { title: { rect: r(0, 0, 160, 32) }, tools: { edge: "titlebar", rect: r(160, 0, 200, 32) }, controls: { rect: r(1116, 0, 84, 32) } }, order: { titlebar: ["title", "tools", "controls"] } },
  },
  {
    id: "C29b",
    title: "Over the title, the gap just after it",
    expect:
      "Held over the title's text (the bar's leading third), a group is offered the leading zone's gap, just after the title; the slot never covers the title's natural rect: the title keeps its natural width, the controls keep theirs.",
    group: "kinds",
    state: panelsOnly(),
    gestures: [g.press("tools"), g.at(80, 16), g.hold()],
    expectLayout: { items: { tools: { edge: "titlebar", rect: r(160, 0, 200, 32) }, title: { rect: r(0, 0, 160, 32) }, controls: { rect: r(1116, 0, 84, 32) } }, order: { titlebar: ["title", "tools", "controls"] } },
    expectDom: [{ select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "gap:titlebar:start:1" }, note: "the slot just after the title" }],
  },
];
