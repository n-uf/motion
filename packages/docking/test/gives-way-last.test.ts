/**
 * `givesWayLast`: columns give way a tier at a time, first the columns holding no panel the host declared last, then
 * the ones that do. The property "The declared give last" (`./gives-way-last-scenes`), on fresh solves, on every 1 px
 * step down and back up with `previous`, after a press on each panel, and on the first solve after a panel is declared:
 *
 * 1. If an open declared column is narrower than it draws in the same state with room to spare, or a declared column
 *    has been folded by give-way, then every undeclared column that can give way is folded.
 * 2. On a walk down, in the step before a declared column folds, it is within one step of its minimum.
 *
 * Over the two host scenes (values A / B) in four use orders, each panel declared alone, two declared, with and
 * without a kept panel; over a column holding a declared panel and an undeclared one; over a declared column on the
 * left with the undeclared ones on the right; over an anchor beside them; and over the one-layout sweep's windows with
 * each of their panels declared. Its red controls: `scripts/gives-way-last-mutants.mjs`.
 */
import { describe, expect, it } from "vitest";
import { markUsed, readDockState, solve, storeDockState, type DockLayout, type DockState } from "../src";
import { HOST_WIDTHS, PANELS, SCENES, USES, atWidth, cell, clause1, clause2, drawnKey, foldedBy, roomy, sceneAt, widthsOf, type Scene } from "./gives-way-last-scenes";
import { sweepWindows } from "./one-layout-windows";

const TOP = 1440;
const BOTTOM = 400;

interface Tally {
  fresh: number;
  down: number;
  up: number;
  press: number;
  declared: number;
  folds: number;
  failures: string[];
}
const tally = (): Tally => ({ fresh: 0, down: 0, up: 0, press: 0, declared: 0, folds: 0, failures: [] });

/**
 * Walk `state` from `TOP` down to `BOTTOM` and back up, 1 px a step, with `previous`; check both clauses on every layout,
 * the fresh solve at each width, a press on each panel at each width (solved with `previous`), and, when `undeclared`
 * is given, the first solve after the declaration from that state's layout at each width.
 */
function walk(name: string, state: DockState, t: Tally, undeclared?: DockState): void {
  const spare = roomy(state);
  const check = (kind: keyof Omit<Tally, "failures">, w: number, s: DockState, l: DockLayout): void => {
    t[kind]++;
    const why = clause1(s, l, spare);
    if (why) t.failures.push(`${name} ${kind} at ${w}: clause 1: ${why}`);
  };
  let prev: DockLayout | undefined;
  let prevPlain: DockLayout | undefined;
  for (let w = TOP; w >= BOTTOM; w--) {
    const s = atWidth(state, w);
    const l = solve(s, prev ? { previous: prev } : {});
    check("down", w, s, l);
    if (prev) {
      const why = clause2(s, prev, l);
      if (why) t.failures.push(`${name} down at ${w}: clause 2: ${why}`);
    }
    check("fresh", w, s, solve(s));
    for (const id of Object.keys(s.items)) {
      const pressed = markUsed(s, id);
      check("press", w, pressed, solve(pressed, { previous: l }));
    }
    if (undeclared) {
      const u = atWidth(undeclared, w);
      prevPlain = solve(u, prevPlain ? { previous: prevPlain } : {});
      check("declared", w, s, solve(s, { previous: prevPlain }));
    }
    prev = l;
  }
  for (let w = BOTTOM; w <= TOP; w++) {
    const s = atWidth(state, w);
    const l = solve(s, { previous: prev! });
    check("up", w, s, l);
    prev = l;
  }
}

/**
 * The fold boundary: at each width where a column folds on the walk down, one step up and one step down again give
 * the walk's two layouts (no flicker). Returns the fold widths checked and those that differ.
 */
function boundary(state: DockState): { folds: number; differ: string[] } {
  const differ: string[] = [];
  let folds = 0;
  let prev: DockLayout | undefined;
  let before = "";
  for (let w = TOP; w >= BOTTOM; w--) {
    const s = atWidth(state, w);
    const l = solve(s, prev ? { previous: prev } : {});
    const now = [...l.notes.flatMap((n) => (n.code === "column-folded" || n.code === "kept-folded" ? [n.edge] : []))].sort().join(",");
    if (prev && now !== before && now.split(",").length > before.split(",").filter(Boolean).length) {
      folds++;
      const up = solve(atWidth(state, w + 1), { previous: l });
      const down = solve(s, { previous: up });
      if (drawnKey(up) !== drawnKey(prev) || drawnKey(down) !== drawnKey(l)) differ.push(`${w}`);
    }
    before = now;
    prev = l;
  }
  return { folds, differ };
}

/** The scene runs: every use order, each panel declared alone, Pages and Findings together, Findings with Annotations kept. */
function sceneRuns(): { name: string; scene: Scene; uses: readonly string[]; declare: readonly string[]; kept: readonly string[] }[] {
  const out: ReturnType<typeof sceneRuns> = [];
  for (const scene of SCENES)
    for (const [order, uses] of Object.entries(USES))
      for (const [declare, kept] of [[["findings"], []], [["pages"], []], [["annotations"], []], [["pages", "findings"], []], [["findings"], ["annotations"]], [["findings"], ["findings"]]] as const)
        out.push({ name: `${scene} ${order}, declared ${declare.join("+")}${kept.length ? `, kept ${kept.join("+")}` : ""}`, scene, uses, declare, kept });
  return out;
}

describe("The declared give last: the two host scenes", () => {
  const t = tally();
  const edges = { folds: 0, differ: [] as string[] };
  for (const r of sceneRuns()) {
    const s = sceneAt(r.scene, TOP, { uses: r.uses, declare: r.declare, kept: r.kept });
    walk(r.name, s, t, sceneAt(r.scene, TOP, { uses: r.uses, kept: r.kept }));
    const b = boundary(s);
    edges.folds += b.folds;
    edges.differ.push(...b.differ.map((w) => `${r.name} at ${w}`));
  }
  it("checked layouts of every kind (not vacuous)", () => {
    for (const k of ["fresh", "down", "up", "press", "declared"] as const) expect(t[k], k).toBeGreaterThan(1000);
  });
  it("clause 1 holds on every layout", () => {
    expect(t.failures.filter((f) => f.includes("clause 1")).slice(0, 8), "declared give last, clause 1").toEqual([]);
  });
  it("clause 2 holds on every walk down", () => {
    expect(t.failures.filter((f) => f.includes("clause 2")).slice(0, 8), "declared give last, clause 2").toEqual([]);
  });
  it("at each fold width, one step up and one step down give the walk's two layouts", () => {
    expect(edges.folds).toBeGreaterThan(50);
    expect(edges.differ.slice(0, 8), "fold boundary").toEqual([]);
  });
});

