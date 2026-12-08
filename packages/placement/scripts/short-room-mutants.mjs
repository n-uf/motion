/**
 * One order of claims on a split's room (src/tiling/split-decision.ts, src/tiling/layout.ts) and its red controls:
 * "A pin after its sibling's least size", "An expand keeps the pin", "A short room reads the ratio" and "Without min,
 * nothing moves outside a short room", and "A change writes what its solve decided and the next layout will read"
 * (src/tiling/change.ts, the aim in src/tiling/layout.ts). Each mutant breaks one part of the rule, and a named
 * assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/short-room-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/short-room-mutants.mjs 2 5        these
 *   node scripts/short-room-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const SHORT = "test/tiling-short-room.test.ts";
const decision = "src/tiling/split-decision.ts";
const layout = "src/tiling/layout.ts";
const change = "src/tiling/change.ts";

const PINNED = "const pinned = !!ctx.options.min && [tree.a, tree.b].some((c) => usable(ctx.needs.fixed(c, axis)?.length));";
const CLAMP = 'sides(Math.max(room - nB, Math.min(nA, E * unit(ratio) - g / 2)), "squeezed", divider);';

const MUTANTS = [
  {
    n: 1,
    what: "a split a ratio decides reads the least size as its need (a divider can no longer take a pane past its box)",
    patches: [
      [layout, PINNED, "const pinned = !!ctx.options.min;"],
      [decision, "const nA = Math.max(needA, net);", "const nA = Math.max(needA, net, px(a.least));"],
    ],
    by: [SHORT, /a split a ratio decides reads no least size/],
  },
  {
    n: 2,
    what: "a pin is cut to what is left even where everything fits",
    patches: [[decision, ": Math.min(Math.max(lead.length, own), room - otherLeast);", ": room - otherLeast;"]],
    by: [SHORT, /a pin where everything fits is exact/],
  },
  {
    n: 3,
    what: "the short room reads the ratio only for a caller that passes min (else today's squeeze by the needs)",
    patches: [[decision, CLAMP, `a.least === undefined && b.least === undefined ? sides((room * nA) / (nA + nB), "squeezed", divider) : ${CLAMP}`]],
    by: [SHORT, /a short room reads the ratio/],
  },
  {
    n: 4,
    what: "the divider stores the ratio it was given, not the one it draws",
    patches: [[decision, CLAMP, `({ ...${CLAMP.slice(0, -1)}, ratio: unit(ratio) });`]],
    by: [SHORT, /the divider writes the ratio it draws/],
  },
  {
    n: 5,
    what: "the expand writes the pin again (the drawn length stored as the person's pin)",
    patches: [[SHORT, "      // The host commits the tree the change gives; the pin stays the person's.\n", "      pins.set(pane, laid.panes.get(pane)!.height);\n"]],
    by: [SHORT, /an expand keeps the pin/],
  },
  {
    n: 6,
    what: "a least size is read where the caller passes no min (a made-up one)",
    patches: [
      [layout, PINNED, "const pinned = [tree.a, tree.b].some((c) => usable(ctx.needs.fixed(c, axis)?.length));"],
      [layout, 'if ("pane" in node) return leastOf(this.options.min!, node.pane)[axis === "x" ? "width" : "height"];', 'if ("pane" in node) return this.options.min ? leastOf(this.options.min, node.pane)[axis === "x" ? "width" : "height"] : 120;'],
    ],
    by: [SHORT, /without min: byte-equal outside a short room/],
  },
  {
    n: 7,
    what: "a pinned split in a short room keeps the squeeze by its needs (the reading not taken)",
    patches: [[decision, "if (own + other > room + FIT * E) return short(needA, needB, false);", 'if (own + other > room + FIT * E) return sides((room * needA) / (needA + needB), "squeezed", false);']],
    by: [SHORT, /a pinned split in a short room reads the ratio/],
  },
  {
    n: 8,
    what: "no least tier: a pin is held between the needs alone",
    patches: [[decision, "const otherLeast = Math.max(other, px(first ? b.least : a.least));", "const otherLeast = other;"]],
    by: [SHORT, /a pin after its sibling's least size/],
  },
  {
    n: 9,
    what: "the solve classes a split by the owed sizes",
    patches: [[change, "const aimed: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options, aim: { floor, read } };", "const aimed: FoldingSplitOptions<K> & AimedSplitOptions<K> = { ...options, floor, min: owed, aim: { floor, read } };"]],
    by: [SHORT, /the next layout of the returned tree is the solve's layout/],
  },
  {
    n: 10,
    what: "a write is weighed against the ratio the layout before the change draws",
    patches: [
      [change, "const plain = layoutSplitTreeRatios(split, area, options, new Map(), plainRooms);", "const plainRatios = new Map<Split<K>, number>();\n  const plain = layoutSplitTreeRatios(split, area, options, plainRatios, plainRooms);"],
      [change, "if (!(Math.abs(storedRatio(node) - ratio) <= RATIO_EPS)) writes.set(node, ratio);", "if (!(Math.abs((plainRatios.get(node) ?? storedRatio(node)) - ratio) <= RATIO_EPS)) writes.set(node, ratio);"],
    ],
    by: [SHORT, /a write is weighed against the stored ratio/],
  },
  {
    n: 11,
    what: "the check reads a split's stored ratio, not the one written",
    patches: [[change, "const carried = writes.get(node) ?? storedRatio(node);", "const carried = storedRatio(node);"]],
    by: [SHORT, /a split the change wrote is read as written/],
  },
  {
    n: 12,
    what: "a ratio is written on every split the solve decided, read or not",
    patches: [[change, "  for (const node of read) {\n", "  for (const node of solved.keys()) {\n"]],
    by: [SHORT, /written-but-unread/],
  },
  {
    n: 13,
    what: "the aim also chooses the ratio of a split a kept length decides",
    patches: [[layout, 'if (!aim || (d.step !== "ratio" && d.step !== "squeezed")) return null;', 'if (!aim || (d.step !== "ratio" && d.step !== "squeezed" && d.step !== "kept")) return null;']],
    by: [SHORT, /no change writes the ratio of a split whose side is collapsed/],
  },
  {
    n: 14,
    what: "a short room reports its ratio through px even where the clamp is not active",
    patches: [[decision, "return d.a === E * unit(ratio) - g / 2 ? { ...d, ratio: unit(ratio) } : d;", "return d;"]],
    by: [SHORT, /repairing a repaired tree changes nothing, to the bit/],
  },
];

// The file runs whole for every mutant (no `property`): each names the assertion that has to fail, wherever it sits.
await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS });
