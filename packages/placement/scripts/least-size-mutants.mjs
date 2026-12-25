/**
 * Each pane's least size in a drag (src/tiling/change.ts, src/tiling/split-solver/) and its red controls: "A drop breaks no
 * pane", "What can fit, does" and "The result holds still". Each mutant breaks one part of a rule, and a named
 * assertion has to fail on it. Run with the repository's mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/least-size-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/least-size-mutants.mjs 2 9        these
 *   node scripts/least-size-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";
import { placed } from "./placed.mjs";

const LEAST = "test/tiling-least-size.test.ts";
const PLACE = "test/tiling-least-place.test.ts";
const change = "src/tiling/change.ts";
const layout = "src/tiling/layout";
const drag = "src/tiling/split-solver";
const drop = "src/tiling/drop.ts";

const MUTANTS = [
  // A drop breaks no pane.
  {
    n: 1,
    what: "judge only the dragged pane and the target",
    patches: [[change, "const names = new Set<K>([...first, ...panesOf(split)]);", "const names = new Set<K>(first);"]],
    by: [LEAST, /a drop breaks no pane: refused only where what is owed does not fit, and accepted with no pane under it/],
  },
  {
    n: 2,
    what: "read one number for every pane (the subject's least size)",
    patches: [
      [
        change,
        "const least = split ? leastOf(options.min, pane, split) : { width: 0, height: 0 };",
        "const least = split ? leastOf(options.min, judged.first?.[0] ?? pane, split) : { width: 0, height: 0 };",
      ],
    ],
    by: [LEAST, /a drop breaks no pane/],
  },
  {
    n: 3,
    what: "read the box in one dimension only",
    patches: [[change, "if (under(r.height, o.height)) return", "if (false && under(r.height, o.height)) return"]],
    by: [LEAST, /a drop breaks no pane: refused only where what is owed does not fit, and accepted with no pane under it/],
  },
  {
    n: 4,
    what: "drop \"smaller than it is now\": a small window refuses everything",
    patches: [[change, "o = now ? { width: Math.min(least.width, Math.max(0, now.width)), height: Math.min(least.height, Math.max(0, now.height)) } : least;", "o = least;"]],
    // The refusal checked apart from the drag (a layout rebuilt from what each pane is owed) names another pane first.
    by: [LEAST, /a drop breaks no pane: (never for a pane it does not make worse|the refusal names the first pane short, in order)/, /never refused for a pane it does not make smaller than it is now/],
  },
  {
    n: 5,
    what: "drop \"under its least size\": any shrink refuses",
    patches: [[change, "o = now ? { width: Math.min(least.width, Math.max(0, now.width)), height: Math.min(least.height, Math.max(0, now.height)) } : least;", "o = now ? { width: Math.max(0, now.width), height: Math.max(0, now.height) } : least;"]],
    by: [LEAST, /a drop breaks no pane: never for a pane it does not make worse/],
  },
  {
    n: 6,
    what: "name a pane that fits (the last short one, not the first)",
    patches: [[change, "for (const pane of names) {", "for (const pane of [...names].reverse()) {"]],
    by: [LEAST, /a drop breaks no pane: the refusal names the first pane short, in order/],
  },
  // What can fit, does.
  {
    n: 7,
    what: "give way only among a split's direct children",
    patches: [[layout, 'if (!aim || (d.step !== "ratio" && d.step !== "squeezed")) return null;', 'if (!aim || (d.step !== "ratio" && d.step !== "squeezed") || !("pane" in tree.a && "pane" in tree.b)) return null;']],
    // The write's check catches it first: a nested split left unaimed is read in a short room at a ratio not written.
    by: [LEAST, /what can fit, does: room is found|layOutChange: the next layout/],
  },
  {
    n: 8,
    what: "ignore the cross dimension in the solve",
    patches: [[change, 'if ("pane" in child) return { min: owed(child.pane)[dimensionOf(axis)],', 'if ("pane" in child) return { min: owed(child.pane).width,']],
    by: [LEAST, /what can fit, does: room is found/],
  },
  {
    n: 9,
    what: "raise every pane to its least size in the solve (a pane squeezed by hand jumps)",
    patches: [[change, 'if ("pane" in child) return { min: owed(child.pane)[dimensionOf(axis)],', 'if ("pane" in child) return { min: leastOf(options.min, child.pane, split!)[dimensionOf(axis)],']],
    by: [LEAST, /what can fit, does: room is found/],
  },
  {
    n: 10,
    what: "take room from a pane already at what it is owed",
    patches: [
      [
        change,
        'const solved = solveAndWrite(tree, split, plain, plainRooms, options, owed, "layOutChange");',
        'const solved = solveAndWrite(tree, split, plain, plainRooms, options, (pane) => (first.includes(pane) ? owed(pane) : { width: 0, height: 0 }), "layOutChange");',
      ],
    ],
    by: [LEAST, /what can fit, does/],
  },
  {
    n: 11,
    what: "nothing moves that need not: solve with owed floors even where the ordinary layout gives every pane its due",
    patches: [[change, "if (!plainShort) return { ...plain, tree, short: null };", ""]],
    by: [LEAST, /what can fit, does: nothing moves that need not/],
  },
  {
    n: 12,
    what: "judge one layout and commit another (the tree without the ratios that gave way)",
    patches: [[change, "return { laid, tree: written, split: writtenSplit };", "return { laid, tree, split: writtenSplit };"]],
    by: [LEAST, /what can fit, does: drawn as judged/],
  },
  {
    n: 14,
    what: "refuse by the target's own rect before laying out (the room rule)",
    patches: [
      [
        drag,
        "      if (changed === null) return null;\n",
        '      if (changed === null) return null;\n      if (place.kind === "beside") { const r = base.layout.panes.get(place.at); const t = options.min(place.at, ops.split(changed)); const s = options.min(keyOf(drag.subject), ops.split(changed)); const h = place.side === "left" || place.side === "right"; if (r && (h ? r.width < t.width + s.width : r.height < t.height + s.height)) return refused({ code: "fit", pane: place.at, dimension: h ? "width" : "height", needs: h ? t.width + s.width : t.height + s.height, gets: h ? r.width : r.height }); }\n',
      ],
    ],
    by: [LEAST, /what can fit, does: a strip in a nested group takes a drop beside it/],
  },
  // One least size.
  {
    n: 15,
    what: "a second copy of the least size with a different fallback (a value that is not finite kept, not read as 0)",
    patches: [
      [
        change,
        "const least = split ? leastOf(options.min, pane, split) : { width: 0, height: 0 };",
        "const raw = options.min(pane, split); const least = { width: raw.width > 0 ? raw.width : 0, height: raw.height > 0 ? raw.height : 0 };",
      ],
    ],
    by: [LEAST, /one least size: the drag reads the one function/],
  },
  // The result holds still.
  {
    n: 13,
    what: "commit the owed layout's sizes where the ordinary layout would raise a pane",
    patches: [[change, "const laid = layoutSplitTreeRatios(writtenSplit, area, options, new Map(), rooms);", "const laid = layoutSplitTreeRatios(writtenSplit, area, { ...options, floor }, new Map(), rooms);"]],
    // The write's check throws on it before the result is held still.
    by: [LEAST, /the result holds still|layOutChange: the next layout/],
  },
  // One comparison.
  {
    n: 16,
    what: "the drop's fit reads a different comparison from `short`",
    patches: [[drop, "if (under(r.width, s.width)) return s.width;", "if (r.width < s.width) return s.width;"]],
    by: [LEAST, /a pane is under a size in one way only: the drop's fit/],
  },
  // A least size by place: `min` is asked for the tree being laid out.
  {
    n: 17,
    what: "min read from the before tree (the drag's lift tree, not the changed one)",
    patches: [
      [
        drag,
        "{ ...withOrder(options, order), ops, area: drag.area, min: options.min }",
        "{ ...withOrder(options, order), ops, area: drag.area, min: (pane: K) => options.min(pane, ops.split(lift.state)!) }",
      ],
    ],
    by: [PLACE, /a least size by place: (pane \d+ keeps what it is owed|the refusal names)/],
  },
  {
    n: 18,
    what: "a fold asks min afresh in each layout it makes (not once per tree)",
    patches: [
      [
        "src/tiling/fold-plan",
        "      ? { ...given, ...(given.min ? { min: askOnce(given.min) } : {}), ...(given.max ? { max: askOnceMax(given.max) } : {}) }",
        "      ? { ...given, ...(given.max ? { max: askOnceMax(given.max) } : {}) }",
      ],
    ],
    by: [PLACE, /once per tree under a fold: pane \d+ asked once/],
  },
];

// The file runs whole for every mutant (no `property`): each names the assertion that has to fail, wherever it sits.
await runMutants({ startVitest, packagePath: "packages/placement", mutants: placed(MUTANTS) });
