/**
 * A rail that doesn't fit puts tiles into a » at its end, as a bar does (both rail kinds: a side's rail strip and a column
 * drawn as a rail; both rail modes):
 *
 * - titles step down to tiles first; within one level nothing goes into the » while something can still take a shorter
 *   drawn form, and a pin or a priority moves its own item and nothing else; in a column that holds both, panel tiles go
 *   into the » before toolbars;
 * - the tiles that give way first go into the », by the give-way order, and come back in exact reverse;
 * - every drawn tile is whole; every member is drawn or listed under the », never both;
 * - `form` is always one of the host's forms (a » member's is its tile), `inMenu` says it lies in a »;
 * - an item lifted from any » is held at the nearest form at or before `form` that isn't a menu form; its home is the »
 *   entry, and a home drop changes nothing, the use order included;
 * - a drop onto a full rail lands drawn; a drop over the » lands at the end stop (last in ring order); the end line is the
 *   » entry's start; a drop never makes a rail lack more length than it did.
 */
import { describe, expect, it } from "vitest";
import { contains, type Rect } from "@n-uf/placement";
import { formLevel, formMain, formMenu, type StackFit, type StackForm } from "@n-uf/placement/stack";
import { inputOf } from "../src/solve/edge";
import { foldItem, solve, stops, targets, type DockItem, type DockLayout, type DockState, type RailMode } from "../src";
import { liftItem, markUsed } from "../src/changes";
import { grabOf } from "../src/grab";
import { axisOf, formsOf, growsOnBar, railDrawn } from "../src/helpers";
import { context, liftIn } from "../src/targets/filter";
import { railStops } from "../src/targets/virtual";
import { CROWD, TILE, crowdPanel, crowdedColumnRail, crowdedRail } from "./crowded-rail-windows";
import { byId, column, group, panel, seeded, windowState } from "./fixture";

const EPS = 1e-6;
const ORIGIN = { x: 0, y: 0 };
type Side = "left" | "right";

/** The ids shown on a side's rail (drawn or in its »), in rail order: the segments and the » members merged by place. */
const membersOf = (l: DockLayout, side: Side): string[] => Object.keys(l.items).filter((id) => l.items[id]!.rail === side);
const menuOf = (l: DockLayout, side: Side): readonly string[] => (l.rails[side] as { menu?: { items: readonly string[] } | null } | undefined)?.menu?.items ?? [];
const menuRectOf = (l: DockLayout, side: Side): Rect | undefined => (l.rails[side] as { menu?: { rect: Rect } | null } | undefined)?.menu?.rect;
const segmentIds = (l: DockLayout, side: Side): string[] => l.rails[side]?.segments.map((s) => s.id) ?? [];

interface RandomRail {
  readonly state: DockState;
  readonly entry: number;
  readonly order: readonly string[];
}

/**
 * A side's rail strip with `n` folded panels (each in a dynamic column of its own), random tiles longer than the » entry,
 * titles longer than the tiles, random ages, kept flags and (with `levels`) priorities, at a random stage height.
 */
function randomRail(rnd: () => number, o: { levels?: boolean; mode?: RailMode; height?: number } = {}): RandomRail {
  const n = 1 + Math.floor(rnd() * 12);
  const entry = 16 + Math.floor(rnd() * 44);
  const items: Record<string, DockItem> = {};
  const order: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = `p${i}`;
    const tile = entry + 2 + Math.floor(rnd() * Math.max(1, 80 - entry));
    const title = tile + 10 + Math.floor(rnd() * 60);
    const column: StackForm[] = [
      { kind: "open", main: { min: 120, natural: 300, grows: true }, cross: { natural: 280, min: 200 } },
      { kind: "header", main: { min: 34, natural: 34 }, cross: { natural: 280, min: 32 } },
      { kind: "rail", main: { min: title, natural: title }, cross: { natural: 32 }, title: true },
      { kind: "rail", main: { min: tile, natural: tile }, cross: { natural: 32 } },
    ];
    items[id] = {
      id,
      kind: "panel",
      used: Math.floor(rnd() * 20),
      from: 1,
      forms: { column },
      ...(rnd() < 0.2 ? { kept: true } : {}),
      ...(o.levels && rnd() < 0.5 ? { priority: Math.floor(rnd() * 4) } : {}),
    } as DockItem;
    order.push(id);
  }
  const template = { accepts: ["panel"], cross: { min: 200, max: 560, rail: 32 }, gap: 0 };
  const mode = o.mode ?? (rnd() < 0.5 ? "titles" : "icons");
  const state = {
    stage: { x: 0, y: 0, width: 1440, height: o.height ?? 20 + Math.floor(rnd() * 900) },
    edges: order.map((id, i) => ({ id: `left-${id}`, side: "left" as const, ring: i, column: true, items: [id], ...template })),
    items,
    floats: [],
    floatKinds: ["panel"],
    columns: { left: template, right: template },
    rails: { left: { width: 32, accepts: ["panel"], menu: { main: entry } }, right: { width: 32, accepts: ["panel"] } },
    railModes: { left: mode },
    contentMin: { width: 320, height: 240 },
    gutter: 0,
  } as DockState;
  return { state, entry, order };
}

/** The give-way key of `id`'s step into a form of `rank` (its priority added): lower goes first. */
function keyOf(s: DockState, order: readonly string[], id: string, rank: number): number[] {
  const it = s.items[id]!;
  return [rank + (it.priority ?? 0), it.kept ? 1 : 0, it.used ?? 0, -order.indexOf(id)];
}
const before = (a: number[], b: number[]): boolean => {
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i]! - b[i]!) > EPS) return a[i]! < b[i]!;
  return false;
};

