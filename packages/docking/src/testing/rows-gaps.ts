/**
 * The gap rules on the document window of `doc()`: gaps as bands, `content-changed`, the float slot, every gap its own
 * slot, a column's tray, a bar's three zones (R6) and the zones that take nothing (R4 to R9).
 *
 * A negative ("nothing is offered here") is a `move` to a point: with no target under it, the held item is out of the
 * preview layout and no slot is drawn.
 */
import { rect as r } from "@n-uf/placement";
import type { DockState, DockItem, DropPlace } from "../index";
import { g } from "./gestures";
import { panelsOnly } from "./rows-state-rules";
import type { CaseRow } from "./types";
import { doc, form, tweakEdge } from "./world";

/**
 * Zoom's "Move to ›" places in `titleEnd` with Zoom in the toolbar, in order: the title bar's end zone gives `endGaps`
 * (its places along the bar), and the rest are the window's others.
 */
const zoomAwayStops = (endGaps: readonly number[]): DropPlace[] => [
  g.gap("left", 0),
  g.gap("left", 1),
  g.gap("titlebar", 1),
  g.gap("titlebar", 0, "center"),
  ...endGaps.map((at) => g.gap("titlebar", at, "end")),
  g.gap("toolbar", 0),
  g.gap("toolbar", 1),
  g.gap("toolbar", 0, "center"),
  g.gap("toolbar", 0, "end"),
  g.gap("status", 0),
  g.gap("right", 0),
  g.gap("right", 1),
  g.gap("right", 2),
  g.float,
];

/** The window with only panels floating, and its left column a panel column with a tray of toolbars at its foot. */
const trayColumn = (): DockState => tweakEdge({ ...doc(), floatKinds: ["panel"] }, "left", { zoneAccepts: { start: ["panel"], end: ["group"] } });

/**
 * The window whose title bar's end zone holds two fixed readouts (State 96 px, Page 42 px) and Zoom, in `items` order,
 * with Tools in the toolbar beside Views (R7). With `["state", "page", "zoom"]` the readouts sit behind Zoom, so a drop
 * in the end zone may push them; with `["zoom", "state", "page"]` they are the zone's anchored fixed run and stay put.
 * With `pushable`, the readouts declare that a movable item dropped after them may push them inward (`DockItem.pushable`).
 */
function titleEnd(end: readonly string[], pushable = false): DockState {
  const s = tweakEdge(tweakEdge(doc(), "titlebar", { items: ["title", ...end] }), "toolbar", { items: ["views", "tools"] });
  const readout = (id: string, w: number): DockItem => ({ id, kind: "readout", used: 0, fixed: true, align: "end", ...(pushable ? { pushable: true } : {}), forms: { row: [form("row", w, w, 28)] } });
  return { ...s, items: { ...s.items, state: readout("state", 96), page: readout("page", 42) } };
}

/** The window with Views leading and Zoom trailing in the toolbar, and Tools floating (the bar's zones, R6). */
function barZones(): DockState {
  const s = tweakEdge(doc(), "toolbar", { items: ["views", "zoom"] });
  return { ...s, floats: [...s.floats, { id: "tools", rect: r(500, 300, 200, 28) }] };
}

