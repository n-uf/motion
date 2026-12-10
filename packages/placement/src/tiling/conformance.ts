/**
 * The properties of a tiling drag's layout half, run on any `TilingTree` adapter: a host runs them on its own adapter
 * and trees, the library's tests on the reference one. Pure: no test runner, no DOM. See docs/placement.md, Entry: tiling.
 */
import { EPS, overlap, type Rect } from "../geometry";
import { PANE_SIDES } from "./regions";
import { layoutSplitTree, withOrder } from "./tree-layout";
import { panesOf, type Split } from "./split";
import { tilingDrag, type TilingDragOptions, type TilingHeld, type TilingSubject } from "./drag";

/** The properties, by name (each is a key of `TilingConformance.counts`). */
export const TILING_PROPERTIES = [
  /** `after(home).tree` is the lift tree itself, its layout the lift's, never normalized. */
  "home-is-lift",
  /** `home` is the subject's lift rect when the release takes a drawn pane away and the lift draws the subject open, else null (a subject on a spine has none). */
  "home-is-the-gap",
  /** Home lies only over base panes whose rect changed when the subject was released. */
  "home-over-changed",
  /**
   * `after(held).layout` is `after(held).tree` laid out (under a fold with `after(held).order`, its spines and folds
   * too); the landing is the subject's rect there, drawn open (home's, for a subject on a spine at the lift: its
   * segment); a refused place is the lift.
   */
  "one-layout",
  /** Under a fold, every pane the base folds is refused `folded` for every kind of place (a swap with the stack a tab is torn from stays `self`). */
  "folded-refused",
  /** A place withheld by the adapter (`ops.swap`, `ops.beside` or `ops.join` returning null) is refused `withheld` with the lift tree and nothing moved, opened or closed; an accepted or `fit`-refused place comes from a non-null `ops.*` result. */
  "withheld-refused",
  /**
   * A swap puts the partner in the subject's lift rect and the subject in the partner's, and the others keep theirs.
   * Not checked under per-child layout callbacks (`fixed`, `fixedAcross`, `floor`, `max`), which may move the ratios,
   * nor under a fold (a swap can change which pane comes first, and so which side of a fold shows), nor where a pane
   * gave way (the swap's tree has ratios written).
   */
  "swap-exchanges",
  /** A swap puts the partner in the subject's old slot of the split (as it is drawn there) and the subject in the partner's. Checked under every option, the per-child callbacks included. */
  "swap-trades-slots",
  /** A pane swapped with a stack's drawn member takes its place in that stack, and the stack's other members stay, in order; a member torn out of a stack leaves the partner in its place there. */
  "swap-keeps-stack-mates",
  /**
   * The subject is in every tree exactly once: no key (a drawn pane, or a member of a stack) is in an `after(held).tree`
   * twice; the base holds none of the subject's members (a torn member's stack mates stay); and every `after(held).tree`
   * holds the base's keys and the subject's, and no other. Catches an adapter whose `release` leaves the subject in.
   */
  "subject-once",
  /**
   * `beside` and `join` commit `normalize(change(release(tree)))`, its splits' ratios aside (where panes gave way, the
   * ratios they gave way to are written in): the subject is released first, then placed.
   */
  "release-first",
  /** A whole stack moves as one: after any change its members are in one stack, in their order. */
  "stack-moves-whole",
  /** `normalize` changes nothing on any `after(held).tree`. */
  "normalize-idempotent",
  /** The drag never changes the tree it is given, and remembers each held place (the same place, the same object). */
  "nothing-changes",
] as const;

export type TilingProperty = (typeof TILING_PROPERTIES)[number];

/** A conformance run: whether every property held, the first failures (in words), and per property how many checks ran and failed. */
export interface TilingConformance {
  readonly ok: boolean;
  readonly failures: readonly string[];
  readonly counts: Readonly<Record<TilingProperty, { readonly checked: number; readonly failed: number }>>;
}