describe("a side's rail with more tiles than fit", () => {
  it("every tile whole: at every length at least the entry's, in both modes, no member is squeezed", () => {
    const rnd = seeded(7720);
    let withMenu = 0;
    let icons = 0;
    for (let k = 0; k < 400; k++) {
      const { state: s, entry } = randomRail(rnd);
      const l = solve(s);
      const rail = l.rails.left;
      if (!rail || rail.rect.height < entry) continue;
      if (menuOf(l, "left").length > 0) {
        withMenu++;
        if (s.railModes?.left === "icons") icons++;
      }
      for (const g of rail.segments) {
        const f = formsOf(s.items[g.id]!, "column")[l.items[g.id]!.form]!;
        expect(g.rect.height, `seed ${k}: ${g.id} whole`).toBeGreaterThanOrEqual(f.main.min - 0.5);
        expect(g.rect.y, `seed ${k}: ${g.id} inside`).toBeGreaterThanOrEqual(rail.rect.y - EPS);
        expect(g.rect.y + g.rect.height, `seed ${k}: ${g.id} inside`).toBeLessThanOrEqual(rail.rect.y + rail.rect.height + EPS);
      }
    }
    expect(withMenu, "rails with a »").toBeGreaterThan(50);
    expect(icons, "icons-mode rails with a »").toBeGreaterThan(20);
  });

  it("reach: every member is a segment or in the », never both, each in rail order; the » sits at the rail's end", () => {
    const rnd = seeded(7721);
    let withMenu = 0;
    for (let k = 0; k < 400; k++) {
      const { state: s, entry, order } = randomRail(rnd);
      const l = solve(s);
      const rail = l.rails.left;
      if (!rail) continue;
      const segs = segmentIds(l, "left");
      const menu = menuOf(l, "left");
      const all = membersOf(l, "left");
      expect([...segs, ...menu].sort(), `seed ${k}: one list`).toEqual([...all].sort());
      expect(segs.filter((id) => menu.includes(id)), `seed ${k}: never both`).toEqual([]);
      expect(segs, `seed ${k}: segments in rail order`).toEqual(order.filter((id) => segs.includes(id)));
      expect(menu, `seed ${k}: » members in rail order`).toEqual(order.filter((id) => menu.includes(id)));
      for (const id of all) expect(!!l.items[id]!.inMenu, `seed ${k}: ${id} inMenu`).toBe(menu.includes(id));
      for (let i = 1; i < rail.segments.length; i++) expect(rail.segments[i]!.rect.y, `seed ${k}: no overlap`).toBeGreaterThanOrEqual(rail.segments[i - 1]!.rect.y + rail.segments[i - 1]!.rect.height - EPS);
      const m = menuRectOf(l, "left");
      expect(!!m, `seed ${k}: a » iff a member is in it`).toBe(menu.length > 0);
      if (!m) continue;
      withMenu++;
      for (const id of menu) expect(l.items[id]!.rect, `seed ${k}: ${id} at the »`).toEqual(m);
      expect(m.x, `seed ${k}: » across`).toBeCloseTo(rail.rect.x, 6);
      expect(m.width, `seed ${k}: » across`).toBeCloseTo(rail.rect.width, 6);
      expect(m.y + m.height, `seed ${k}: » at the rail's end`).toBeCloseTo(rail.rect.y + rail.rect.height, 6);
      expect(m.height, `seed ${k}: » size`).toBeCloseTo(Math.min(entry, rail.rect.height), 6);
      const last = rail.segments.at(-1);
      if (last) expect(last.rect.y + last.rect.height, `seed ${k}: the last tile before the »`).toBeLessThanOrEqual(m.y + EPS);
    }
    expect(withMenu, "rails with a »").toBeGreaterThan(50);
  });

  it("the » comes last within a level: no member is in the » while a member of the same level shows its title", () => {
    const rnd = seeded(7722);
    let checked = 0;
    for (let k = 0; k < 400; k++) {
      const { state: s } = randomRail(rnd, { levels: true, mode: "titles" });
      const l = solve(s);
      const menu = menuOf(l, "left");
      if (menu.length === 0) continue;
      for (const id of segmentIds(l, "left")) {
        if (l.items[id]!.railTitle !== "left") continue;
        const level = s.items[id]!.priority ?? 0;
        for (const m of menu) {
          checked++;
          expect((s.items[m]!.priority ?? 0) !== level, `seed ${k}: ${m} in the » while ${id} of its level shows its title`).toBe(true);
        }
      }
    }
    expect(checked, "titles drawn beside a » member").toBeGreaterThan(20);
  });

  it("with priorities, the full comparator decides: a » member's step ranks before every title's and every tile's still drawn", () => {
    const rnd = seeded(7723);
    let pairs = 0;
    for (let k = 0; k < 400; k++) {
      const { state: s, order } = randomRail(rnd, { levels: true, mode: "titles" });
      const l = solve(s);
      const menu = menuOf(l, "left");
      if (menu.length === 0) continue;
      // The » form ranks one above the forms' own ranks (all 0 here), a member's priority added.
      for (const m of menu)
        for (const id of segmentIds(l, "left")) {
          const title = l.items[id]!.railTitle === "left";
          pairs++;
          expect(before(keyOf(s, order, m, 1), keyOf(s, order, id, title ? 0 : 1)), `seed ${k}: ${m}'s » step before ${id}'s ${title ? "title" : "tile"} step`).toBe(true);
        }
    }
    expect(pairs, "» members against drawn members").toBeGreaterThan(200);
  });

  it("a level moves one item: prioritising one panel leaves the order of every other pair of steps as it was", () => {
    const rnd = seeded(7724);
    let compared = 0;
    for (let k = 0; k < 200; k++) {
      // (A rail one px longer than its entry, shorter than every tile beside it: every step is taken, so the two histories
      // hold the same steps.)
      const { state: s0, order, entry } = randomRail(rnd, { mode: "titles" });
      const s = { ...s0, stage: { ...s0.stage, height: entry + 1 } };
      if (order.length < 3) continue;
      const moved = order[Math.floor(rnd() * order.length)]!;
      const raised = { ...s, items: { ...s.items, [moved]: { ...s.items[moved]!, priority: 1 + Math.floor(rnd() * 3) } } };
      const steps = (st: DockState): string[] => (solve(st).rails.left?.stack?.steps ?? []).filter((x) => x.id !== moved).map((x) => `${x.id}:${x.to}`);
      compared++;
      expect(steps(raised), `seed ${k}: raising ${moved}`).toEqual(steps(s));
    }
    expect(compared).toBeGreaterThan(100);
  });

  it("gives way in the give-way order: with no priorities the » holds the first members by kept, age and place", () => {
    const rnd = seeded(7725);
    let withMenu = 0;
    for (let k = 0; k < 400; k++) {
      const { state: s, order } = randomRail(rnd);
      const l = solve(s);
      const menu = menuOf(l, "left");
      if (menu.length === 0) continue;
      withMenu++;
      const ranked = [...order].sort((a, b) => (before(keyOf(s, order, a, 1), keyOf(s, order, b, 1)) ? -1 : 1));
      expect([...menu].sort(), `seed ${k}: the » holds the first in give-way order`).toEqual(ranked.slice(0, menu.length).sort());
      // Titles first: no title drawn while a member is in the ».
      for (const id of segmentIds(l, "left")) expect(l.items[id]!.railTitle, `seed ${k}: ${id} titles first`).toBeUndefined();
    }
    expect(withMenu).toBeGreaterThan(50);
  });

  it("comes back in exact reverse, in both modes: shrinking then growing gives the same layouts on the way back", () => {
    for (const mode of ["titles", "icons"] as const)
      for (let seed = 1; seed <= 20; seed++) {
        const { state: s0 } = randomRail(seeded(7726 + seed), { mode, height: 1000 });
        const heights: number[] = [];
        for (let h = 1000; h >= 30; h -= 23) heights.push(h);
        const at = (h: number): DockState => ({ ...s0, stage: { ...s0.stage, height: h } });
        const key = (l: DockLayout): string => JSON.stringify({ segs: l.rails.left?.segments.map((g) => [g.id, Math.round(g.rect.y * 100), Math.round(g.rect.height * 100)]), menu: menuOf(l, "left"), forms: Object.fromEntries(membersOf(l, "left").map((id) => [id, l.items[id]!.form])) });
        let previous = solve(at(1000));
        const down = new Map<number, string>();
        for (const h of heights) {
          previous = solve(at(h), { previous });
          down.set(h, key(previous));
        }
        for (const h of [...heights].reverse()) {
          previous = solve(at(h), { previous });
          expect(key(previous), `${mode} seed ${seed} at ${h}`).toBe(down.get(h));
        }
      }
  });

  it("a use alone moves nothing under `previous`, in both modes: the member used longest ago stays in the » once used", () => {
    let checked = 0;
    for (const mode of ["titles", "icons"] as const)
      for (const h of [400, 300, 200]) {
        const s = crowdedRail(h, { mode });
        const l = solve(s);
        const first = menuOf(l, "left")[0];
        if (first === undefined) continue;
        checked++;
        const used = markUsed(s, first);
        expect(menuOf(solve(used, { previous: l }), "left"), `${mode} ${h}: ${first} used, under previous`).toEqual(menuOf(l, "left"));
        expect(menuOf(solve(used), "left"), `${mode} ${h}: ${first} used, solved afresh`).not.toContain(first);
      }
    expect(checked).toBeGreaterThan(3);
  });

  it("the crowd at a 400 px stage: six whole tiles, the two used longest ago in the », nothing at 0", () => {
    for (const mode of ["titles", "icons"] as const) {
      const l = solve(crowdedRail(400, { mode }));
      const rail = l.rails.left!;
      expect(rail.rect.height, mode).toBeCloseTo(400, 6);
      expect(segmentIds(l, "left"), mode).toEqual(["c", "d", "e", "f", "g", "h"]);
      expect(menuOf(l, "left"), mode).toEqual(["a", "b"]);
      for (const g of rail.segments) expect(g.rect.height, `${mode} ${g.id}`).toBeCloseTo(TILE, 6);
      expect(menuRectOf(l, "left"), mode).toEqual({ x: rail.rect.x, y: rail.rect.y + 400 - 28, width: rail.rect.width, height: 28 });
    }
  });

  it("opening a member in the » (unfolding its column) takes it off the rail and out of the »", () => {
    const s = crowdedRail(400);
    const l = solve(s);
    expect(menuOf(l, "left")).toContain("a");
    const opened = solve(foldItem(s, "a", false), { previous: l });
    expect(opened.items.a!.rail, "a is open").toBeUndefined();
    expect(menuOf(opened, "left"), "a is out of the »").not.toContain("a");
  });
});

