/**
 * The split tree as a `PlacementSolver`: any `TilingTree` adapter, laid out by `layoutSplitTree`, each change by
 * `layOutChange`. The rules of a tiling drag's places are here; what every drag shares is the core's
 * (`@n-uf/placement/solver`). See docs/placement.md, Entry: tiling.
 */
import { contains, type Rect } from "../../geometry";
import type { PlacementContext, PlacementPreview, PlacementSolver, PlacementSubject } from "../../solver";
import { layOutChange } from "../change";
import { askOnce, askOnceMax } from "../layout";
import { railAt } from "../painted";
import { panesOf } from "../split";
import { layoutSplitTree, withOrder } from "../tree-layout";
import type { TilingRefusal, TilingSubject } from "../tree";
import type { TilingDragOptions } from "../drag-options";
import { arrangementOf } from "./arrangement";
import { tilingSubjects } from "./subjects";
import type { SplitPlace, SplitPlacementLayout, SplitZoneOptions } from "./types";
import { splitCandidates } from "./zones";

type Context<T, K> = PlacementContext<T, K, SplitPlacementLayout<K>>;
type Preview<T, K> = PlacementPreview<T, K, SplitPlacementLayout<K>, TilingRefusal<K>>;

/** The keys of `lists`, in turn, each once. */
const keyed = <K>(...lists: readonly (readonly K[])[]): K[] => [...new Set(lists.flat())];

/**
 * The solver of a split tree, over the host's adapter (`options.ops`) and layout options: the ones `tilingDrag` takes.
 * `zones` says how the places lie on a pane. `tilingDrag` is `placementDrag` over it in the tiling's own words; a host
 * that works with several models takes this one like any other.
 *
 * - **What a place commits** is `normalize(change)`, where the change is `beside` or `join` on the released tree, or `swap`
 *   on the lift tree (see `TilingTree` for why), with the ratios that gave way written in (`TilingTree.ratios`).
 * - **Refusals** are judged on the base (whether `at` is drawn open there), on the adapter (`join` when absent; withheld
 *   when `swap`, `beside` or `join` returns `null`), and on the change's own layout (`fit`), never on another tree. There
 *   is no room rule on `at`'s rect: the change is laid out by `layOutChange`, the other panes giving way, and refused `fit`
 *   only where it leaves a pane under what it is owed (`TilingFit`).
 * - **Under a fold** every layout is folded with its own order: the lift with the host's, the base with the panes open at
 *   the lift first, each change with the subject first, then the base's. A pane the base folds is refused `folded`; in the
 *   change's layout the subject must be drawn open and the others may fold.
 *
 * An adapter withholds a place by its own rule, which the solver cannot say ahead (`withholds` is left out).
 *
 * `options.min` (and `max`) are asked each pane once per tree for as long as the solver lives, so take a new one where a
 * host's answers change.
 */
