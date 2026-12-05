/**
 * The tiling fold's steps and count rule (src/tiling/fold-steps.ts), its layout (src/tiling/fold-plan.ts), the drag over
 * it (src/tiling/drag.ts, drop.ts, hit.ts) and their red controls: each mutant breaks one part of a rule, and a named
 * assertion has to fail on it. Run with the repository's
 * mutant runner (scripts/mutants.mjs):
 *
 *   node scripts/tiling-fold-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/tiling-fold-mutants.mjs 2 9        these
 *   node scripts/tiling-fold-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const STEPS = "test/tiling-fold-steps.test.ts";
const GOLDEN = "test/tiling-fold-steps-golden.test.ts";
const LAYOUTS = "test/tiling-fold-golden.test.ts";
const LAYOUT = "test/tiling-fold-properties.test.ts";
const DRAG = "test/tiling-fold-drag.test.ts";
const STRIP = "test/tiling-fold-hit.test.ts";
const FRAME = "test/tiling-fold-strip-frame.test.ts";
const steps = "src/tiling/fold-steps.ts";
const painted = "src/tiling/painted.ts";
const plan = "src/tiling/fold-plan.ts";
const drag = "src/tiling/drag.ts";
const drop = "src/tiling/drop.ts";
const hit = "src/tiling/hit.ts";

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
  {
    n: 31,
    what: "a split pinned shorter than its least step is counted at its pin",
    patches: [[steps, "return fitting.length > 0 ? fitting : within.slice(0, 1);", "return fitting.length > 0 ? fitting : [{ length: pin, panes: within[0]?.panes ?? 0 }];"]],
    by: [STEPS, /pinned shorter than its least step: that step/],
  },
  {
    n: 32,
    what: "rails: a pin across judged against the box alone",
    patches: [[plan, "const crossMax = Math.max(lengthOf(rect, across), room.most[across]);", "const crossMax = lengthOf(rect, across);"]],
    by: [LAYOUT, /rails as drawn: the bound across/],
  },
  {
    n: 33,
    what: "the second side's estimate is its least step",
    patches: [[plan, "const bLeast = leastKeeping(bSteps, verdict.b);", "const bLeast = bSteps[0]?.length ?? 0;"]],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 34,
    what: "a tie broken at the ratio, not the middle",
    patches: [[plan, "const middle = extent / 2 - gutter / 2;", "const middle = extent * (split.ratio ?? 0.5) - gutter / 2;"]],
    by: [LAYOUT, /tie at the middle/],
  },
  {
    n: 35,
    what: "a split judged at its box, not the length counted for it",
    patches: [
      [plan, "const verdict = judge(node, { x: rect.x, y: rect.y, width: judged.x, height: judged.y }, crossMax, here);", "const verdict = judge(node, rect, crossMax, here);"],
    ],
    by: [LAYOUT, /judged at the counted length/],
  },
  {
    n: 36,
    what: "a kept split drawn on the count's pair, not its sides' chosen needs",
    patches: [
      [plan, "const laid = layOutKept(node, rect, chosenNeed(decided.a, axis, node), chosenNeed(decided.b, axis, node));", "const laid = layOutKept(node, rect, decided.pair.a, decided.pair.b);"],
    ],
    by: [LAYOUT, /needs are the chosen pair/],
  },
  {
    n: 37,
    what: "the first side counted at its box from the ratio",
    patches: [[plan, "sideRoom(node.a, Math.max(0, roomLength - bLeast), bLeast)", "sideRoom(node.a, lengthOf(laid.a, along), bLeast)"]],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 38,
    what: "a fold's chosen need from its open side only",
    patches: [[plan, 'for (const side of ["a", "b"] as const) {', "for (const side of [decided.open] as const) {"]],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 39,
    what: "no second pass: each side counted at its step of the pair",
    patches: [
      [plan, "sideRoom(node.a, Math.max(0, roomLength - bLeast), bLeast)", "sideRoom(node.a, verdict.a, verdict.b)"],
      [plan, "sideRoom(node.b, Math.max(0, roomLength - aNeed), aNeed)", "sideRoom(node.b, verdict.b, verdict.a)"],
    ],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 40,
    what: "the second side's box laid on the count's pair",
    patches: [[plan, "const bRect = layOutKept(node, rect, aNeed, bLeast).b;", "const bRect = laid.b;"]],
    by: [LAYOUTS, /plain: differences/],
    equivalent:
      "the second side's box is read for edge facts only: its far edge and its length across are the same either way, and its near edge is never on a rail. A difference needs, inside that side, a split across bounded by the box where it outgrows the side's room, holding a node pinned at a length between the two, against a rail; neither corpus nor a search of 69,000 seeded layouts holds one, and a comparison of both boxes over 180,000 random cases found no difference",
  },
  {
    n: 41,
    what: "the second side counted at the count's share",
    patches: [[plan, "sideRoom(node.b, Math.max(0, roomLength - aNeed), aNeed)", "sideRoom(node.b, Math.max(0, roomLength - verdict.a), verdict.a)"]],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 42,
    what: "a side pinned short across counted at the whole length across",
    patches: [[plan, "pin === null ? judged[across] : Math.min(pin, judged[across])", "judged[across]"]],
    by: [LAYOUTS, /pins and floors: differences/],
  },
  {
    n: 43,
    what: "the second side decided once more to estimate it",
    patches: [
      [
        plan,
        "const bLeast = leastKeeping(bSteps, verdict.b);",
        "const bLeast = chosenNeed(decide(node.b, laid.b, sideRoom(node.b, Math.max(0, roomLength - verdict.a), verdict.a), rails), along, node);",
      ],
    ],
    by: [LAYOUTS, /plain: differences/],
  },
  {
    n: 44,
    what: "a kept split without its entry",
    patches: [[plan, "if (node.id !== undefined) splits.set(node.id, laid.geometry);", ""]],
    by: [LAYOUT, /every kept split has its geometry/],
  },
  {
    n: 45,
    what: "a kept split drawn from the middle, not its ratio",
    patches: [[plan, "...(node.ratio !== undefined ? { ratio: node.ratio } : {}),", ""]],
    by: [LAYOUT, /kept split drawn from the ratio/],
  },
  {
    n: 46,
    what: "layoutSplit takes a fold and ignores it",
    patches: [["src/tiling/layout.ts", 'refuseFold(options, "layoutSplit");', ""]],
    by: [LAYOUT, /layoutSplit refuses a fold/],
  },
  {
    n: 47,
    what: "layoutSplitTree ignores the fold",
    patches: [["src/tiling/tree-layout.ts", "if (options.fold) return foldLayout(tree, area, options, options.fold);", ""]],
    by: [LAYOUT, /cases that fold/],
  },
  // 48, 49 and 50 (tilingDrag and the two conformance runs take a fold) are retired: they take one now.
  {
    n: 51,
    what: "the room rule takes a fold and ignores it",
    patches: [[drop, 'refuseFold(options, "canSplitPane");', ""]],
    by: [LAYOUT, /the room rule refuses a fold: canSplitPane/],
  },
  {
    n: 52,
    what: "the fit rule takes a fold and ignores it",
    patches: [[drop, 'refuseFold(options, "dropFits");', ""]],
    by: [LAYOUT, /the fit rule refuses a fold: dropFits/],
  },
  {
    n: 53,
    what: "a pane that shows nothing gets a share of its fold's spine",
    patches: [[plan, "const shownOf = (i: number): K[] => folds[i]!.panes.filter((pane) => weight(pane) > 0);", "const shownOf = (i: number): K[] => [...folds[i]!.panes];"]],
    by: [LAYOUT, /weight 0: no spine segment/],
  },
  // The drag over a fold.
  {
    n: 54,
    what: "the drag lays out without its orders: every layout with the host's",
    patches: [[drag, "layoutSplitTree(ops.split(t), area, withOrder(options, order))", "layoutSplitTree(ops.split(t), area, options)"]],
    by: [DRAG, /hit rects are the layout's: base/],
  },
  {
    n: 55,
    what: "the base with no keep order",
    patches: [[drag, "const liftOrder = openFirst(lift);", "const liftOrder: K[] = [];"]],
    by: [DRAG, /named case only: the base/],
  },
  {
    n: 56,
    what: "the drop commits with another order than its layout's (the lift's)",
    patches: [[drag, "return { ...laid, held, refusal: null,", "return { ...laid, order: options.fold?.order ?? [], held, refusal: null,"]],
    by: [DRAG, /the commit's order is its layout's/],
  },
  {
    n: 57,
    what: "a change's order without the subject first",
    patches: [[drag, "const candidateOrder = keyed([[own], baseOrder]);", "const candidateOrder = keyed([baseOrder, [own]]);"]],
    by: [DRAG, /candidate order: the subject first/],
  },
  {
    n: 58,
    what: "a pane the base folds reported as missing",
    patches: [[drag, 'return baseFolded.has(at) ? { code: "folded" } : { code: "missing" };', 'return { code: "missing" };']],
    by: [DRAG, /every pane the base folds is refused folded/],
  },
  {
    n: 59,
    what: "folded judged on the lift",
    patches: [[drag, "return baseFolded.has(at) ?", "return liftFolded.has(at) ?"]],
    by: [DRAG, /every pane the base folds is refused folded/],
  },
  {
    n: 60,
    what: "room codes under a fold",
    // The room rule itself refuses a fold, so the mutant hands it the options without one.
    patches: [
      [drag, '?? (held.kind === "beside" && !options.fold ? roomFor(held.at, held.side) : null)', '?? (held.kind === "beside" ? roomFor(held.at, held.side) : null)'],
      [drag, "if (canSplitPane(r, side, options).ok) return null;", "if (canSplitPane(r, side, { min: options.min, gap: options.gap, handle: options.handle }).ok) return null;"],
    ],
    by: [DRAG, /partner may fold: no room codes under a fold/],
  },
  {
    n: 61,
    what: "a folded partner refuses fit",
    patches: [[drop, "(fits(projected.get(at)) || folded?.has(at) === true)", "fits(projected.get(at))"]],
    by: [DRAG, /partner may fold: accepted with the partner folded/],
  },
  {
    n: 62,
    what: "home kept for a subject folded at the lift",
    patches: [[drag, "const home = takesPane && lift.layout.has(liftKey) ? { ...liftRect } : null;", "const home = takesPane ? { ...liftRect } : null;"]],
    by: [DRAG, /home null for a folded subject/],
  },
  {
    n: 63,
    what: "a subject folded at the lift is not in the tree",
    patches: [[drag, "const liftRect = lift.layout.get(liftKey) ?? lift.spines.get(liftKey);", "const liftRect = lift.layout.get(liftKey);"]],
    by: [DRAG, /is not in the tree/, /a subject folded at the lift/],
  },
  // Numbered after the hit's controls (72-79), registered here beside the other controls of a subject folded at the lift.
  {
    n: 80,
    what: "a place with the lift's arrangement reads home for a subject folded at the lift",
    patches: [[hit, "if (carriedIn) return false;", ""]],
    by: [DRAG, /a subject folded at the lift: no place reads home/],
  },
  {
    n: 64,
    what: "the named case without a target on the lift basis",
    patches: [[hit, "if (base.layout.has(pane) || baseFolded.has(pane)) return pane;", "if (base.layout.has(pane)) return pane;"]],
    by: [DRAG, /named case target on the lift basis/],
  },
  {
    n: 65,
    what: "no pane reported opened",
    patches: [[drag, "opened: [...laid.layout.keys()].filter((k) => liftFolded.has(k)),", "opened: [],"]],
    by: [DRAG, /opened and closed: opened/],
  },
  {
    n: 66,
    what: "no pane reported closed",
    patches: [[drag, "closed: [...lift.layout.keys()].filter((k) => folded.has(k))", "closed: []"]],
    by: [DRAG, /opened and closed: closed/],
  },
  {
    n: 67,
    what: "without a fold the layouts carry the derived orders",
    patches: [[drag, "order: options.fold ? order : []", "order"]],
    by: [DRAG, /without a fold: no order/],
  },
  {
    n: 68,
    what: "a subject folded in a change's layout passes the fit rule",
    patches: [[drop, "return fits(projected.get(dragged)) &&", "return (fits(projected.get(dragged)) || folded?.has(dragged) === true) &&"]],
    by: [DRAG, /landing is open: the subject drawn open/],
    equivalent:
      "a change's order puts the subject first, and a folded split shows the side holding the first of the order, so every split holding the subject keeps it open: it is never folded in a change's layout",
  },
  {
    n: 69,
    what: "a torn stack's remnant the base folds has no target on the lift basis",
    patches: [[hit, "if (base.layout.has(d) || baseFolded.has(d)) return d;", "if (base.layout.has(d)) return d;"]],
    by: [DRAG, /remnant folded: the slot is a target on the lift basis/],
  },
  {
    n: 70,
    what: "a torn tab's stack mates not in its place in the base order",
    patches: [[drag, "const baseOrder: readonly K[] = keyed([liftOrder.flatMap((k) => (k === liftKey ? [k, ...mates] : [k])), mates]);", "const baseOrder: readonly K[] = keyed([liftOrder, mates]);"]],
    by: [DRAG, /torn tab: the mate takes the tab's place in the base order/],
  },
  {
    n: 71,
    what: "a change's order names the subject's key, not the key it is drawn as",
    patches: [[drag, "const candidateOrder = keyed([[own], baseOrder]);", "const candidateOrder = keyed([[subjectKey], baseOrder]);"]],
    by: [DRAG, /candidate order: the subject first/],
  },
  // The hit over a fold, and the strip option (a segment floor and the host's rail offset).
  {
    n: 72,
    what: "a spine offers a place",
    patches: [
      [hit, "const placeAt = (p: Point): string | null => (onRail(p) ? null : (effective(rawAt(p).place)?.id ?? null));", "const placeAt = (p: Point): string | null => effective(rawAt(p).place)?.id ?? null;"],
      [hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', ""],
    ],
    by: [STRIP, /spine-no-place holds over a fold/],
  },
  {
    n: 73,
    what: "the named case without a target (the conformance run's property)",
    patches: [[hit, "if (base.layout.has(pane) || baseFolded.has(pane)) return pane;", "if (base.layout.has(pane)) return pane;"]],
    by: [STRIP, /named-case-refused holds over a fold/],
  },
  {
    n: 74,
    what: "the hit ignores the offset",
    patches: [[hit, "const offsets: RailOffset<K> | undefined = ctx.railOffset;", "const offsets: RailOffset<K> | undefined = undefined;"]],
    by: [STRIP, /strip \(1\): the hit's segment is the painted one/],
  },
  {
    n: 75,
    what: "the hit clamps the offset, the paint does not",
    patches: [
      [
        hit,
        "const offsets: RailOffset<K> | undefined = ctx.railOffset;",
        'const offsets: RailOffset<K> | undefined = ctx.railOffset ? (f, i) => Math.min(Math.max(ctx.railOffset!(f, i), 0), f.railContentLength - (f.axis === "x" ? f.rail.height : f.rail.width)) : undefined;',
      ],
    ],
    by: [STRIP, /strip \(1\): the hit's segment is the painted one/],
  },
  {
    n: 76,
    what: "the hit reads the offset once per drag",
    patches: [
      [
        hit,
        "const offsets: RailOffset<K> | undefined = ctx.railOffset;",
        'const once = new Map<number, number>(); const offsets: RailOffset<K> | undefined = ctx.railOffset ? (f, i) => (once.has(i) ? once.get(i)! : (once.set(i, ctx.railOffset!(f, i)), once.get(i)!)) : undefined;',
      ],
    ],
    by: [STRIP, /strip \(1\): the hit's segment is the painted one/],
  },
  {
    n: 77,
    what: "spines painted without the offset",
    patches: [[painted, "(offset = offsetOf(layout.folds, fold.railOf, railOffset))", "(offset = 0)"]],
    by: [STRIP, /strip \(1\): the host's drawn rects are the painted function's/],
  },
  {
    n: 78,
    what: "a floor changes an open pane",
    patches: [[plan, "const spine = px(fold.spine);", "const spine = px(fold.spine) + (fold.segmentFloor ? 1 : 0);"]],
    by: [STRIP, /strip \(4\): a floor moves nothing but segments/],
  },
  {
    n: 79,
    what: "one pane on a short rail runs past its box (the floor not cut to the rail's box)",
    patches: [[plan, "const floor = Math.min(asked, length);", "const floor = asked;"]],
    by: [STRIP, /strip \(3\): shares that reach the floor are kept/],
  },
  {
    n: 81,
    what: "a fold showing nothing takes no floor length on a floored rail",
    patches: [[plan, "for (let u = 0; u < Math.max(1, shownOf(i).length); u++", "for (let u = 0; u < shownOf(i).length; u++"]],
    by: [STRIP, /strip \(3\): a fold showing nothing is one floor length/],
  },
  {
    n: 82,
    what: "the floor applies by the rail's average segment, not its shortest",
    patches: [
      [
        plan,
        "const shortest = Math.min(...members.map((i, n) => (shownOf(i).length > 0 ? Math.min(...partsOf[n]!.map((r) => r[along])) : shares[n]![along])));",
        "const all = members.flatMap((i, n) => (shownOf(i).length > 0 ? partsOf[n]!.map((r) => r[along]) : [shares[n]![along]])); const shortest = all.reduce((s, v) => s + v, 0) / all.length;",
      ],
    ],
    by: [STRIP, /strip \(3\): a floor above the shortest segment lifts every segment to it/],
  },
  {
    n: 83,
    what: "an infinite offset is read as itself, not 0",
    patches: [[painted, 'return typeof v === "number" && Number.isFinite(v) ? v : 0;', 'return typeof v === "number" && !Number.isNaN(v) ? v : 0;']],
    by: [STRIP, /strip \(1\): the host's drawn rects are the painted function's/],
  },
  {
    n: 84,
    what: "the offset asked with another fold than the rail's head",
    patches: [[painted, "const v = railOffset?.(folds[index]!, index);", "const v = railOffset?.(folds[folds.length - 1]!, index);"]],
    by: [STRIP, /strip \(1\): the offset is asked with the rail's head fold and its index/],
  },
  // A painted strip is read as painted and moves nothing, in the frame drawn for the hold (the base basis's frame
  // follows the hold: the base with nothing held, the lift at home, `after(held)`).
  {
    n: 85,
    what: "the strips that stop the hold are the basis's, not the frame's drawn for the hold",
    patches: [[hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', 'if (onRailOf(laid, p)) return basis === "lift" ? null : state;']],
    // In the example the strip's own pane is the only place there, which "a pane you see folded takes no drop" refuses
    // as well; over the seeded trees a strip also lies over other panes' places.
    by: [FRAME, /clause 2 \(the frame\): the read over a strip draws the frame the hold was over/],
  },
  {
    n: 86,
    what: "the strip named is the basis's, not the frame's the pointer was over",
    patches: [[hit, "const folded = foldedIn(frameOf(stepFrom), p);", "const folded = foldedIn(laid, p);"]],
    by: [FRAME, /the read over the strip: home held, the strip named/],
  },
  {
    n: 87,
    what: "the host's offsets asked on the lift basis only (a base-basis frame reads its rails at 0)",
    patches: [[hit, "const offsets: RailOffset<K> | undefined = ctx.railOffset;", 'const offsets: RailOffset<K> | undefined = basis === "lift" ? ctx.railOffset : undefined;']],
    by: [FRAME, /a painted strip is read as painted and moves nothing/],
  },
  {
    n: 88,
    what: "over a strip the hold becomes nothing on the base basis too (the frame then moves to the base)",
    patches: [[hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', "if (onRailOf(frameOf(state), p)) return null;"]],
    by: [FRAME, /clause 2 \(the frame\): the read over a strip draws the frame the hold was over/],
  },
  {
    n: 90,
    what: "a step after one that kept the hold on a strip drops it (the drag's hold, not the pure step)",
    patches: [
      [
        hit,
        "      stepFrom = state;\n      state = hold(state, p);\n",
        "      const keptOnStrip = state !== null && stepFrom === state && last !== null && onRailOf(frameOf(state), last);\n      stepFrom = state;\n      state = keptOnStrip ? null : hold(state, p);\n",
      ],
    ],
    by: [FRAME, /clause 2 \(a second read\): a read stepped 0\.5 px along the strip holds the same/],
  },
  {
    n: 89,
    what: "the lift's strips refuse in every frame (the base's map takes no drop on them)",
    patches: [[hit, "const onRail = (p: Point): boolean => onRailOf(laid, p);", "const onRail = (p: Point): boolean => onRailOf(laid, p) || onRailOf(lift, p);"]],
    by: [FRAME, /the pair: with nothing held the base's map offers a place there/],
  },
  // A pane you see folded takes no drop (base basis): the hold does not change to a place of a pane that is a strip at
  // the lift and in the frame drawn for the hold, unless it is already a place of that pane.
  {
    n: 91,
    what: "the check removed: a strip's own pane takes its places as the base's map offers them",
    patches: [[hit, "if (now && seenFolded(state, now)) return state;", ""]],
    by: [FRAME, /the first screen: no sample changes the hold or moves the strip/],
  },
  {
    n: 92,
    what: "the frame alone decides, not the lift: a pane open at the lift and folded by a preview loses its places",
    patches: [[hit, "if (pane === null || !lift.spines.has(pane)) return false;", "if (pane === null) return false;"]],
    by: [FRAME, /clause 7 \(as before, elsewhere\)/],
  },
  {
    n: 93,
    what: "the lift alone decides, not the frame: a pane folded at the lift is refused with nothing held, where the base draws it open",
    patches: [[hit, "return frameOf(state).spines.has(pane);", "return true;"]],
    by: [FRAME, /clause 7 \(as before, nothing held\)/],
  },
  {
    n: 94,
    what: "no exception for a hold already on the pane: from a place of it, its other places are refused",
    patches: [[hit, "if (held && paneOf(held) === pane) return false;", ""]],
    by: [FRAME, /clause 7 \(as before, elsewhere\)/],
  },
  {
    n: 95,
    what: "the refusal lets go of the hold: the second read differs",
    patches: [[hit, "if (now && seenFolded(state, now)) return state;", "if (now && seenFolded(state, now)) return null;"]],
    by: [FRAME, /clause 7 \(two reads\)/],
  },
  {
    n: 96,
    // Added to the rule, so what fails is the band's own cost: a band in place of the rule also lets a strip's own pane
    // take a place farther out, which the first part of the clause catches.
    what: "a band of one thickness stands in for the rule: a place within 12 px of a strip of the frame is refused, whatever pane it names",
    patches: [
      [
        hit,
        "if (now && seenFolded(state, now)) return state;",
        'if (now && (seenFolded(state, now) || (basis === "base" && [...frameOf(state).spines.values()].some((r) => p.x >= r.x - 12 && p.x <= r.x + r.width + 12 && p.y >= r.y - 12 && p.y <= r.y + r.height + 12)))) return state;',
      ],
    ],
    by: [FRAME, /clause 7 \(as before, (elsewhere|nothing held)\)/],
  },
  // A strip is a strip only where it is painted: strips are read from the frame on screen, places from the basis's map.
  {
    n: 97,
    what: "strips: the refusal reads the basis's own rails",
    patches: [[hit, "    const now = effective(rawAt(p).place);\n", "    if (onRail(p)) return null;\n    const now = effective(rawAt(p).place);\n"]],
    by: [FRAME, /strips \(keep\)/, /a strip is a strip only where it is painted/],
  },
  {
    n: 98,
    what: "strips: the refusal reads the lift's rails whatever the hold",
    patches: [[hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', 'if (onRailOf(lift, p)) return basis === "lift" ? null : state;']],
    by: [FRAME, /strips \((stays|nothing held)\)/, /a strip is a strip only where it is painted/],
  },
  {
    n: 99,
    what: "strips: the frame's strips count at home only, not at a held place",
    patches: [[hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', 'if ((state === null || state.place === "home") && onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;']],
    by: [FRAME, /strips \(stays\)/, /a strip is a strip only where it is painted/],
  },
  {
    n: 100,
    what: "strips: with nothing held, no rail refuses",
    patches: [[hit, 'if (onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;', 'if (state !== null && onRailOf(frameOf(state), p)) return basis === "lift" ? null : state;']],
    // The strip rule as it stood: with nothing held a hold taken on a strip of the base moves the frame off it.
    by: [FRAME, /clause 2 \(the frame\)/, /the five clauses/],
  },
  {
    n: 101,
    what: "strips: a kept place moves to the map's place at a rail of the basis the frame does not paint",
    patches: [
      [
        hit,
        "    const now = effective(rawAt(p).place);\n    if (state) {",
        '    const now = effective(rawAt(p).place);\n    if (state && state.place !== "home" && onRail(p) && now) return { place: now.id, from: p };\n    if (state) {',
      ],
    ],
    by: [FRAME, /strips \(keep\)/, /a strip is a strip only where it is painted/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS, property: GOLDEN });