describe("`form` is always one of the host's forms", () => {
  /** Ten fixture panels (each with its own menu form after its tile) folded by hand in one column drawn as a rail. */
  const columnRail = (height: number): DockState => {
    const ids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    return { stage: { x: 0, y: 0, width: 1200, height }, edges: [column("left", "left", 0, ids, { menu: { main: 28 } })], items: byId(ids.map((id, i) => panel(id, i + 1, { from: 1 }))), floats: [], floatKinds: ["panel"] };
  };

  it("for every item in every layout, `form` indexes the host's forms and `formKind` is that form's kind; `inMenu` exactly for » members", () => {
    const states: [string, DockState][] = [];
    for (const h of [800, 400, 300, 200, 120]) states.push([`side rail ${h}`, crowdedRail(h)], [`side rail icons ${h}`, crowdedRail(h, { mode: "icons" })], [`column rail ${h}`, crowdedColumnRail(h)], [`fixture column rail ${h}`, columnRail(h)]);
    for (const [w, h] of [[1200, 800], [640, 480], [420, 300]] as const) states.push([`window ${w}x${h}`, windowState(w, h)]);
    let inMenu = 0;
    for (const [name, s] of states) {
      const l = solve(s);
      const listed = new Set([...Object.values(l.edges).flatMap((e) => e.menu?.items ?? []), ...(["left", "right"] as const).flatMap((side) => menuOf(l, side))]);
      for (const [id, it] of Object.entries(l.items)) {
        const f = formsOf(s.items[id]!, it.axis)[it.form];
        expect(f, `${name}: ${id}'s form ${it.form} is a host form`).toBeDefined();
        expect(it.formKind, `${name}: ${id}'s formKind`).toBe(f!.kind);
        expect(!!it.inMenu, `${name}: ${id} inMenu iff listed`).toBe(listed.has(id));
        if (it.inMenu) inMenu++;
      }
    }
    expect(inMenu, "items in a »").toBeGreaterThan(20);
  });

  it("one » per panel: a panel in a rail's » reports its tile, never its own menu form; a panel in an open column reports its own", () => {
    let railed = 0;
    for (const h of [300, 200, 120]) {
      const l = solve(columnRail(h));
      for (const id of l.edges.left!.menu?.items ?? []) {
        railed++;
        expect(l.items[id]!.formKind, `${h}: ${id} in the column rail's »`).toBe("rail");
        expect(l.items[id]!.form, `${h}: ${id}'s tile`).toBe(2);
      }
    }
    expect(railed, "panels in a column rail's »").toBeGreaterThan(5);
    let open = 0;
    for (const [w, h] of [[640, 300], [420, 240]] as const) {
      const s = windowState(w, h);
      const l = solve(s);
      for (const e of Object.values(l.edges))
        for (const id of e.menu?.items ?? []) {
          if (l.items[id]!.rail) continue;
          open++;
          expect(formMenu(formsOf(s.items[id]!, l.items[id]!.axis)[l.items[id]!.form]!), `${w}x${h}: ${id} in an open edge's » reports its own menu form`).toBe(true);
        }
    }
    expect(open, "items in an open edge's »").toBeGreaterThan(0);
  });
});

