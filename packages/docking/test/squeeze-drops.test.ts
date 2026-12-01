/**
 * Drops and lifts on edges that don't fit, where `@n-uf/placement` draws the items squeezed (under their least) inside
 * the edge (decision 0015):
 *
 * - a drop never makes an edge lack more length than it did (`over` after the drop at most what it was with the item
 *   lifted; an edge that fits counts 0);
 * - a fixed item is never drawn shorter than the shorter of its least and its length with the item lifted: on random
 *   squeezed bars, every drop the first rule takes keeps that. A title's natural floor (decision 0005) is a rule of its
 *   own, which the first does not imply (a drop on a bar that fits may take a title toward its least), so the filter
 *   keeps the floor;
 * - a squeezed item is held at its form's least, the grab point clamped into it; put back home, the layout is as before.
 */
import { describe, expect, it } from "vitest";
import { formMain, itemSteps, type StackForm } from "@n-uf/placement/stack";
import { solve, stops, targets, type DockItem, type DockLayout, type DockState } from "../src";
import { liftItem } from "../src/changes";
import { axisOf, formsOf } from "../src/helpers";
import { liftIn } from "../src/targets/filter";
import { bar, byId, controls, group, readout, seeded, title } from "./fixture";

const EPS = 1e-6;
const ORIGIN = { x: 0, y: 0 };
const form = (kind: StackForm["kind"], min: number): StackForm => ({ kind, main: { min, natural: min }, cross: { natural: 28 } });
/** A toolbar with no » form: when its bar is too short it stays drawn and is squeezed with the movable items. */
const stuck = (id: string, used: number): DockItem => ({ id, kind: "group", used, forms: { row: [form("row", 120), form("icons", 60)], column: [form("icons", 60)] } });

/** A title bar of fixed parts and toolbars, a tools bar under it, at a width from roomy to far too narrow. */
function squeezedWindow(rnd: () => number): DockState {
  const items: DockItem[] = [title(), controls()];
  const tb = ["title"];
  let n = 0;
  for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) {
    const id = `g${n++}`;
    items.push(rnd() < 0.3 ? stuck(id, n) : group(id, n));
    tb.push(id);
  }
  if (rnd() < 0.5) {
    items.push(readout());
    tb.push("readout");
  }
  tb.push("controls");
  const below: string[] = [];
  for (let k = 0; k < 1 + Math.floor(rnd() * 2); k++) {
    const id = `g${n++}`;
    items.push(rnd() < 0.3 ? stuck(id, n) : group(id, n));
    below.push(id);
  }
  const width = 120 + Math.floor(rnd() * 420);
  return { stage: { x: 0, y: 0, width, height: 400 }, edges: [bar("titlebar", "top", 0, tb), bar("tools", "top", 1, below)], items: byId(items), floats: [], floatKinds: ["group"] };
}

const overs = (l: DockLayout): Map<string, number> => {
  const m = new Map<string, number>();
  for (const n of l.notes) if ("edge" in n && n.code === "overflow") m.set(n.edge, (m.get(n.edge) ?? 0) + n.over);
  return m;
};
const along = (l: DockLayout, id: string): number => {
  const it = l.items[id]!;
  const e = l.edges[it.edge!]!;
  return axisOf(e.side) === "column" ? it.rect.height : it.rect.width;
};
/** A fixed item's floor for a drop: its least, a title's (grows, takes no steps) natural. */
const floorOf = (s: DockState, l: DockLayout, id: string): number => {
  const it = l.items[id]!;
  const e = l.edges[it.edge!]!;
  const f = formsOf(s.items[id]!, axisOf(e.side))[it.form]!;
  return formMain(f, !itemSteps(s.items[id]!) && f.main.grows === true ? "natural" : "min", e.cross);
};
/** A fixed item's least along its edge (`main.min`). */
const leastOf = (s: DockState, l: DockLayout, id: string): number => {
  const it = l.items[id]!;
  const e = l.edges[it.edge!]!;
  return formMain(formsOf(s.items[id]!, axisOf(e.side))[it.form]!, "min", e.cross);
};
/** The state with `id` moved into `edge` at `at`, as a drop there would put it. */
function moved(s: DockState, id: string, edge: string, at: number): DockState {
  const edges = s.edges.map((e) => ({ ...e, items: e.items.filter((x) => x !== id) }));
  return { ...s, edges: edges.map((e) => (e.id === edge ? { ...e, items: [...e.items.slice(0, at), id, ...e.items.slice(at)] } : e)) };
}

