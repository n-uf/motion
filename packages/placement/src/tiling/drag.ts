/**
 * One layout for a tiling drag's held frame and its commit, the layout half: `tilingDrag(tree, subject, options)` gives
 * the drag's base (the tree with the subject released, laid out), its home (the gap the release leaves) and
 * `after(held)`, THE layout of each held place: what a release there commits, and what a frame holding it draws.
 *
 * The host keeps its own tree type and its own changes; it hands them over as a `TilingTree` adapter. The library owns
 * the rules: what is released and when, which tree each change takes, home, the refusals, and the one layout per held
 * place. Geometry has one source: the adapter gives the tree as a `Split` (`split`), and the library lays it out with
 * `layoutSplitTree` under the drag's options (`SplitOptions` plus `min`, each pane's least size, and the host's
 * `fold`). Under a fold every layout of the drag is folded with its own order (`TilingLaidOut.order`), so the drag hits
 * and judges the rects the host draws.
 *
 * The drag is `placementDrag` (`@n-uf/placement/solver`) over the split tree's solver (./split-solver), told in the
 * tiling's words: this module names its parts and says what each commit moves, opens and closes. The hit half, which
 * place the pointer is over, is `hit(basis)`: built once per drag on one fixed layout (./hit).
 * See docs/placement.md, Entry: tiling.
 */
import { EPS, type Rect } from "../geometry";
import { placementDrag, type PlacementLaid, type PlacementPreview } from "../solver";
import type { TilingDragOptions } from "./drag-options";
import { createTilingHit, type TilingBasis, type TilingHit, type TilingHitOptions } from "./hit";
import { askOnce, askOnceMax } from "./layout";
import { panesOf } from "./split";
import { splitSolver, type SplitPlacementLayout } from "./split-solver";
import type { TilingAfter, TilingHeld, TilingLaidOut, TilingMove, TilingRefusal, TilingSubject } from "./tree";

export type { TilingDragOptions } from "./drag-options";
export type { TilingAfter, TilingFit, TilingHeld, TilingLaidOut, TilingMove, TilingPart, TilingRefusal, TilingSize, TilingStack, TilingSubject, TilingTree } from "./tree";

/**
 * A drag of one subject: its base, its home, and the one layout of each held place. Built per drag: its `after` and its
 * hits (with their hold) are remembered for that drag alone, so a drag cancelled and lifted again takes a new one.
 */
export interface TilingDrag<T, K> {
  readonly subject: TilingSubject<K>;
  /** The tree at the lift, laid out: what is drawn before the drag, and what a release on home commits. */
  readonly lift: TilingLaidOut<T, K>;
  /** The hit basis, fixed for the drag: the tree with the subject released, laid out. What a frame draws at rest (nothing held, or a refused place). */
  readonly base: TilingLaidOut<T, K>;
  /**
   * The gap the release leaves: the subject's lift rect when releasing it takes a drawn pane away (a pane alone, a
   * whole stack), null when it takes none (a member torn out of a stack that stays drawn) or when the lift folds the
   * subject (its spine segment is no gap: the pointer over it reads the spine).
   */
  readonly home: Rect | null;
  /** THE layout of `held`. Remembered per held place: the same place gives the same object. */
  after(held: TilingHeld<K>): TilingAfter<T, K>;
  /**
   * The drag's hit half on `basis`, built from that one layout and fixed for the drag: `"lift"` for a host that draws
   * marks over the lift, `"base"` for one that draws the held place's landed layout. Remembered per basis, as `after` is
   * per place: every call on one basis gives the same hit, with its one hold, and the first call's options stand. A
   * fresh hold is the pure `hit.hold(state, point)`. Under a fold, on the base basis, a pane you see folded takes no
   * drop: the hold does not change to a place of a pane drawn as a strip at the lift and in the frame drawn for the
   * hold, unless it already holds a place of that pane. A hit made at a pickup starts at home: make it with
   * `start: "home"`. A hit made in mid-drag starts from nothing held.
   */
  hit(basis: TilingBasis, options?: TilingHitOptions<K>): TilingHit<T, K>;
}

const sameRect = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) <= EPS && Math.abs(a.y - b.y) <= EPS && Math.abs(a.width - b.width) <= EPS && Math.abs(a.height - b.height) <= EPS;