describe("a column drawn as a rail with panels and a toolbar", () => {
  it("panel tiles go into the » after the toolbar's fold and before the toolbar goes into it; a pin moves only the toolbar", () => {
    let panelsIn = 0;
    let pinFirst = 0;
    for (let h = 1000; h >= 60; h -= 13) {
      const l = solve(crowdedColumnRail(h));
      const tools = l.items.tools!;
      const panels = CROWD.filter((id) => l.items[id]!.inMenu);
      if (panels.length > 0) {
        panelsIn++;
        expect(tools.inMenu || tools.formKind === "fold", `${h}: the toolbar folded before a panel tile goes into the »`).toBe(true);
      }
      if (tools.inMenu) expect(panels.length, `${h}: every panel tile in the » before the toolbar`).toBe(CROWD.length);
      const pinned = solve(crowdedColumnRail(h, { pinned: true }));
      // The pinned toolbar keeps a longer form, so more panels may give way, but in the same order: one set holds the other.
      const pinnedIn = CROWD.filter((id) => pinned.items[id]!.inMenu);
      const [less, more] = pinnedIn.length <= panels.length ? [pinnedIn, panels] : [panels, pinnedIn];
      expect(less.every((id) => more.includes(id)), `${h}: a pin leaves the panels' order as it was (${panels.join()} vs ${pinnedIn.join()})`).toBe(true);
      // The pin is a level of the toolbar's own: the panels' » keeps its rank within the level, so tiles go in first.
      if (pinnedIn.length > 0 && pinned.items.tools!.formKind === "icons") pinFirst++;
    }
    expect(panelsIn, "heights with a panel tile in the »").toBeGreaterThan(10);
    expect(pinFirst, "a pinned toolbar keeps its icons while panel tiles go into the »").toBeGreaterThan(0);
  });
});

describe("a lift from a »", () => {
  /** Every item in a » of `s`'s layout, with where its » is. */
  const inMenus = (s: DockState, l: DockLayout): string[] => Object.keys(l.items).filter((id) => l.items[id]!.inMenu && !s.items[id]!.fixed);

  const cases = (): [string, DockState][] => {
    const out: [string, DockState][] = [];
    for (const h of [400, 300, 200]) out.push([`side rail ${h}`, crowdedRail(h)], [`side rail icons ${h}`, crowdedRail(h, { mode: "icons" })], [`column rail ${h}`, crowdedColumnRail(h)]);
    for (const [w, h] of [[640, 480], [420, 300], [360, 300]] as const) out.push([`window ${w}x${h}`, windowState(w, h)]);
    return out;
  };

  it("held size, every »: an item lifted from any » is held at the nearest form at or before `form` that isn't a menu form, the grab inside it", () => {
    let rail = 0;
    let edge = 0;
    for (const [name, s] of cases()) {
      const l = solve(s);
      for (const id of inMenus(s, l)) {
        const it = l.items[id]!;
        const forms = formsOf(s.items[id]!, it.axis);
        let j = it.form;
        while (j >= 0 && formMenu(forms[j]!)) j--;
        const { lift } = liftIn(s, l, id, {});
        const held = lift.own!;
        const edgeOf = it.edge ? s.edges.find((e) => e.id === it.edge) : undefined;
        const cross = it.rail ? (s.rails?.[it.rail]?.width ?? 0) : (l.edges[it.edge!]?.cross ?? 0);
        const want = j < 0 ? (it.axis === "column" ? it.rect.height : it.rect.width) : formMain(forms[j]!, edgeOf && growsOnBar(s, edgeOf, id, j) ? "natural" : "min", cross);
        expect(it.axis === "column" ? held.height : held.width, `${name}: ${id} held at its last drawn form`).toBeCloseTo(want, 6);
        if (it.rail) rail++;
        else edge++;
        for (let k = 0; k <= 4; k++) {
          const p = grabOf(lift, { x: (it.rect.width * k) / 4, y: it.rect.height / 2 })(it, { width: held.width, height: held.height }, "lane");
          expect(p.x >= -EPS && p.x <= held.width + EPS && p.y >= -EPS && p.y <= held.height + EPS, `${name}: ${id} grab inside`).toBe(true);
        }
      }
    }
    expect(rail, "lifts from a rail's »").toBeGreaterThan(5);
    expect(edge, "lifts from an edge's »").toBeGreaterThan(0);
  });

  it("home changes nothing: a home drop leaves the layout, the state and the use order as they were; home covers the » entry", () => {
    let homes = 0;
    let railHomes = 0;
    for (const [name, s] of cases()) {
      const l = solve(s);
      for (const id of inMenus(s, l)) {
        const it = l.items[id]!;
        const list = targets(s, id, { previous: l });
        const mid = { x: it.rect.x + it.rect.width / 2, y: it.rect.y + it.rect.height / 2 };
        // The float target is the fallback over the whole plane: left out.
        const over = list.filter((t) => t.place.kind !== "float" && (t.hits ?? [t.hit]).some((r) => contains(r, mid)));
        // A rail's » (the side's, or a column drawn as a rail): home's tile, and in a column the column's own home gap;
        // every target there is home. A bar's » keeps its gaps beside it.
        expect(over.length, `${name}: ${id}: a target over the » entry`).toBeGreaterThan(0);
        const railed = !!it.rail || (l.edges[it.edge!]?.tabs.length ?? 0) > 0;
        if (railed) expect([...new Set(over.map((t) => t.place.kind))], `${name}: ${id}: the » entry is home`).toEqual(["home"]);
        for (const t of [...list, ...stops(s, id, { previous: l })].filter((x) => x.place.kind === "home")) {
          const r = t.after(ORIGIN);
          homes++;
          if (it.rail) railHomes++;
          expect(r.state, `${name}: ${id} ${t.id}: the state, the use order included`).toEqual(s);
          expect(r.layout.items, `${name}: ${id} ${t.id}: the layout`).toEqual(l.items);
        }
      }
    }
    expect(homes).toBeGreaterThan(5);
    expect(railHomes, "home drops of a rail's » member").toBeGreaterThan(5);
  });
});