describe("drops on edges that don't fit", () => {
  it("a drop never makes an edge lack more length than it did, and the fixed floor follows from it", () => {
    const rnd = seeded(714);
    let squeezedWindows = 0;
    let checked = 0;
    let refusedByOver = 0;
    let fixedSqueezed = 0;
    let titleRule = 0;
    const findings: string[] = [];
    let movableOnly = 0;
    for (let w = 0; w < 200; w++) {
      // Every other window: the tools bar holds only toolbars with no » form, which the over rule alone guards (no fixed
      // item there for the floor to protect), and the window is narrow enough for one more to overflow it.
      const plain = squeezedWindow(rnd);
      const below = plain.edges.find((e) => e.id === "tools")!.items;
      const kept = Object.fromEntries(Object.entries(plain.items).filter(([id]) => !below.includes(id)));
      const s: DockState =
        w % 2 === 1
          ? { ...plain, stage: { ...plain.stage, width: 200 + Math.floor(rnd() * 140) }, items: { ...kept, s1: stuck("s1", 90), s2: stuck("s2", 91) }, edges: plain.edges.map((e) => (e.id === "tools" ? { ...e, items: ["s1", "s2"] } : e)) }
          : plain;
      const now = solve(s);
      if (overs(now).size > 0) squeezedWindows++;
      for (const id of Object.keys(s.items).filter((x) => !s.items[x]!.fixed)) {
        const base = solve(liftItem(s, id));
        const before = overs(base);
        // Every target's layout: no edge lacks more than before.
        // (Home puts the item back: the window as it was before the lift, its own `over`.)
        const was = overs(now);
        for (const t of targets(s, id)) {
          const after = t.after(ORIGIN).layout;
          const ref = t.place.kind === "home" ? was : before;
          for (const [edge, over] of overs(after)) expect(over, `${w} ${id} ${t.id} ${edge}`).toBeLessThanOrEqual((ref.get(edge) ?? 0) + EPS);
          checked++;
        }
        // Every place on the title bar, solved by hand: the first rule, and whether the floor would refuse what it takes.
        const members = base.edges.titlebar ? s.edges.find((e) => e.id === "titlebar")!.items.filter((x) => x !== id).length : 0;
        for (let at = 0; at <= members; at++) {
          const after = solve(moved(s, id, "titlebar", at));
          const takes = [...overs(after)].every(([edge, over]) => over <= (before.get(edge) ?? 0) + EPS);
          if (!takes) {
            refusedByOver++;
            continue;
          }
          for (const [fid, b] of Object.entries(base.items)) {
            if (!b.fixed || b.inMenu || !after.items[fid] || after.items[fid]!.inMenu) continue;
            const had = along(base, fid);
            const least = leastOf(s, base, fid);
            if (had < least - 0.5) fixedSqueezed++;
            // The squeeze floor follows from the first rule: never shorter than the shorter of its least and before.
            if (along(after, fid) < Math.min(least, had) - 0.5) findings.push(`${w} ${id} at ${at}: ${fid} ${along(after, fid)} < min(${least}, ${had})`);
            // A title's natural floor (decision 0005) does not: on a bar that fits, a drop may take the title from its
            // natural toward its least without any overflow. The filter keeps that floor for itself.
            else if (along(after, fid) < Math.min(floorOf(s, base, fid), had) - 0.5) titleRule++;
          }
        }
        // The tools bar of toolbars with no » form: places there that would make it overflow, which only the over rule
        // refuses (the targets above held none of them).
        if (w % 2 === 1 && !s.edges.find((e) => e.id === "tools")!.items.includes(id)) {
          const n = s.edges.find((e) => e.id === "tools")!.items.length;
          for (let at = 0; at <= n; at++) {
            const after = solve(moved(s, id, "tools", at));
            if ((overs(after).get("tools") ?? 0) > (before.get("tools") ?? 0) + EPS && after.items[id]?.edge === "tools" && !after.items[id]!.inMenu) movableOnly++;
          }
        }
      }
    }
    expect(findings).toEqual([]);
    // (Only the title bar's toolbars with no » form can make the tools bar overflow: a few places, each of which a filter
    // without the over rule offers as a target, failing the row above.)
    expect(movableOnly).toBeGreaterThanOrEqual(5);
    expect(squeezedWindows).toBeGreaterThan(40);
    expect(checked).toBeGreaterThan(200);
    expect(refusedByOver).toBeGreaterThan(100);
    expect(fixedSqueezed).toBeGreaterThan(40);
    expect(titleRule).toBeGreaterThan(40);
  });

  it("holds a squeezed item at its form's least, the grab clamped into it, and puts it back home as it was", () => {
    const rnd = seeded(7140);
    let squeezed = 0;
    let atZero = 0;
    for (let w = 0; w < 300; w++) {
      // (Narrow windows: a movable item is squeezed only once every fixed part of its bar is at 0.)
      const wide = squeezedWindow(rnd);
      const s = { ...wide, stage: { ...wide.stage, width: 40 + Math.floor(rnd() * 200) } };
      const now = solve(s);
      for (const id of Object.keys(s.items).filter((x) => !s.items[x]!.fixed)) {
        const it = now.items[id];
        if (!it || it.inMenu || !it.edge) continue;
        const e = now.edges[it.edge]!;
        const least = formsOf(s.items[id]!, axisOf(e.side))[it.form]!.main.min;
        const len = along(now, id);
        if (len >= least - 0.5) continue;
        squeezed++;
        if (len <= EPS) atZero++;
        const own = liftIn(s, now, id, {}).lift.own;
        expect(own, `${w} ${id}`).toBeDefined();
        expect(axisOf(e.side) === "column" ? own!.height : own!.width, `${w} ${id}`).toBeCloseTo(least, 6);
        const home = stops(s, id).find((t) => t.place.kind === "home");
        if (home) expect(home.after(ORIGIN).layout.items[id]!.rect).toEqual(it.rect);
      }
    }
    expect(squeezed).toBeGreaterThan(10);
    expect(atZero).toBeGreaterThan(5);
  });
});