/**
 * The drag of `subject` in `tree`: its lift and base layouts, its home, and `after(held)`, the one layout of each held
 * place. `tree` is never changed; `after({ kind: "home" }).tree` is `tree` itself.
 *
 * - **`after(held).tree`** is what a release commits: `normalize(change)`, where the change is `beside` or `join` on
 *   the released tree, or `swap` on the lift tree (see `TilingTree` for why). Home's is the lift tree, never normalized.
 * - **`layout`** is that tree laid out, so a frame that draws it draws exactly what the release stores.
 * - **Refusals** are judged on the base (whether `at` is drawn open there), on the adapter (`join` when absent, or
 *   `withheld` when `swap`, `beside` or `join` returns `null`), and on the change's own layout (`fit`), never on another
 *   tree. There is no room rule on `at`'s rect: the change is laid out by `layOutChange`, the other panes giving way,
 *   and refused `fit` only where it leaves a pane under what it is owed (`TilingFit`).
 * - **The committed tree** is the change with the ratios that gave way written in (`TilingTree.ratios`), so a frame
 *   that draws `layout` draws exactly what was judged.
 * - **Under a fold** (`options.fold`) every layout is folded with its own order: the lift with the host's, the base
 *   with the panes open at the lift first (a torn tab's stack mates in its place), each change with the subject first,
 *   then the panes open at the lift. A pane the base folds is refused `folded`; in the change's layout the subject
 *   must be drawn open and the others may fold. The subject may be folded at the lift (a pane
 *   carried in): its lift rect is then its spine segment and `home` is null.
 *
 * Throws when the subject is not in `tree` (neither drawn, open or on a spine, nor a member of a drawn stack): a drag
 * has nothing to lift.
 */
export function tilingDrag<T, K>(tree: T, subject: TilingSubject<K>, given: TilingDragOptions<T, K>): TilingDrag<T, K> {
  // `min` (and `max`, if set) asked each pane once per tree for the whole drag, its hits included.
  const options: TilingDragOptions<T, K> = { ...given, min: askOnce(given.min), ...(given.max ? { max: askOnceMax(given.max) } : {}) };
  const { ops } = options;
  const drawnAs = (t: T, pane: K): K => ops.stackOf?.(t, pane)?.active ?? pane;
  const subjectKey = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const own = drawnAs(tree, subjectKey);
  if (!panesOf(ops.split(tree)).includes(own)) {
    const what = subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`;
    throw new Error(`tilingDrag: the subject (${what}) is not in the tree: it is neither drawn nor a member of a drawn stack`);
  }
  // The drag remembers its places by the pane itself, whatever its string form: each pane it meets gets a number.
  const numbers = new Map<K, number>();
  const numberOf = (pane: K): string => {
    if (!numbers.has(pane)) numbers.set(pane, numbers.size);
    return String(numbers.get(pane));
  };
  const drag = placementDrag(tree, subject, { solver: splitSolver(options, { key: numberOf }), area: options.area });

  const named = ({ state, layout }: PlacementLaid<T, K, SplitPlacementLayout<K>>): TilingLaidOut<T, K> => ({ tree: state, layout: layout.panes, splits: layout.splits, spines: layout.spines, folds: layout.folds, order: layout.order });
  const lift = named(drag.lift);
  const base = named(drag.base);
  const liftFolded = new Set(lift.folds.flatMap((f) => f.panes));

  /** Every drawn pane of `laid` but the subject's whose rect differs from where it was drawn at the lift. */
  const movedIn = (laid: TilingLaidOut<T, K>): TilingMove<K>[] => {
    const landed = drawnAs(laid.tree, subjectKey);
    return [...laid.layout].flatMap(([pane, to]) => {
      const from = pane === landed ? undefined : lift.layout.get(lift.layout.has(pane) ? pane : drawnAs(tree, pane));
      return from && !sameRect(from, to) ? [{ pane, from, to }] : [];
    });
  };
  /** A preview in the tiling's words. Home and a refused place move nothing, and open and close nothing. */
  const toAfter = (held: TilingHeld<K>, preview: PlacementPreview<T, K, SplitPlacementLayout<K>, TilingRefusal<K>>): TilingAfter<T, K> => {
    const { refusal, landing } = preview;
    if (held.kind === "home" || refusal) return { ...lift, held, refusal, landing, moved: [], opened: [], closed: [] };
    const laid = named(preview);
    const folded = new Set(laid.folds.flatMap((f) => f.panes));
    return {
      ...laid,
      held,
      refusal,
      landing,
      moved: movedIn(laid),
      opened: [...laid.layout.keys()].filter((k) => liftFolded.has(k)),
      closed: [...lift.layout.keys()].filter((k) => folded.has(k)),
    };
  };
  // The core gives one preview per place, so one `TilingAfter` per preview is one per place.
  const afters = new Map<object, TilingAfter<T, K>>();
  const after = (held: TilingHeld<K>): TilingAfter<T, K> => {
    const preview = drag.after(held.kind === "home" ? null : held);
    let known = afters.get(preview);
    if (!known) afters.set(preview, (known = toAfter(held, preview)));
    return known;
  };

  // One hit per basis, remembered like `after`: the first call's options stand, and a host that asks again gets the
  // same hit (and its hold).
  const hits = new Map<TilingBasis, TilingHit<T, K>>();
  const hit = (basis: TilingBasis, hitOptions: TilingHitOptions<K> = {}): TilingHit<T, K> => {
    let h = hits.get(basis);
    if (!h) hits.set(basis, (h = createTilingHit({ drag, map: splitSolver(options, hitOptions), lift, base, after, own, ...(options.railOffset ? { railOffset: options.railOffset } : {}) }, basis, hitOptions)));
    return h;
  };

  return { subject, lift, base, home: drag.home, after, hit };
}