describe("drops at a crowded rail", () => {
  it("a drop lands drawn: every rail stop puts the item in the segments; a drop over the » gives the end stop, last in ring order", () => {
    let over = 0;
    // Aged: the last column's member is the one used longest ago (it lies wholly in the »), and the dropped item is
    // older still until the drop marks it used.
    for (const aged of [false, true])
    for (const endDrop of [false, true])
      for (const h of [500, 400, 300]) {
        const s0 = crowdedRail(h, { extra: true, endDrop, ...(aged ? { used: { h: 0.5 } } : {}) });
        const s: DockState = aged ? { ...s0, items: { ...s0.items, z: { ...s0.items.z!, used: 0 } } } : s0;
        const l = solve(s);
        if (aged && menuOf(l, "left").length > 0) expect(menuOf(l, "left"), `${h}: aged, h in the »`).toContain("h");
        const rail = stops(s, "z", { previous: l }).filter((t) => t.place.kind === "rail" && t.place.side === "left");
        for (const t of rail) expect(segmentIds(t.after(ORIGIN).layout, "left"), `${h}${endDrop ? " end" : ""}: ${t.id} lands drawn`).toContain("z");
        const m = menuRectOf(l, "left");
        if (!m) continue;
        over++;
        const at = { x: m.x + m.width / 2, y: m.y + m.height / 2 };
        const hit = targets(s, "z", { previous: l }).filter((t) => t.place.kind !== "float" && (t.hits ?? [t.hit]).some((r) => contains(r, at)));
        expect(hit.length, `${h}: one target over the »`).toBe(1);
        const r = hit[0]!.after(at);
        const ring = (st: DockState, id: string): number => st.edges.find((e) => e.items.includes(id))!.ring;
        if (endDrop) {
          // The rail's one place: the end of its last column in ring order; an open item opens that column.
          for (const id of CROWD) expect(ring(r.state, "z"), `${h} end: z in the last column`).toBeGreaterThanOrEqual(ring(r.state, id));
          continue;
        }
        expect(segmentIds(r.layout, "left"), `${h}: over the » lands drawn`).toContain("z");
        for (const id of CROWD) expect(ring(r.state, "z"), `${h}: z after ${id} in ring order`).toBeGreaterThan(ring(r.state, id));
      }
    expect(over, "rails with a » to drop over").toBeGreaterThan(3);
  });

  it("a rail too short for one tile beside its entry: no rail stop is offered, none lands in the »", () => {
    let short = 0;
    for (const h of [40, 60, 80, 85]) {
      const s = crowdedRail(h, { extra: true });
      const l = solve(s);
      if (segmentIds(l, "left").length > 0) continue;
      short++;
      for (const t of [...targets(s, "z", { previous: l }), ...stops(s, "z", { previous: l })]) {
        if (t.place.kind !== "rail") continue;
        expect(t.after(ORIGIN).layout.items.z?.inMenu, `${h}: ${t.id} lands in the »`).not.toBe(true);
      }
    }
    expect(short, "rails with every member in the »").toBeGreaterThan(1);
  });

  it("every member in the »: the rail is drawn, offers one stop at the » entry's start, and a drop on it lands drawn or is refused", () => {
    let allIn = 0;
    let landed = 0;
    // (the dragged panel z as the crowd's, or with a 20 px tile, which fits beside the entry where the crowd's don't)
    const small = (s: DockState): DockState => {
      const z = s.items.z!;
      const column = z.forms.column!.map((f, k) => (k === 2 ? { ...f, main: { min: 30, natural: 30 } } : k === 3 ? { ...f, main: { min: 20, natural: 20 } } : f));
      return { ...s, items: { ...s.items, z: { ...z, forms: { ...z.forms, column } } } };
    };
    for (const h of [40, 60, 80, 85, 100, 120])
      for (const entry of [undefined, 20])
      for (const tiny of [false, true]) {
        const s0 = crowdedRail(h, { extra: true, ...(entry !== undefined ? { entry } : {}) });
        const s = tiny ? small(s0) : s0;
        const l = solve(s);
        const rail = l.rails.left;
        if (!rail || rail.segments.length > 0 || rail.menu === null) continue;
        allIn++;
        expect(railDrawn(rail), `${h}: all in the »: the rail is drawn`).toBe(true);
        const spec = railStops(context(s, "z", { previous: l })!.c, "left");
        expect(spec?.drawn, `${h}: all in the »: its stops are a drawn rail's`).toBe(true);
        expect(spec?.across(), `${h}: all in the »: its stops span the rail`).toEqual([rail.rect.x, rail.rect.x + rail.rect.width]);
        expect(spec!.slots.map((x) => x.line), `${h}: all in the »: one stop, at the » entry's start`).toEqual([rail.menu.rect.y]);
        // (last in ring order: after the eight folded columns of the crowd)
        expect(spec!.slots.map((x) => (x.place as { ring?: number }).ring), `${h}: all in the »: the stop is last in ring order`).toEqual([CROWD.length]);
        for (const t of [...targets(s, "z", { previous: l }), ...stops(s, "z", { previous: l })]) {
          if (t.place.kind !== "rail") continue;
          const after = t.after(ORIGIN).layout;
          expect(after.items.z?.inMenu, `${h}: all in the »: ${t.id} lands in the »`).not.toBe(true);
          if (after.items.z?.rail === "left") landed++;
        }
      }
    expect(allIn, "rails with every member in the »").toBeGreaterThan(2);
    expect(landed, "drops onto an all-in-» rail that land drawn").toBeGreaterThan(0);
  });

  it("a member in the » whose column has drawn tiles: its home is the », and no drop leaves it there", () => {
    let checked = 0;
    for (const h of [400, 300]) {
      const s0 = crowdedRail(h);
      // b and c share one column: b, used longer ago, in the »; c drawn.
      const s: DockState = { ...s0, edges: s0.edges.filter((e) => e.id !== "left-c").map((e) => (e.id === "left-b" ? { ...e, items: ["b", "c"] } : e)) };
      const l = solve(s);
      if (!l.items.b!.inMenu || l.items.c!.inMenu) continue;
      checked++;
      for (const t of targets(s, "b", { previous: l })) {
        if (t.place.kind === "home" || t.place.kind === "float") continue;
        expect(t.after(ORIGIN).layout.items.b?.inMenu, `${h}: ${t.id} leaves b in the »`).not.toBe(true);
      }
    }
    expect(checked, "columns with a drawn tile and a » member").toBeGreaterThan(0);
  });

  it("the end line is the entry: under `foldedColumnDrop: \"end\"` the rail's one place lies at the » entry's start, else the rail's end", () => {
    let withMenu = 0;
    for (let h = 1400; h >= 100; h -= 37) {
      const s = crowdedRail(h, { extra: true, endDrop: true });
      const l = solve(s);
      const c = context(s, "z", { previous: l })!;
      const spec = railStops(c.c, "left");
      const lines = spec?.slots.map((x) => x.line) ?? [];
      const m = menuRectOf(l, "left");
      const rail = l.rails.left!.rect;
      if (m) withMenu++;
      expect(lines, `${h}: the end place`).toEqual([m ? m.y : rail.y + rail.height]);
    }
    expect(withMenu).toBeGreaterThan(5);
  });

  it("a drop never adds to a rail's over: on every rail stop the overflow after is at most the overflow with the item lifted", () => {
    const overOf = (l: DockLayout): number => (l.rails.left?.stack?.notes ?? []).reduce((t, n) => t + (n.code === "overflow" ? n.over : 0), 0);
    let checked = 0;
    for (const h of [500, 400, 300, 120, 60, 40]) {
      const s = crowdedRail(h, { extra: true });
      const base = solve(liftItem(s, "z"));
      for (const t of stops(s, "z")) {
        if (t.place.kind !== "rail") continue;
        checked++;
        expect(overOf(t.after(ORIGIN).layout), `${h}: ${t.id}`).toBeLessThanOrEqual(overOf(base) + EPS);
      }
    }
    expect(checked).toBeGreaterThan(3);
  });
});

