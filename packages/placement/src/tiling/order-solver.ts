/**
 * The order layouts as a `PlacementSolver`: panes in an order, a rect each, a drop inserting the dragged pane at an index.
 * See docs/placement.md, Entry: tiling.
 */
import { rectShape, type PlacementSolver } from "../solver";
import type { OrderLayout, OrderOptions } from "./order";
import { orderTargets } from "./targets";

/** A place in an order: the dragged pane inserted at `index` of the panes without it. */
export interface OrderPlace {
  readonly kind: "insert";
  readonly index: number;
}

/** What `orderSolver` reads: the arrangement's own options, and a pane's key. */
export interface OrderSolverOptions<K> extends OrderOptions {
  /** A pane's key in the arrangement; default `String`. Keys must be unique across panes. */
  readonly key?: (pane: K) => string;
}

/**
 * The solver of an order layout: `masterStack`, `columns`, `grid`, or an app's own of that shape, with its options. The
 * state is the panes in order, all of them drawn, with no stacks. A place's zone is the rect the pane would land in, the
 * same on both bases (`orderTargets`), so the zones cover the area as the layout does and the landing lies under the
 * pointer. The place at the pane's own index is home. An index past the order's end is refused `"missing"`; nothing is
 * refused for room, which an order layout shares out whatever it is.
 */
export function orderSolver<K>(arrange: OrderLayout, options: OrderSolverOptions<K> = {}): PlacementSolver<readonly K[], K, OrderPlace> {
  const key = options.key ?? String;
  const without = (panes: readonly K[], gone: readonly K[]): readonly K[] => panes.filter((pane) => !gone.includes(pane));
  return {
    solve: (panes, area) => ({ panes: arrange(panes, area, options) }),
    candidates({ base, subject, area }) {
      const dragged = subject.kind === "pane" ? subject.pane : subject.stack.active;
      const slots = orderTargets(arrange, base.state, dragged, area, options);
      return {
        targets: slots.map(({ id, priority, hit, slot }) => ({ id, priority, hit, ...(slot ? { slot } : {}), pane: null, at: null })),
        zones: slots.map(({ id, hit, index }) => ({ place: { kind: "insert", index }, shape: rectShape(hit), layer: 1, target: id })),
      };
    },
    preview({ lift, base, subject, area }, { index }) {
      if (!(Number.isInteger(index) && index >= 0 && index <= base.state.length)) return { ...lift, refusal: { code: "missing" }, landing: null };
      const moving = subject.kind === "pane" ? [subject.pane] : subject.stack.members;
      const state = [...base.state.slice(0, index), ...moving, ...base.state.slice(index)];
      const layout = { panes: arrange(state, area, options) };
      return { state, layout, refusal: null, landing: layout.panes.get(moving[0]!) ?? null };
    },
    release: (panes, subject) => without(panes, subject.kind === "pane" ? [subject.pane] : subject.stack.members),
    subjects: (panes) => panes.map((pane) => ({ kind: "pane", pane })),
    placeKey: ({ index }) => `at:${index}`,
    arrangement: (panes) => JSON.stringify(panes.map(key)),
  };
}