export const GAP_ROWS: readonly CaseRow[] = [
  // --- gaps as bands, content changes, the float slot ---------------------------------------------------------------------
  {
    id: "R4-band-at-a-boundary",
    title: "The hit area's boundary: 2 px past a gap's hit picks nothing (approached from the content)",
    expect:
      "The geometry alone: beside a panel's body a gap's hit is a band around the boundary between the Findings panel and the Marks toolbar below it, so 11 px above the boundary is the gap and 13 px above, over the panel's body, reached from the content (where nothing is shown), picks nothing. Below the boundary the toolbar is a short item, not a body: its whole length belongs to the nearest gap, so 11 and 13 px below are both that gap. Leaving the gap from inside is R4b.",
    group: "bands",
    state: panelsOnly(),
    // The boundary is at y 704. In: 693, 715 and 717 (over the toolbar). Out: 691 (over the body), reached from the
    // content (600, 400), where a group has no target: the geometry alone, with no target carried over (a host's intent
    // keeps a shown gap a band's width past its hit; that is the intent's rule, checked in @n-uf/motion/drag).
    gestures: [g.press("tools"), g.at(1070, 693), g.hold(), g.at(1070, 715), g.hold(), g.at(600, 400), g.hold(), g.at(1070, 691), g.hold(), g.at(1070, 717), g.hold()],
    checkpoints: [
      { at: 2, layout: { items: { findings: { rect: r(940, 68, 260, 540) }, tools: { edge: "right", rect: r(940, 608, 84, 96) }, marks: { rect: r(940, 704, 84, 96) } }, order: { right: ["findings", "tools", "marks"] } }, note: "11 px above the boundary: in the band" },
      { at: 4, layout: { items: { findings: { rect: r(940, 68, 260, 540) }, tools: { edge: "right", rect: r(940, 608, 84, 96) } }, order: { right: ["findings", "tools", "marks"] } }, note: "11 px below: over the toolbar" },
      { at: 6, layout: { items: { tools: null } }, note: "over the content: no target for a group" },
      { at: 8, layout: { items: { tools: null, findings: { rect: r(940, 68, 260, 636) }, marks: { rect: r(940, 704, 84, 96) } } }, note: "13 px above, over the body: out" },
    ],
    expectLayout: { items: { findings: { rect: r(940, 68, 260, 540) }, tools: { edge: "right", rect: r(940, 608, 84, 96) }, marks: { rect: r(940, 704, 84, 96) } }, order: { right: ["findings", "tools", "marks"] } },
    expectDom: [
      { at: 2, select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "gap:right:start:1" }, note: "the slot on the boundary's gap" },
      { at: 8, select: "[data-drag-slot]", count: 0, note: "no slot 13 px off, over the body" },
      { at: 10, select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "gap:right:start:1" }, note: "13 px below, over the toolbar: the same gap" },
    ],
  },
  {
    id: "R4b-leaving-the-band",
    title: "Leaving a gap: the drag intent holds it a band's width past its hit",
    expect:
      "A host with a drag intent: Tools shown on the gap 11 px below the boundary, then moved 13 px above it (over the panel's body, just past the gap's hit) and rested, still shows that gap (the intent's band holds a shown target); moved on past the band and rested, it shows nothing.",
    group: "bands",
    state: panelsOnly(),
    // The gap's hit reaches 12 px above the boundary (y 692); the intent's band 10 px more (682). 691: past the hit, inside
    // the band. 678: past the band.
    gestures: [g.press("tools"), g.at(1070, 715), g.hold(), g.at(1070, 691), g.hold(), g.at(1070, 678), g.hold()],
    requires: { intent: true },
    checkpoints: [
      { at: 2, layout: { items: { tools: { edge: "right", rect: r(940, 608, 84, 96) } }, order: { right: ["findings", "tools", "marks"] } }, note: "on the gap" },
      { at: 4, layout: { items: { tools: { edge: "right", rect: r(940, 608, 84, 96) } }, order: { right: ["findings", "tools", "marks"] } }, note: "past the hit, inside the band: the gap holds" },
    ],
    expectLayout: { items: { tools: null, findings: { rect: r(940, 68, 260, 636) }, marks: { rect: r(940, 704, 84, 96) } } },
    expectDom: [
      { at: 4, select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "gap:right:start:1" }, note: "the band holds the gap's slot" },
      { at: 6, select: "[data-drag-slot]", count: 0, note: "past the band: no slot" },
    ],
  },
  {
    id: "R4-no-gap-over-a-body",
    title: "No gap over a panel's body",
    expect: "Away from its edges, a panel's body is no gap: the pointer falls through to the float target, or to nothing.",
    group: "bands",
    state: panelsOnly(),
    gestures: [g.press("tools"), g.at(1070, 400), g.hold()],
    expectLayout: { items: { tools: null, findings: { rect: r(940, 68, 260, 636) }, marks: { rect: r(940, 704, 84, 96) } }, order: { right: ["findings", "marks"] } },
    expectDom: [{ select: "[data-drag-slot]", count: 0, note: "no slot over a body" }],
  },
  {
    id: "R4-bar-items-take-the-nearest-landing",
    title: "A bar's items take the nearest landing",
    expect:
      "In a bar a toolbar takes the nearest landing: the gap before Views and the gap after it meet halfway between their landings (the one before it, Views moved on, and Zoom's own place). Over Views, as long as Zoom, it is the gap before it on either side of Views' middle; past the cut, Zoom's own place.",
    group: "bands",
    state: doc(),
    gestures: [g.press("zoom"), g.at(100, 50), g.hold(), g.at(160, 50), g.hold(), g.at(260, 50), g.hold()],
    checkpoints: [
      { at: 2, layout: { items: { views: { rect: r(212, 32, 200, 36) }, zoom: { rect: r(8, 32, 200, 36) }, tools: { rect: r(416, 32, 200, 36) } }, order: { toolbar: ["zoom", "views", "tools"] } }, note: "over Views' leading half: before it" },
      { at: 4, layout: { items: { views: { rect: r(212, 32, 200, 36) }, zoom: { rect: r(8, 32, 200, 36) }, tools: { rect: r(416, 32, 200, 36) } }, order: { toolbar: ["zoom", "views", "tools"] } }, note: "over Views' trailing half, nearer the landing before it: still before it" },
    ],
    expectLayout: { items: { views: { rect: r(8, 32, 200, 36) }, zoom: { rect: r(212, 32, 200, 36) }, tools: { rect: r(416, 32, 200, 36) } }, order: { toolbar: ["views", "zoom", "tools"] } },
  },
  {
    id: "R4-content-changed",
    title: "content-changed says when to refit",
    expect: "A window resize that changes the content gives a content-changed note, so the host refits its zoom once, after the change.",
    group: "bands",
    state: doc(),
    gestures: [g.resizeWindow(1000, 800)],
    expectLayout: { content: r(260, 68, 480, 704), notes: { has: ["content-changed"] } },
  },
  {
    id: "R4-no-refit-on-a-float-move",
    title: "A float move never refits",
    expect: "Lifting a float and dropping it elsewhere changes no edge, so there is no content-changed note and no refit.",
    group: "bands",
    state: doc(),
    gestures: [g.press("notes", { x: 20, y: 10 }), g.at(620, 260), g.hold(), g.release()],
    expectLayout: { items: { notes: { floating: true, rect: r(600, 250, 280, 320) } }, content: r(260, 68, 680, 704), notes: { hasNot: ["content-changed"] } },
  },
  {
    id: "R4-float-slot",
    title: "The float's slot is its after rect",
    expect: "Held over the pages, a float shows a slot: the rect it gets after the drop (the pointer minus where it was held, clear of everything).",
    group: "bands",
    state: doc(),
    gestures: [g.press("notes", { x: 20, y: 10 }), g.at(600, 400), g.hold(), g.release()],
    checkpoints: [{ at: 2, layout: { items: { notes: { floating: true, rect: r(580, 390, 280, 320) } } }, note: "the slot is where it lands" }],
    expectLayout: { items: { notes: { floating: true, rect: r(580, 390, 280, 320) } } },
    expectDom: [{ at: 2, select: "[data-drag-slot][data-drag-target]", count: 1, attr: { "data-drag-target": "float:notes" }, note: "a slot for the float too" }],
  },
  {
    id: "R4-between-gap-is-its-own-slot",
    title: "Every gap is its own slot",
    expect: "A drop in a column's between gap lands there, not at the top: Pages dropped between Findings and Marks sits between them.",
    group: "bands",
    state: doc(),
    gestures: g.drag("pages", g.gap("right", 1)),
    checkpoints: [{ at: 2, layout: { items: { findings: { rect: r(940, 68, 260, 318) }, pages: { edge: "right", rect: r(940, 386, 260, 318) }, marks: { rect: r(940, 704, 84, 96) } }, order: { right: ["findings", "pages", "marks"] } }, note: "the slot is the between gap's" }],
    expectLayout: { items: { findings: { rect: r(940, 68, 260, 318) }, pages: { edge: "right", rect: r(940, 386, 260, 318) }, marks: { rect: r(940, 704, 84, 96) } }, order: { right: ["findings", "pages", "marks"] } },
  },
  {
    id: "R4-end-reach-stays-in-its-edge-right",
    title: "A gap's end reach never enters another edge",
    expect: "Views held at (960, 50), inside the toolbar, is offered a toolbar gap, never the right column's top gap, whose end reach would otherwise run up into the toolbar.",
    group: "bands",
    state: doc(),
    gestures: [g.press("views", { x: 20, y: 10 }), g.at(960, 50), g.hold()],
    expectLayout: { items: { views: { edge: "toolbar" } } },
  },
  {
    id: "R4-end-reach-stays-in-its-edge-left",
    title: "A gap's end reach never enters another edge, left side",
    expect: "Views held at (250, 60), inside the toolbar, is offered a toolbar gap, never the left column's top gap.",
    group: "bands",
    state: doc(),
    gestures: [g.press("views", { x: 20, y: 10 }), g.at(250, 60), g.hold()],
    expectLayout: { items: { views: { edge: "toolbar" } } },
  },

  // --- a column's tray of toolbars (`DockEdge.zoneAccepts`) ------------------------------------------------------------------
  {
    id: "R5-group-into-the-tray",
    title: "A group dropped into a panel column lands in its tray",
    expect: "With zoneAccepts (panels at the top, toolbars at the foot), a group dropped into the left column lands in the end-zone tray at the foot, as its icons, and the panels give way first.",
    group: "kinds",
    state: trayColumn(),
    gestures: g.drag("tools", g.gap("left", 0, "end")),
    expectLayout: { items: { tools: { formKind: "icons", edge: "left", zone: "end", rect: r(0, 716, 28, 84) }, pages: { formKind: "open", rect: r(0, 68, 260, 648) } }, order: { left: ["pages", "tools"] } },
  },
  {
    id: "R5-group-is-offered-no-gap-above-the-tray",
    title: "A group is offered no gap in a panel zone",
    expect: "The column's start zone takes panels only: a group held over its top gap is offered nothing, and the panel stays as it was.",
    group: "kinds",
    state: trayColumn(),
    gestures: [g.press("tools"), g.at(130, 76), g.hold()],
    expectLayout: { items: { tools: null, pages: { formKind: "open", rect: r(0, 68, 260, 732) } }, order: { left: ["pages"] } },
  },
  {
    id: "R5-group-never-opens-a-column",
    title: "A group never opens a column on its own",
    expect: "An empty column whose start zone takes panels offers its strip (by thirds) to panels only: a group held over it is offered nothing.",
    group: "kinds",
    state: tweakEdge(trayColumn(), "left", { items: [] }),
    gestures: [g.press("tools"), g.at(10, 400), g.hold()],
    expectLayout: { items: { tools: null, findings: { rect: r(940, 68, 260, 636) } }, order: { left: [] } },
    expectDom: [{ select: "[data-drag-slot]", count: 0, note: "no strip for a group" }],
  },
  {
    id: "R5-panel-opens-an-empty-column",
    title: "A panel opens the empty column",
    expect: "The column's top third (its start zone, which takes panels) takes a panel: Findings let go over it opens the column.",
    group: "kinds",
    state: tweakEdge(trayColumn(), "left", { items: [] }),
    gestures: [g.press("findings"), g.at(10, 150), g.hold(), g.release()],
    expectLayout: { items: { findings: { formKind: "open", edge: "left", rect: r(0, 68, 260, 732) } }, order: { left: ["findings"] } },
  },
  ...(["start", "center", "end"] as const).map(
    (zone): CaseRow => ({
      id: `R6-bar-${zone}-zone`,
      title: `A toolbar dropped in a bar's ${zone} zone`,
      expect: {
        start: "Tools, floating, dropped after Views in the toolbar's start zone lands leading, right after Views.",
        center: "Tools dropped in the toolbar's center zone lands at the bar's true center, clear of Views at the start and Zoom at the end.",
        end: "Tools dropped in the toolbar's end zone lands trailing, right before Zoom.",
      }[zone],
      group: "groups",
      state: barZones(),
      gestures: g.drag("tools", g.gap("toolbar", zone === "start" ? 1 : 0, zone)),
      expectLayout: {
        items: { tools: { edge: "toolbar", zone, formKind: "row", rect: r({ start: 212, center: 500, end: 788 }[zone], 32, 200, 36) }, views: { rect: r(8, 32, 200, 36) }, zoom: { rect: r(992, 32, 200, 36) } },
        order: { toolbar: ["views", "tools", "zoom"] },
      },
    }),
  ),
  ...(["leading", "trailing"] as const).map(
    (half): CaseRow => ({
      id: `R7-end-zone-pushes-fixed-behind-a-movable-${half}`,
      title: `Fixed items behind a movable one are pushed: Zoom's ${half} half`,
      expect: {
        leading:
          "In a title bar whose end zone is State and Page (fixed) then Zoom, Tools let go over Zoom's leading half takes the nearest landing, Zoom's place (gap end:3), as over its trailing half: Zoom, as long as Tools, moves left, and State and Page, placed only by Zoom's size, move left with it.",
        trailing: "The same title bar: Tools let go over Zoom's trailing half lands after Zoom (gap end:3), State, Page and Zoom moving left to make room.",
      }[half],
      group: "groups",
      state: titleEnd(["state", "page", "zoom"]),
      gestures: [g.press("tools"), g.at(half === "leading" ? 1050 : 1150, 16), g.hold(), g.release()],
      expectLayout: {
        items: { tools: { edge: "titlebar", zone: "end", rect: r(1000, 0, 200, 32) }, state: { rect: r(662, 0, 96, 32) }, page: { rect: r(758, 0, 42, 32) }, zoom: { rect: r(800, 0, 200, 32) } },
        order: { titlebar: ["title", "state", "page", "zoom", "tools"] },
      },
    }),
  ),
  {
    id: "R7-end-zone-anchored-fixed-stay",
    title: "The anchored fixed run stays put",
    expect:
      "With Zoom first in the end zone and State and Page (fixed) after it, at the bar's end, the readouts are the zone's anchored fixed run: no place after them is offered, so Tools let go over Zoom's trailing half lands right after Zoom (gap end:1) and State and Page keep their places.",
    group: "groups",
    state: titleEnd(["zoom", "state", "page"]),
    gestures: [g.press("tools"), g.at(1012, 16), g.hold(), g.release()],
    expectLayout: {
      items: { tools: { edge: "titlebar", zone: "end", rect: r(862, 0, 200, 32) }, zoom: { rect: r(662, 0, 200, 32) }, state: { rect: r(1062, 0, 96, 32) }, page: { rect: r(1158, 0, 42, 32) } },
      order: { titlebar: ["title", "zoom", "tools", "state", "page"] },
    },
  },
  {
    id: "R7-end-zone-pushable-put-back",
    title: "Pushable readouts: the gap after them is a stop, and Put back lands in it",
    expect:
      "State and Page (fixed, `pushable`) are at the title bar's end with Zoom homed after them: \"state page zoom\". With Zoom moved to the toolbar they are the end zone's anchored run, and the gap after them (end:2) is still one of Zoom's stops, because a readout that declares it may be pushed inward lets a movable item land after it. \"Move to ›\" that gap puts Zoom back: State and Page move left by Zoom's width and the order is \"state page zoom\" again. A gap between the two readouts (end:1) is no stop: they keep their order.",
    group: "groups",
    state: titleEnd(["state", "page", "zoom"], true),
    gestures: [g.moveTo("zoom", g.gap("toolbar", 2)), g.moveTo("zoom", g.gap("titlebar", 2, "end"))],
    checkpoints: [
      { at: 0, layout: { items: { zoom: { edge: "toolbar" }, state: { rect: r(1062, 0, 96, 32) }, page: { rect: r(1158, 0, 42, 32) } }, order: { titlebar: ["title", "state", "page"] } }, note: "Zoom away: the readouts sit at the bar's end" },
    ],
    expectStops: { item: "zoom", at: 0, places: zoomAwayStops([0, 2]) },
    expectLayout: {
      items: { state: { rect: r(862, 0, 96, 32) }, page: { rect: r(958, 0, 42, 32) }, zoom: { edge: "titlebar", zone: "end", rect: r(1000, 0, 200, 32) } },
      order: { titlebar: ["title", "state", "page", "zoom"] },
    },
  },
  {
    id: "R7-end-zone-fixed-without-the-flag-no-gap-after",
    title: "Readouts without `pushable` keep the end: no gap after them",
    expect:
      "The same title bar with State and Page not declaring `pushable`, Zoom moved to the toolbar: no place after them is a stop for Zoom (only end:0, before them), so \"state page zoom\" can't be made by a drop. A fixed item pinned to the bar's end (window controls) is protected unless it says otherwise.",
    group: "groups",
    state: titleEnd(["state", "page", "zoom"]),
    gestures: [g.moveTo("zoom", g.gap("toolbar", 2))],
    expectStops: { item: "zoom", places: zoomAwayStops([0]) },
    expectLayout: { items: { zoom: { edge: "toolbar" }, state: { rect: r(1062, 0, 96, 32) }, page: { rect: r(1158, 0, 42, 32) } }, order: { titlebar: ["title", "state", "page"] } },
  },
  {
    id: "R8-hand-fold-is-the-fold-form",
    title: "A hand fold folds a toolbar group, it never steps to a variant",
    expect:
      "Zoom's forms along the toolbar are row, stacked, icons, its fold (its grip and ») and the menu. Folded by hand (a grip's double-click), it takes its fold form, not stacked, the next variant; unfolded, it takes the form the toolbar's room allows again, its row.",
    group: "groups",
    state: zoomFive(),
    gestures: [g.click("zoom", "fold"), g.click("zoom", "unfold")],
    checkpoints: [{ at: 0, layout: { items: { zoom: { edge: "toolbar", formKind: "fold", form: 3 } } }, note: "folded by hand: its fold form" }],
    expectLayout: { items: { zoom: { edge: "toolbar", formKind: "row", form: 0 } } },
  },
  {
    id: "R9-zones-taking-nothing-refuse-nothing",
    title: "A side rail whose zones take nothing is no drop place and no refusal",
    expect:
      "An empty side rail at the window's left edge that lists toolbars but whose zones take none (`zoneAccepts: {}`, a rail the host doesn't draw) is no edge for a toolbar at all: Tools held 6 px from the window's left edge, over the column's panel, shows no refusal there and floats where it is let go (it used to be refused there and went back to its toolbar).",
    group: "kinds",
    state: sideRailTakingNothing(),
    gestures: [g.press("tools"), g.at(6, 400), g.hold(), g.release()],
    expectLayout: { items: { tools: { edge: null, floating: true } } },
    expectDom: [{ at: 2, select: "[data-drag-refusal]", count: 0, note: "no refusal along the undrawn rail" }],
  },
];

/** The window with an empty side rail at its left edge that lists groups, its zones taking none (R9). */
function sideRailTakingNothing(): DockState {
  const s = doc();
  const rail = { id: "side-rail", side: "left" as const, ring: 0, accepts: ["group"], zoneAccepts: {}, items: [], cross: { min: 32, max: 32, rail: 32 } };
  return { ...s, edges: [rail, ...s.edges.map((e) => (e.side === "left" ? { ...e, ring: e.ring + 1 } : e))] };
}

/** The window with Zoom's toolbar forms row, stacked, icons, fold and menu (R8). */
function zoomFive(): DockState {
  const s = doc();
  const row = [form("row", 200, 200, 28), form("stacked", 120, 120, 30), form("icons", 84, 84, 28), form("fold", 24, 24, 28), form("menu", 0, 0, 0)];
  return { ...s, items: { ...s.items, zoom: { ...s.items.zoom!, forms: { ...s.items.zoom!.forms, row } } } };
}