describe("a pin or a priority moves its own item and nothing else", () => {
  /** Each member's » form rank (its last form, when that is a menu form) in the input `fit` was solved from. */
  const menuRanks = (fit: StackFit | undefined): Map<string, number> => {
    const m = new Map<string, number>();
    for (const it of (fit ? inputOf(fit) : undefined)?.items ?? []) {
      const f = it.forms[it.forms.length - 1]!;
      if (formMenu(f)) m.set(it.id, f.rank ?? 0);
    }
    return m;
  };
  const others = (a: Map<string, number>, b: Map<string, number>, moved: string, ids: readonly string[], label: string): void => {
    let n = 0;
    for (const id of ids) {
      if (id === moved || !a.has(id)) continue;
      n++;
      expect(b.get(id), `${label}: ${id}'s » rank`).toBe(a.get(id));
    }
    expect(n, `${label}: members compared`).toBeGreaterThan(3);
  };
  const withPriority = (s: DockState, id: string, priority: number): DockState => ({ ...s, items: { ...s.items, [id]: { ...s.items[id]!, priority } } });

  it("prioritising one member changes no other member's » rank: a side's rail and a column drawn as a rail", () => {
    for (const p of [600, 5, -5]) {
      const s = crowdedRail(400);
      others(menuRanks(solve(s).rails.left!.stack), menuRanks(solve(withPriority(s, "c", p)).rails.left!.stack), "c", CROWD, `side rail, c at ${p}`);
      const col = crowdedColumnRail(400);
      others(menuRanks(solve(col).edges.left!.stack), menuRanks(solve(withPriority(col, "c", p)).edges.left!.stack), "c", CROWD, `column rail, c at ${p}`);
    }
  });

  it("pinning the toolbar changes no panel's » rank", () => {
    for (const h of [400, 300]) others(menuRanks(solve(crowdedColumnRail(h)).edges.left!.stack), menuRanks(solve(crowdedColumnRail(h, { pinned: true })).edges.left!.stack), "tools", CROWD, `${h} pinned`);
  });

  it("a rank is never refused: a negative or junk rank and a junk level on a rail member lay out, before and after a fold", () => {
    const s = crowdedRail(400);
    const a = s.items.a!;
    const col = crowdedColumnRail(300);
    const p = col.items.a!;
    for (const more of [{ rank: -1 }, { rank: -5000 }, { rank: Number.NaN }, { rank: 2000 }, { level: -1 }, { level: 0.5 }, { level: Number.NaN }]) {
      const odd: DockState = { ...s, items: { ...s.items, a: { ...a, forms: { column: a.forms.column!.map((f, k) => (k >= 2 ? { ...f, ...more } : f)) } } } };
      expect(() => solve(odd), `never refused: a side's rail with ${JSON.stringify(more)}`).not.toThrow();
      const oddCol: DockState = { ...col, items: { ...col.items, a: { ...p, forms: { column: p.forms.column!.map((f, k) => (k >= 1 ? { ...f, ...more } : f)) } } } };
      expect(() => solve(oddCol), `never refused: a column drawn as a rail with ${JSON.stringify(more)}`).not.toThrow();
      expect(() => solve(foldItem(oddCol, "b", true)), `never refused: after a fold, ${JSON.stringify(more)}`).not.toThrow();
    }
  });
});

