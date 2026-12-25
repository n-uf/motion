/** The landing rows (`LandingCase`): each a state, an item, a pointer path at a speed and what must hold along it. */
import { rect } from "@n-uf/placement";
import type { DockItem } from "../index";
import type { LandingCase } from "./landing-types";
import { emptyCorner, group, landingWindow, railBesideColumn } from "./landing-windows";
import { form } from "./world";

export const LANDING_CASES: readonly LandingCase[] = [
  {
    id: "landing-rail-repro",
    title: "An item pulled up its rail stays in the rail",
    expect: "Zoom's grip pulled straight up its rail, 6 px every 40 ms, to 4 px above the rail's top: every frame holds the rail, and the release docks Zoom above Tools.",
    state: landingWindow(),
    item: "zoom",
    path: [
      { x: 15, y: 160 },
      { x: 15, y: 32 },
    ],
    speed: 0.15,
    rest: 40,
    moving: { lane: "rail-left" },
    end: { region: "lane", lane: "rail-left" },
    layout: { order: { "rail-left": ["zoom", "tools"] } },
  },
  {
    id: "landing-edge-fling",
    title: "A pointer flung past the window's edge and held there docks against it",
    expect: "A toolbar flung from the document at 3 px/ms to 10 px past the window's left edge and held there for 40 ms docks in the rail drawn against that edge.",
    state: landingWindow(),
    item: "a",
    path: [
      { x: 60, y: 18 },
      { x: 500, y: 300 },
      { x: -10, y: 400 },
    ],
    speed: 3,
    rest: 40,
    end: { region: "lane", lane: "rail-left" },
    layout: { items: { a: { edge: "rail-left" } } },
  },
  {
    id: "landing-past-edge",
    title: "More than 48 px past the window is nowhere",
    expect: "A toolbar taken 80 px past the window's left edge and held there lands nowhere: the release puts it back.",
    state: landingWindow(),
    item: "a",
    path: [
      { x: 60, y: 18 },
      { x: 500, y: 300 },
      { x: -80, y: 400 },
    ],
    speed: 1,
    rest: 80,
    end: { region: "nowhere", lane: null },
    layout: { items: { a: { edge: "top" } } },
  },
  {
    id: "landing-lift-over-a-band",
    title: "A lift over an empty bar's band doesn't enter the bar",
    expect: "A floating toolbar lying over the empty top bar's band, lifted there and moved away into the document at 1.5 px/ms: the lift itself is no still pointer, so the top bar never holds it.",
    state: { ...landingWindow([]), items: { ...landingWindow([]).items, a: group("a", 9) }, floats: [{ id: "a", rect: rect(480, 6, 200, 28) }] },
    item: "a",
    path: [
      { x: 500, y: 20 },
      { x: 504, y: 22 },
      { x: 600, y: 320 },
    ],
    speed: 1.5,
    moving: { notLanes: ["top"] },
    end: { region: "open", lane: null },
  },
  {
    id: "landing-blocked",
    title: "Over a blocked spot a release cancels",
    expect: "A toolbar taken from its bar to the middle of a blocked spot in the document (`DockState.blocked`) and held there: no float lands there, and the release puts it back in its bar.",
    state: { ...landingWindow(), blocked: [rect(400, 250, 160, 120)] },
    item: "a",
    path: [
      { x: 60, y: 18 },
      { x: 480, y: 310 },
    ],
    speed: 0.6,
    rest: 80,
    end: { region: "refused", lane: null },
    layout: { items: { a: { edge: "top" } } },
  },
  {
    id: "landing-guides-where-it-lands",
    title: "No guide beside chrome nothing lands next to",
    expect: "Zoom held in a top bar that starts with a fixed lead and ends with fixed controls (nothing lands before the one or after the other): no guide lies in the 8 px before the lead or after the controls.",
    state: (() => {
      const s = landingWindow(["lead", "a", "ctl"]);
      const fixed = (id: string, end: boolean): DockItem => ({ id, kind: "chrome", used: 0, fixed: true, ...(end ? { align: "end" as const } : {}), forms: { row: [form("row", 120, 120, 28)] } });
      return { ...s, items: { ...s.items, lead: fixed("lead", false), ctl: fixed("ctl", true) } };
    })(),
    item: "zoom",
    path: [
      { x: 15, y: 160 },
      { x: 15, y: 18 },
      { x: 600, y: 18 },
    ],
    speed: 0.3,
    rest: 80,
    moving: { noGuideIn: [rect(0, 2, 7, 32), rect(1073, 2, 7, 32)] },
    end: { region: "lane", lane: "top" },
  },
  {
    id: "landing-fast-pass",
    title: "A fast pass over a bar opens no room in it",
    expect: "A toolbar moved from the document down across the empty bottom bar and 40 px past the window at 1.5 px/ms: the bottom bar never holds the pointer while it moves.",
    state: landingWindow(),
    item: "a",
    path: [
      { x: 60, y: 18 },
      { x: 500, y: 300 },
      { x: 520, y: 680 },
    ],
    speed: 1.5,
    moving: { notLanes: ["bottom"] },
  },
  {
    id: "landing-lane-to-lane",
    title: "Rail to bar at the corner never passes through the float",
    expect: "Zoom moved up its rail into the top bar and along it at 0.6 px/ms, resting there 80 ms: no frame floats it, and it ends in the top bar.",
    state: landingWindow(),
    item: "zoom",
    path: [
      { x: 15, y: 160 },
      { x: 15, y: 18 },
      { x: 400, y: 18 },
    ],
    speed: 0.6,
    rest: 80,
    moving: { notRegions: ["open"] },
    end: { region: "lane", lane: "top" },
    layout: { items: { zoom: { edge: "top" } } },
  },
  {
    id: "landing-fast-along-bar",
    title: "A fast hand along a bar's free stretch keeps the item at the hand",
    expect: "A toolbar moved along its bar's free stretch at 1.2 px/ms: whenever the bar holds it, the landing lies within 40 px (the spot pitch) of the pointer.",
    state: landingWindow(),
    item: "a",
    path: [
      { x: 110, y: 18 },
      { x: 970, y: 18 },
    ],
    speed: 1.2,
    moving: { lane: "top", trail: 40 },
  },
  {
    id: "landing-back-home-bar",
    title: "A toolbar taken away by its end and brought back lands home",
    expect: "A toolbar pressed 12 px from its right end in its bar (the free stretch's spots lie that way), moved into the document and back to the press point at 0.6 px/ms, resting there 80 ms: it ends on its own place, not on a free-stretch spot beside it.",
    state: landingWindow(),
    item: "a",
    path: [
      { x: 196, y: 18 },
      { x: 500, y: 300 },
      { x: 196, y: 18 },
    ],
    speed: 0.6,
    rest: 80,
    end: { region: "lane", lane: "top" },
    home: true,
  },
  {
    id: "landing-back-home-rail",
    title: "A rail toolbar taken away by its bottom and brought back lands home",
    expect: "Zoom pressed 6 px above its bottom in its rail (the free stretch's spots lie below it), moved into the document and back to the press point at 0.6 px/ms, resting there 80 ms: it ends where it was, below Tools.",
    state: landingWindow(),
    item: "zoom",
    path: [
      { x: 15, y: 198 },
      { x: 500, y: 300 },
      { x: 15, y: 198 },
    ],
    speed: 0.6,
    rest: 80,
    end: { region: "lane", lane: "rail-left" },
    home: true,
  },
  {
    id: "landing-grip-past-long-neighbor",
    title: "A toolbar held by its grip and slid past a long neighbor stays at the hand",
    expect: "A toolbar pressed 6 px into its left end (its grip) in the bottom bar and slid right along it past a 200 px neighbor to the bar's far end at 0.15 px/ms: every frame holds the bar, and the landing stays at the hand (the hand rule: the nearest landing in the bar, within 48 px of the pointer, 56 on the frame before a hop, the landings either side of the neighbor close): the grab never moves a hop past the neighbor.",
    state: landingWindow(["a"], ["b", "c"]),
    item: "b",
    path: [
      { x: 14, y: 622 },
      { x: 1060, y: 622 },
    ],
    speed: 0.15,
    rest: 40,
    moving: { lane: "bottom", hand: true },
  },
  {
    id: "landing-grip-across-items",
    title: "A toolbar held by its grip and slid slowly across two neighbors stays at the hand",
    expect: "In a top bar of three 200 px toolbars, the first pressed 6 px into its left end (its grip) and slid right across the other two to the bar's end at 0.15 px/ms: every frame holds the bar, and the landing stays at the hand (the hand rule: the nearest landing in the bar, within 48 px of the pointer, 56 on the frame before a hop, the landings either side of a neighbor close).",
    state: landingWindow(["a", "b", "c"]),
    item: "a",
    path: [
      { x: 14, y: 18 },
      { x: 1060, y: 18 },
    ],
    speed: 0.15,
    rest: 40,
    moving: { lane: "top", hand: true },
  },
  {
    id: "landing-grip-up-the-rail",
    title: "A rail toolbar held by its grip and pulled slowly up past its neighbor stays at the hand",
    expect: "Zoom pressed 6 px below its top (its grip) in its rail and pulled straight up past Tools (158 px long there) to the rail's head at 0.15 px/ms: every frame holds the rail, and the landing stays at the hand (the hand rule: the nearest landing in the rail, within max(48, g / 2 + 6) px of the pointer, g the gap between the two landings the pointer lies between, the 48 being 56 on the frame before a hop).",
    state: (() => {
      const s = landingWindow();
      const tools = group("tools", 1);
      return { ...s, items: { ...s.items, tools: { ...tools, forms: { ...tools.forms, column: [form("icons", 158, 158, 28), form("menu", 0, 0, 0)] } } } };
    })(),
    item: "zoom",
    path: [
      { x: 15, y: 200 },
      { x: 15, y: 40 },
    ],
    speed: 0.15,
    rest: 40,
    moving: { lane: "rail-left", hand: true },
  },
  ...([0.15, 0.6] as const).map(
    (speed): LandingCase => ({
      id: `landing-room-up-past-placed-${speed === 0.15 ? "slow" : "fast"}`,
      title: `A rail toolbar held by its grip and pulled up past a long neighbor that keeps room stays at the hand (${speed} px/ms)`,
      expect: `Tools (158 px) keeps 100 px of room above it at the rail's head, and Zoom keeps 80 px below Tools. Zoom pressed by its grip and pulled straight up past Tools to the rail's head at ${speed} px/ms: every frame holds the rail, and the landing stays at the hand (the hand rule: the nearest landing in the rail, within max(48, g / 2 + 6) px of the pointer, g the gap between the two landings the pointer lies between, the 48 being 56 on the frame before a hop). Over the free room a drop consumes it; over Tools, Zoom takes Tools' place and Tools gives way, so the landings either side of Tools are never a whole Tools apart.`,
      state: (() => {
        const s = landingWindow();
        const tools = group("tools", 1);
        const zoom = group("zoom", 2);
        return { ...s, items: { ...s.items, tools: { ...tools, space: 100, forms: { ...tools.forms, column: [form("icons", 158, 158, 28), form("menu", 0, 0, 0)] } }, zoom: { ...zoom, space: 80 } } };
      })(),
      item: "zoom",
      path: [
        { x: 15, y: 380 },
        { x: 15, y: 40 },
      ],
      speed,
      rest: 40,
      moving: { lane: "rail-left", hand: true },
    }),
  ),
  {
    id: "landing-step-down-room",
    title: "A toolbar slid over room that a neighbor steps down to make stays at the hand",
    expect:
      "An 870 px bottom bar: Panels (362 px, 60 in its short form) at its start, Status (382 px) at its end, 109 px between them: 93 px of room for an item less the 8 px gap each side, shorter than Tools (130 px). Tools brought from the document onto the bar and slid right along it at 0.3 px/ms: a drop between them steps Panels down, and the room that makes (266 px past Tools' length) is one sliding stretch, so whenever the bar holds it the landing stays at the hand (the hand rule: the nearest landing in the bar, within max(48, g / 2 + 6) px of the pointer, g the gap between the two landings the pointer lies between, the 48 being 56 on the frame before a hop).",
    state: (() => {
      const row = (kind: "row" | "icons", w: number) => form(kind, w, w, 31);
      const g = (id: string, used: number, forms: DockItem["forms"], more: Partial<DockItem> = {}): DockItem => ({ id, kind: "group", used, forms, ...more });
      const icons = form("icons", 84, 84, 28);
      const menu = form("menu", 0, 0, 0);
      return {
        stage: rect(0, 0, 870, 660),
        edges: [{ id: "bottom", side: "bottom", ring: 0, accepts: ["group"], items: ["panels", "status"], cross: { min: 31, max: 31, rail: 31 }, gap: 8, pad: { start: 8, end: 8 }, menu: { main: 24 } }],
        items: {
          panels: g("panels", 1, { row: [row("row", 362.3), row("icons", 60), menu], column: [icons, menu] }),
          status: g("status", 100, { row: [row("row", 382.4)], column: [icons] }, { align: "end" }),
          tools: g("tools", 2, { row: [row("row", 130), row("icons", 60), menu], column: [form("icons", 107, 107, 36), menu] }),
        },
        floats: [{ id: "tools", rect: rect(529, 53, 36, 107) }],
        floatKinds: ["group"],
      };
    })(),
    item: "tools",
    path: [
      { x: 547, y: 106 },
      { x: 100, y: 645 },
      { x: 465, y: 645 },
    ],
    speed: 0.3,
    rest: 40,
    moving: { hand: true },
    end: { region: "lane", lane: "bottom" },
  },
  {
    id: "landing-across-items",
    title: "A fast hand across docked items trails no further than it must",
    expect: "Zoom moved up its rail and along a bar of three toolbars at 1.2 px/ms, both ways: no frame floats it, and its landing is never further from the pointer than when the same path is played at 0.05 px/ms, plus 40 px.",
    state: landingWindow(["a", "b", "c"]),
    item: "zoom",
    path: [
      { x: 15, y: 160 },
      { x: 15, y: 18 },
      { x: 1040, y: 18 },
      { x: 40, y: 18 },
    ],
    speed: 1.2,
    moving: { notRegions: ["open"], trailOverSlow: { slow: 0.05, by: 40 } },
  },
  {
    id: "landing-near-rail-glide",
    title: "A toolbar glided to an empty rail beside a panel column shows no guide until it can enter the rail",
    expect:
      "A toolbar lifted from the bottom bar and glided at 0.3 px/ms up and left over a panel column (it takes no toolbar) to the empty left rail's strip, resting there 40 ms: the rail's guide shows only once the pointer is in the strip, never over the column on the way (the Near guides' rule: a lane's guide shows where the pointer holds it, is pending in it, or is in open space within 12 px of it), the rail holds the pointer from its first slow step in the strip (the place under it is the column's, which takes nothing, and there is nothing else to mean there), and the toolbar takes the rail's icons form, in the rail's 30 px, as it lands.",
    state: railBesideColumn(),
    item: "a",
    path: [
      { x: 60, y: 622 },
      { x: 15, y: 320 },
    ],
    speed: 0.3,
    rest: 40,
    moving: { nearGuides: true, hand: true },
    end: { region: "lane", lane: "rail-left", landing: { x: 0, width: 30 } },
    layout: { items: { a: { edge: "rail-left", formKind: "icons" } }, order: { "rail-left": ["a"] } },
  },
  {
    id: "landing-near-rail-pending-release",
    title: "A release while the rail is pending floats nothing and goes home",
    expect:
      "The same toolbar glided at 0.6 px/ms (a fast hand: faster than the gate's 0.375 px/ms) into the rail's strip and released on arrival: the rail is pending (the pointer is inside it, its gate not passed), its guide shows (the Near guides' rule), the last frame lands nowhere (the place under it is the column's), and the release puts the toolbar back in the bottom bar.",
    state: railBesideColumn(),
    item: "a",
    path: [
      { x: 60, y: 622 },
      { x: 15, y: 320 },
    ],
    speed: 0.6,
    moving: { nearGuides: true },
    end: { region: "refused", lane: null, pending: "rail-left" },
    layout: { items: { a: { edge: "bottom" } } },
  },
  {
    id: "landing-near-corner-steady",
    title: "At a corner between two lanes the Near guides don't flicker",
    expect:
      "A toolbar lifted from the bottom bar, taken into the open space at the corner where the top bar meets the left rail (x 30, y 36) and moved back and forth across it at 0.3 px/ms, 8 px each way, between points where one lane is nearer then the other (both within 12 px): the guides go from the bottom bar's to one lane's once, and stay that lane's, never switching to the other and back (the kept lane gives way only to one 16 px nearer); the release there is in open space, a float.",
    state: landingWindow(["a"], ["b"]),
    item: "b",
    path: [
      { x: 60, y: 622 },
      { x: 100, y: 60 },
      // Back and forth three times: the top bar is nearer at the first point, the rail at the second.
      ...[0, 1, 2].flatMap(() => [
        { x: 40, y: 38 },
        { x: 32, y: 46 },
      ]),
      { x: 40, y: 38 },
    ],
    speed: 0.3,
    rest: 40,
    moving: { nearGuides: true, guideSwitches: 1 },
    end: { region: "open" },
    layout: { items: { b: { floating: true } } },
  },
  {
    id: "landing-near-pending-corner-steady",
    title: "Inside two lanes that overlap at a corner, the pending lane doesn't flicker",
    expect:
      "A toolbar lifted from the bottom bar and carried at 0.6 px/ms into the corner where the empty top bar's band and the empty left rail's overlap, then moved back and forth inside both, between (26, 21), deeper in the bar, and (20, 27), a pixel deeper in the rail: neither lane is entered (the hand never slows), the bar is pending from the first point inside both and stays pending (the other lane takes over only once it is deeper by the spot margin, 6 px), so the guides go from the bottom bar's to the top bar's once.",
    state: emptyCorner(),
    item: "b",
    path: [
      { x: 60, y: 622 },
      { x: 100, y: 100 },
      { x: 26, y: 21 },
      ...[0, 1, 2, 3].flatMap(() => [
        { x: 20, y: 27 },
        { x: 26, y: 21 },
      ]),
    ],
    speed: 0.6,
    moving: { nearGuides: true, guideSwitches: 1, notLanes: ["top", "rail-left"] },
  },
];
