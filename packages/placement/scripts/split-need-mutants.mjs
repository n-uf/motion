/**
 * What a split needs (src/tiling/split-decision.ts, src/tiling/layout.ts) and its red controls: each mutant breaks one
 * part of the rule, and a named assertion has to fail on it. Run with the repository's mutant runner
 * (scripts/mutants.mjs):
 *
 *   node scripts/split-need-mutants.mjs            every mutant (in the package's folder)
 *   node scripts/split-need-mutants.mjs 2 9        these
 *   node scripts/split-need-mutants.mjs control    none: the tests as they are, all green
 */
import { startVitest } from "vitest/node";
import { runMutants } from "../../../scripts/mutants.mjs";

const DECIDE = "test/tiling-decide.test.ts";
const NEED = "test/tiling-need.test.ts";
const PROPS = "test/tiling-need-properties.test.ts";
const DROP = "test/tiling-drop-fits.test.ts";
const decision = "src/tiling/split-decision.ts";
const layout = "src/tiling/layout.ts";
const drop = "src/tiling/drop.ts";

const MUTANTS = [
  {
    n: 1,
    what: "a floor does not land: the bound is the need over the room",
    patches: [[decision, "const lo = (nA + g / 2) / E;", "const lo = nA / (E - g);"]],
    by: [NEED, /first side at its floor/],
  },
  {
    n: 2,
    what: "a fixed length ignores its sibling's need",
    patches: [[decision, "const length = Math.min(Math.max(lead.length, own), room - other);", "const length = Math.min(Math.max(lead.length, own), room);"]],
    by: [DECIDE, /the pin at/],
  },
  {
    n: 3,
    what: "a kept length gives way like one that is not kept",
    patches: [[decision, "    if (lead.keep) {\n", "    if (lead.keep && false) {\n"]],
    by: [DECIDE, /kept first/],
  },
  {
    n: 4,
    what: "a kept second side does not decide over a fixed first",
    patches: [[decision, "const lead = fa?.keep ? fa : fb?.keep ? fb : (fa ?? fb);", "const lead = fa ?? fb;"]],
    by: [DECIDE, /the kept second side/],
  },
  {
    n: 5,
    what: "a length across is not cut by its box",
    patches: [[layout, "const acrossA = usable(lenA) && lenA < cross ? lenA : cross;", "const acrossA = usable(lenA) ? lenA : cross;"]],
    by: [NEED, /larger than the box/],
  },
  {
    n: 6,
    what: "a nested split reports its own floor only",
    patches: [[layout, 'if (!("pane" in node) && !node.master && node.axis !== undefined) {', "if (false) {"]],
    by: [NEED, /b keeps its floor/],
  },
  {
    n: 7,
    what: "a split across counts the sum of its sides",
    patches: [[layout, ": Math.max(own, this.of(node.a, axis, split), this.of(node.b, axis, split));", ": Math.max(own, this.of(node.a, axis, split) + this.of(node.b, axis, split));"]],
    by: [PROPS, /not the spec ladder/],
  },
  {
    n: 8,
    what: "a split whose needs don't fit goes to 0.5 (a cliff)",
    patches: [[decision, "if (nA + nB > room + FIT * E) return squeeze(nA, nB, true);", 'if (nA + nB > room + FIT * E) return { a: Math.max(0, E / 2 - g / 2), b: Math.max(0, E / 2 - g / 2), ratio: 0.5, step: "squeezed", divider: true };']],
    by: [DECIDE, /in proportion/],
  },
  {
    n: 9,
    what: "a fixed length that doesn't fit beside its sibling's need falls to the ratio (the withdrawn rule)",
    patches: [
      [
        decision,
        "    const length = Math.min(Math.max(lead.length, own), room - other);\n",
        '    if (Math.max(lead.length, own) > room - other) return { a: Math.max(0, E * unit(ratio) - g / 2), b: Math.max(0, E * (1 - unit(ratio)) - g / 2), ratio: unit(ratio), step: "ratio", divider: true };\n    const length = Math.max(lead.length, own);\n',
      ],
    ],
    by: [DECIDE, /the pin at/],
  },
  {
    n: 10,
    what: "the net is ignored",
    patches: [[decision, "const net = a.net !== false && b.net !== false ? Math.max(0, NET_SHARE * E - g / 2) : 0;", "const net = 0;"]],
    by: [DECIDE, /raised to 0.05/],
  },
  {
    n: 11,
    what: "the need reads the layout's gap, not the split's own",
    patches: [[layout, "return ratioFitExtent(a, b, this.gutter(split), net);", "return ratioFitExtent(a, b, this.gap + this.handle, net);"]],
    by: [NEED, /100 \+ 11 \+ \(40 \+ 3 \+ 40\)/],
  },
  {
    n: 12,
    what: "an unusable first fixed length keeps the second from deciding",
    patches: [[decision, "const lead = fa?.keep ? fa : fb?.keep ? fb : (fa ?? fb);", "const lead = fa?.keep ? fa : fb?.keep ? fb : a.fixed ? fa : fb;"]],
    by: [DECIDE, /first /],
  },
  {
    n: 13,
    what: "floor is asked again on every read",
    patches: [[layout, "if (f === undefined) m.set(k, (f = this.options.floor!(node, axis, split)));", "m.set(k, (f = this.options.floor!(node, axis, split)));"]],
    by: [PROPS, /asked twice/],
  },
  {
    n: 14,
    what: "a split with no room puts its second side inside it, not at its end",
    patches: [[layout, 'd.step === "no-room" ? origin + Math.max(0, extent) :', 'd.step === "no-room" ? origin + extent / 2 + gutter / 2 :']],
    by: [PROPS, /unsound/],
  },
  {
    n: 15,
    what: "two kept lengths run past the end",
    patches: [[decision, "b: Math.min(fb.length, room - la), ratio: at(la), step: \"kept\"", "b: fb.length, ratio: at(la), step: \"kept\""]],
    by: [DECIDE, /cut at the end/],
  },
  {
    n: 16,
    what: "a fixed side's own need in the squeeze is capped by its length (the withdrawn rule)",
    patches: [
      [
        decision,
        "return first ? squeeze(own, other, false) : squeeze(other, own, false);",
        "return first ? squeeze(Math.min(lead.length, own), other, false) : squeeze(other, Math.min(lead.length, own), false);",
      ],
    ],
    by: [DECIDE, /squeezed fixed side/],
  },
  {
    n: 17,
    what: "a kept length is not a need",
    patches: [[layout, "if (f?.keep && usable(f.length)) return f.length;", "if (f?.keep && usable(f.length)) return this.of(child, axis, split);"]],
    by: [NEED, /100 \+ 11 \+ \(40 \+ 3 \+ 40\)/],
  },
  {
    n: 18,
    what: "dropFits holds min exactly, with no tolerance",
    patches: [[drop, "if (r.width < s.width - EPS) return s.width;", "if (r.width < s.width) return s.width;"]],
    by: [DROP, /half an EPS under/],
  },
  {
    n: 19,
    what: "a split's need leaves the net no room (with the net on, a parent squeezes it at its need)",
    patches: [[decision, "if (!net || NET_SHARE * plain - g / 2 <= lower) return plain;", "return plain;"]],
    by: [NEED, /the need with the net/],
  },
  {
    n: 20,
    what: "a fixed length under its side's need is taken as it is (the withdrawn rule)",
    patches: [[decision, "const own = first ? needA : needB;", "const own = Math.min(lead.length, first ? needA : needB);"]],
    by: [DECIDE, /raised to its need/],
  },
  {
    n: 21,
    what: "a fixed length is not held under what its sibling's need leaves",
    patches: [[decision, "const length = Math.min(Math.max(lead.length, own), room - other);", "const length = Math.max(lead.length, own);"]],
    by: [DECIDE, /the pin at/],
  },
  {
    n: 22,
    what: "a fixed length is raised to its need on the first side only",
    patches: [[decision, "const length = Math.min(Math.max(lead.length, own), room - other);", "const length = Math.min(first ? Math.max(lead.length, own) : lead.length, room - other);"]],
    by: [DECIDE, /raised to its need, second/],
  },
];

await runMutants({ startVitest, packagePath: "packages/placement", mutants: MUTANTS, property: PROPS });
