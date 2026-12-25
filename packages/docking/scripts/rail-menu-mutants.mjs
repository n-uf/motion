/**
 * A rail's » (src/solve/rail-menu.ts, src/solve/rails.ts, src/solve/edge.ts, the drop side in src/targets) and its red
 * controls: each mutant breaks one part of the rule, and a named assertion has to fail on it. Run with the repository's
 * mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/rail-menu-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/rail-menu-mutants.mjs 2 9        these
 *   node scripts/rail-menu-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const RAIL = "test/rail-menu.test.ts";
const menu = "src/solve/rail-menu.ts";
const rails = "src/solve/rails.ts";
const edge = "src/solve/edge.ts";
const virtual = "src/targets/rail-stops.ts";
const filter = "src/targets/filter.ts";
const targets = "src/targets/generate.ts";
const edges = "src/targets/edges.ts";
const stack = "../../packages/placement/src/stack/layout.ts";
const helpers = "src/helpers/edges.ts";

const MUTANTS = [
  {
    n: 1,
    what: "a side's rail appends no » form: its tiles squeeze instead",
    patches: [[rails, "const forms = [...own(id), railMenuForm(menuRank, tile)].map(", "const forms = [...own(id)].map("]],
    by: [RAIL, /whole|inside/, /every tile whole/],
  },
  {
    n: 2,
    what: "the » form ranks 0: tiles go into the » before titles step down",
    patches: [[menu, "cross: { natural: 0 }, rank, ...(level > 0", "cross: { natural: 0 }, rank: 0, ...(level > 0"]],
    by: [RAIL, /shows its title/, /comes last within a level/],
  },
  {
    n: 3,
    what: "the » form takes no priority",
    patches: [
      [
        rails,
        "const forms = [...own(id), railMenuForm(menuRank, tile)].map((f) => (p === 0 ? f : { ...f, rank: finite(f.rank ?? 0, 0) + p }));",
        "const forms = [...own(id).map((f) => (p === 0 ? f : { ...f, rank: finite(f.rank ?? 0, 0) + p })), railMenuForm(menuRank, tile)];",
      ],
    ],
    by: [RAIL, /step before/, /with priorities/],
  },
  {
    n: 4,
    what: "the » reads a rank of 1000 or more as a level and a base",
    patches: [[menu, "top = Math.max(top ?? -Infinity, formRank(f));", "top = Math.max(top ?? -Infinity, formRank(f) % 1000);"]],
    by: [RAIL, /the » reads the base/],
  },
  {
    n: 5,
    what: "give-way leaves out the age: the » holds members by place",
    patches: [[stack, "  if (ua !== ub) return ua < ub ? -1 : 1;\n  return b - a;", "  return b - a;"]],
    by: [RAIL, /the first in give-way order/, /gives way in the give-way order/],
  },
  {
    n: 6,
    what: "an icons-mode rail forgets its history",
    patches: [[rails, "const previous = d.previous && !fresh ? d.previous.rails[side]?.stack : undefined;", "const previous = d.previous && !fresh && railModeOf(state, side) === \"titles\" ? d.previous.rails[side]?.stack : undefined;"]],
    by: [RAIL, /icons \d+: \w used, under previous/, /a use alone moves nothing/],
  },
  {
    n: 7,
    what: "segments list the » members too",
    patches: [[rails, "if (!menu) segments.push({ id, edge: c.edge.id, rect: at });", "segments.push({ id, edge: c.edge.id, rect: at });"]],
    by: [RAIL, /never both|one list/, /reach/],
  },
  {
    n: 8,
    what: "the end place's line is the rail's end, not the » entry",
    patches: [[virtual, "rail.menu ? rail.menu.rect.y : at.y + at.height", "at.y + at.height"]],
    by: [RAIL, /the end place/],
  },
  {
    n: 9,
    what: "a drop is not marked used: over the » it would land in the », so it is refused there",
    patches: [[edges, "const result = c.settle(markUsed(moveAmong(c.state, c.dragged, place, c.others), c.dragged));", "const result = c.settle(moveAmong(c.state, c.dragged, place, c.others));"]],
    by: [RAIL, /one target over the »|lands drawn/, /a drop lands drawn/],
  },
  {
    n: 10,
    what: "a lift from a » is held at the entry's size",
    patches: [[filter, "  if (laid?.inMenu) return heldInMenu(state, l, dragged, laid);\n", ""]],
    by: [RAIL, /held at its last drawn form/],
  },
  {
    n: 11,
    what: "an edge's slot may land in a »: a » member's column gaps leave it there",
    patches: [[edges, "return me.edge === edge.id && !me.inMenu;", "return me.edge === edge.id;"]],
    by: [RAIL, /leaves b in the »/],
  },
  {
    n: 12,
    what: "the over rule does not read the rails",
    patches: [[filter, "    for (const side of [\"left\", \"right\"] as const) for (const n of l.rails[side]?.stack.notes ?? []) if (n.code === \"overflow\") m.set(`rail:${side}`, (m.get(`rail:${side}`) ?? 0) + n.over);\n", ""]],
    by: [RAIL, /rail:left/, /never adds to a rail's over/],
    // A side's rail overflows only while it is shorter than its » entry, and every member steps into the », so a drop
    // there never adds to it: the rule holds without the rails read. It stays as the guard the property names.
    equivalent: true,
  },
  {
    n: 13,
    what: "a column rail's » rank counts only the panels' rail forms",
    patches: [
      [
        edge,
        "const menuRank = railMenuRank(shown.map((id) => (railTiles.has(id) ? offered(id).slice(0, railTiles.get(id)! + 1) : offered(id))));",
        "const menuRank = railMenuRank(shown.filter((id) => railTiles.has(id)).map((id) => offered(id).slice(0, railTiles.get(id)! + 1).filter((x) => x.kind === \"rail\")));",
      ],
    ],
    by: [RAIL, /the toolbar folded before a panel tile/],
  },
  {
    n: 14,
    what: "a home drop marks the item used",
    patches: [
      [
        targets,
        "  const { targets, refused, ownHome, lines } = emit(c, placed);\n  const homeAfter = (): DropResult => ({ state, layout:",
        "  const { targets, refused, ownHome, lines } = emit(c, placed);\n  const newest = Math.max(...Object.values(state.items).map((it) => it.used)) + 1;\n  const homeAfter = (): DropResult => ({ state: { ...state, items: { ...state.items, [dragged]: { ...state.items[dragged]!, used: newest } } }, layout:",
      ],
    ],
    by: [RAIL, /the use order included/],
  },
  {
    n: 15,
    what: "the end stop's ring is after the last drawn column, not the last in ring order",
    patches: [[virtual, "ringAfter(railColumns(c, side).at(-1) ?? last.edge)", "ringAfter(last.edge)"]],
    by: [RAIL, /in ring order/, /a drop lands drawn/],
  },
  {
    n: 19,
    what: "a rail with no drawn tile offers a stop that lands in its »",
    patches: [[virtual, "r.layout.items[dragged]!.rail === side && !r.layout.items[dragged]!.inMenu && r.state !== c.state", "r.layout.items[dragged]!.rail === side && r.state !== c.state"]],
    by: [RAIL, /lands in the »/, /too short for one tile/],
  },
  {
    n: 16,
    what: "a column drawn as a rail reads its » rank with the priorities docking added",
    patches: [[edge, "return p === 0 ? forms : forms.map((x) => ({ ...x, rank: finite(x.rank ?? 0, 0) - p }));", "return forms;"]],
    by: [RAIL, /column rail, c at 600: \w's » rank/],
  },
  {
    n: 17,
    what: "a side's rail reads its » rank with each member's priority",
    patches: [
      [
        rails,
        "const menuRank = railMenuRank(members.filter((m) => tileOf(m.id) >= 0).map((m) => own(m.id)));",
        "const menuRank = railMenuRank(members.filter((m) => tileOf(m.id) >= 0).map((m) => own(m.id).map((f) => ({ ...f, rank: finite(f.rank ?? 0, 0) + finite(state.items[m.id]!.priority ?? 0, 0) }))));",
      ],
    ],
    by: [RAIL, /side rail, c at \d+: \w's » rank/],
  },
  {
    n: 18,
    what: "a negative host rank is refused, as 26.12.2 did",
    patches: [[menu, "for (const f of list) if (!formMenu(f)) top =", "for (const f of list) if (formRank(f) < 0) throw new RangeError(\"a negative rank\"); else if (!formMenu(f)) top ="]],
    by: [RAIL, /never refused/],
  },
  {
    n: 20,
    what: "the » rank has a floor of 1: shifting every rank down moves the » after its members",
    patches: [[menu, "return (top ?? 0) + 1;", "return Math.max(1, (top ?? 0) + 1);"]],
    by: [RAIL, /ranks are relative on/],
  },
  {
    n: 21,
    what: "the » form stays at level 0 under a pinned member",
    patches: [[menu, "const level = tile ? formLevel(tile) : 0;", "const level = 0;"]],
    by: [RAIL, /the » follows its member|at its tile's level/],
  },
  {
    n: 22,
    what: "the » rank counts only level-0 forms: a pin reaches it",
    patches: [[menu, "if (!formMenu(f)) top =", "if (!formMenu(f) && formLevel(f) === 0) top ="]],
    by: [RAIL, /a pin cannot reach the »'s rank/],
  },
  {
    n: 23,
    what: "a side's rail drops a level on the priority path",
    patches: [[rails, "{ ...f, rank: finite(f.rank ?? 0, 0) + p }", "{ ...f, level: undefined, rank: finite(f.rank ?? 0, 0) + p }"]],
    by: [RAIL, /a side's rail, with priorities: levels survive docking/],
  },
  {
    n: 24,
    what: "an edge drops a level on the priority path",
    patches: [[edge, "return p === 0 ? forms : forms.map((f) => ({ ...f, rank: finite(f.rank ?? 0, 0) + p }));", "return p === 0 ? forms : forms.map((f) => ({ ...f, level: undefined, rank: finite(f.rank ?? 0, 0) + p }));"]],
    by: [RAIL, /with priorities: levels survive docking/],
  },
  {
    n: 25,
    what: "a column's tray drops a level",
    patches: [[edge, "forms.slice(0, last + 1).map((f) => ({ ...f, rank:", "forms.slice(0, last + 1).map((f) => ({ ...f, level: undefined, rank:"]],
    by: [RAIL, /a column's tray: levels survive docking/],
  },
  {
    n: 26,
    what: "a column drawn as a rail drops a level when it slices a member's forms at its tile",
    patches: [[edge, "[...forms.slice(0, tile + 1), railMenuForm(", "[...forms.slice(0, tile + 1).map((x) => ({ ...x, level: undefined })), railMenuForm("]],
    by: [RAIL, /a column drawn as a rail, with priorities: levels survive docking/],
  },
  {
    n: 27,
    what: "the » rank reads a host rank raw: a junk rank makes it junk",
    patches: [[menu, "top = Math.max(top ?? -Infinity, formRank(f));", "top = Math.max(top ?? -Infinity, f.rank ?? 0);"]],
    by: [RAIL, /one reading on a/],
  },
  {
    n: 28,
    what: "a rail with every member in its » reads as no rail",
    patches: [[helpers, "!!rail && (rail.segments.length > 0 || rail.menu !== null)", "!!rail && rail.segments.length > 0"]],
    by: [RAIL, /all in the »: the rail is drawn/],
  },
  {
    n: 29,
    what: "an all-in-» rail's one stop lies at the rail's start, not at its » entry",
    patches: [[virtual, "stops.push({ y: rail.menu!.rect.y,", "stops.push({ y: rail.rect.y,"]],
    by: [RAIL, /one stop, at the » entry's start/],
  },
  {
    n: 30,
    what: "the rail stops read a drawn rail by its tiles alone",
    patches: [[virtual, "  const shown = railDrawn(rail);", "  const shown = !!rail && rail.segments.length > 0;"]],
    by: [RAIL, /all in the »: (its stops are a drawn rail's|its stops span the rail)/],
  },
  {
    n: 31,
    what: "an all-in-» rail's one stop takes the first place in ring order, not the place after its folded columns",
    patches: [[virtual, "ring: lastCol ? ringAfter(lastCol) : rings.count });", "ring: 0 });"]],
    by: [RAIL, /all in the »: the stop is last in ring order/],
  },
];

// Every test of the file runs on each mutant (no bail): a mutant is named by the test that has to fail, wherever it is.
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS, property: null });
