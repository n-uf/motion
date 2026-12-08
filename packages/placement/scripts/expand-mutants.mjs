/**
 * An expand (src/tiling/change.ts `layOutExpand`, the order of claims in src/tiling/layout.ts) and its red controls:
 * "An expand draws the layout as stored" and its exception. Each mutant breaks one part of the rule, and a named
 * assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/expand-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/expand-mutants.mjs 2          these
 *   node scripts/expand-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const EXPAND = "test/tiling-expand.test.ts";
const change = "src/tiling/change.ts";
const layout = "src/tiling/layout.ts";
const fold = "src/tiling/fold-plan.ts";

const MUTANTS = [
  {
    n: 1,
    what: "the expand owes the opening pane its least size (every expand solved, the stored layout not drawn)",
    patches: [[change, "if (plain.panes.has(pane) && held(pane, plain.panes.get(pane))) opening.add(pane);", "if (plain.panes.has(pane)) opening.add(pane);"]],
    by: [EXPAND, /collapse, resize, expand equals the resize alone/],
  },
  {
    n: 2,
    what: "an expand writes a ratio (the ratios the stored layout draws in a short room, written back)",
    patches: [
      [
        change,
        "if (opening.size === 0) return { ...plain, tree, short: shortOf(plain, split), refused: null };",
        "if (opening.size === 0) return { ...plain, tree: plainRooms.size > 0 ? ops.ratios(tree, new Map([...plainRooms].map((n) => [n, 0.5]))) : tree, short: shortOf(plain, split), refused: null };",
      ],
    ],
    by: [EXPAND, /an expand writes no ratio outside the exception/],
  },
  {
    n: 3,
    what: "the opening pane claims first (the other side yields in a short room)",
    patches: [[layout, "return decideSplit(extent, gutter, ya ? 0 : 1, a, b).ratio;", "return decideSplit(extent, gutter, ya ? 1 : 0, a, b).ratio;"]],
    // With the check on the other panes the expand is refused instead, so the counts move.
    by: [EXPAND, /the exception: every other pane keeps what it is owed|the exception's counts|a fixed case/],
  },
  {
    n: 4,
    what: "the opening side asks only its needs, not its least sizes (a pin inside it shares them in proportion)",
    patches: [[layout, "need: least && yields?.(child) ? Math.max(need, least(child)) : need,", "need,"]],
    // Capped at its needs alone, a pin on the opening line shares them in proportion and takes from the pane beside it.
    by: [EXPAND, /a fixed case|the exception's counts|every other pane keeps what it is owed/],
  },
  {
    n: 5,
    what: "a refusal is not all or nothing (refused only where no opening pane opens; the others applied)",
    patches: [
      [
        change,
        "if (othersKept && !held(pane, solved.laid.panes.get(pane))) continue;",
        "if (othersKept && (!held(pane, solved.laid.panes.get(pane)) || [...opening].some((p) => !held(p, solved.laid.panes.get(p))))) continue;",
      ],
    ],
    by: [EXPAND, /all or nothing/],
  },
  {
    n: 6,
    what: "the opening side is not capped at its aim where the room holds both (a pin inside it honoured above the least size)",
    patches: [[layout, "  if (!yields) return at.ratio;", '  if (at.step !== "squeezed" || !yields) return at.ratio;']],
    by: [EXPAND, /never ends above its least size/],
  },
  {
    n: 7,
    what: "held reads a plain comparison, not the one comparison (rounding decides open against drawn as stored)",
    patches: [[change, "return !r || !under(c.length, r[dimensionOf(c.axis)]);", "return !r || !(c.length < r[dimensionOf(c.axis)]);"]],
    by: [EXPAND, /held at its bar/],
  },
  {
    n: 8,
    what: "under a fold, a kept split's solve drops the order of claims (no side yields)",
    patches: [[fold, "...(yields ? { yields: (child: Split<0 | 1>, ax: Axis): boolean => yields(second(child) ? node.b : node.a, ax) } : {}),", ""]],
    by: [EXPAND, /under a fold/],
  },
  {
    n: 9,
    what: "a pane beside the opening line across it asks its least size, not what it is owed (the opening side over-asks)",
    patches: [
      [
        layout,
        "const across = (side: Split<K>): number => (on(side) ? this.leastOn(side, axis, split, on, off) : off(side, axis, split));",
        "const across = (side: Split<K>): number => (on(side) ? this.leastOn(side, axis, split, on, off) : this.least(side, axis, split));",
      ],
    ],
    by: [EXPAND, /never ends above its least size/],
  },
  {
    n: 10,
    what: "the check on the other panes is dropped (with a solve that lets the opening side claim first, its fault is applied)",
    patches: [
      [layout, "return decideSplit(extent, gutter, ya ? 0 : 1, a, b).ratio;", "return decideSplit(extent, gutter, ya ? 1 : 0, a, b).ratio;"],
      [change, "const othersKept = [...solved.laid.panes].every(([pane, r]) => {", "const othersKept = true || [...solved.laid.panes].every(([pane, r]) => {"],
    ],
    by: [EXPAND, /the exception: every other pane keeps what it is owed/],
  },
  {
    n: 11,
    what: "the opener claims room across its fold (a side yields on splits along both axes)",
    patches: [[change, "opening.has(pane) && collapsed.get(pane)!.axis === axis);", "opening.has(pane));"]],
    by: [EXPAND, /across its fold/],
  },
];

// The file runs whole for every mutant (no `property`): each names the assertion that has to fail, wherever it sits.
await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS });
