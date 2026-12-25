/**
 * ./testing, `placementConformance` on every model the package ships, and the proof that a layout that is no split tree
 * needs nothing of the core: the scrolling strip passes the run the split tree and the order layouts pass. Two named
 * properties: `non-vacuous-conformance` (every required property is checked, and a run that checked none fails) and
 * `resolver-home-equivalence` (a place that gives the lift back is home wherever its zone shows).
 */
import { describe, expect, it } from "vitest";
import { placementDrag, type PlacementSolver } from "../src/solver";
import { scrollingStrip, type Strip, type StripPlace } from "../src/strip";
import { columns, orderSolver, splitSolver, splitTreeOps, type Split, type SplitFold, type StackedSplit } from "../src/tiling";
import { PLACEMENT_PROPERTIES, placementConformance } from "../src/testing";
import { AREA, MODELS, pointsIn, orderModels, splitModels, stripModels, strips } from "./solver-fixture";
import { uniform } from "./tiling-fixture";

/** What a solver need not have. */
const OPTIONAL = ["stack-moves-whole", "withheld-refused", "scroll-moves-the-content", "inert-moves-nothing"];

describe("non-vacuous-conformance: every model passes, with every required property checked", () => {
  for (const { name, solver, states } of MODELS) {
    it(name, () => {
      const { ok, failures, counts } = placementConformance(states, { solver, area: AREA });
      expect(failures, "non-vacuous-conformance: failures").toEqual([]);
      expect(ok, "non-vacuous-conformance: passes").toBe(true);
      for (const property of PLACEMENT_PROPERTIES) {
        if (!OPTIONAL.includes(property)) expect(counts[property].checked, `non-vacuous-conformance: ${property} is checked`).toBeGreaterThan(0);
      }
    });
  }

  it("between them the models show every optional property too", () => {
    const seen = (models: typeof MODELS, property: (typeof PLACEMENT_PROPERTIES)[number]): number =>
      models.reduce((n, { solver, states }) => n + placementConformance(states, { solver, area: AREA }).counts[property].checked, 0);
    expect(seen(stripModels, "stack-moves-whole"), "non-vacuous-conformance: a strip's stacks").toBeGreaterThan(50);
    expect(seen(stripModels, "withheld-refused"), "non-vacuous-conformance: a strip's withheld places").toBeGreaterThan(50);
    expect(seen(stripModels, "scroll-moves-the-content"), "non-vacuous-conformance: a strip's scroll").toBeGreaterThan(500);
    expect(seen(splitModels, "inert-moves-nothing"), "non-vacuous-conformance: a fold's rails").toBeGreaterThan(20);
    expect(seen(orderModels, "stack-moves-whole"), "an order has no stacks").toBe(0);
  });

  it("a run over states that show nothing fails, and names what it never checked", () => {
    const solver = scrollingStrip<string>({ stacks: true, allows: () => true });
    const lone: Strip<string> = { columns: [{ id: "c0", width: 200, panes: ["a"] }] };
    const run = placementConformance([lone], { solver, area: AREA });
    expect(run.ok, "a vacuous run fails").toBe(false);
    expect(run.failures.some((f) => f.startsWith("withheld-refused: never checked")), "it names a declared capability never seen").toBe(true);
    expect(run.failures.some((f) => f.startsWith("hold-measures: never checked")), "it names a rule never seen").toBe(true);
    expect(placementConformance([], { solver, area: AREA }).ok, "no states: fails").toBe(false);
    // The host may say what its states can show.
    expect(placementConformance([lone], { solver, area: AREA, require: ["home-is-lift"] }).failures, "only what is asked").toEqual([]);
  });
});