describe("The declared give last: the pinned points", () => {
  it("the host widths with Findings declared, Pages oldest", () => {
    const row = (scene: Scene): string[] => {
      let prev: DockLayout | undefined;
      const out: string[] = [];
      for (let w = TOP; w >= 700; w--) {
        const l = solve(sceneAt(scene, w, { declare: ["findings"] }), prev ? { previous: prev } : {});
        if ((HOST_WIDTHS as readonly number[]).includes(w)) out.push(`${w} ${cell(widthsOf(l))}`);
        prev = l;
      }
      return out;
    };
    expect(row("A")).toEqual(["1440 300/320/320", "1280 234/320/320", "1024 rail/266/320", "900 rail/rail/320", "700 rail/rail/274"]);
    expect(row("B")).toEqual(["1440 280/320/320", "1280 280/320/320", "1024 118/242/320", "900 rail/204/320", "700 rail/rail/320"]);
  });

  it("with no declaration, or an empty one, or ids not in the state, or not a list, it lays out as before", () => {
    for (const scene of SCENES)
      for (const w of [1440, 1100, 1024, 900, 800, 700, 500])
        for (const kept of [[], ["findings"], ["annotations"]]) {
          const plain = sceneAt(scene, w, { kept });
          const want = drawnKey(solve(plain));
          for (const declare of [[], ["nothing-here"], 7, "findings", [3]] as unknown[])
            expect(drawnKey(solve({ ...plain, givesWayLast: declare as string[] })), `${scene} ${w} ${JSON.stringify(declare)}`).toBe(want);
        }
  });

  it("every open column declared lays out as no declaration does", () => {
    for (const scene of SCENES)
      for (const w of [1100, 1024, 900, 700, 500]) {
        const plain = sceneAt(scene, w, { kept: ["findings"] });
        expect(drawnKey(solve({ ...plain, givesWayLast: [...PANELS] })), `${scene} ${w}`).toBe(drawnKey(solve(plain)));
      }
  });

  it("a column holding a declared panel and an undeclared one is in the last tier, read as `kept` is", () => {
    // Annotations moved into Findings' column: the right column holds Findings (declared) and Annotations.
    for (const scene of SCENES) {
      const base = sceneAt(scene, 900);
      const moved: DockState = { ...base, edges: base.edges.filter((e) => e.id !== "left-1").map((e) => (e.id === "right-0" ? { ...e, items: ["findings", "annotations"] } : e)) };
      const t = tally();
      walk(`${scene} two in one column`, { ...moved, givesWayLast: ["findings"] }, t);
      expect(t.failures.slice(0, 4), "two readings").toEqual([]);
      // Declaring both, or the one, is the same column in the same tier.
      for (const w of [1000, 900, 800, 700]) {
        const one = solve(atWidth({ ...moved, givesWayLast: ["findings"] }, w));
        expect(drawnKey(one), `${scene} ${w}`).toBe(drawnKey(solve(atWidth({ ...moved, givesWayLast: ["findings", "annotations"] }, w))));
      }
    }
  });

  it("a declared column on the left waits for the undeclared columns on both sides", () => {
    for (const scene of SCENES) {
      const t = tally();
      // Annotations moved to a second right column: Pages declared alone on the left, Annotations and Findings on the right.
      const base = sceneAt(scene, TOP, { declare: ["pages"] });
      const right = base.edges.find((e) => e.id === "right-0")!;
      const s: DockState = { ...base, edges: [...base.edges.filter((e) => e.id !== "left-1"), { ...right, id: "right-1", ring: 1, items: ["annotations"] }] };
      walk(`${scene} declared left`, s, t);
      expect(t.failures.slice(0, 4), "per side").toEqual([]);
      // At a width where the right gives way, Pages keeps its width.
      const l = solve(atWidth(s, 1000));
      expect(Math.round(l.edges["left-0"]!.cross), `${scene} pages at 1000`).toBe(Math.round(roomy(s).edges["left-0"]!.cross));
    }
  });

  it("an anchor (a column that never gives way) holds no declared column back", () => {
    for (const scene of SCENES) {
      const base = sceneAt(scene, 820, { declare: ["findings"] });
      const s: DockState = {
        ...base,
        edges: [{ id: "anchor:thumbs", side: "left", ring: 0, accepts: [], items: ["thumbs"], cross: { min: 80, max: 400, rail: 30 } }, ...base.edges.map((e) => (e.side === "left" ? { ...e, ring: e.ring + 1 } : e))],
        items: { ...base.items, thumbs: { id: "thumbs", kind: "thumbs", used: 0, fixed: true, forms: { column: [{ kind: "open", main: { min: 120, natural: 240, grows: true }, cross: { natural: 120, min: 80 } }] } } },
      };
      const l = solve(s);
      expect(l.edges["anchor:thumbs"]!.cross, `${scene} anchor open`).toBeGreaterThan(0);
      expect(widthsOf(l).pages, `${scene} pages`).toBe("rail");
      expect(widthsOf(l).annotations, `${scene} annotations`).toBe("rail");
      expect(clause1(s, l), `${scene} anchor`).toBeNull();
      const t = tally();
      walk(`${scene} with an anchor`, s, t);
      expect(t.failures.slice(0, 4), "anchor").toEqual([]);
    }
  });

  it("a declared column still shrinks to its minimum before it folds", () => {
    for (const scene of SCENES) {
      const s = sceneAt(scene, TOP, { declare: ["findings"] });
      let prev: DockLayout | undefined;
      let least = Infinity;
      let folded = false;
      for (let w = TOP; w >= BOTTOM && !folded; w--) {
        const l = solve(atWidth(s, w), prev ? { previous: prev } : {});
        const f = widthsOf(l).findings;
        if (f === "rail") folded = true;
        else least = Math.min(least, f);
        prev = l;
      }
      expect(folded, `${scene} findings folds`).toBe(true);
      expect(least, `${scene} findings shrank to its minimum`).toBeLessThanOrEqual(221);
    }
  });

  it("the first solve after a panel is declared folds the first tier at once (`previous` is under the rule)", () => {
    // A at 900, Pages oldest: rail/220/242 before; Findings declared: Annotations folds, Findings at its width.
    const before = solve(sceneAt("A", 900));
    expect(cell(widthsOf(before))).toBe("rail/220/242");
    expect(cell(widthsOf(solve(sceneAt("A", 900, { declare: ["findings"] }), { previous: before }))), "held by previous").toBe("rail/rail/320");
    // B at 700, Annotations newest: Findings was folded beside an open Annotations; declared, it comes back.
    let prev: DockLayout | undefined;
    for (let w = TOP; w >= 700; w--) prev = solve(sceneAt("B", w, { uses: ["annotations"] }), prev ? { previous: prev } : {});
    expect(cell(widthsOf(prev!))).toBe("rail/292/rail");
    expect(cell(widthsOf(solve(sceneAt("B", 700, { uses: ["annotations"], declare: ["findings"] }), { previous: prev! }))), "held by previous").toBe("rail/rail/320");
  });

  it("removing a declaration under `previous` holds nothing: a column folded for it comes back where it fits", () => {
    // A at 900, Pages oldest, Findings declared: rail/rail/320. Without the declaration, from that layout, Annotations
    // comes back beside the narrowed Findings, as a fresh solve lays it out.
    let prev: DockLayout | undefined;
    for (let w = TOP; w >= 900; w--) prev = solve(sceneAt("A", w, { declare: ["findings"] }), prev ? { previous: prev } : {});
    expect(cell(widthsOf(prev!))).toBe("rail/rail/320");
    const off = solve(sceneAt("A", 900), { previous: prev! });
    expect(cell(widthsOf(off)), "declaration removed").toBe("rail/220/242");
    expect(drawnKey(off), "declaration removed").toBe(drawnKey(solve(sceneAt("A", 900))));
    // Weighed once: solved again from that result, nothing moves.
    expect(drawnKey(solve(sceneAt("A", 900), { previous: off })), "declaration removed, solved again").toBe(drawnKey(off));
  });

  it("`kept` stays inside a tier: with Findings declared and Annotations kept, Pages folds first and Findings gives nothing until both have", () => {
    for (const scene of SCENES) {
      const s = sceneAt(scene, TOP, { declare: ["findings"], kept: ["annotations"], uses: ["pages"] });
      let prev: DockLayout | undefined;
      const order: string[] = [];
      for (let w = TOP; w >= BOTTOM; w--) {
        const l = solve(atWidth(s, w), prev ? { previous: prev } : {});
        const ws = widthsOf(l);
        for (const p of PANELS) if (ws[p] === "rail" && !order.includes(p)) order.push(p);
        if (ws.findings !== "rail" && ws.findings < 319.5) expect(ws.pages === "rail" && ws.annotations === "rail", `${scene} at ${w}: kept leaks into the tier`).toBe(true);
        prev = l;
      }
      expect(order, scene).toEqual(["pages", "annotations", "findings"]);
    }
  });

  it("a closed declared panel holds nothing: its column, open with an undeclared panel, is in the first tier", () => {
    // Findings (closed, declared) and Annotations share the right column; Pages pressed, so the right column is the older.
    for (const scene of SCENES) {
      const base = sceneAt(scene, 1000, { uses: ["pages"] });
      const s: DockState = {
        ...base,
        edges: base.edges.filter((e) => e.id !== "left-1").map((e) => (e.id === "right-0" ? { ...e, items: ["findings", "annotations"] } : e)),
        items: { ...base.items, findings: { ...base.items.findings!, closed: true } },
      };
      for (const w of [1100, 1000, 900, 800]) expect(drawnKey(solve(atWidth({ ...s, givesWayLast: ["findings"] }, w))), `${scene} ${w}: closed`).toBe(drawnKey(solve(atWidth(s, w))));
      // Not vacuous: declaring the open one changes the layout there.
      expect(drawnKey(solve(atWidth({ ...s, givesWayLast: ["annotations"] }, 800))), `${scene} annotations declared`).not.toBe(drawnKey(solve(atWidth(s, 800))));
    }
  });

  it("a floated declared panel holds no column", () => {
    for (const scene of SCENES) {
      const base = sceneAt(scene, 1000);
      const s: DockState = { ...base, edges: base.edges.filter((e) => e.id !== "right-0"), floats: [{ id: "findings", rect: { x: 300, y: 80, width: 320, height: 440 } }] };
      for (const w of [1100, 900, 700]) {
        const plain = solve(atWidth(s, w));
        expect(plain.floats, `${scene} ${w} floats`).toEqual(["findings"]);
        expect(drawnKey(solve(atWidth({ ...s, givesWayLast: ["findings"] }, w))), `${scene} ${w}: floated`).toBe(drawnKey(plain));
      }
    }
  });

  it("a column folded whole by hand holds no tier open: the declared column shrinks once the others have folded", () => {
    for (const scene of SCENES) {
      const base = sceneAt(scene, TOP, { declare: ["findings"] });
      const s: DockState = { ...base, items: { ...base.items, annotations: { ...base.items.annotations!, from: 2 } } };
      const t = tally();
      walk(`${scene} beside a hand fold`, s, t);
      expect(t.failures.slice(0, 4), "hand-folded").toEqual([]);
      let prev: DockLayout | undefined;
      let shrunk: string | undefined;
      for (let w = TOP; w >= BOTTOM && shrunk === undefined; w--) {
        const l = solve(atWidth(s, w), prev ? { previous: prev } : {});
        const ws = widthsOf(l);
        if (ws.findings !== "rail" && ws.findings < 319.5) shrunk = String(ws.pages);
        prev = l;
      }
      expect(shrunk, `${scene}: hand-folded columns hold the declared one`).toBe("rail");
    }
  });

  it("a static edge with `giveWay` is in the tiers as a column is", () => {
    for (const scene of SCENES) {
      // Annotations on a static edge that gives way, Pages declared.
      const base = sceneAt(scene, TOP, { declare: ["pages"] });
      const s: DockState = { ...base, edges: base.edges.map((e) => (e.id === "left-1" ? { ...e, column: undefined, giveWay: true } : e)) };
      const t = tally();
      walk(`${scene} static giveWay`, s, t);
      expect(t.failures.slice(0, 4), "static edge with giveWay").toEqual([]);
      // Not vacuous: the static edge folds while Pages keeps its width.
      const l = solve(atWidth(s, 900));
      expect(foldedBy(l).has("left-1"), `${scene} static edge folded`).toBe(true);
      expect(Math.round(l.edges["left-0"]!.cross), `${scene} pages`).toBe(Math.round(roomy(s).edges["left-0"]!.cross));
    }
  });

  it("a declaration is never stored and never read from a store", () => {
    const s = sceneAt("A", 900, { declare: ["findings"] });
    const stored = storeDockState(s) as unknown as Record<string, unknown>;
    expect("givesWayLast" in stored, "stored").toBe(false);
    const plain = sceneAt("A", 900);
    const read = readDockState({ ...stored, givesWayLast: ["pages"] }, plain);
    expect(read.state.givesWayLast, "stored").toBeUndefined();
    expect(readDockState(stored, s).state.givesWayLast, "the host's declaration").toEqual(["findings"]);
  });
});

describe("The declared give last: the one-layout sweep's windows, each panel declared", () => {
  const t = tally();
  let windows = 0;
  for (const w of sweepWindows()) {
    const panels = Object.keys(w.state.items).filter((id) => w.state.items[id]!.kind === "panel" && !w.state.items[id]!.fixed);
    for (const id of panels) {
      const s: DockState = { ...w.state, givesWayLast: [id] };
      const spare = roomy(s);
      windows++;
      for (const [kind, l] of [["fresh", solve(s)], ["down", solve(s, { previous: w.previous })]] as const) {
        t[kind]++;
        const why = clause1(s, l, spare);
        if (why) t.failures.push(`${w.name}, ${id} declared, ${kind}: ${why}`);
      }
    }
  }
  it("holds on every window", () => {
    expect(windows).toBeGreaterThan(10);
    expect(t.failures.slice(0, 8), "declared give last").toEqual([]);
  });
});
