/**
 * ./solver by example, over a solver small enough to read: panes on a line with whatever zones a test lists. What decides
 * between zones, which holds the travel measure keeps, and what a refused zone falls to.
 */
import { describe, expect, it } from "vitest";
import type { Point, Rect } from "../index";
import { placementDrag, rectShape, type PlaceZone, type PlacementSolver } from "../src/solver";

const AREA: Rect = { x: 0, y: 0, width: 400, height: 100 };
const REFUSED = "no";

/** The state is the panes, each 100 px wide; the zones are the test's, over panes b, c and d. A place `no…` is refused, `null…` withheld. */
const solverOf = (zones: readonly PlaceZone<string>[]): PlacementSolver<readonly string[], string, string> => ({
  solve: (panes) => ({ panes: new Map(panes.map((p, i) => [p, { x: i * 100, y: 0, width: 100, height: 100 }])) }),
  candidates: () => ({ targets: [{ id: "all", priority: 2, hit: AREA, pane: null, at: null }], zones }),
  preview: ({ lift, base }, place) => {
    if (place.startsWith("null")) return null;
    if (place.startsWith(REFUSED)) return { ...lift, refusal: { code: REFUSED }, landing: null };
    const state = [...base.state, `a@${place}`];
    return { state, layout: { panes: new Map([[`a@${place}`, AREA]]) }, refusal: null, landing: AREA };
  },
  release: (panes) => panes.filter((p) => p !== "a"),
  subjects: (panes) => panes.map((p) => ({ kind: "pane", pane: p })),
  placeKey: (place) => place,
  arrangement: (panes) => panes.join(),
});
const box = (x: number, width: number, y = 0, height = 100): readonly Point[] => rectShape({ x, y, width, height });
const zone = (place: string, shape: readonly Point[], more: Partial<PlaceZone<string>> = {}): PlaceZone<string> => ({ place, shape, layer: 1, target: "all", ...more });
const hitOf = (...zones: PlaceZone<string>[]) => placementDrag(["a", "b", "c", "d"], { kind: "pane", pane: "a" }, { solver: solverOf(zones), area: AREA }).hit("lift");
const holdFrom = (hit: ReturnType<typeof hitOf>, from: Point, to: Point): string | null => hit.hold(hit.hold(null, from), to)?.place ?? null;

describe("which zone a point reads", () => {
  it("a lower layer shows over a higher one, whatever the list's order", () => {
    const hit = hitOf(zone("under", box(100, 200), { layer: 5 }), zone("over", box(150, 50), { layer: 2 }));
    expect([120, 170, 220].map((x) => hit.placeAt({ x, y: 50 }))).toEqual(["under", "over", "under"]);
  });
  it("an edge two zones of a layer share reads the first in the list, either way round", () => {
    const [left, right] = [zone("left", box(100, 100)), zone("right", box(200, 100))];
    expect(hitOf(left, right).placeAt({ x: 200, y: 50 })).toBe("left");
    expect(hitOf(right, left).placeAt({ x: 200, y: 50 })).toBe("right");
  });
  it("a refused zone falls to its own group's beneath, never to another group's", () => {
    const tab = zone("no-tab", box(100, 100, 0, 20), { layer: 1, group: "b" });
    const body = zone("body", box(100, 100), { layer: 2, group: "b" });
    const other = zone("other", box(100, 200), { layer: 3, group: "c" });
    expect(hitOf(tab, body, other).placeAt({ x: 150, y: 10 }), "the tab is refused: its pane's body").toBe("body");
    const alone = hitOf(tab, other);
    expect(alone.placeAt({ x: 150, y: 10 }), "no body beneath: nothing, not the other pane").toBeNull();
    expect(alone.refusedAt({ x: 150, y: 10 })).toBe("no-tab");
    expect(alone.placeAt({ x: 150, y: 50 })).toBe("other");
  });
  it("a withheld place is refused by the core's own code, its zone still read", () => {
    const hit = hitOf(zone("null-b", box(100, 100), { group: "b" }));
    const read = hit.read(null, { x: 150, y: 50 });
    expect(read).toEqual({ held: null, refused: "null-b", inert: undefined });
    const drag = placementDrag(["a", "b"], { kind: "pane", pane: "a" }, { solver: solverOf([]), area: AREA });
    expect(drag.after("null-b")).toEqual({ ...drag.lift, refusal: { code: "withheld" }, landing: null });
  });
});

describe("the travel measure keeps a place inside its own group only", () => {
  // Two places meet at x = 200. From 6 px short of it to 12 px past: past the edge measure (6), within the travel (24).
  const [from, to] = [{ x: 194, y: 50 }, { x: 212, y: 50 }];
  const pair = (left?: string, right?: string) => hitOf(zone("left", box(100, 100), left === undefined ? {} : { group: left }), zone("right", box(200, 100), right === undefined ? {} : { group: right }));
  it("two zones of one group: the place is kept", () => expect(holdFrom(pair("g", "g"), from, to)).toBe("left"));
  it("two groups: it changes past the edge measure", () => expect(holdFrom(pair("g", "h"), from, to)).toBe("right"));
  it("no group is none in common: it changes, as it does where one has none", () => {
    expect(holdFrom(pair(), from, to), "neither has a group").toBe("right");
    expect(holdFrom(pair("", ""), from, to), "an empty group is none").toBe("right");
    expect(holdFrom(pair("g"), from, to)).toBe("right");
    expect(holdFrom(pair(undefined, "g"), from, to)).toBe("right");
  });
  it("the edge measure keeps any place, group or not", () => expect(holdFrom(pair(), from, { x: 205, y: 50 })).toBe("left"));
  it("a pointer started from home reads the rule from home", () => {
    const hit = pair();
    expect(hit.hold({ place: "home", from: { x: 104, y: 50 } }, { x: 104, y: 50 })?.place, "4 px past home's edge").toBe("home");
    expect(hit.hold(null, { x: 104, y: 50 })?.place).toBe("left");
  });
});

describe("what a drag refuses to start on", () => {
  it("a subject that is not drawn", () => {
    expect(() => placementDrag(["a"], { kind: "pane", pane: "zz" }, { solver: solverOf([]), area: AREA })).toThrow(/pane zz\) is not drawn/);
  });
});