describe("the split tree's solver", () => {
  const row = <K>(...panes: readonly K[]): Split<K> => panes.slice(1).reduce<Split<K>>((a, pane, i) => ({ a, b: { pane }, axis: "x", ratio: (i + 1) / (i + 2) }), { pane: panes[0]! });

  it("a folded pane that shows nothing (weight 0) is drawn nowhere: the run skips it as a subject and passes", () => {
    const fold: SplitFold<number> = { floor: () => 260, spine: 16, order: [0, 1, 2, 3], weight: (pane) => (pane === 1 ? 0 : 1) };
    const solver = splitSolver<StackedSplit<number>, number>({ ops: splitTreeOps<number>(), area: AREA, gap: 6, min: uniform(50), fold });
    // Pane 2 a stack of two; then pane 1 one too, so a whole stack is drawn nowhere.
    const stack = (active: number, other: number) => ({ id: `s${active}`, members: [active, other], active });
    const state: StackedSplit<number> = { split: row(0, 1, 2, 3), stacks: [stack(2, 92)] };
    const hidden: StackedSplit<number> = { split: row(0, 1, 2, 3), stacks: [stack(1, 91), stack(2, 92)] };
    const lift = solver.solve(state, AREA);
    expect(lift.folds.some((f) => f.panes.includes(1)), "pane 1 is folded").toBe(true);
    expect(lift.closed!(1), "and has no spine").toBeNull();
    expect(solver.subjects(state), "it is a key of the state all the same").toContainEqual({ kind: "pane", pane: 1 });
    expect(() => placementDrag(state, { kind: "pane", pane: 1 }, { solver, area: AREA }), "nothing to lift").toThrow(/not drawn/);
    for (const each of [state, hidden]) {
      const { ok, failures, counts } = placementConformance([each], { solver, area: AREA });
      expect(failures).toEqual([]);
      expect(ok).toBe(true);
      expect(counts["home-is-lift"].checked, "what is drawn: panes 0 and 3, and the stack of 2 with its two members").toBe(5);
    }
  });

  it("every pane's body lies on one layer, over it the home bands, over those the parts", () => {
    // The even panes have a title bar, the odd ones no part.
    const ops = splitTreeOps<number>({ bar: 22, tab: () => 60 });
    const parts: typeof ops.parts = (tree, pane, rect) => (pane % 2 === 0 ? ops.parts!(tree, pane, rect) : []);
    const solver = splitSolver<StackedSplit<number>, number>({ ops: { ...ops, parts }, area: AREA, gap: 6, min: uniform(50) });
    const drag = placementDrag({ split: row(0, 1, 2, 3) }, { kind: "pane", pane: 1 }, { solver, area: AREA });
    for (const basis of ["lift", "base"] as const) {
      const { zones } = solver.candidates(drag, basis);
      const layersOf = (kind: "body" | "band" | "part"): number[] => [
        ...new Set(zones.filter(({ place, target }) => (place === null ? "band" : target.startsWith("part:") ? "part" : "body") === kind).map((z) => z.layer)),
      ];
      const [body, ...others] = layersOf("body");
      expect(others, "one layer for every body").toEqual([]);
      expect(layersOf("band"), "one layer for every home band").toEqual([body! - 1]);
      expect(layersOf("part").length, "parts are listed").toBeGreaterThan(0);
      expect(Math.max(...layersOf("part")), "a part shows over every band").toBeLessThan(body! - 1);
      expect(Math.min(...layersOf("part")), "layer 0 is home's").toBeGreaterThan(0);
    }
  });

  it("an arrangement tells panes apart by the host's key, whatever the key holds", () => {
    interface Pane {
      readonly name: string;
    }
    const pane = (name: string): Pane => ({ name });
    const solver = splitSolver<StackedSplit<Pane>, Pane>({ ops: splitTreeOps<Pane>(), area: AREA, min: uniform(50) }, { key: ({ name }) => name });
    const of = (...names: readonly string[]): string => solver.arrangement({ split: row(...names.map(pane)) });
    expect(of("a", "b"), "the key, not the pane's string form").not.toBe(of("b", "a"));
    expect(of("a", "b"), "the key, not the pane itself").toBe(of("a", "b"));
    expect(of("a,b", "c"), "a comma in a key parts nothing").not.toBe(of("a", "b,c"));
    const [a, b] = [pane("a"), pane("b")];
    const stacked = solver.arrangement({ split: row(a, pane("c")), stacks: [{ id: "s", members: [a, b], active: a }] });
    expect(stacked, "nor does a bracket make a stack").not.toBe(of("[a,b]", "c"));
  });
});

describe("the run catches a solver that breaks a rule", () => {
  type Solver = PlacementSolver<Strip<string>, string, StripPlace>;
  const good = scrollingStrip<string>({ gap: 8, stacks: true });
  const states = strips(9, 4);
  const failing = (broken: Partial<Solver>): string[] => {
    const { counts } = placementConformance(states, { solver: { ...good, ...broken }, area: AREA });
    return PLACEMENT_PROPERTIES.filter((p) => counts[p].failed > 0);
  };
  it("the strip as it is breaks none", () => expect(failing({})).toEqual([]));
  it("a preview that is not its state laid out", () => {
    const preview: Solver["preview"] = (drag, place) => {
      const p = good.preview(drag, place);
      return p && !p.refusal ? { ...p, layout: { panes: new Map([...p.layout.panes].map(([k, r]) => [k, { ...r, x: r.x + 5 }])) } } : p;
    };
    expect(failing({ preview })).toContain("one-layout");
  });
  it("a release that leaves the subject in", () => expect(failing({ release: (strip) => strip })).toContain("subject-once"));
  it("a zone with an inward corner", () => {
    const candidates: Solver["candidates"] = (drag, basis) => {
      const c = good.candidates(drag, basis);
      return { ...c, zones: c.zones.map((z) => (z.place?.kind === "swap" ? { ...z, shape: [...z.shape.slice(0, 3), { x: (z.shape[0]!.x + z.shape[2]!.x) / 2 + 9, y: (z.shape[0]!.y + z.shape[2]!.y) / 2 - 9 }] } : z)) };
    };
    expect(failing({ candidates })).toContain("zones-convex");
  });
  it("two zones of one layer that overlap", () => {
    const candidates: Solver["candidates"] = (drag, basis) => {
      const c = good.candidates(drag, basis);
      return { ...c, zones: c.zones.map((z) => (z.place?.kind === "join" ? { ...z, shape: z.shape.map((p) => ({ x: p.x, y: p.y - 60 })) } : z)) };
    };
    expect(failing({ candidates })).toContain("zone-rule");
  });
  it("places that share a key", () => expect(failing({ placeKey: (place) => place.kind }).length).toBeGreaterThan(0));
  it("a refused place that does not carry the lift", () => {
    const preview: Solver["preview"] = (drag, place) => (place.kind === "join" ? { ...drag.base, refusal: { code: "no" }, landing: null } : good.preview(drag, place));
    expect(failing({ preview })).toContain("one-layout");
  });
});

describe("resolver-home-equivalence: a place that gives the lift back is home wherever its zone shows", () => {
  for (const { name, solver, states } of MODELS) {
    it(name, () => {
      let equal = 0;
      let probed = 0;
      for (const state of states) {
        for (const subject of solver.subjects(state)) {
          const drag = placementDrag(state, subject, { solver, area: AREA });
          const own = subject.kind === "pane" ? subject.pane : subject.stack.active;
          // A subject drawn closed at the lift opens on any drop: nothing gives that lift back.
          if (drag.lift.layout.closed?.(solver.stackOf?.(state, own)?.active ?? own)) continue;
          for (const basis of ["lift", "base"] as const) {
            const hit = drag.hit(basis);
            for (const zone of hit.zones) {
              if (zone.place === null) continue;
              const after = drag.after(zone.place);
              if (after.refusal || solver.arrangement(after.state) !== solver.arrangement(state)) continue;
              equal++;
              expect(solver.solve(after.state, AREA, after.layout.order).panes, "resolver-home-equivalence: one layout").toEqual(after.layout.panes);
              for (const p of pointsIn(zone.shape, 5)) {
                if (p.x <= AREA.x || p.x >= AREA.x + AREA.width || drag[basis].layout.inertAt?.(p) !== undefined) continue;
                const at = hit.placeAt(p);
                // Under another place's zone the point is that place's.
                const above = at !== null && at !== "home" && hit.zones.some((z) => z.place !== null && solver.placeKey(z.place) === at && z.layer < zone.layer);
                if (above) continue;
                probed++;
                expect(at, `resolver-home-equivalence: ${solver.placeKey(zone.place)} at ${p.x},${p.y}`).toBe("home");
                expect(hit.release(hit.hold(null, p)).state, "resolver-home-equivalence: a release commits the lift").toBe(state);
              }
            }
          }
        }
      }
      expect(equal, "resolver-home-equivalence: places that give the lift back").toBeGreaterThan(5);
      expect(probed, "resolver-home-equivalence: points probed").toBeGreaterThan(100);
    });
  }

  it("the runs hold at other measures and seeds", () => {
    const solver = orderSolver<string>(columns, { gap: 4 });
    for (const seed of [2, 3]) expect(placementConformance([["a", "b", "c"], ["d", "e"]], { solver, area: AREA, seed, hit: { edge: 12, travel: 40, cap: 0.4 } }).failures).toEqual([]);
  });
});