/** Structural equality of plain data: primitives, arrays, plain objects, Maps and Sets. */
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !sameData(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set && b instanceof Set) || a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** A deep copy of plain data (arrays, plain objects, Maps, Sets), to prove the drag left its tree alone. */
function copy<V>(v: V): V {
  if (typeof v !== "object" || v === null) return v;
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, copy(x)])) as V;
  if (v instanceof Set) return new Set([...v].map(copy)) as V;
  if (Array.isArray(v)) return v.map(copy) as V;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) as V;
}

const near = (a: Rect | undefined | null, b: Rect | undefined | null, by = 0.5): boolean =>
  !!a && !!b && Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by && Math.abs(a.width - b.width) <= by && Math.abs(a.height - b.height) <= by;

/** The way from the root of `split` to the pane `key` (`a` and `b` at each split), or null when it is not drawn. */
function pathOf<K>(split: Split<K> | null, key: K): readonly ("a" | "b")[] | null {
  if (!split) return null;
  if ("pane" in split) return split.pane === key ? [] : null;
  for (const side of ["a", "b"] as const) {
    const rest = pathOf(split[side], key);
    if (rest) return [side, ...rest];
  }
  return null;
}

/** The pane at the end of `path` in `split`, or undefined when the path does not end on a pane. */
function paneAt<K>(split: Split<K> | null, path: readonly ("a" | "b")[]): K | undefined {
  let node = split;
  for (const side of path) {
    if (!node || "pane" in node) return undefined;
    node = node[side];
  }
  return node && "pane" in node ? node.pane : undefined;
}

const sameList = <K>(a: readonly K[], b: readonly K[]): boolean => a.length === b.length && a.every((k, i) => Object.is(k, b[i]));

/** A held place in words, for a failure. @internal */
export const showHeld = (h: TilingHeld<unknown>): string =>
  h.kind === "home" ? "home" : `${h.kind} ${String(h.at)}${h.kind === "beside" ? ` ${h.side}` : h.kind === "join" && h.index !== undefined ? ` @${h.index}` : ""}`;
const show = showHeld;

/**
 * Whether the lift draws `subject` (open, or on a spine): under a fold a pane that shows nothing (weight 0) and is
 * folded is drawn nowhere, so it cannot be lifted. @internal
 */
export function liftable<T, K>(tree: T, subject: TilingSubject<K>, options: TilingDragOptions<T, K>): boolean {
  if (!options.fold) return true;
  const { ops } = options;
  const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
  const drawn = ops.stackOf?.(tree, key)?.active ?? key;
  const lift = layoutSplitTree(ops.split(tree), options.area, options);
  return lift.panes.has(drawn) || lift.spines.has(drawn);
}

/** Every subject a tree offers: each pane drawn alone, each stack whole, and each member of a stack torn out of it. */
export function tilingSubjects<T, K>(tree: T, options: Pick<TilingDragOptions<T, K>, "ops">): TilingSubject<K>[] {
  const { ops } = options;
  const out: TilingSubject<K>[] = [];
  for (const pane of panesOf(ops.split(tree))) {
    const stack = ops.stackOf?.(tree, pane) ?? null;
    if (!stack) out.push({ kind: "pane", pane });
    else out.push({ kind: "stack", stack }, ...stack.members.map((m): TilingSubject<K> => ({ kind: "pane", pane: m })));
  }
  return out;
}

/**
 * A property run's tally: per property how many checks ran and failed, the first `limit` failures in words, and a
 * check for one case, its name leading each failure. Shared by the drag's and the hit's conformance. @internal
 */
export function propertyTally<P extends string>(properties: readonly P[], limit: number) {
  const counts = Object.fromEntries(properties.map((p) => [p, { checked: 0, failed: 0 }])) as Record<P, { checked: number; failed: number }>;
  const failures: string[] = [];
  const checkFor =
    (name: string) =>
    (p: P, ok: boolean, why: () => string): void => {
      counts[p].checked++;
      if (ok) return;
      counts[p].failed++;
      if (failures.length < limit) failures.push(`${p}: ${name}: ${why()}`);
    };
  return { counts, failures, checkFor };
}

/**
 * Runs every property on every subject of every tree (`tilingSubjects`) and every held place of its drag: home, and for
 * each pane drawn in the base a swap, the four sides and a join (last and first). Trees are taken as committed ones,
 * so `normalize` (if any) must leave them as they are. Gives the first `limit` failures (default 20) in words.
 */
