/**
 * An expand (src/tiling/change.ts `layOutExpand`, the order of claims in src/tiling/layout/) and its red controls:
 * "An expand draws the layout as stored" and its exception. Each mutant breaks one part of the rule, and a named
 * assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/expand-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/expand-mutants.mjs 2          these
 *   node scripts/expand-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const EXPAND = "test/tiling-expand.test.ts";
const change = "src/tiling/change.ts";
const layout = "src/tiling/layout";
const fold = "src/tiling/fold-plan";
/** The nearest-first solve's one line: the other side gives down to what it is owed and never grows. */
const NEAREST = "const other = Math.max(Math.min(stored[ya ? 1 : 0], room - line), Math.min(owed, room), room - most);";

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
    what: "the opening pane claims first (the other side gives down to what it is owed wherever it can)",
    patches: [[layout, NEAREST, "const other = Math.min(owed, room);"]],
    // The opening side takes everything past the other side's owed size: the pane is drawn past its least size.
    by: [EXPAND, /never ends above its least size|the exception: every other pane keeps what it is owed|the exception's counts|a fixed case/],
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
    // Before nearest first this was "the opening side is not capped at its aim where the room holds both"; under
    // nearest first that mutant equals the solve wherever a split's box does not grow, and survived every scene.
    what: "the stored layout's side lengths are not read (the line's side cut to its need wherever the room holds both)",
    patches: [[change, "const recording: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options, sides: storedSides };", "const recording: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options };"]],
    by: [EXPAND, /no ancestor side of the opener shrinks|an expand moves a pane outside/],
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
      [layout, NEAREST, "const other = Math.max(0, Math.min(stored[ya ? 1 : 0], room - line));"],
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
  {
    n: 12,
    what: "the opener's side asks its sibling's least size where a ratio is read",
    patches: [[layout, ": reads ? off(s, axis, child) : this.least(s, axis, child));", ": this.least(s, axis, child));"]],
    by: [EXPAND, /the gains by kind|rider 1|nearest first/],
  },
  {
    n: 13,
    what: "the opener's side is cut to its aim",
    patches: [[layout, NEAREST, "const other = Math.max(room - line, Math.min(owed, room), room - most);"]],
    by: [EXPAND, /no ancestor side of the opener shrinks|an expand moves a pane outside|rider 2/],
  },
  {
    n: 14,
    what: "an expand moves a pane outside the opener's ancestor sides (other panes owed their least sizes, not what they had)",
    patches: [[change, "return now ? { width: Math.min(asks.width, Math.max(0, now.width)), height: Math.min(asks.height, Math.max(0, now.height)) } : asks;", "return asks;"]],
    by: [EXPAND, /an expand moves a pane outside the opener's ancestor sides/],
  },
  {
    n: 15,
    what: "the line takes all a split no ratio decides hands it (no bound with the opener at its least size)",
    patches: [[layout, "const most = cap ? Math.max(line, cap(ya ? tree.a : tree.b)) : Infinity;", "const most = Infinity;"]],
    by: [EXPAND, /never ends above its least size/],
  },
];

// The file runs whole for every mutant (no `property`): each names the assertion that has to fail, wherever it sits.
await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
