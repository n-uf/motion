/**
 * The tiling fold's steps and count rule (src/tiling/fold-steps.ts) and their red controls: each mutant breaks one
 * part of the rule, and a named assertion has to fail on it. Run with the repository's mutant runner
 * (scripts/mutants.mjs):
 *
 *   node scripts/tiling-fold-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/tiling-fold-mutants.mjs 2 9        these
 *   node scripts/tiling-fold-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const STEPS = "test/tiling-fold-steps.test.ts";
const GOLDEN = "test/tiling-fold-steps-golden.test.ts";
const steps = "src/tiling/fold-steps.ts";

const MUTANTS = [
  {
    n: 1,
    what: "count rule: a tie folds",
    patches: [[steps, 'return foldedPanesAt(folded, extent) > kept.panes ? "fold" : kept;', 'return foldedPanesAt(folded, extent) >= kept.panes ? "fold" : kept;']],
    by: [STEPS, /a tie stays open/],
  },
  {
    n: 2,
    what: "count rule: pairs that keep as many panes are not chosen by the middle (the first one stays)",
    patches: [[steps, "(panes === best.panes && move < best.move - FIT)", "false"]],
    by: [STEPS, /the middle chooses: the range that holds 210/],
  },
  {
    n: 3,
    what: "count rule: a pair longer than the extent is kept",
    patches: [[steps, "if (x.length + y.length > room && x.length + y.length > 0) continue;", "if (x.length + y.length < 0) continue;"]],
    by: [STEPS, /no pair fits/],
  },
  {
    n: 4,
    what: "leastKeeping: the length itself, not the least step that keeps as many panes",
    patches: [[steps, "for (const step of steps) if (step.panes >= panes) least = Math.min(least, step.length);", ""]],
    by: [STEPS, /the least length that keeps them/],
  },
  {
    n: 5,
    what: "a step list keeps steps that gain no pane",
    patches: [[steps, "if (last === undefined || step.panes > last.panes) out.push(step);", "if (last === undefined || step.panes >= last.panes) out.push(step);"]],
    by: [STEPS, /a frontier: panes increase/],
  },
  {
    n: 6,
    what: "a pane's floor under 1 px is taken as it is",
    patches: [[steps, "return v > 1 ? v : 1;", "return v;"]],
    by: [STEPS, /a floor under 1 px: at least 1 px/],
  },
  {
    n: 7,
    what: "a pane that shows nothing counts 1",
    patches: [[steps, "const of = (pane: K): number => this.fold.weight?.(pane) ?? 1;", "const of = (_pane: K): number => 1;"]],
    by: [STEPS, /a pane that shows nothing counts 0/],
  },
  {
    n: 8,
    what: "a pin under 1 px is counted",
    patches: [[steps, "return length !== undefined && Number.isFinite(length) && length >= 1 ? length : null;", "return length !== undefined && Number.isFinite(length) && length > 0 ? length : null;"]],
    by: [STEPS, /a pin under 1 px is no pin/],
  },
  {
    n: 9,
    what: "a pin is read through fixed whatever its parent's axis",
    patches: [
      [
        steps,
        "const length = parent.axis === axis ? this.options.fixed?.(node, axis)?.length : this.options.fixedAcross?.(node, parent.axis!);",
        "const length = this.options.fixed?.(node, axis)?.length;",
      ],
    ],
    by: [STEPS, /rails as drawn: a pin across shorter than the box/],
  },
  {
    n: 10,
    what: "rails: a node pinned across shorter than its box still reaches the rail",
    patches: [[steps, "const reach = acrossPin !== null && acrossPin < cross - FIT ? NO_RAILS : rails;", "const reach = rails;"]],
    by: [STEPS, /rails as drawn: a pin across shorter than the box/],
  },
  {
    n: 11,
    what: "a spine on a rail costs its thickness",
    patches: [[steps, "const cost = rails.has(spineEdge) ? 0 : this.spineCost(node);", "const cost = this.spineCost(node);"]],
    by: [STEPS, /a spine on a rail costs nothing/],
  },
  {
    n: 12,
    what: "a split pinned along keeps every step, past its pin",
    patches: [[steps, "const fitting = within.filter((step) => step.length <= pin);", "const fitting = [...within];"]],
    by: [STEPS, /a split pinned along keeps its steps up to the pin/],
  },
  {
    n: 13,
    what: "a master split counts 1, not the weight of its panes",
    patches: [[steps, "return panesOf(node).reduce((n, pane) => n + of(pane), 0);", "return 1;"]],
    by: [STEPS, /a master split is one pane/],
  },
  {
    n: 14,
    what: "the memo is keyed without the spine",
    patches: [[steps, "|${px(options.handle)}|${px(fold.spine)}`;", "|${px(options.handle)}`;"]],
    by: [STEPS, /the memo: another spine is counted afresh/],
  },
  {
    n: 15,
    what: "the memo is keyed without the node's parent axis",
    patches: [[steps, "|${form}|${bound}|${at}|${parent}`;", "|${form}|${bound}|${at}`;"]],
    by: [STEPS, /a shared subtree under a parent across/],
  },
  {
    n: 16,
    what: "a split without an axis is taken",
    patches: [[steps, 'if (node.axis === undefined) throw new Error("a folding split tree needs an axis on every split outside a master split");', ""]],
    by: [STEPS, /a folding split tree needs an axis/],
  },
  {
    n: 17,
    what: "across: a split across is counted kept at any length across",
    patches: [[steps, "if (!Number.isFinite(length)) return besideSteps(", "if (length === length) return besideSteps("]],
    by: [GOLDEN, /plain: differences/],
  },
  {
    n: 18,
    what: "across: a pin along its axis inside does not stop the all-open shortcut",
    patches: [[steps, "if (length + FIT >= allOpen && !this.pinnedInside(node, own))", "if (length + FIT >= allOpen)"]],
    by: [GOLDEN, /groups: differences/],
  },
  {
    n: 19,
    what: "steps keyed without the bound across",
    patches: [[steps, 'const bound = !pane && (node as Branch<K>).axis === axis ? String(cross) : "";', 'const bound = "";']],
    by: [STEPS, /steps keyed by the bound across/],
  },
  {
    n: 20,
    what: "across, kept: the second side counted at the first's share, not at what the first's least step leaves",
    patches: [[steps, "const bLength = Math.max(0, room - leastKeeping(aOwn, aLength));", "const bLength = Math.max(0, room - aLength);"]],
    by: [GOLDEN, /groups: differences/],
  },
  {
    n: 21,
    what: "along, kept: a side counted across at the split's length, never at its shorter pin",
    patches: [[steps, "return p === null ? counted : Math.min(p, counted);", "return counted;"]],
    by: [GOLDEN, /pins and floors: differences/],
  },
  {
    n: 22,
    what: "across, folded: the open side counted at the whole length, the spine not taken off",
    patches: [[steps, "const open = Math.max(0, length - (rails.has(spineEdge) ? 0 : this.spineCost(node)));", "const open = Math.max(0, length);"]],
    by: [GOLDEN, /plain: differences/],
  },
  {
    n: 23,
    what: "the memo is keyed without the weight",
    patches: [[steps, "for (const answer of [fold.floor, fold.weight, options.fixed]) {", "for (const answer of [fold.floor, options.fixed]) {"]],
    by: [STEPS, /the memo: another weight is counted afresh/],
  },
  {
    n: 24,
    what: "the memo is keyed without fixed",
    patches: [[steps, "for (const answer of [fold.floor, fold.weight, options.fixed]) {", "for (const answer of [fold.floor, fold.weight]) {"]],
    by: [STEPS, /the memo: another fixed is counted afresh/],
  },
  {
    n: 25,
    what: "the memo is keyed without fixedAcross",
    patches: [
      [steps, "let byLengths = level.get(options.fixedAcross ?? ABSENT)", "let byLengths = level.get(ABSENT)"],
      [steps, "if (byLengths === undefined) level.set(options.fixedAcross ?? ABSENT,", "if (byLengths === undefined) level.set(ABSENT,"],
    ],
    by: [STEPS, /the memo: another fixedAcross is counted afresh/],
  },
  {
    n: 26,
    what: "the memo is keyed without the gap",
    patches: [[steps, "const key = `${px(options.gap)}|${px(options.handle)}|", "const key = `|${px(options.handle)}|"]],
    by: [STEPS, /the memo: another gap is counted afresh/],
  },
  {
    n: 27,
    what: "the memo is keyed without the handle",
    patches: [[steps, "const key = `${px(options.gap)}|${px(options.handle)}|", "const key = `${px(options.gap)}||"]],
    by: [STEPS, /the memo: another handle is counted afresh/],
  },
  {
    n: 28,
    what: "across: a side pinned along the axis keeps the rail on its edge",
    patches: [[steps, "(this.pin(side, axis) === null ? edges : NO_RAILS)", "(this.pin(side, axis) === null ? edges : edges)"]],
    by: [STEPS, /a side pinned along reaches no rail/],
  },
  {
    n: 29,
    what: "along, kept: a side counted at its pin across where its split is counted at Infinity",
    patches: [[steps, "const p = Number.isFinite(counted) ? this.pin(side, otherAxis(axis)) : null;", "const p = this.pin(side, otherAxis(axis));"]],
    by: [STEPS, /counted across at Infinity: every split across kept/],
  },
  {
    n: 30,
    what: "across: the steps keyed without the length across",
    patches: [[steps, "|${form}|${bound}|${at}|${parent}`;", "|${form}|${bound}|${parent}`;"]],
    by: [STEPS, /steps keyed by the length across/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS, property: GOLDEN });