describe("a form's level and rank on a rail", () => {
  /** `s` with `f` applied to every column form of every item `pick` takes (every item by default). */
  const mapColumn = (s: DockState, f: (form: StackForm, k: number, id: string) => StackForm, pick: (id: string) => boolean = () => true): DockState => ({
    ...s,
    items: Object.fromEntries(Object.entries(s.items).map(([id, it]) => [id, pick(id) && it.forms.column ? { ...it, forms: { ...it.forms, column: it.forms.column.map((x, k) => f(x, k, id)) } } : it])),
  });
  /** What a layout draws on its rails and edges: each item's place and form, each rail's segments and ». */
  const drawnOf = (l: DockLayout) => ({ items: l.items, rails: Object.fromEntries(Object.entries(l.rails).map(([side, r]) => [side, r ? { segments: r.segments, menu: r.menu } : r])) });
  /** Each member's » form rank in the input `fit` was solved from. */
  const menuRanks = (fit: StackFit | undefined): Map<string, number> => {
    const m = new Map<string, number>();
    for (const it of (fit ? inputOf(fit) : undefined)?.items ?? []) {
      const f = it.forms[it.forms.length - 1]!;
      if (formMenu(f)) m.set(it.id, f.rank ?? 0);
    }
    return m;
  };

  it("the » reads the base: one above the highest rank of any drawn form, a rank of 1000 or more included", () => {
    for (const top of [1500, 2000, 1000]) {
      const s = mapColumn(crowdedRail(400), (f, k) => (k === 3 ? { ...f, rank: top } : f), (id) => id === "a");
      for (const [id, r] of menuRanks(solve(s).rails.left!.stack)) expect(r, `the » reads the base: ${id} at ${top}`).toBe(top + 1);
    }
    const col = menuRanks(solve(crowdedColumnRail(300)).edges.left!.stack);
    for (const id of CROWD) expect(col.get(id), `the » reads the base: ${id}, a toolbar's fold at 500`).toBe(501);
  });

  it("one reading: a junk rank or level on a rail member lays out as the rank or level it reads as", () => {
    for (const [junk, read] of [
      [{ rank: Number.NaN }, { rank: 0 }],
      [{ rank: Infinity }, { rank: 0 }],
      [{ level: -1 }, {}],
      [{ level: 0.5 }, {}],
    ] as const)
      for (const h of [400, 300, 200]) {
        const at = (s: DockState, more: Partial<StackForm>): DockState => mapColumn(s, (f, k) => (k >= 2 ? { ...f, ...more } : f), (id) => id === "a");
        expect(drawnOf(solve(at(crowdedRail(h), junk))), `${h}: one reading on a side's rail: ${JSON.stringify(junk)}`).toEqual(drawnOf(solve(at(crowdedRail(h), read))));
        const col = (more: Partial<StackForm>): DockState => mapColumn(crowdedColumnRail(h), (f, k) => (k >= 1 ? { ...f, ...more } : f), (id) => id === "tools");
        expect(drawnOf(solve(col(junk))), `${h}: one reading on a column drawn as a rail: ${JSON.stringify(junk)}`).toEqual(drawnOf(solve(col(read))));
      }
  });

  it("ranks are relative on rails: adding one number to every host rank changes no rail layout, priorities and pins included", () => {
    const rnd = seeded(8037);
    let withMenu = 0;
    for (let k = 0; k < 300; k++) {
      const { state: s0 } = randomRail(rnd, { levels: true });
      const s = mapColumn(s0, (f, j) => (j >= 2 && rnd() < 0.2 ? { ...f, level: 1 } : f));
      const base = drawnOf(solve(s));
      if (menuOf(solve(s), "left").length > 0) withMenu++;
      for (const c of [-5000, -3, 1500]) {
        const shifted = mapColumn(s, (f) => ({ ...f, rank: (f.rank ?? 0) + c }));
        expect(drawnOf(solve(shifted)), `seed ${k}: ranks are relative on a side's rail, ${c}`).toEqual(base);
      }
    }
    expect(withMenu, "rails with a »").toBeGreaterThan(50);
    for (let h = 1000; h >= 60; h -= 37)
      for (const pinned of [false, true]) {
        const col = { ...crowdedColumnRail(h, { pinned }) };
        const s: DockState = { ...col, items: { ...col.items, tools: { ...col.items.tools!, priority: 40 }, c: { ...col.items.c!, priority: 3 } } };
        for (const c of [-5000, -3, 1500]) expect(drawnOf(solve(mapColumn(s, (f) => ({ ...f, rank: (f.rank ?? 0) + c })))), `${h}${pinned ? " pinned" : ""}: ranks are relative on a column drawn as a rail, ${c}`).toEqual(drawnOf(solve(s)));
      }
  });

  it("the » follows its member: no member is in the » while a member of the same level and priority shows its title", () => {
    const rnd = seeded(8038);
    let checked = 0;
    let pinnedIn = 0;
    for (let k = 0; k < 500; k++) {
      const { state: s0 } = randomRail(rnd, { levels: true, mode: "titles" });
      const pins = new Set(Object.keys(s0.items).filter(() => rnd() < 0.4));
      const s = mapColumn(s0, (f, j) => (j >= 2 ? { ...f, level: 1 } : f), (id) => pins.has(id));
      const l = solve(s);
      const menu = menuOf(l, "left");
      for (const m of menu) if (pins.has(m)) pinnedIn++;
      for (const id of segmentIds(l, "left")) {
        if (l.items[id]!.railTitle !== "left") continue;
        for (const m of menu) {
          if (pins.has(m) !== pins.has(id) || (s.items[m]!.priority ?? 0) !== (s.items[id]!.priority ?? 0)) continue;
          checked++;
          expect(false, `seed ${k}: the » follows its member: ${m} in the » while ${id} of its level and priority shows its title`).toBe(true);
        }
      }
    }
    expect(pinnedIn, "pinned members in the »").toBeGreaterThan(20);
    expect(checked, "pairs that would break it").toBe(0);
  });

  it("a pin cannot reach the »'s rank: a column with panels, a pinned toolbar and a toolbar of priority 40", () => {
    // Panels P, a toolbar X whose fold ranks 500 (pinned or not), a toolbar Y stepping to icons at 300, priority 40: the
    // » ranks 501 either way, and Y takes its icons before any panel tile goes into the ».
    const withY = (h: number, pinned: boolean): DockState => {
      const s = crowdedColumnRail(h, { pinned });
      const y = {
        id: "y",
        kind: "group",
        used: 9,
        priority: 40,
        forms: {
          column: [
            { kind: "icons", main: { min: 168, natural: 168 }, cross: { natural: 28 } },
            { kind: "icons", main: { min: 84, natural: 84 }, cross: { natural: 28 }, rank: 300 },
            { kind: "menu", main: { min: 0, natural: 0 }, cross: { natural: 0 }, rank: 600 },
          ],
        },
      } as DockItem;
      return { ...s, items: { ...s.items, y }, edges: s.edges.map((e) => ({ ...e, items: [...e.items, "y"] })) };
    };
    let panelsIn = 0;
    for (let h = 1000; h >= 60; h -= 13)
      for (const pinned of [false, true]) {
        const l = solve(withY(h, pinned));
        for (const id of CROWD) expect(menuRanks(l.edges.left!.stack).get(id), `${h}${pinned ? " pinned" : ""}: a pin cannot reach the »'s rank (${id})`).toBe(501);
        if (CROWD.some((id) => l.items[id]!.inMenu)) {
          panelsIn++;
          expect(l.items.y!.form, `${h}${pinned ? " pinned" : ""}: y at its icons before a panel tile goes into the »`).toBeGreaterThanOrEqual(1);
        }
      }
    expect(panelsIn, "heights with a panel tile in the »").toBeGreaterThan(10);
  });

  it("levels survive docking: every form docking hands the solver keeps its host form's level, and a » takes its member tile's", () => {
    const levelled = (s: DockState, ids: readonly string[], level: number): DockState => mapColumn(s, (f) => (formMenu(f) ? f : { ...f, level }), (id) => ids.includes(id));
    const tray: DockState = {
      stage: { x: 0, y: 0, width: 1000, height: 600 },
      edges: [column("col", "left", 0, ["p", "g"], { zoneAccepts: { start: ["panel"], end: ["group"] } })],
      items: byId([panel("p", 1), group("g", 0, { align: "end", priority: 4 } as Partial<DockItem>)]),
      floats: [],
      floatKinds: ["group"],
    };
    // (each case: its name, its state, the stack read, and whether a member's last form is the »  docking adds)
    const cases: [string, DockState, (l: DockLayout) => StackFit | undefined, boolean][] = [
      ["a side's rail, with priorities", levelled({ ...crowdedRail(400), items: { ...crowdedRail(400).items, a: { ...crowdedRail(400).items.a!, priority: 5 } } }, ["a", "b"], 2), (l) => l.rails.left?.stack, true],
      ["a column drawn as a rail, with priorities", levelled({ ...crowdedColumnRail(300), items: { ...crowdedColumnRail(300).items, tools: { ...crowdedColumnRail(300).items.tools!, priority: 7 }, a: { ...crowdedColumnRail(300).items.a!, priority: 3 } } }, ["a", "tools"], 2), (l) => l.edges.left?.stack, true],
      ["a column's tray", levelled(tray, ["g", "p"], 3), (l) => l.edges.col?.stack, false],
    ];
    for (const [name, s, stackOf, rail] of cases) {
      const input = inputOf(stackOf(solve(s))!)!;
      let kept = 0;
      for (const it of input.items) {
        const host = formsOf(s.items[it.id]!, "column");
        const tile = it.forms.map((f) => f.kind).lastIndexOf("rail");
        it.forms.forEach((f, k) => {
          if (rail && formMenu(f) && tile >= 0 && k === it.forms.length - 1) {
            expect(formLevel(f), `${name}: levels survive docking: ${it.id}'s » at its tile's level`).toBe(formLevel(it.forms[tile]!));
            return;
          }
          const h = host.find((x) => x.kind === f.kind && x.main.min === f.main.min && x.cross.natural === f.cross.natural);
          if (!h) return;
          if (formLevel(h) > 0) kept++;
          expect(formLevel(f), `${name}: levels survive docking: ${it.id}'s form ${k}`).toBe(formLevel(h));
        });
      }
      expect(kept, `${name}: levelled forms handed on`).toBeGreaterThan(1);
    }
  });
});

describe("the crowd fixture", () => {
  it("is what the tests above read: eight tiles of 58 with their titles", () => {
    expect(CROWD.map((id, i) => formsOf(crowdPanel(id, i), "column").length)).toEqual(CROWD.map(() => 4));
    expect(axisOf("left")).toBe("column");
  });
});
