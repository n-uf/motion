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
 * The hit half, which place the pointer is over, is `hit(basis)`: built once per drag on one fixed layout (./hit).
 * See docs/placement.md, Entry: tiling.
 */
import { EPS, type Rect } from "../geometry";
import type { Side } from "../side";
import { layOutChange } from "./change";
import { askOnce, askOnceMax } from "./layout";
import type { DropOptions, LeastSize } from "./drop";
import type { SplitFoldGeometry } from "./fold";
import { createTilingHit, type TilingBasis, type TilingHit, type TilingHitOptions } from "./hit";
import type { RailOffset } from "./painted";
import { layoutSplitTree, withOrder, type FoldingSplitOptions } from "./tree-layout";
import { panesOf } from "./split";
import type { TilingAfter, TilingHeld, TilingLaidOut, TilingMove, TilingRefusal, TilingStack, TilingSubject, TilingTree } from "./tree";

export type { TilingAfter, TilingFit, TilingHeld, TilingLaidOut, TilingMove, TilingRefusal, TilingSize, TilingStack, TilingSubject, TilingTree } from "./tree";

/**
 * What `tilingDrag` reads: the adapter, the stage, and the layout options (`SplitOptions` plus `min`, each pane's least
 * width and height, and `fold`, as `layoutSplitTree` takes it). `fold.order` is the lift's order: the drag derives the
 * base's and each change's from it. The options object is never changed: a change's owed floors are its own.
 */
export interface TilingDragOptions<T, K> extends DropOptions<K>, FoldingSplitOptions<K> {
  readonly min: LeastSize<K>;
  readonly ops: TilingTree<T, K>;
  /** The stage the tree is laid out in, px. */
  readonly area: Rect;
  /** Panes that take no drop (a swap, a side or a join on one is refused `"still"`). Default: none. */
  readonly still?: (pane: K) => boolean;
  /**
   * Under a fold whose rails' content runs past their boxes (`SplitFold.segmentFloor`), how far the host has moved each
   * rail of the frame it draws (`RailOffset`): asked with the folds of the frame drawn for the hold being read (the
   * lift on the lift basis; on the base basis the base with nothing held, the lift at home, `after(held)` for a place),
   * the fold heading the rail and its index in that frame's `folds`. The index is that frame's own, so a host whose
   * frames differ keys each rail by the fold's `id` (the folded split's own `id`); a fold with no `id` has no key that
   * stays the same across frames. Read at every hit read
   * (`hit.read`, `hit.foldedAt`), never kept: an offset change, and every change of the frame drawn, is a reason to read
   * again. Pass the hold whose frame is painted: a read between a hold change and its paint asks for rails not drawn
   * yet. Not clamped; a value that is not a finite number reads 0. Default: 0 everywhere.
   */
  readonly railOffset?: RailOffset<K>;
}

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

/** Every pane a layout folds: its folds' panes (on a spine, or showing nothing). */
const foldedOf = <K>(folds: readonly SplitFoldGeometry<K>[]): Set<K> => new Set(folds.flatMap((f) => f.panes));

/** The keys of `lists`, in turn, each once. */
function keyed<K>(lists: readonly (readonly K[])[]): K[] {
  const out = new Set<K>();
  for (const list of lists) for (const k of list) out.add(k);
  return [...out];
}

/** The order "the panes `laid` draws open, in its order (then any its order does not name), then the rest of its order". */
const openFirst = <T, K>(laid: TilingLaidOut<T, K>): K[] => keyed([laid.order.filter((k) => laid.layout.has(k)), [...laid.layout.keys()], laid.order]);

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
  // `min` (and `max`, if set) asked each pane once per tree for the whole drag, and for the tree each layout lays out.
  const options: TilingDragOptions<T, K> = { ...given, min: askOnce(given.min), ...(given.max ? { max: askOnceMax(given.max) } : {}) };
  const { ops, area } = options;
  const normalize = (t: T): T => (ops.normalize ? ops.normalize(t) : t);
  const lay = (t: T, order: readonly K[]): TilingLaidOut<T, K> => {
    const { panes, splits, spines, folds } = layoutSplitTree(ops.split(t), area, withOrder(options, order));
    return { tree: t, layout: panes, splits, spines, folds, order: options.fold ? order : [] };
  };
  const stackOf = (t: T, pane: K): TilingStack<K> | null => ops.stackOf?.(t, pane) ?? null;
  /** The key `pane` is drawn as in `t`: its stack's active member, or itself. */
  const drawnAs = (t: T, pane: K): K => stackOf(t, pane)?.active ?? pane;
  const subjectKey = subject.kind === "pane" ? subject.pane : subject.stack.active;

  const lift = lay(tree, options.fold?.order ?? []);
  const liftKey = drawnAs(tree, subjectKey);
  // Folded at the lift (a pane carried in, held as a spine), the subject's lift rect is its spine segment.
  const liftRect = lift.layout.get(liftKey) ?? lift.spines.get(liftKey);
  if (!liftRect) {
    const what = subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`;
    const drawn = options.fold ? "drawn (open or on a spine)" : "drawn";
    throw new Error(`tilingDrag: the subject (${what}) is not in the tree: it is neither ${drawn} nor a member of a drawn stack`);
  }
  // A tab torn out of a stack leaves its mates in its slot: they take its place in the order too, so the slot folds or
  // stays open as it did at the lift.
  const mates = subject.kind === "pane" ? (stackOf(tree, subjectKey)?.members ?? []).filter((m) => m !== subjectKey) : [];
  const liftOrder = openFirst(lift);
  const baseOrder: readonly K[] = keyed([liftOrder.flatMap((k) => (k === liftKey ? [k, ...mates] : [k])), mates]);
  const base = lay(ops.release(tree, subject), baseOrder);
  const takesPane = panesOf(ops.split(base.tree)).length < panesOf(ops.split(tree)).length;
  const home = takesPane && lift.layout.has(liftKey) ? { ...liftRect } : null;
  const liftFolded = foldedOf(lift.folds);
  const baseFolded = foldedOf(base.folds);

  /** Every drawn pane of `laid` but the subject's whose rect differs from where it was drawn at the lift. */
  const movedIn = (laid: TilingLaidOut<T, K>): TilingMove<K>[] => {
    const own = drawnAs(laid.tree, subjectKey);
    const out: TilingMove<K>[] = [];
    for (const [pane, to] of laid.layout) {
      if (pane === own) continue;
      const from = lift.layout.get(lift.layout.has(pane) ? pane : drawnAs(tree, pane));
      if (from && !sameRect(from, to)) out.push({ pane, from, to });
    }
    return out;
  };

  /** Under a fold, the panes `laid` opens and closes against the lift. */
  const foldChangesIn = (laid: TilingLaidOut<T, K>): { readonly opened: readonly K[]; readonly closed: readonly K[] } => {
    if (!options.fold) return { opened: [], closed: [] };
    const folded = foldedOf(laid.folds);
    return { opened: [...laid.layout.keys()].filter((k) => liftFolded.has(k)), closed: [...lift.layout.keys()].filter((k) => folded.has(k)) };
  };

  const inSubject = (pane: K): boolean => (subject.kind === "pane" ? pane === subject.pane : subject.stack.members.includes(pane));

  /** The refusal a held place has before any change is made: whose `at` it names, and whether the adapter can make it. */
  const refusalBefore = (held: Exclude<TilingHeld<K>, { kind: "home" }>): TilingRefusal<K> | null => {
    const at = held.at;
    if (inSubject(at)) return { code: "self" };
    if (held.kind === "swap") {
      // A swap with the stack the subject is torn from: the subject's own place.
      const own = stackOf(tree, subjectKey);
      if (own && stackOf(tree, at)?.id === own.id) return { code: "self" };
    }
    if (!base.layout.has(at)) return baseFolded.has(at) ? { code: "folded" } : { code: "missing" };
    if (options.still?.(at)) return { code: "still" };
    if (held.kind === "join" && !ops.join) return { code: "join" };
    return null;
  };

  /** A refused place: the release commits nothing, so its layout is the lift's. */
  const refused = (held: TilingHeld<K>, refusal: TilingRefusal<K>): TilingAfter<T, K> => ({ ...lift, held, refusal, landing: null, moved: [], opened: [], closed: [] });

  /** Where a pane of a change was drawn at the lift: its own rect, else its stack's (a torn member); none when folded there. */
  const liftSizeOf = (pane: K): Rect | undefined => lift.layout.get(lift.layout.has(pane) ? pane : drawnAs(tree, pane));

  const make = (held: TilingHeld<K>): TilingAfter<T, K> => {
    if (held.kind === "home") return { ...lift, held, refusal: null, landing: liftRect, moved: [], opened: [], closed: [] };
    const early = refusalBefore(held);
    if (early) return refused(held, early);
    const changed =
      held.kind === "swap"
        ? ops.swap(tree, subject, held.at)
        : held.kind === "beside"
          ? ops.beside(base.tree, subject, held.at, held.side, { kind: "half" })
          : ops.join!(base.tree, subject, held.at, held.index);
    if (changed === null) return refused(held, { code: "withheld" });
    const changedTree = normalize(changed);
    const own = drawnAs(changedTree, subjectKey);
    const partner = drawnAs(changedTree, held.at);
    // Open first: the subject, then the panes open at the lift, then the rest.
    const candidateOrder = keyed([[own], baseOrder]);
    // The change laid out so what can fit does (`layOutChange`), then judged: every pane drawn open keeps what it is
    // owed against its size at the lift; the subject must be drawn open, and any other pane may fold (then it is not
    // judged). The layout judged is the one committed and drawn: the tree with the ratios that gave way written in.
    const before = new Map<K, Rect>();
    for (const pane of panesOf(ops.split(changedTree))) {
      const r = liftSizeOf(pane);
      if (r) before.set(pane, r);
    }
    const change = layOutChange(changedTree, before, { ...withOrder(options, candidateOrder), ops, area, min: options.min }, { first: [own, partner], open: [own] });
    if (change.short) return refused(held, change.short);
    const laid: TilingLaidOut<T, K> = { tree: change.tree, layout: change.panes, splits: change.splits, spines: change.spines, folds: change.folds, order: options.fold ? candidateOrder : [] };
    return { ...laid, held, refusal: null, landing: laid.layout.get(own) ?? null, moved: movedIn(laid), ...foldChangesIn(laid) };
  };

  // Remembered per held place: by kind (and side or index), then by `at`, so keys need no string form.
  const homeAfter = make({ kind: "home" });
  const memo = new Map<string, Map<K, TilingAfter<T, K>>>();
  const after = (held: TilingHeld<K>): TilingAfter<T, K> => {
    if (held.kind === "home") return homeAfter;
    const k = held.kind === "beside" ? `beside:${held.side}` : held.kind === "join" ? `join:${held.index ?? ""}` : "swap";
    let byAt = memo.get(k);
    if (!byAt) memo.set(k, (byAt = new Map<K, TilingAfter<T, K>>()));
    let a = byAt.get(held.at);
    if (!a) byAt.set(held.at, (a = make(held)));
    return a;
  };

  /** The tree a change makes, whatever room it has (`null` when refused before layout or withheld): `normalize(swap(tree))`, or `normalize(beside(release(tree)))`. */
  const changeOf = (held: { kind: "swap"; at: K } | { kind: "beside"; at: K; side: Side }): T | null => {
    if (refusalBefore(held) !== null) return null;
    const changed = held.kind === "swap" ? ops.swap(tree, subject, held.at) : ops.beside(base.tree, subject, held.at, held.side, { kind: "half" });
    return changed === null ? null : normalize(changed);
  };
  // One hit per basis, remembered like `after`: the first call's options stand, and a host that asks again gets the
  // same hit (and its hold).
  const hits = new Map<TilingBasis, TilingHit<T, K>>();
  const hit = (basis: TilingBasis, hitOptions?: TilingHitOptions<K>): TilingHit<T, K> => {
    let h = hits.get(basis);
    if (!h) hits.set(basis, (h = createTilingHit({ ops, lift, base, home, subjectKey, inSubject, ...(options.still ? { still: options.still } : {}), ...(options.railOffset ? { railOffset: options.railOffset } : {}), after, lay: (t: T) => lay(t, baseOrder), changeOf }, basis, hitOptions)));
    return h;
  };

  return { subject, lift, base, home, after, hit };
}
