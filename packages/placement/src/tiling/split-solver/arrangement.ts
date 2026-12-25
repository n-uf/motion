/**
 * How a split tree arranges its panes with sizes left out: which panes sit in which run, in which order, and which tabs in
 * which stack. Nested splits along one axis are one run. Internal: see ./index.
 */
import type { Rect } from "../../geometry";
import type { Axis } from "../../side";
import type { Branch } from "../layout";
import { panesOf, type Split } from "../split";
import type { TilingStack } from "../tree";

/** What an arrangement reads of a tree: a pane's key, a drawn pane's stack, and the panes' rects where a split has no axis of its own. */
export interface ArrangementOf<K> {
  readonly key: (pane: K) => string;
  readonly stackOf: (pane: K) => TilingStack<K> | null;
  readonly layout: () => ReadonlyMap<K, Rect>;
}

/** The first and last x of `node`'s laid-out panes, or null when none is. */
function reach<K>(node: Split<K>, layout: ReadonlyMap<K, Rect>): readonly [number, number] | null {
  const rects = panesOf(node).flatMap((pane) => layout.get(pane) ?? []);
  return rects.length > 0 ? [Math.min(...rects.map((r) => r.x)), Math.max(...rects.map((r) => r.x + r.width))] : null;
}

/** A split's axis: its own, else the one its layout divides along. */
export function axisOf<K>(node: Branch<K>, layout: () => ReadonlyMap<K, Rect>): Axis {
  if (node.axis) return node.axis;
  const [a, b] = [reach(node.a, layout()), reach(node.b, layout())];
  return a && b && (a[1] <= b[0] + 0.5 || b[1] <= a[0] + 0.5) ? "x" : "y";
}

/** The run `node` is the root of, along `axis`: same-axis splits flattened (a master split is not part of a run). */
export const runOf = <K>(node: Split<K>, axis: Axis, layout: () => ReadonlyMap<K, Rect>): Split<K>[] =>
  "pane" in node || node.master || axisOf(node, layout) !== axis ? [node] : [...runOf(node.a, axis, layout), ...runOf(node.b, axis, layout)];

/** `split`'s arrangement as a string: equal strings, the same arrangement. */
export function arrangementOf<K>(split: Split<K> | null, of: ArrangementOf<K>): string {
  // Quoted, so nothing in a key reads as the arrangement's own marks.
  const named = (pane: K): string => JSON.stringify(of.key(pane));
  const write = (node: Split<K>): string => {
    if ("pane" in node) {
      const stack = of.stackOf(node.pane);
      return stack ? `[${stack.members.map(named).join(",")}]` : named(node.pane);
    }
    if (node.master) return `m${JSON.stringify(node.master)}(${write(node.a)}|${write(node.b)})`;
    const axis = axisOf(node, of.layout);
    return `${axis}(${runOf(node, axis, of.layout).map(write).join(",")})`;
  };
  return split ? write(split) : "";
}
