/**
 * A dock state and a layout are values: what a solve, a divider verb or a drag gives depends on what they hold, never on
 * which object holds it. Two properties, over the generated windows, the document windows and the one-layout sweep's:
 *
 * - **solve-previous-idempotent:** a state solved with its own layout as `previous` is that layout again, however it came to
 *   be (after a resize, a use, an item closed and opened). The one difference is the `content-changed` note, which tells
 *   what moved since `previous`: nothing. The divider verbs rest on it: they read the layout on screen by solving with it.
 * - **value-clone-invariance:** a clone of the state, of the layout, or of both (`structuredClone`, or stored as JSON and read
 *   back) gives the same dividers, resizes, targets, lanes and held layouts as the originals.
 */
import { describe, expect, it } from "vitest";
import { closeItem, dividers, dockDrag, lanes, markUsed, openItem, resetBetween, resizeBetween, solve, stops, targets, type DockLane, type DockLayout, type DockState } from "../src";
import { WINDOW_A, WINDOW_B, winState } from "../src/testing/windows";
import { anchorState, byId, column, panel, windowState } from "./fixture";
import { modelState } from "./model-window";
import { sweepWindows } from "./one-layout-windows";

/** A layout but for the note of what moved since `previous`. */
const still = (l: DockLayout): DockLayout => ({ ...l, notes: l.notes.filter((n) => n.code !== "content-changed") });
/** Every way a value is copied on its way through a host: a structured clone, and stored as text and read back. */
const COPIES: readonly (readonly [string, <T>(v: T) => T])[] = [
  ["structuredClone", (v) => structuredClone(v)],
  ["JSON", <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T],
];

const windows = (seeds: number): [string, DockState][] => [
  ["document", windowState()],
  ["narrow document", windowState(760, 520)],
  ["anchor", anchorState()],
  ...(["bar", "ride"] as const).flatMap((handFold): [string, DockState][] => [
    [`window A, ${handFold}`, winState(WINDOW_A, { size: 300, handFold })],
    [`window B, ${handFold}`, winState(WINDOW_B, { size: 300, handFold })],
  ]),
  ...Array.from({ length: seeds }, (_, i): [string, DockState] => [`model ${i + 1}`, modelState(i + 1, i % 2 === 1, i % 3 === 2)]),
];
const sized = (s: DockState, by: number): DockState => ({ ...s, stage: { ...s.stage, width: Math.round(s.stage.width * by), height: Math.round(s.stage.height * by) } });

describe("solve-previous-idempotent", () => {
  it("a state solved with its own layout is that layout, along resizes, uses, and items closed and opened", () => {
    let solves = 0;
    let gaveWay = 0;
    for (const [name, s] of [...windows(30), ...sweepWindows().map((w): [string, DockState] => [w.name, w.state])]) {
      const step = (at: string, state: DockState, previous?: DockLayout): DockLayout => {
        const l = solve(state, previous ? { previous } : {});
        expect(still(solve(state, { previous: l })), `${name}, ${at}`).toEqual(still(l));
        solves++;
        // The step where a layout kept by `previous` is not the one a fresh solve gives: the property's hard case.
        if (JSON.stringify(still(l)) !== JSON.stringify(still(solve(state)))) gaveWay++;
        return l;
      };
      let l = step("fresh", s);
      for (const by of [0.75, 0.55, 0.8, 1.1]) l = step(`resized by ${by}`, sized(s, by), l);
      l = solve(s);
      for (const id of Object.keys(s.items).slice(0, 4)) {
        l = step(`${id} used`, markUsed(s, id), l);
        const closed = closeItem(s, id);
        step(`${id} opened again`, openItem(closed, id), step(`${id} closed`, closed, l));
      }
    }
    expect(solves).toBeGreaterThan(500);
    expect(gaveWay).toBeGreaterThan(20);
  });
});

/** A left column too short for three open panels, `a` the oldest: `a` gives way to its header, `b` and `c` are open. */
const crowded = (): DockState => ({
  stage: { x: 0, y: 0, width: 1000, height: 300 },
  edges: [column("left", "left", 0, ["a", "b", "c"])],
  items: byId([panel("a", 1), panel("b", 2), panel("c", 3)]),
  floats: [],
  floatKinds: ["panel"],
});

