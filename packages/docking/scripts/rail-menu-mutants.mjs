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
const virtual = "src/targets/virtual.ts";
const filter = "src/targets/filter.ts";
const targets = "src/targets.ts";
const edges = "src/targets/edges.ts";
const stack = "../../packages/placement/src/stack/layout.ts";

const MUTANTS = [
  {
    n: 1,
    what: "a side's rail appends no » form: its tiles squeeze instead",
    patches: [[rails, "const forms = [...own(id), railMenuForm(menuRank)].map(", "const forms = [...own(id)].map("]],
    by: [RAIL, /whole|inside/, /every tile whole/],
  },
  {
    n: 2,
    what: "the » form ranks 0: tiles go into the » before titles step down",
    patches: [[menu, "cross: { natural: 0 }, rank });", "cross: { natural: 0 }, rank: 0 });"]],
    by: [RAIL, /shows its title/, /comes last within a level/],
  },
  {
    n: 3,
    what: "the » form takes no priority",
    patches: [
      [
        rails,
        "const forms = [...own(id), railMenuForm(menuRank)].map((f) => (p === 0 ? f : { ...f, rank: finite(f.rank ?? 0, 0) + p }));",
        "const forms = [...own(id).map((f) => (p === 0 ? f : { ...f, rank: finite(f.rank ?? 0, 0) + p })), railMenuForm(menuRank)];",
      ],
    ],
    by: [RAIL, /step before/, /with priorities/],
  },
  {
    n: 4,
    what: "the » rank counts levels: a pinned toolbar's fold puts the panels' » after it",
    patches: [[menu, "top = Math.max(top, withinLevel(f.rank));", "top = Math.max(top, finite(f.rank ?? 0, 0));"]],
    by: [RAIL, /a pinned toolbar keeps its icons/],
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
    patches: [[targets, "  const { targets, refused, ownHome } = emit(c, placed);\n  const homeAfter = (): DropResult => ({ state, layout:", "  const { targets, refused, ownHome } = emit(c, placed);\n  const homeAfter = (): DropResult => ({ state: markUsed(state, dragged), layout:"]],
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
        "const menuRank = railMenuRank(members.map((m) => own(m.id)));",
        "const menuRank = railMenuRank(members.map((m) => own(m.id).map((f) => ({ ...f, rank: finite(f.rank ?? 0, 0) + finite(state.items[m.id]!.priority ?? 0, 0) }))));",
      ],
    ],
    by: [RAIL, /side rail, c at \d+: \w's » rank/],
  },
  {
    n: 18,
    what: "a negative host rank is read as a level and a base",
    patches: [[menu, "  if (r < 0) throw new RangeError(", "  if (false) throw new RangeError("]],
    by: [RAIL, /a negative rank/],
  },
];

// Every test of the file runs on each mutant (no bail): a mutant is named by the test that has to fail, wherever it is.
await runMutants({ startVitest, packagePath: "packages/docking", mutants: MUTANTS, property: null });
