/**
 * The target model's property check (`./target-model-check`: what it checks), on hand-made windows and over the generated
 * ones: inset, flush, and inset with columns that split panels in halves. The flush halves and the rail strips:
 * `./target-model-2.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { markUsed, moveTo, refusals, solve, targets, type DockState, type DockItem, type DockLayout, type DockDrop } from "../src";
import { lostSlots } from "../src/targets";
import type { Ownership } from "../src/targets/ownership";
import { clipTiles } from "../src/targets/tiles";
import { targetAt } from "@n-uf/motion/drag";
import { modelState } from "./model-window";
import { bar, byId, column, form, group, panel, seeded, windowState } from "./fixture";
import { bandSweep, chunks, colonRenameDiffs, inside, KNOWN, propertyCheck, range, sweep, SWEEP_TIMEOUT, totals, zoneOfT, type Failure, type R } from "./target-model-check";

const SEEDS = Array.from({ length: 120 }, (_, i) => i + 1);

describe("the target model's property check", () => {
  it("refused-edge-drawn: a bar that takes no panel is one refusal over its drawn rect, its fixed items included", () => {
    const s = windowState();
    const drawn = solve(s).edges;
    const rs = refusals(s, "pages");
    // The title bar (a fixed title and controls), the toolbar and the status bar each take groups only.
    expect(rs.map((r) => [r.id, r.hit, r.reason])).toEqual([
      ["refuse:titlebar:start", drawn.titlebar!.rect, "not-accepted"],
      ["refuse:toolbar:start", drawn.toolbar!.rect, "not-accepted"],
      ["refuse:status:start", drawn.status!.rect, "not-accepted"],
    ]);
    // A group's refusals in a bar that takes groups elsewhere keep their slots' tiles, inside the bar's ends.
    const status = drawn.status!.rect;
    for (const r of refusals(s, "views").filter((x) => x.edge === "status")) expect(r.hit.x >= status.x && r.hit.x + r.hit.width <= status.x + status.width + 1e-9, r.id).toBe(true);
  });

  it("min-hit: the new-column line beside a 28 px rail strip keeps 12 px across, from the column's side of its band", () => {
    const f = (kind: "open" | "header" | "rail" | "icons", min: number, natural: number, cross: number, crossMin?: number) => ({ kind, main: { min, natural, ...(kind === "open" ? { grows: true } : {}) }, cross: { natural: cross, ...(crossMin ? { min: crossMin } : {}) } });
    const p = (id: string, used: number): DockItem => ({ id, kind: "panel", used, forms: { column: [f("open", 90, 300, 240, 200), f("header", 30, 30, 240, 56), f("rail", 26, 26, 32)] } });
    const tool = (id: string): DockItem => ({ id, kind: "group", used: 0, forms: { column: [f("icons", 28, 28, 28)], row: [f("icons", 28, 28, 28)] } });
    const tpl = { accepts: ["panel"], cross: { min: 200, max: 480, rail: 32 } };
    const s: DockState = {
      stage: { x: 0, y: 0, width: 1100, height: 800 },
      edges: [
        { id: "sidebar", side: "left", ring: 0, accepts: ["group"], items: ["t1", "t2"], cross: { min: 28, max: 28, rail: 28 } },
        { id: "left-1", side: "left", ring: 1, column: true, accepts: ["panel"], items: ["pages", "annotations"], cross: { min: 200, max: 480, rail: 32 } },
        { id: "right-0", side: "right", ring: 0, column: true, accepts: ["panel"], items: ["findings"], cross: { min: 200, max: 480, rail: 32 } },
      ],
      items: byId([tool("t1"), tool("t2"), p("pages", 1), p("annotations", 2), p("findings", 3)]),
      floats: [],
      floatKinds: ["panel"],
      columns: { left: tpl, right: tpl },
      rails: { left: { width: 32, accepts: ["panel"] }, right: { width: 32, accepts: ["panel"] } },
      railDrop: { panel: { railStripWidth: 28 } },
    };
    const line = targets(s, "findings").find((t) => t.id === "column:left:1")!;
    // It was 6 px (28..34) beside the strip (0..28): now 28..40, the column's top gap giving up 6 px of its band.
    expect(line.hit).toEqual({ x: 28, y: 0, width: 12, height: 800 });
    expect(targets(s, "findings").find((t) => t.id === "gap:left-1:start:0")!.hit).toEqual({ x: 40, y: 0, width: 228, height: 12 });
    // Beside the item's own place (home's band above Annotations keeps its space) it grows where it can.
    const held = targets(s, "annotations").find((t) => t.id === "column:left:1")!;
    expect(held.hit).toEqual({ x: 28, y: 0, width: 12, height: 388 });
  });

  it("anchored fixed runs: every slot of a zone whose drop lands is a target, but one that pushes a protected fixed item (fuzzed)", () => {
    // A wide top bar of fixed readouts and movable groups in random zones and order, a floating group dragged. Protected:
    // a fixed item in another zone than the slot's, any in the center zone, and the slot's zone's anchored fixed run (from its anchor to its first movable member). A slot whose line lies between two fixed items has no
    // place to aim at and is no target either.
    const rnd = seeded(29);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    let checked = 0;
    let pushedAllowed = 0;
    let refusedPush = 0;
    for (let n = 0; n < 160; n++) {
      const count = 2 + Math.floor(rnd() * 5);
      const ids = Array.from({ length: count }, (_, i) => `m${i}`);
      const items: DockItem[] = ids.map((id) => {
        const align = pick(["start", "center", "end"] as const);
        const w = 30 + Math.floor(rnd() * 80);
        return rnd() < 0.5 ? { id, kind: "readout", used: 0, fixed: true, align, forms: { row: [form("row", w, w, 28)] } } : group(id, 1 + Math.floor(rnd() * 9), { align });
      });
      const s: DockState = {
        stage: { x: 0, y: 0, width: 2000, height: 600 },
        edges: [bar("top", "top", 0, ids)],
        items: byId([...items, group("g", 20)]),
        floats: [{ id: "g", rect: { x: 800, y: 300, width: 200, height: 36 } }],
        floatKinds: ["group"],
      };
      const base = solve(s);
      const ts = targets(s, "g");
      const fixedIn = (id: string): boolean => !!s.items[id]!.fixed;
      for (const zone of ["start", "center", "end"] as const) {
        const members = ids.filter((id) => (s.items[id]!.align ?? "start") === zone);
        const fromAnchor = zone === "start" ? members : zone === "end" ? [...members].reverse() : [];
        const firstMovable = fromAnchor.findIndex((id) => !fixedIn(id));
        const anchored = new Set(firstMovable < 0 ? fromAnchor : fromAnchor.slice(0, firstMovable));
        const isProtected = (id: string): boolean => fixedIn(id) && (zone === "center" || (s.items[id]!.align ?? "start") !== zone || anchored.has(id));
        for (let k = 0; k <= members.length; k++) {
          const after = solve(markUsed(moveTo(s, "g", { kind: "gap", edge: "top", zone, at: k }), "g"));
          const me = after.items.g!;
          if (me.edge !== "top" || me.inMenu || me.zone !== zone) continue;
          const moved = ids.filter((id) => fixedIn(id) && Math.abs(after.items[id]!.rect.x - base.items[id]!.rect.x) > 0.5);
          // The other way too: a slot that would push a protected fixed item is no target.
          if (moved.some(isProtected)) {
            refusedPush++;
            expect(ts.some((t) => t.id === `gap:top:${zone}:${k}`), `case ${n}: gap:top:${zone}:${k} pushes ${moved.filter(isProtected).join(", ")} but is a target`).toBe(false);
            continue;
          }
          if (k > 0 && k < members.length && fixedIn(members[k - 1]!) && fixedIn(members[k]!)) continue;
          if (moved.length) pushedAllowed++;
          checked++;
          expect(ts.some((t) => t.id === `gap:top:${zone}:${k}`), `case ${n}: ${ids.map((id) => `${id}${fixedIn(id) ? "*" : ""}@${s.items[id]!.align ?? "start"}`).join(" ")}: gap:top:${zone}:${k} lands but isn't a target`).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
    expect(pushedAllowed).toBeGreaterThan(20);
    expect(refusedPush).toBeGreaterThan(20);
  });

  it("refused-edge-drawn: a target in the middle of a wholly refused bar leaves the refusal on both sides, no sliver", () => {
    const base = { edge: "top", spec: null, edgeKind: "bar" as const, vertical: false, zone: "start" as const, id: "", priority: 2 as const, keep: null };
    const own: Ownership = { owners: [], taken: new Map(), cutsOf: () => ({ cuts: [], bodies: [] }), bodies: () => [], solid: [], drawnBesides: () => [] };
    const slot = { ...base, edge: "other", kind: "slot" as const, id: "gap:other:start:0", order: 1, hit: { x: 400, y: 0, width: 100, height: 36 }, keep: { x: 450, y: 18 } };
    const sliver = { ...base, edge: "other", kind: "slot" as const, id: "gap:other:start:1", order: 1, hit: { x: 0, y: 0, width: 999.5, height: 35.5 }, keep: { x: 10, y: 10 } };
    const whole = { ...base, kind: "refuse" as const, order: 10, reason: "not-accepted" as const, whole: true, hit: { x: 0, y: 0, width: 1000, height: 36 } };
    const placed = clipTiles([slot, whole], own, [], []);
    const r = placed.find((t) => t.whole)!;
    expect(r.hits).toEqual([{ x: 0, y: 0, width: 400, height: 36 }, { x: 500, y: 0, width: 500, height: 36 }]);
    expect(r.hit).toEqual({ x: 500, y: 0, width: 500, height: 36 });
    // What a target leaves under 1 px either way is no piece of it: two 0.5 px slivers are no refusal at all.
    expect(clipTiles([sliver, whole], own, [], []).find((t) => t.whole)).toBeUndefined();
  });

  it("space ownership: a narrow column keeps its gaps inside its own rect; the column lines take the space beside it", () => {
    // A 30 px column (its panel in rail form): its outer line at 0 and its inner line at 30.
    const s: DockState = {
      stage: { x: 0, y: 0, width: 800, height: 500 },
      edges: [column("left0", "left", 0, ["p1"], { column: true })],
      items: byId([panel("p1", 1, { from: 1 }), group("g", 1)]),
      floats: [{ id: "g", rect: { x: 300, y: 200, width: 200, height: 40 } }],
      floatKinds: ["group", "panel"],
      columns: { left: { accepts: ["panel", "group"], cross: { min: 160, max: 480, rail: 30 } } },
    };
    expect(solve(s).edges.left0!.rect.width).toBe(30);
    const ts = targets(s, "g");
    const hit = (id: string): R | undefined => ts.find((t) => t.id === id)?.hit;
    // The lines, at 0 and 30, ranked where their new column would be laid. The outer line lies at the window's edge: its
    // band (the whole hit band) is laid inward from the edge, never past the stage, and it pushes the column (it owned
    // 0..24 of it). The inner line, up to COLUMN_REACH from it, is pushed by the column.
    // The column's gaps, inside its 30 px, were left 6 px: they keep the 12 px minimum across, which the outer line's
    // surplus gives (it keeps 0..18, over its own minimum).
    expect(hit("column:left:0")).toEqual({ x: 0, y: 0, width: 18, height: 500 });
    expect(hit("column:left:1")).toEqual({ x: 30, y: 0, width: 22, height: 500 });
    const gaps = ts.filter((t) => t.id.startsWith("gap:left0:"));
    expect(gaps.map((t) => t.id).sort()).toEqual(["gap:left0:start:0", "gap:left0:start:1"]);
    for (const t of gaps) expect([t.hit.x, t.hit.x + t.hit.width]).toEqual([18, 30]);
    expect(lostSlots(s, "g")).toEqual([]);
  });

  it("a column line ranks among the sides: an empty full bar's band, laid before the sides, outranks it", () => {
    const s: DockState = {
      stage: { x: 0, y: 0, width: 800, height: 500 },
      edges: [bar("top", "top", 0, []), column("left0", "left", 1, ["p1"], { column: true })],
      items: byId([panel("p1", 1), group("g", 2)]),
      floats: [{ id: "g", rect: { x: 500, y: 200, width: 200, height: 40 } }],
      floatKinds: ["group", "panel"],
      columns: { left: { accepts: ["panel", "group"], cross: { min: 160, max: 480, rail: 30 } } },
    };
    const top = solve(s).edges.top!.rect;
    const ts = targets(s, "g");
    const line = ts.find((t) => t.id === "column:left:1")!;
    // The empty bar owns the depth a drop draws it at, below its boundary; the line's tile starts under it.
    const depth = ts.find((t) => t.id.startsWith("strip:top:"))!.after({ x: 0, y: 0 }).layout.edges.top!.cross;
    expect(depth).toBeGreaterThan(12);
    expect(line.hit.y).toBe(top.y + depth);
  });

  it("a column line between two touching columns owns its band: the seam keeps a new-column target", () => {
    // Two columns side by side with no gutter: the line between them at their seam.
    const s: DockState = {
      stage: { x: 0, y: 0, width: 1000, height: 500 },
      edges: [column("left0", "left", 0, ["p1"], { column: true }), column("left1", "left", 1, ["p2"], { column: true })],
      items: byId([panel("p1", 1), panel("p2", 2), group("g", 3)]),
      floats: [{ id: "g", rect: { x: 700, y: 200, width: 200, height: 40 } }],
      floatKinds: ["group", "panel"],
      columns: { left: { accepts: ["panel", "group"], cross: { min: 160, max: 480, rail: 30 } } },
      gutter: 0,
    };
    const l = solve(s);
    const seam = l.edges.left1!.rect.x;
    expect(l.edges.left0!.rect.x + l.edges.left0!.rect.width).toBe(seam);
    const line = targets(s, "g").find((t) => t.id === "column:left:1");
    // Its band about the seam is the line's against the inner column it would push (6 px), grown to the 12 px minimum
    // across: it now overlays the outer column's edge by 6 px, where nothing else is aimed at.
    expect(line?.hit.x).toBe(seam - 6);
    expect(line?.hit.width).toBe(12);
    expect(lostSlots(s, "g")).toEqual([]);
  });

  it("a refused place owns nothing: flush beside a side bar, the outer column line keeps its target over the refused rail", () => {
    // No inset; a side bar outside it, then a column; hand folds ride, so a drop into the empty rail (its place right
    // after the bar) would ride over the column, not show in the rail: the filter refuses it.
    const s: DockState = {
      stage: { x: 0, y: 0, width: 1000, height: 500 },
      edges: [{ id: "left-bar", side: "left", ring: 0, accepts: ["group"], items: ["g1"], cross: { min: 32, max: 32, rail: 32 }, outsideInset: true }, column("left-col", "left", 1, ["p1"], { column: true })],
      items: byId([group("g1", 1), panel("p1", 3), panel("p", 2)]),
      floats: [{ id: "p", rect: { x: 500, y: 100, width: 220, height: 200 } }],
      floatKinds: ["group", "panel"],
      columns: { left: { accepts: ["panel"], cross: { min: 160, max: 480, rail: 30 } } },
      rails: { left: { width: 30, accepts: ["panel"] } },
      handFold: "ride",
      gutter: 8,
    };
    const l = solve(s);
    const bar = l.edges["left-bar"]!.rect;
    expect(l.railPlaces.left!.x).toBe(bar.x + bar.width);
    const line = targets(s, "p").find((t) => t.id === "column:left:1");
    // The new column just inside the bar is offered, its hit starting at the bar's inner side.
    expect(line).toBeDefined();
    expect(line!.hit.x).toBe(bar.x + bar.width);
    expect(line!.hit.width).toBeGreaterThan(0);
    // The rail's refusal takes only what the other edges leave: here nothing, the column's rect being the column's.
    const rail = refusals(s, "p").filter((r) => r.edge === "rail:left");
    for (const r of rail) expect(r.hit.x).toBeGreaterThanOrEqual(line!.hit.x + line!.hit.width);
    expect(lostSlots(s, "p")).toEqual([]);
  });

  it("the item's own bar is seen with the item: an overlay column's last gap ends at the bar, the corner beside home is the outer column line's", () => {
    // The group's own place (home, in the bottom bar from x 8): the bar is drawn with it, so the overlay column's last
    // gap is its 30 px down to the bar, all of it the gap's, nothing refused. The 8 px corner beside home is the outer
    // column line's: a new column there is laid before the bar between the sides, which it would push.
    const s: DockState = {
      stage: { x: 0, y: 0, width: 536, height: 869 },
      edges: [
        bar("bottom", "bottom", 0, ["g0"], { gap: 4, pad: { start: 8, end: 8 }, span: "between" }),
        column("left0", "left", 0, ["p1"], { mode: "overlay", column: true }),
        column("left1", "left", 1, [], { column: true }),
      ],
      items: byId([group("g0", 43), panel("p1", 29, { from: 1 })]),
      floats: [],
      floatKinds: ["panel", "group"],
      columns: { left: { accepts: ["panel", "group"], cross: { min: 160, max: 480, rail: 30 } } },
      rails: { left: { width: 30, accepts: ["panel"] } },
      gutter: 0,
    };
    const l = solve(s);
    expect(l.edges.left0!.rect.width).toBe(30);
    const home = l.items.g0!.rect;
    const ts = targets(s, "g0");
    const gap = ts.find((t) => t.id === "gap:left0:start:1")!;
    expect(gap.hits).toBeUndefined();
    expect([gap.hit.x, gap.hit.width, gap.hit.y + gap.hit.height]).toEqual([0, 30, home.y]);
    expect(refusals(s, "g0").filter((r) => r.edge === "left0")).toEqual([]);
    expect(targetAt(ts, { x: 20, y: 400 })?.id).toBe("gap:left0:start:1");
    expect(targetAt(ts, { x: 4, y: home.y + 10 })?.id).toBe("column:left:0");
    expect(lostSlots(s, "g0")).toEqual([]);
  });

  it("a refused zone owns nothing: the group dragged out of the top bar leaves the column's top band to the column", () => {
    // Seed 5, the group dragged out of the top bar (seen with it, so the column starts below the bar): the bar's start
    // zone has no place but home's and owns nothing over the column; the column's top band refuses the group itself (its
    // start zone takes panels).
    const s = modelState(5);
    const col = solve(s).edges["left-col"]!.rect;
    const rs = refusals(s, "g0");
    expect(rs.filter((r) => r.edge === "top").some((r) => r.hit.x < col.x + col.width && r.hit.x + r.hit.width > col.x)).toBe(false);
    expect(rs.some((r) => r.edge === "left-col" && r.zone === "start" && r.reason === "not-accepted" && r.hit.y === col.y)).toBe(true);
  });

  it("a refused stretch owns nothing: the group's own bar leaves the column's foot to the column", () => {
    // Seed 359, the group dragged out of the bottom bar (seen with it): no stretch of the bar lies over the left column;
    // the column's foot is its last gap.
    const s = modelState(359);
    const col = solve(s).edges["left-col"]!.rect;
    const on = (r: R): boolean => r.x < col.x + col.width && r.x + r.width > col.x && r.y < col.y + col.height && r.y + r.height > col.y;
    expect(refusals(s, "g3").filter((r) => r.edge === "bottom" && on(r.hit))).toEqual([]);
    const foot = targets(s, "g3").find((t) => t.id.startsWith("gap:left-col:") && t.hit.y + t.hit.height === col.y + col.height);
    expect(foot).toBeDefined();
  });

  it("tiles lie where the user sees things, even where the lift would move them: a side bar seen inside the rail refuses there", () => {
    // Flush seed 223: with the item docked, the left column is folded into the rail (x 0–30) and the side bar lies
    // inside it (x 38–70); lifting p4 would open the column there. The tiles stay in the seen layout: the column is
    // reached through the rail, and the side bar, which takes no panel, refuses over its seen rect.
    const s = modelState(223, true);
    expect(solve(s).edges["left-bar"]!.rect.x).toBe(38);
    for (const id of ["p4", "left-p"]) {
      expect(targets(s, id).some((t) => t.id.startsWith("gap:left-col:"))).toBe(false);
      const hits = [...targets(s, id).filter((t) => !t.free).flatMap(zoneOfT), ...refusals(s, id).map((r) => r.hit)];
      for (let x = 39; x < 70; x += 2) expect(hits.filter((h) => inside(h, { x, y: 40 })).length, `${id} at ${x},40`).toBe(1);
      expect(refusals(s, id).find((r) => inside(r.hit, { x: 50, y: 40 }))?.edge).toBe("left-bar");
    }
  });

  it("the gaps right beside the dragged panel's own place are home's, never the float", () => {
    // A panel between two neighbours in one column: the gaps just above and below it are the same move as home.
    const s: DockState = {
      stage: { x: 0, y: 0, width: 1000, height: 900 },
      edges: [column("left0", "left", 0, ["a", "p", "b"])],
      items: byId([panel("a", 1), panel("p", 2), panel("b", 3)]),
      floats: [],
      floatKinds: ["panel"],
      gutter: 8,
    };
    const l = solve(s);
    const own = l.items.p!.rect;
    const ts = targets(s, "p");
    for (const y of [own.y - 2, own.y - 6, own.y + own.height + 2, own.y + own.height + 6]) {
      const t = targetAt(ts, { x: own.x + own.width / 2, y });
      expect(t?.place.kind, `at y ${y}: ${t?.id}`).toBe("home");
    }
    expect(refusals(s, "p").some((r) => inside(r.hit, { x: own.x + 10, y: own.y - 2 }))).toBe(false);
  });

  it("aim order on a rail: the dragged toolbar taken out, the others' halves say before or after; home is its own place and the facing halves", () => {
    // A 30 px rail holding, top to bottom, three toolbars in its start zone (icons 158, 102 and 102 px down the rail).
    const tb = (id: string, h: number, more: Partial<DockItem> = {}): DockItem => ({
      id,
      kind: "group",
      used: 1,
      forms: { row: [form("row", 150, 150, 32), form("menu", 0, 0, 0)], column: [form("icons", h, h, 28), form("menu", 0, 0, 0)] },
      ...more,
    });
    const rail = (align: Partial<Record<string, "center" | "end">> = {}): DockState => ({
      stage: { x: 0, y: 0, width: 1080, height: 640 },
      edges: [{ id: "rail", side: "left", ring: 0, accepts: ["group"], items: ["tools", "views", "zoom"], cross: { min: 30, max: 30, rail: 30 }, compact: true, gap: 4, pad: { start: 4, end: 4 } }],
      items: byId([tb("tools", 158, align.tools ? { align: align.tools } : {}), tb("views", 102, align.views ? { align: align.views } : {}), tb("zoom", 102, align.zoom ? { align: align.zoom } : {})]),
      floats: [],
      floatKinds: ["group"],
    });
    const s = rail();
    const l = solve(s);
    const [tools, views, zoom] = [l.items.tools!.rect, l.items.views!.rect, l.items.zoom!.rect];
    const pick = (sc: DockState, id: string, y: number): DockDrop | null => targetAt<DockDrop>(targets(sc, id), { x: 15, y });
    // Zoom, its grip just inside the top of Views: between Tools and Views, the slot where it lands, at its rail size.
    const between = pick(s, "zoom", views.y + 3)!;
    expect(between.id).toBe("gap:rail:start:1");
    expect(between.slot).toEqual(between.after({ x: 15, y: views.y + 3 }).layout.items.zoom!.rect);
    expect(between.slot!.y).toBe(views.y);
    expect(between.slot!.height).toBe(zoom.height);
    // A toolbar takes the nearest landing: over Views, as long as Zoom, on either side of its middle, Views' place (Views
    // moving on); Zoom's own place is home.
    expect(pick(s, "zoom", views.y + views.height / 2 - 1)!.id).toBe("gap:rail:start:1");
    expect(pick(s, "zoom", views.y + views.height / 2 + 1)!.id).toBe("gap:rail:start:1");
    expect(pick(s, "zoom", zoom.y + 3)!.place.kind).toBe("home");
    expect(pick(s, "zoom", tools.y + tools.height / 2 - 1)!.id).toBe("gap:rail:start:0");
    // Views held between Tools and Zoom is home over its own rect; over Zoom, as long as it, Zoom's place; over Tools'
    // lower half, nearer the landing before Tools than its own place, before Tools.
    for (const y of [views.y + 10, views.y + views.height - 10]) expect(pick(s, "views", y)!.place.kind, `views at ${y}`).toBe("home");
    expect(pick(s, "views", zoom.y + zoom.height / 2 - 1)!.id).toBe("gap:rail:start:2");
    expect(pick(s, "views", tools.y + tools.height / 2 + 1)!.id).toBe("gap:rail:start:0");
    // Across zones: Tools at the start, Views centred, Zoom at the end. Zoom over Views' upper half goes before it, over
    // its lower half after it, its order kept (home, or the centre zone's place of that order: which zone docks it there
    // is the zone extents' question); Tools over Views' upper half keeps its order too, over the free stretch below
    // Tools it re-aligns into the centre zone.
    const z = rail({ views: "center", zoom: "end" });
    const zl = solve(z);
    const v = zl.items.views!.rect;
    const order = (dl: DockLayout): string => ["tools", "views", "zoom"].sort((p, q) => dl.items[p]!.rect.y - dl.items[q]!.rect.y).join(" ");
    const keeps = (id: string, y: number): string => {
      const t = pick(z, id, y)!;
      return t.place.kind === "home" ? order(zl) : order(t.after({ x: 15, y }).layout);
    };
    expect(pick(z, "zoom", v.y + 3)!.id).toBe("gap:rail:center:0");
    expect(keeps("zoom", v.y + v.height - 3)).toBe(order(zl));
    expect(keeps("tools", v.y + 3)).toBe(order(zl));
    expect(pick(z, "tools", v.y - 10)!.id).toBe("gap:rail:center:0");
  });

  const flushAll = totals();
  for (const seeds of chunks(600)) {
    it(`flush windows (no inset, a column inside each side bar, rails, riding folds) keep every category at zero, ${range(seeds)}`, () => sweep(flushAll, "", seeds, true, false, false), SWEEP_TIMEOUT);
  }
  it("flush windows: the sweep reaches enough points", () => {
    expect(flushAll.points).toBeGreaterThan(2000);
    expect(flushAll.aimPoints).toBeGreaterThan(500);
  });

  bandSweep(false);

  it("an edge whose id holds ':' is an edge like any other (virtual edges are flagged, not named)", () => {
    expect(colonRenameDiffs(Array.from({ length: 40 }, (_, i) => i + 1))).toEqual([]);
  });

  it("every point of an accepting edge maps to one target or refusal of its own zone; own rect → home; slot = landing", () => {
    const r = propertyCheck(SEEDS);
    // eslint-disable-next-line no-console -- the model's report, printed only when MODEL_REPORT asks for it
    if (process.env.MODEL_REPORT) console.log(JSON.stringify({ points: r.points, aimPoints: r.aimPoints, counts: r.counts }), "\n" + r.examples.join("\n"));
    expect(r.points).toBeGreaterThan(5000);
    expect(r.aimPoints).toBeGreaterThan(200);
    for (const k of Object.keys(KNOWN) as Failure[]) expect(r.counts[k], `${k}: ${r.examples.filter((x) => x.startsWith(k)).slice(0, 5).join(" | ")}`).toBeLessThanOrEqual(KNOWN[k]);
  }, SWEEP_TIMEOUT);
});