describe("value-clone-invariance", () => {
  it("a cloned layout keeps the panels on screen: its dividers are theirs, and a resize between them moves", () => {
    const s0 = crowded();
    // `a` pressed: under `previous` a use reshapes nothing, so `a` stays its header; a fresh solve would fold `b` instead.
    const s = markUsed(s0, "a");
    const onScreen = solve(s, { previous: solve(s0) });
    const open = (l: DockLayout): string[] => ["a", "b", "c"].filter((id) => l.items[id]!.formKind === "open");
    expect(open(onScreen)).toEqual(["b", "c"]);
    expect(open(solve(s))).toEqual(["a", "c"]);
    for (const [how, copy] of COPIES) {
      for (const [what, state, layout] of [
        ["the layout", s, copy(onScreen)],
        ["the state", copy(s), onScreen],
        ["both", copy(s), copy(onScreen)],
      ] as const) {
        const at = `${what} copied by ${how}`;
        expect(dividers(state, layout).map((d) => [d.before, d.after]), at).toEqual([["b", "c"]]);
        const resized = resizeBetween(state, "b", "c", 10, { layout });
        expect(resized, `${at}: the resize is no no-op`).not.toBe(state);
        const l = solve(resized, { previous: layout });
        expect(l.items.b!.rect.height, at).toBeCloseTo(onScreen.items.b!.rect.height + 10, 6);
        expect(l.items.a!.rect, at).toEqual(onScreen.items.a!.rect);
        const reset = solve(resetBetween(resized, "b", "c", { layout: copy(l) }), { previous: l });
        expect(reset.items.b!.rect.height, at).toBeCloseTo(onScreen.items.b!.rect.height, 6);
      }
    }
  });

  it("the verbs give the same for a layout and its copy, on screen by `previous` too", () => {
    let dragged = 0;
    for (const [name, s0] of windows(80)) {
      const s = markUsed(s0, Object.keys(s0.items).find((id) => !s0.items[id]!.fixed)!);
      const l = solve(s, { previous: solve(s0) });
      const list = dividers(s, l);
      for (const [how, copy] of COPIES) {
        expect(dividers(copy(s), copy(l)), `${name}, ${how}`).toEqual(list);
        for (const d of list) {
          const by = d.range.max > 1 ? d.range.max / 2 : d.range.min / 2;
          const at = `${name}, ${d.before}|${d.after}, ${how}`;
          expect(resizeBetween(copy(s), d.before, d.after, by, { layout: copy(l) }), at).toEqual(resizeBetween(s, d.before, d.after, by, { layout: l }));
          expect(resetBetween(copy(s), d.before, d.after, { layout: copy(l) }), at).toEqual(resetBetween(s, d.before, d.after, { layout: l }));
          dragged++;
        }
      }
    }
    expect(dragged).toBeGreaterThan(20);
  });

  it("a drag of a copied state is the same drag: its targets, stops, lanes and the layout of each held place", () => {
    const read = (ls: readonly DockLane[]) => ls.map((l) => ({ ...l, spots: l.spots.map((sp) => ({ ...sp, target: { ...sp.target, after: undefined } })) }));
    let lines = 0;
    for (const [name, s] of windows(12)) {
      const previous = solve(s);
      for (const id of Object.keys(s.items).filter((k) => !s.items[k]!.fixed && !s.items[k]!.closed).slice(0, 3)) {
        const drag = dockDrag(s, id, { previous });
        lines += drag.regions.lanes.filter((l) => /^(column|sideBar):/.test(l.id)).length;
        for (const [how, copy] of COPIES) {
          const at = `${name}, ${id}, ${how}`;
          const [cs, options] = [copy(s), { previous: copy(previous) }];
          expect(targets(cs, id, options).map((t) => ({ ...t, after: undefined })), at).toEqual(targets(s, id, { previous }).map((t) => ({ ...t, after: undefined })));
          expect(stops(cs, id, options).map((t) => t.id), at).toEqual(stops(s, id, { previous }).map((t) => t.id));
          expect(read(lanes(cs, id, options).lanes), at).toEqual(read(drag.regions.lanes));
          const other = dockDrag(cs, id, options);
          for (const sp of drag.regions.lanes.map((l) => l.spots[0]!)) {
            const held = { kind: "spot" as const, spot: sp.id, point: { x: sp.landing.x + 5, y: sp.landing.y + 5 } };
            const { spots: _a, ...a } = drag.after(held);
            const { spots: _b, ...b } = other.after(held);
            expect(b, `${at}, ${sp.id}`).toEqual(a);
          }
        }
      }
    }
    // The lanes of new columns and side bars, named by the line each lies on.
    expect(lines).toBeGreaterThan(10);
  });
});