export function tilingConformance<T, K>(trees: Iterable<T>, options: TilingDragOptions<T, K>, limit = 20): TilingConformance {
  const { ops, area } = options;
  const { counts, failures, checkFor } = propertyTally(TILING_PROPERTIES, limit);
  const norm = (t: T): T => (ops.normalize ? ops.normalize(t) : t);
  const lay = (t: T, order: readonly K[]) => layoutSplitTree(ops.split(t), area, withOrder(options, order));
  const drawnAs = (t: T, k: K): K => ops.stackOf?.(t, k)?.active ?? k;
  const callbacks = !!(options.fixed || options.fixedAcross || options.floor || options.max);
  /**
   * `t` with the ratios of `like`'s splits written in (`ops.ratios`), node for node where the two splits have the same
   * shape: the tree a change commits when only its ratios gave way. `t` itself where the shapes differ.
   */
  const withRatiosOf = (t: T, like: T): T => {
    const ratios = new Map<Split<K>, number>();
    const walk = (x: Split<K> | null, y: Split<K> | null): boolean => {
      if (!x || !y) return x === y;
      if ("pane" in x || "pane" in y) return "pane" in x && "pane" in y && Object.is(x.pane, y.pane);
      if (y.ratio !== undefined && y.ratio !== x.ratio) ratios.set(x, y.ratio);
      return walk(x.a, y.a) && walk(x.b, y.b);
    };
    return walk(ops.split(t), ops.split(like)) && ratios.size > 0 ? ops.ratios(t, ratios) : t;
  };
  /** Every key of `t`: each drawn pane, a stack counted as its members. */
  const keysOf = (t: T): K[] => panesOf(ops.split(t)).flatMap((p) => ops.stackOf?.(t, p)?.members ?? [p]);
  /** The keys `keys` holds more than once. */
  const twice = (keys: readonly K[]): K[] => keys.filter((k, i) => keys.indexOf(k) !== i);
  let n = 0;
  for (const tree of trees) {
    const snapshot = copy(tree);
    for (const subject of tilingSubjects(tree, options)) {
      if (!liftable(tree, subject, options)) continue;
      const check = checkFor(`tree ${n}, ${subject.kind === "pane" ? `pane ${String(subject.pane)}` : `stack ${subject.stack.id}`}`);
      const drag = tilingDrag(tree, subject, options);
      const key = subject.kind === "pane" ? subject.pane : subject.stack.active;
      const liftOf = (k: K): Rect | undefined => drag.lift.layout.get(drag.lift.layout.has(k) ? k : drawnAs(tree, k));
      const subjectLift = liftOf(key);

      // The subject, exactly once: out of the base, and in every after's tree beside the base's keys.
      const members: readonly K[] = subject.kind === "pane" ? [subject.pane] : subject.stack.members;
      const baseKeys = keysOf(drag.base.tree);
      const kept = baseKeys.filter((k) => members.includes(k));
      check("subject-once", kept.length === 0 && twice(baseKeys).length === 0, () => `the base holds ${kept.length ? `the subject's ${kept.map(String).join(", ")}` : `${twice(baseKeys).map(String).join(", ")} twice`}`);
      const want = new Set<K>([...baseKeys, ...members]);

      // Home.
      const home = drag.after({ kind: "home" });
      check("home-is-lift", home.tree === tree && sameData(home.layout, drag.lift.layout) && home.refusal === null, () => "after(home) is not the lift tree laid out");
      const takes = panesOf(ops.split(drag.base.tree)).length < panesOf(ops.split(tree)).length;
      // A subject on a spine at the lift leaves no gap: its segment is no home.
      const gap = takes && subjectLift !== undefined;
      check("home-is-the-gap", gap ? near(drag.home, subjectLift, EPS) : drag.home === null, () => `home ${JSON.stringify(drag.home)}, the release ${takes ? "takes" : "takes no"} drawn pane${subjectLift ? "" : " (the subject is folded at the lift)"}`);
      if (drag.home) {
        for (const [pane, r] of drag.base.layout) {
          if (overlap(drag.home, r) <= EPS) continue;
          check("home-over-changed", !near(r, liftOf(pane), EPS), () => `home lies over ${String(pane)}, which the release left at ${JSON.stringify(r)}`);
        }
      }

      // Every held place on every base pane.
      const held: TilingHeld<K>[] = [{ kind: "home" }];
      for (const at of drag.base.layout.keys()) {
        held.push({ kind: "swap", at }, ...PANE_SIDES.map((side): TilingHeld<K> => ({ kind: "beside", at, side })));
        if (ops.join) held.push({ kind: "join", at }, { kind: "join", at, index: 0 });
      }
      // Under a fold, every pane the base folds, for every kind of place: refused `folded`.
      for (const at of new Set(drag.base.folds.flatMap((f) => f.panes))) {
        const kinds: TilingHeld<K>[] = [{ kind: "swap", at }, ...PANE_SIDES.map((side): TilingHeld<K> => ({ kind: "beside", at, side })), ...(ops.join ? [{ kind: "join", at } as const] : [])];
        for (const h of kinds) {
          const code = drag.after(h).refusal?.code;
          // A swap with the stack a tab is torn from is the subject's own place: `self`, folded or not.
          const own = h.kind === "swap" && subject.kind === "pane" && !!ops.stackOf && ops.stackOf(tree, subject.pane)?.id === ops.stackOf(tree, at)?.id && !!ops.stackOf(tree, at);
          check("folded-refused", code === "folded" || (own && code === "self"), () => `${show(h)}: the base folds ${String(at)}, refused ${code ?? "nothing"}`);
        }
      }
      const rawChange = (h: Exclude<TilingHeld<K>, { kind: "home" }>): T | null =>
        h.kind === "swap"
          ? ops.swap(tree, subject, h.at)
          : h.kind === "beside"
            ? ops.beside(ops.release(tree, subject), subject, h.at, h.side, { kind: "half" })
            : ops.join!(ops.release(tree, subject), subject, h.at, h.index);
      for (const h of held) {
        const a = drag.after(h);
        check("nothing-changes", drag.after(h) === a, () => `${show(h)}: after() gave a new object for the same place`);
        check("normalize-idempotent", sameData(norm(a.tree), a.tree), () => `${show(h)}: normalize changes after().tree`);
        const keys = keysOf(a.tree);
        const extra = keys.filter((k) => !want.has(k));
        const lost = [...want].filter((k) => !keys.includes(k));
        check(
          "subject-once",
          twice(keys).length === 0 && extra.length === 0 && lost.length === 0,
          () => `${show(h)}: after().tree holds ${[twice(keys).length ? `${twice(keys).map(String).join(", ")} twice` : "", extra.length ? `${extra.map(String).join(", ")} it should not` : "", lost.length ? `no ${lost.map(String).join(", ")}` : ""].filter(Boolean).join("; ")}`,
        );
        if (a.refusal) {
          check("one-layout", a.tree === tree && a.landing === null && a.moved.length === 0, () => `${show(h)}: refused (${a.refusal!.code}) but not the lift`);
          if (h.kind !== "home" && a.refusal.code === "withheld") {
            const raw = rawChange(h);
            check(
              "withheld-refused",
              a.tree === tree && a.landing === null && a.moved.length === 0 && a.opened.length === 0 && a.closed.length === 0 && raw === null,
              () => `${show(h)}: refused withheld, but ${raw !== null ? "the adapter returned a tree" : "not the lift with nothing moved, opened or closed"}`,
            );
          } else if (h.kind !== "home" && a.refusal.code === "fit") {
            const raw = rawChange(h);
            check("withheld-refused", raw !== null, () => `${show(h)}: refused fit, but the adapter returned null (withheld)`);
          }
          continue;
        }
        const raw = h.kind === "home" ? null : rawChange(h);
        if (h.kind !== "home") {
          check("withheld-refused", raw !== null, () => `${show(h)}: accepted, but the adapter returned null (withheld)`);
        }
        const own = drawnAs(a.tree, key);
        const again = lay(a.tree, a.order);
        // Home of a subject on a spine at the lift lands where it was: its segment.
        const lands = near(a.landing, h.kind === "home" ? (a.layout.get(own) ?? a.spines.get(own)) : a.layout.get(own), EPS);
        check(
          "one-layout",
          sameData(a.layout, again.panes) && sameData(a.spines, again.spines) && sameData(a.folds, again.folds) && lands,
          () => `${show(h)}: the layout or the landing is not after().tree's, laid out with after().order`,
        );
        // Per-child layout callbacks (floors, fixed lengths, max caps) read which pane is where, so a swap may move the split
        // ratios themselves: the exchange is then what those callbacks make of it, and is not checked. Under a fold a
        // swap can change which pane comes first, and so which side of a fold shows: not checked either.
        // A swap where a pane gave way writes ratios: the exchange is then the give-way's, and is not checked.
        const gaveWay = h.kind === "swap" && raw !== null && !sameData(a.tree, norm(raw));
        if (h.kind === "swap" && !callbacks && !options.fold && !gaveWay) {
          const partner = drawnAs(a.tree, h.at);
          const exchanged = near(a.layout.get(partner), subjectLift) && near(a.layout.get(own), liftOf(h.at));
          const others = [...a.layout].every(([p, r]) => p === own || p === partner || near(r, liftOf(p)));
          check("swap-exchanges", exchanged && others, () => `${show(h)}: partner at ${JSON.stringify(a.layout.get(partner))} (subject was ${JSON.stringify(subjectLift)}), subject at ${JSON.stringify(a.layout.get(own))}${others ? "" : ", and another pane moved"}`);
        }
        if (h.kind === "swap") {
          // The slots themselves, which no layout callback moves: the partner where the subject was drawn, and back.
          const liftSplit = ops.split(tree);
          const afterSplit = ops.split(a.tree);
          const subjectSlot = pathOf(liftSplit, drawnAs(tree, key));
          const partnerSlot = pathOf(liftSplit, h.at);
          const partnerThere = !!subjectSlot && paneAt(afterSplit, subjectSlot) === drawnAs(a.tree, h.at);
          const subjectThere = !!partnerSlot && paneAt(afterSplit, partnerSlot) === drawnAs(a.tree, key);
          check("swap-trades-slots", partnerThere && subjectThere, () => `${show(h)}: ${partnerThere ? "" : `the partner is not in the subject's old slot (${String(subjectSlot && paneAt(afterSplit, subjectSlot))} is)`}${partnerThere || subjectThere ? "" : "; "}${subjectThere ? "" : `the subject is not in the partner's old slot (${String(partnerSlot && paneAt(afterSplit, partnerSlot))} is)`}`);
          if (subject.kind === "pane" && ops.stackOf) {
            // Each pane that stood in a stack is replaced there by the other, the stack's other members in place.
            for (const [from, to] of [
              [h.at, subject.pane],
              [subject.pane, h.at],
            ] as const) {
              const was = ops.stackOf(tree, from);
              if (!was) continue;
              const now = ops.stackOf(a.tree, to);
              const expect = was.members.map((m) => (m === from ? to : m));
              check("swap-keeps-stack-mates", !!now && sameList(now.members, expect), () => `${show(h)}: ${String(to)} is in ${now ? `[${now.members.map(String).join(", ")}]` : "no stack"}, expected [${expect.map(String).join(", ")}]`);
            }
          }
        }
        if (h.kind === "beside" || h.kind === "join") {
          check("release-first", raw !== null && sameData(a.tree, withRatiosOf(norm(raw), a.tree)), () => `${show(h)}: after().tree is not normalize(change(release(tree))), its ratios aside`);
        }
        if (subject.kind === "stack" && h.kind !== "home") {
          const ms = subject.stack.members;
          const st = ops.stackOf?.(a.tree, ms[0]!) ?? null;
          const i = st ? st.members.indexOf(ms[0]!) : -1;
          const whole = !!st && ms.every((m, j) => st.members[i + j] === m);
          check("stack-moves-whole", whole, () => `${show(h)}: the stack's members are not together in one stack`);
        }
      }
      check("nothing-changes", sameData(tree, snapshot), () => "the drag changed the tree it was given");
    }
    n++;
  }
  return { ok: failures.length === 0 && Object.values(counts).every((c) => c.failed === 0), failures, counts };
}
