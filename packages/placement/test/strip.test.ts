/** ./strip by example: the layout, each place and what it commits, home, and a pointer over scrolled content. */
import { describe, expect, it } from "vitest";
import type { Rect } from "../index";
import { placementDrag, type PlacementSubject } from "../src/solver";
import { scrollingStrip, type Strip, type StripOptions, type StripPlace } from "../src/strip";

const AREA: Rect = { x: 0, y: 0, width: 600, height: 400 };
/** a (200) · b (300) · c, d stacked, c drawn (200) · e (240): 970 px with gaps of 10, in an area of 600. */
const strip: Strip<string> = {
  columns: [
    { id: "A", width: 200, panes: ["a"] },
    { id: "B", width: 300, panes: ["b"] },
    { id: "S", width: 200, panes: ["c", "d"] },
    { id: "E", width: 240, panes: ["e"] },
  ],
};
const pane = (p: string): PlacementSubject<string> => ({ kind: "pane", pane: p });
const stack: PlacementSubject<string> = { kind: "stack", stack: { id: "S", members: ["c", "d"], active: "c" } };
const dragOf = (subject: PlacementSubject<string>, options: StripOptions<string> = {}, scroll?: () => { x: number; y: number }) =>
  placementDrag(strip, subject, { solver: scrollingStrip<string>({ gap: 10, stacks: true, ...options }), area: AREA, ...(scroll ? { scroll } : {}) });
const order = (s: Strip<string>): string => s.columns.map((c) => c.panes.join("+")).join(" ");
const after = (subject: PlacementSubject<string>, place: StripPlace, options?: StripOptions<string>): string => {
  const a = dragOf(subject, options).after(place);
  return a.refusal ? `refused ${a.refusal.code}` : order(a.state);
};

describe("scrollingStrip: the layout", () => {
  it("columns at their own widths, the drawn pane of each, and the content past the area", () => {
    const { layout } = dragOf(pane("a")).lift;
    expect([...layout.panes].map(([k, r]) => [k, r.x, r.width])).toEqual([["a", 0, 200], ["b", 210, 300], ["c", 520, 200], ["e", 730, 240]]);
    expect(layout.content).toEqual({ x: 0, y: 0, width: 970, height: 400 });
    expect(dragOf(pane("a"), { append: 50 }).lift.layout.content!.width, "the end to append to scrolls into view").toBe(1030);
  });
  it("no content where the columns fit, and a width that is no length counts as 0", () => {
    const solver = scrollingStrip<string>();
    expect(solver.solve({ columns: [{ id: "A", width: 200, panes: ["a"] }] }, AREA).content).toBeUndefined();
    expect(solver.solve({ columns: [{ id: "A", width: Number.NaN, panes: ["a"] }, { id: "B", width: 50, panes: ["b"] }] }, AREA).panes.get("b")).toEqual({ x: 0, y: 0, width: 50, height: 400 });
  });
});