export function splitSolver<T, K>(given: TilingDragOptions<T, K>, zones: SplitZoneOptions<K> = {}): PlacementSolver<T, K, SplitPlace<K>, SplitPlacementLayout<K>, TilingRefusal<K>> {
  const options: TilingDragOptions<T, K> = { ...given, min: askOnce(given.min), ...(given.max ? { max: askOnceMax(given.max) } : {}) };
  const { ops } = options;
  const key = zones.key ?? String;
  const normalize = (tree: T): T => (ops.normalize ? ops.normalize(tree) : tree);
  const stackOf = (tree: T, pane: K) => ops.stackOf?.(tree, pane) ?? null;
  const drawnAs = (tree: T, pane: K): K => stackOf(tree, pane)?.active ?? pane;
  const keyOf = (subject: TilingSubject<K>): K => (subject.kind === "pane" ? subject.pane : subject.stack.active);
  const holds = (subject: TilingSubject<K>, pane: K): boolean => (subject.kind === "pane" ? pane === subject.pane : subject.stack.members.includes(pane));

  /** A layout as a drag reads it: its rails read as painted, at the host's offsets, asked anew at every read. */
  const asPlaced = ({ panes, splits, spines, folds }: Pick<SplitPlacementLayout<K>, "panes" | "splits" | "spines" | "folds">, order: readonly K[]): SplitPlacementLayout<K> => {
    const layout: SplitPlacementLayout<K> = {
      panes,
      splits,
      spines,
      folds,
      order: options.fold ? order : [],
      ...(options.fold
        ? {
            inertAt: (point) => (folds.some((f, i) => f.railOf === i && contains(f.rail, point, 0)) ? railAt(layout, point, options.railOffset)?.pane : undefined),
            closed: (pane) => spines.get(pane) ?? null,
          }
        : {}),
    };
    return layout;
  };

  /** The refusal a place has before any change is made: whose `at` it names, and whether the adapter can make it. */
  const refusalBefore = ({ subject, lift, base }: Context<T, K>, place: SplitPlace<K>): TilingRefusal<K> | null => {
    const { at } = place;
    if (holds(subject, at)) return { code: "self" };
    if (place.kind === "swap") {
      // A swap with the stack the subject is torn from: the subject's own place.
      const own = stackOf(lift.state, keyOf(subject));
      if (own && stackOf(lift.state, at)?.id === own.id) return { code: "self" };
    }
    if (!base.layout.panes.has(at)) return base.layout.folds.some((f) => f.panes.includes(at)) ? { code: "folded" } : { code: "missing" };
    if (options.still?.(at)) return { code: "still" };
    if (place.kind === "join" && !ops.join) return { code: "join" };
    return null;
  };

  /** The change the adapter makes for `place`, normalized, or null where it withholds it. */
  const changeOf = ({ subject, lift, base }: Context<T, K>, place: SplitPlace<K>): T | null => {
    const changed =
      place.kind === "swap"
        ? ops.swap(lift.state, subject, place.at)
        : place.kind === "beside"
          ? ops.beside(base.state, subject, place.at, place.side, { kind: "half" })
          : ops.join!(base.state, subject, place.at, place.index);
    return changed === null ? null : normalize(changed);
  };

  const arrangement = (tree: T): string => {
    let panes: ReadonlyMap<K, Rect> | null = null;
    // Laid out only where a split has no axis of its own, which no folding tree has.
    return arrangementOf(ops.split(tree), { key, stackOf: (pane) => stackOf(tree, pane), layout: () => (panes ??= layoutSplitTree(ops.split(tree), options.area, options).panes) });
  };

  return {
    solve: (tree, area, first) => {
      const order = first ?? options.fold?.order ?? [];
      return asPlaced(layoutSplitTree(ops.split(tree), area, withOrder(options, order)), order);
    },
    candidates: (drag, basis) =>
      splitCandidates(
        {
          ...drag,
          ops,
          ...(options.still ? { still: options.still } : {}),
          inSubject: (pane) => holds(drag.subject, pane),
          arrangement: (tree) => arrangement(normalize(tree)),
          changeOf: (place) => (refusalBefore(drag, place) === null ? changeOf(drag, place) : null),
        },
        basis,
        zones,
      ),
    preview(drag, place): Preview<T, K> | null {
      const { lift, base } = drag;
      const refused = (refusal: TilingRefusal<K>): Preview<T, K> => ({ ...lift, refusal, landing: null });
      const early = refusalBefore(drag, place);
      if (early) return refused(early);
      const changed = changeOf(drag, place);
      if (changed === null) return null;
      const own = drawnAs(changed, keyOf(drag.subject));
      // Open first: the subject, then the panes open at the lift, then the rest.
      const order = keyed([own], base.layout.order);
      // The change laid out so what can fit does (`layOutChange`), then judged: every pane drawn open keeps what it is
      // owed against its size at the lift (its own rect there, else its stack's; none when folded); the subject must be
      // drawn open, and any other pane may fold (then it is not judged). The layout judged is the one committed and drawn.
      const before = new Map<K, Rect>();
      for (const pane of panesOf(ops.split(changed))) {
        const r = lift.layout.panes.get(lift.layout.panes.has(pane) ? pane : drawnAs(lift.state, pane));
        if (r) before.set(pane, r);
      }
      const change = layOutChange(changed, before, { ...withOrder(options, order), ops, area: drag.area, min: options.min }, { first: [own, drawnAs(changed, place.at)], open: [own] });
      if (change.short) return refused(change.short);
      return { state: change.tree, layout: asPlaced(change, order), refusal: null, landing: change.panes.get(own) ?? null };
    },
    release: (tree, subject) => ops.release(tree, subject),
    subjects: (tree): readonly PlacementSubject<K>[] => tilingSubjects(tree, options),
    placeKey: (place) => (place.kind === "swap" ? `swap:${key(place.at)}` : place.kind === "beside" ? `beside:${place.side}:${key(place.at)}` : `join:${key(place.at)}:${place.index ?? ""}`),
    arrangement: (tree) => arrangement(normalize(tree)),
    ...(ops.stackOf ? { stackOf } : {}),
  };
}