describe("scrollingStrip: what each place commits", () => {
  it("a whole column: insert, swap, join, append", () => {
    expect(after(pane("a"), { kind: "insert", column: "S", side: "left" })).toBe("b a c+d e");
    expect(after(pane("a"), { kind: "insert", column: "E", side: "right" })).toBe("b c+d e a");
    expect(after(pane("a"), { kind: "swap", column: "E" })).toBe("e b c+d a");
    expect(after(pane("a"), { kind: "join", column: "S" })).toBe("b c+d+a e");
    expect(after(pane("a"), { kind: "append" }, { append: 40 })).toBe("b c+d e a");
    expect(after(stack, { kind: "insert", column: "A", side: "left" })).toBe("c+d a b e");
    expect(after(stack, { kind: "join", column: "B" })).toBe("a b+c+d e");
  });
  it("a pane torn out of a stack: a column of its own, or a trade with the pane it is dropped on", () => {
    expect(after(pane("d"), { kind: "insert", column: "A", side: "right" })).toBe("a d b c e");
    expect(after(pane("d"), { kind: "swap", column: "A" })).toBe("d b c+a e");
    const torn = dragOf(pane("d"), { width: () => 111 }).after({ kind: "insert", column: "S", side: "right" });
    expect(torn.landing, "its own width").toEqual({ x: 730, y: 0, width: 111, height: 400 });
    expect(dragOf(pane("d")).after({ kind: "insert", column: "S", side: "right" }).landing!.width, "else the width of the column it leaves").toBe(200);
  });
  it("refusals: the subject's own column, a column that is not there, a place the host withholds", () => {
    expect(after(pane("a"), { kind: "swap", column: "A" })).toBe("refused self");
    expect(after(pane("a"), { kind: "join", column: "A" })).toBe("refused self");
    expect(after(pane("a"), { kind: "insert", column: "gone", side: "left" })).toBe("refused missing");
    const options: StripOptions<string> = { allows: (place) => place.kind !== "swap" };
    expect(after(pane("a"), { kind: "swap", column: "B" }, options)).toBe("refused withheld");
    expect(after(pane("a"), { kind: "swap", column: "A" }, options), "its own column is said first").toBe("refused self");
    const withheld = dragOf(pane("a"), options);
    expect(withheld.after({ kind: "swap", column: "B" }).state, "a refused place is the lift").toBe(strip);
  });
});

describe("scrollingStrip: the drag over it", () => {
  it("home is the column's gap; a torn pane leaves none; an insert at either side of the gap is home", () => {
    const drag = dragOf(pane("b"));
    expect(drag.home).toEqual({ x: 210, y: 0, width: 300, height: 400 });
    expect(dragOf(pane("d")).home).toBeNull();
    expect(drag.hit("lift").placeAt({ x: 190, y: 200 }), "the right quarter of a, beside b's old place").toBe("home");
    expect(drag.hit("lift").placeAt({ x: 530, y: 200 }), "the left quarter of the stack").toBe("home");
    expect(drag.hit("lift").placeAt({ x: 20, y: 200 })).toBe("insert:left:A");
  });

  it("a column's quarters insert, its middle swaps above and joins below; without stacks the middle swaps", () => {
    const hit = dragOf(pane("a")).hit("lift");
    expect([[220, 200], [360, 100], [360, 300], [500, 200]].map(([x, y]) => hit.placeAt({ x: x!, y: y! }))).toEqual(["home", "swap:B", "join:B", "insert:right:B"]);
    expect(dragOf(pane("a"), { stacks: false }).hit("lift").placeAt({ x: 360, y: 300 })).toBe("swap:B");
  });

  it("the scroll is asked at every read: content that moves under a still pointer is read anew", () => {
    let x = 0;
    const hit = dragOf(pane("a"), {}, () => ({ x, y: 0 })).hit("lift");
    const p = { x: 360, y: 100 };
    const taken = hit.hold(null, p);
    expect(taken).toEqual({ place: "swap:B", from: p });
    x = 370;
    expect(hit.placeAt(p), "the pointer is over the last column's start").toBe("insert:left:E");
    expect(hit.hold(taken, p)).toEqual({ place: "insert:left:E", from: { x: 730, y: 100 } });
  });

  it("content outside the area is not hit, and a place held is let go past the edge measure", () => {
    const hit = dragOf(pane("a"), {}, () => ({ x: 0, y: 0 })).hit("lift");
    expect(hit.placeAt({ x: 620, y: 100 }), "the stack runs on there, out of sight").toBeNull();
    const taken = hit.hold(null, { x: 590, y: 100 });
    expect(taken?.place).toBe("swap:S");
    expect(hit.hold(taken, { x: 604, y: 100 })?.place, "within the edge measure").toBe("swap:S");
    expect(hit.hold(taken, { x: 607, y: 100 })).toBeNull();
  });
});
