/**
 * ./tiling, the drag over a folding split tree (`tilingDrag` with `fold`), as properties over seeded trees and by
 * example: the lift, the base and every change are the layouts `layoutSplitTree` draws with their own orders (the
 * lift's the host's, the base's the panes open at the lift first, a change's the subject first); a pane the base folds
 * is refused `folded`, a pane not in the tree `missing`; a pane open at the lift folds in the base or a change only
 * where that layout folds a split the lift did not (or opens the subject's side); an accepted place lands open; the
 * pane dropped beside may fold, and there is no room rule; a subject folded at the lift has no home.
 */
import { describe, expect, it } from "vitest";
import type { Rect, Side } from "../index";
import {
  layoutSplitTree,
  panesOf,
  splitTreeOps,
  tilingDrag,
  type Split,
  type SplitFold,
  type SplitFoldGeometry,
  type SplitOptions,
  type StackedSplit,
  type TilingAfter,
  type TilingDrag,
  type TilingDragOptions,
  type TilingHeld,
  type TilingStack,
  type TilingSubject,
} from "../src/tiling";
import { shuffle } from "./stack-fixture";
import { randomTree, seeded } from "./tiling-fixture";

type Node = Split<number>;
type Tree = StackedSplit<number>;
type Branch = Exclude<Node, { readonly pane: number }>;

const ops = splitTreeOps<number>();
const SIDES: readonly Side[] = ["top", "right", "bottom", "left"];
const MIN = 40;

/** Seeded cases: a tree of 2–8 panes with an axis on every split, a folding host, an area. */
function* population(seed: number, count: number): Generator<{ tree: Node; options: TilingDragOptions<Tree, number> }> {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const tree = randomTree(rnd, 2 + Math.floor(rnd() * 7), { axis: 1, id: 0.6, gap: 0.2, master: 0.1 });
    const area: Rect = { x: rnd() * 30, y: rnd() * 30, width: 200 + rnd() * 1000, height: 160 + rnd() * 700 };
    const panes = panesOf(tree);
    const floors = new Map(panes.map((key) => [key, { x: 40 + Math.floor(rnd() * 180), y: 40 + Math.floor(rnd() * 180) }]));
    const empty = new Set(panes.filter(() => rnd() < 0.05));
    const split: SplitOptions<number> = { gap: Math.floor(rnd() * 10), handle: rnd() < 0.3 ? 4 : 0 };
    const fold: SplitFold<number> = {
      floor: (node, axis) => ("pane" in node ? floors.get(node.pane)![axis] : 60),
      spine: 10 + Math.floor(rnd() * 10),
      order: shuffle(rnd, panes),
      weight: (key) => (empty.has(key) ? 0 : 1),
    };
    yield { tree, options: { ...split, ops, area, min: MIN, fold } };
  }
}

const foldedOf = (folds: readonly SplitFoldGeometry<number>[]): Set<number> => new Set(folds.flatMap((f) => f.panes));
const layOut = (tree: Node | null, options: TilingDragOptions<Tree, number>, order: readonly number[]) =>
  layoutSplitTree(tree, options.area, { ...options, fold: { ...options.fold!, order } });

/** Every held place of a drag but home: a swap and four sides on every pane of the tree but the subject. */
function heldOf(tree: Node, subject: number): TilingHeld<number>[] {
  return panesOf(tree)
    .filter((k) => k !== subject)
    .flatMap((at) => [{ kind: "swap", at } as const, ...SIDES.map((side) => ({ kind: "beside", at, side }) as const)]);
}

/** A split's two sides as a key of the pair of slot sets (`slot` names a pane's slot), order of the sides ignored; the slot `drop` left out. */
function partitionOf(node: Branch, slot: (key: number) => string, drop?: string): string | null {
  const side = (n: Node): string => panesOf(n).map(slot).filter((k) => k !== drop).sort().join(",");
  const [a, b] = [side(node.a), side(node.b)].sort();
  return a && b ? `${a}|${b}` : null;
}

/** The node of `tree` each fold folds: the split whose folded side holds exactly the fold's panes. */
function foldNode(tree: Node, f: SplitFoldGeometry<number>): Branch {
  const want = [...f.panes].sort((x, y) => x - y).join(",");
  const find = (n: Node): Branch | null => {
    if ("pane" in n) return null;
    const shut = f.open === "a" ? n.b : n.a;
    if (panesOf(shut).sort((x, y) => x - y).join(",") === want) return n;
    return find(n.a) ?? find(n.b);
  };
  const node = find(tree);
  if (!node) throw new Error(`no node for fold ${want}`);
  return node;
}

interface Case {
  /** The lift's split. */
  readonly tree: Node;
  /** The lift tree, its stacks included. */
  readonly stacked: Tree;
  readonly options: TilingDragOptions<Tree, number>;
  /** The subject's key: the pane, or a stack's active member. */
  readonly subject: number;
  readonly what: TilingSubject<number>;
  readonly drag: TilingDrag<Tree, number>;
}

/** Every case and every subject, the subject folded at the lift included. */
function* drags(seed: number, count: number): Generator<Case> {
  for (const { tree, options } of population(seed, count)) {
    for (const subject of panesOf(tree)) {
      const lift = layoutSplitTree(tree, options.area, options);
      if (!lift.panes.has(subject) && !lift.spines.has(subject)) continue;
      const what = { kind: "pane", pane: subject } as const;
      yield { tree, stacked: { split: tree }, options, subject, what, drag: tilingDrag<Tree, number>({ split: tree }, what, options) };
    }
  }
}

/**
 * Seeded cases with stacks: a stack on some panes of each tree, its hidden members (keys from 100) named in the host's
 * order on some trees and not on others; subjects: every pane, every whole stack, and torn tabs (a stack's shown
 * member and a hidden one).
 */
function* stackedDrags(seed: number, count: number): Generator<Case> {
  const rnd = seeded(seed + 1000);
  for (const { tree, options } of population(seed, count)) {
    let next = 100;
    const stacks: TilingStack<number>[] = [];
    for (const p of panesOf(tree)) {
      if (rnd() >= 0.4) continue;
      const more = Array.from({ length: 1 + Math.floor(rnd() * 2) }, () => next++);
      stacks.push({ id: `s${p}`, members: shuffle(rnd, [p, ...more]), active: p });
    }
    if (!stacks.length) continue;
    const hidden = stacks.flatMap((s) => s.members.filter((m) => m !== s.active));
    const fold = options.fold!;
    const named = rnd() < 0.5;
    const opts: TilingDragOptions<Tree, number> = {
      ...options,
      fold: {
        ...fold,
        // A hidden member shown after a tear gets a floor of its own.
        floor: (node, axis, split) => ("pane" in node && node.pane >= 100 ? 40 + ((node.pane * 37 + (axis === "x" ? 0 : 11)) % 180) : fold.floor(node, axis, split)),
        order: named ? shuffle(rnd, [...fold.order, ...hidden]) : fold.order,
      },
    };
    const stacked: Tree = { split: tree, stacks };
    const lift = layoutSplitTree(tree, opts.area, opts);
    const subjects: TilingSubject<number>[] = [
      ...panesOf(tree).map((pane) => ({ kind: "pane", pane }) as const),
      ...stacks.map((stack) => ({ kind: "stack", stack }) as const),
      ...stacks.map((s) => ({ kind: "pane", pane: s.members.find((m) => m !== s.active)! }) as const),
    ];
    for (const what of subjects) {
      const subject = what.kind === "pane" ? what.pane : what.stack.active;
      const drawn = stacks.find((s) => s.members.includes(subject))?.active ?? subject;
      if (!lift.panes.has(drawn) && !lift.spines.has(drawn)) continue;
      yield { tree, stacked, options: opts, subject, what, drag: tilingDrag<Tree, number>(stacked, what, opts) };
    }
  }
}

/** The key `key` is drawn as in `t`: its stack's shown member, or itself. */
const drawnIn = (t: Tree, key: number): number => t.stacks?.find((s) => s.members.includes(key))?.active ?? key;

/** Every held place of a case: `heldOf`, and a join on every drawn pane. */
const placesOf = (c: Case): TilingHeld<number>[] => [...heldOf(c.tree, c.subject), ...panesOf(c.tree).map((at) => ({ kind: "join", at }) as const)];

const accepted = (c: Case): TilingAfter<Tree, number>[] => placesOf(c).map((h) => c.drag.after(h)).filter((a) => a.refusal === null);

describe("tilingDrag with a fold: properties over seeded trees", () => {
  it("hit rects are the layout's: the lift with the host's order, the base with the lift's open panes first", () => {
    let folding = 0;
    for (const { tree, options, subject, drag } of drags(21, 120)) {
      const lift = layoutSplitTree(tree, options.area, options);
      expect(drag.lift.order, "lift order: the host's").toEqual(options.fold!.order);
      expect([drag.lift.layout, drag.lift.spines, drag.lift.folds], "hit rects are the layout's: lift").toEqual([lift.panes, lift.spines, lift.folds]);
      const order = options.fold!.order;
      const baseOrder = [...order.filter((k) => lift.panes.has(k)), ...order.filter((k) => !lift.panes.has(k))];
      expect(drag.base.order, "base order: the lift's open panes, then the rest").toEqual(baseOrder);
      const base = layOut(drag.base.tree.split, options, baseOrder);
      expect([drag.base.layout, drag.base.spines, drag.base.folds], "hit rects are the layout's: base").toEqual([base.panes, base.spines, base.folds]);
      expect(drag.base.layout.has(subject) || drag.base.spines.has(subject), "the base has no subject").toBe(false);
      if (lift.folds.length > 0) folding += 1;
    }
    expect(folding, "drags whose lift folds").toBeGreaterThan(200);
  });

  it("the commit's order is its layout's: a change laid out again with its order is its layout", () => {
    let checked = 0;
    let stacked = 0;
    for (const c of [...drags(22, 80), ...stackedDrags(22, 60)]) {
      for (const a of accepted(c)) {
        const again = layOut(a.tree.split, c.options, a.order);
        expect([a.layout, a.spines, a.folds], "the commit's order is its layout's").toEqual([again.panes, again.spines, again.folds]);
        checked += 1;
        if (c.stacked.stacks) stacked += 1;
      }
    }
    expect(checked, "accepted places").toBeGreaterThan(5000);
    expect(stacked, "accepted places with stacks").toBeGreaterThan(2000);
  });

  it("a change's order is the subject, then the lift's open panes, then the rest", () => {
    let joinedAs = 0;
    for (const c of [...drags(22, 40), ...stackedDrags(22, 40)]) {
      const baseOrder = c.drag.base.order;
      for (const held of placesOf(c)) {
        const a = c.drag.after(held);
        if (a.refusal?.code === "self" || a.refusal?.code === "folded" || a.refusal?.code === "missing" || a.refusal?.code === "join") continue;
        // The subject as it is drawn in the change: itself, or (a stack joined) the member the join shows.
        const own = drawnIn(a.tree, c.subject);
        if (own !== c.subject) joinedAs += 1;
        if (a.refusal) continue;
        expect(a.order, "candidate order: the subject first").toEqual([own, ...baseOrder.filter((k) => k !== own)]);
      }
    }
    expect(joinedAs, "joins drawn as another member of the subject").toBeGreaterThan(20);
  });

  it("landing is open: an accepted place lands on the subject's open rect in its layout", () => {
    const kinds = new Set<string>();
    for (const c of [...drags(23, 80), ...stackedDrags(23, 60)]) {
      for (const a of accepted(c)) {
        // The subject is drawn as itself, or (a join) as the stack it joined.
        const own = drawnIn(a.tree, c.subject);
        expect(a.layout.has(own), "landing is open: the subject drawn open").toBe(true);
        expect(a.landing, "landing is open: the subject's rect").toEqual(a.layout.get(own));
        kinds.add(`${c.what.kind}${c.stacked.stacks?.some((s) => s.members.includes(c.subject)) ? " in a stack" : ""} ${a.held.kind}`);
      }
    }
    expect([...kinds].sort(), "landing is open: every kind of subject and place").toEqual(
      ["pane", "pane in a stack", "stack in a stack"].flatMap((s) => ["beside", "join", "swap"].map((h) => `${s} ${h}`)).sort(),
    );
  });

  it("named case only: a pane open at the lift folds only where the layout folds a split the lift did not, or opens the subject's side", () => {
    let base = 0;
    let candidates = 0;
    let places = 0;
    let closing = 0;
    let stackedBase = 0;
    for (const c of [...drags(24, 120), ...stackedDrags(24, 80)]) {
      const { drag } = c;
      const lift = drag.lift;
      const inSubject = (k: number): boolean => (c.what.kind === "pane" ? k === c.what.pane : c.what.stack.members.includes(k));
      const liftStack = (k: number): TilingStack<number> | undefined => c.stacked.stacks?.find((s) => s.members.includes(k));
      // A drawn pane's slot: its key, but the subject's own stack, torn, is one slot at the lift and in its remnant (a
      // partner swapped or joined into it is not: a new pane there, as without stacks).
      const own = liftStack(c.subject);
      const slotIn =
        (t: Tree) =>
        (k: number): string =>
          own && c.what.kind === "pane" && own.members.includes(k) && (t === c.stacked || !inSubject(k)) ? `s:${own.id}` : `p:${k}`;
      /** What `t` draws in the slot `pane` was drawn in at the lift: its stack's shown member, or a remnant's. */
      const keyIn = (t: Tree, pane: number): number => {
        const was = liftStack(pane);
        if (!was) return drawnIn(t, pane);
        const now = t.stacks?.find((s) => s.id === was.id);
        if (now) return now.active;
        const keys = panesOf(t.split);
        return was.members.find((m) => !inSubject(m) && keys.includes(m)) ?? pane;
      };
      const subjectDrawn = drawnIn(c.stacked, c.subject);
      // The subject's slot leaves whole when nothing of it stays: a whole stack, or a pane in no stack.
      const takesSlot = c.what.kind === "stack" || !liftStack(c.subject);
      const liftSlot = slotIn(c.stacked);
      // The splits the lift folds, by their two sides' slots: whole for a change, the subject's left out for the base.
      const liftFull = new Set(lift.folds.map((f) => partitionOf(foldNode(c.tree, f), liftSlot)));
      const liftLess = new Set(lift.folds.map((f) => partitionOf(foldNode(c.tree, f), liftSlot, takesSlot ? liftSlot(subjectDrawn) : undefined)));
      // Only a subject folded at the lift (carried in) may fold a lift-open pane by opening its own side.
      const carriedIn = lift.spines.has(subjectDrawn);
      // A split the lift did not fold (a new split on the subject's path included) explains a fold.
      const explained = (t: Tree, folds: readonly SplitFoldGeometry<number>[], pane: number, known: Set<string | null>, subjectOpens: boolean): boolean =>
        folds.some((f) => {
          if (!f.panes.includes(pane)) return false;
          const node = foldNode(t.split!, f);
          if (!known.has(partitionOf(node, slotIn(t)))) return true;
          return subjectOpens && panesOf(f.open === "a" ? node.a : node.b).includes(drawnIn(t, c.subject));
        });
      for (const pane of lift.layout.keys()) {
        if (pane === subjectDrawn && takesSlot) continue;
        const at = keyIn(drag.base.tree, pane);
        if (drag.base.layout.has(at)) continue;
        base += 1;
        if (c.stacked.stacks) stackedBase += 1;
        expect(explained(drag.base.tree, drag.base.folds, at, liftLess, false), "named case only: the base").toBe(true);
      }
      for (const a of accepted(c)) {
        places += 1;
        let closes = false;
        for (const pane of lift.layout.keys()) {
          if (pane === subjectDrawn && takesSlot) continue;
          const at = keyIn(a.tree, pane);
          // A partner swapped into a hidden member's place is hidden, not folded.
          if (!liftStack(pane) && at !== pane) continue;
          if (at === drawnIn(a.tree, c.subject) || a.layout.has(at)) continue;
          if ((a.held as { at?: number }).at !== at) closes = true;
          candidates += 1;
          expect(explained(a.tree, a.folds, at, liftFull, carriedIn), "named case only: a change").toBe(true);
        }
        if (closes) closing += 1;
      }
    }
    expect(stackedBase, "named case only: lift-open slots the base folds, with stacks").toBeGreaterThan(5);
    expect(base, "named case only: lift-open panes the base folds").toBeGreaterThan(10);
    expect(candidates, "named case only: lift-open panes a change folds").toBeGreaterThan(1000);
    // An alarm, not a contract: places that fold another pane open at the lift stay rare (9.5 % of these when written).
    expect(closing / places, "candidate closes under the alarm").toBeLessThan(0.13);
  });

  it("folded is judged on the base: a pane the base folds is refused folded for every place, a key not in the tree missing", () => {
    let named = 0;
    let reach = 0;
    for (const c of drags(25, 120)) {
      const baseFolded = foldedOf(c.drag.base.folds);
      for (const pane of panesOf(c.tree)) {
        if (pane === c.subject) continue;
        const codes = [{ kind: "swap", at: pane } as const, ...SIDES.map((side) => ({ kind: "beside", at: pane, side }) as const), { kind: "join", at: pane } as const].map(
          (h) => c.drag.after(h).refusal?.code ?? null,
        );
        if (baseFolded.has(pane)) {
          expect(codes, "every pane the base folds is refused folded").toEqual(codes.map(() => "folded"));
          if (c.drag.lift.layout.has(pane)) named += 1;
        } else {
          expect(codes.filter((code) => code === "folded" || code === "missing"), "a pane the base draws open is no spine").toEqual([]);
          if (!c.drag.lift.layout.has(pane)) reach += 1;
        }
      }
      expect(c.drag.after({ kind: "swap", at: 999 }).refusal, "a key not in the tree is missing").toEqual({ code: "missing" });
    }
    expect(named, "the named case: open at the lift, folded in the base").toBeGreaterThan(10);
    expect(reach, "folded at the lift, open in the base: a target on the base").toBeGreaterThan(50);
  });

  it("the named case on the lift basis: a target whose every place is refused folded", () => {
    let seen = 0;
    for (const c of drags(26, 120)) {
      const baseFolded = foldedOf(c.drag.base.folds);
      const named = [...c.drag.lift.layout.keys()].filter((k) => k !== c.subject && baseFolded.has(k));
      if (!named.length) continue;
      const hit = c.drag.hit("lift");
      for (const pane of named) {
        const body = hit.targets.find((t) => t.id === `pane:${pane}`);
        expect(body?.at, "named case target on the lift basis").toBe(pane);
        const r = c.drag.lift.layout.get(pane)!;
        expect(hit.placeAt({ x: r.x + r.width / 2, y: r.y + r.height / 2 }), "named case target: no place").toBeNull();
        expect(c.drag.hit("base").targets.some((t) => t.at === pane), "named case: no target on the base basis").toBe(false);
        seen += 1;
      }
    }
    expect(seen, "named case targets").toBeGreaterThan(10);
  });

  it("partner may fold: no room codes under a fold, and a pane dropped beside or swapped may fold", () => {
    let partnerFolds = 0;
    let fits = 0;
    for (const c of drags(27, 120)) {
      for (const h of heldOf(c.tree, c.subject)) {
        const a = c.drag.after(h);
        const code = a.refusal?.code;
        expect(code === "room-along" || code === "room-across", "partner may fold: no room codes under a fold").toBe(false);
        if (code === "fit") fits += 1;
        if (a.refusal === null && h.kind !== "home" && foldedOf(a.folds).has(h.at)) partnerFolds += 1;
      }
    }
    expect(partnerFolds, "partner may fold: accepted with the partner folded").toBeGreaterThan(500);
    expect(fits, "fit refusals").toBeGreaterThan(500);
  });

  it("a subject folded at the lift: its lift rect is its spine segment, no home, and it opens on an accepted place", () => {
    let folded = 0;
    for (const c of drags(28, 160)) {
      const spine = c.drag.lift.spines.get(c.subject);
      if (!spine) {
        if (c.drag.lift.layout.has(c.subject)) expect(c.drag.home, "home: the lift rect of an open subject").toEqual(c.drag.lift.layout.get(c.subject));
        continue;
      }
      folded += 1;
      expect(c.drag.home, "home null for a folded subject").toBeNull();
      expect(c.drag.hit("lift").home, "home null for a folded subject: the hit").toBeNull();
      expect(c.drag.after({ kind: "home" }).landing, "a folded subject's lift rect: its spine segment").toEqual(spine);
      for (const a of accepted(c)) expect(a.opened, "opened: the subject carried in").toContain(c.subject);
    }
    expect(folded, "subjects folded at the lift").toBeGreaterThan(80);
  });

  it("a subject folded at the lift: no place reads home, and every accepted place lands it open", () => {
    // A drop of a pane carried in opens it, even where the layout looks as at the lift: no place is home for it.
    let points = 0;
    for (const c of drags(30, 120)) {
      if (!c.drag.lift.spines.has(c.subject)) continue;
      for (const basis of ["lift", "base"] as const) {
        const hit = c.drag.hit(basis);
        for (const t of hit.targets) {
          for (const [fx, fy] of [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9], [0.95, 0.95]] as const) {
            const p = { x: t.hit.x + t.hit.width * fx, y: t.hit.y + t.hit.height * fy };
            const id = hit.placeAt(p);
            expect(id, "a subject folded at the lift: no place reads home").not.toBe("home");
            if (id === null) continue;
            points += 1;
            const a = c.drag.after(hit.heldOf(id)!);
            expect([a.refusal, a.layout.has(c.subject), a.landing], "a subject folded at the lift: every accepted place lands it open").toEqual([null, true, a.layout.get(c.subject)]);
          }
        }
      }
    }
    expect(points, "places read over a subject folded at the lift").toBeGreaterThan(500);
  });

  it("opened and closed: the panes a change opens and folds against the lift; none for home or a refused place", () => {
    let opened = 0;
    let closed = 0;
    for (const c of drags(29, 80)) {
      const liftFolded = foldedOf(c.drag.lift.folds);
      for (const h of heldOf(c.tree, c.subject)) {
        const a = c.drag.after(h);
        if (a.refusal) {
          expect([a.opened, a.closed], "opened and closed: none for a refused place").toEqual([[], []]);
          continue;
        }
        const folded = foldedOf(a.folds);
        expect(a.opened, "opened and closed: opened").toEqual([...a.layout.keys()].filter((k) => liftFolded.has(k)));
        expect(a.closed, "opened and closed: closed").toEqual([...c.drag.lift.layout.keys()].filter((k) => folded.has(k)));
        opened += a.opened.length;
        closed += a.closed.length;
      }
      expect([c.drag.after({ kind: "home" }).opened, c.drag.after({ kind: "home" }).closed], "opened and closed: none for home").toEqual([[], []]);
    }
    expect([opened > 0, closed > 0], "opened and closed: both seen").toEqual([true, true]);
  });
});

describe("tilingDrag with a fold: by example", () => {
  // Three columns of 300 px floors in 700 px: two stay open, the third is a spine on the right.
  const tree: Node = { id: "root", a: { pane: 0 }, b: { id: "pair", a: { pane: 1 }, b: { pane: 2 }, axis: "x" }, axis: "x" };
  const fold: SplitFold<number> = { floor: () => 300, spine: 14, order: [0, 1, 2] };
  const options: TilingDragOptions<Tree, number> = { ops, area: { x: 0, y: 0, width: 700, height: 400 }, min: 40, gap: 0, fold };

  it("a pane carried in, held as a spine: no home, its spine segment the lift rect, opened at a drop", () => {
    const drag = tilingDrag<Tree, number>({ split: tree }, { kind: "pane", pane: 2 }, options);
    expect([...drag.lift.layout.keys()], "example: the lift draws 0 and 1 open").toEqual([0, 1]);
    expect(drag.home, "example: home null for a folded subject").toBeNull();
    expect(drag.after({ kind: "home" }).landing, "example: the spine segment").toEqual(drag.lift.spines.get(2));
    const a = drag.after({ kind: "beside", at: 0, side: "right" });
    expect(a.refusal, "example: accepted").toBeNull();
    expect(a.order, "example: the subject first").toEqual([2, 0, 1]);
    expect(a.opened, "example: the subject opens").toEqual([2]);
    expect(a.landing, "example: it lands open").toEqual(a.layout.get(2));
    // Beside 1 on its right gives the lift's arrangement, yet opens 2: it is a place, not home.
    const hit = drag.hit("base");
    expect([hit.placeAt({ x: 600, y: 200 }), hit.placeAt({ x: 680, y: 200 })].map((id) => id && hit.heldOf(id)), "example: beside 1, not home").toEqual([
      { kind: "beside", at: 1, side: "right" },
      { kind: "beside", at: 1, side: "right" },
    ]);
  });

  // Stack {1, 11}, 1 shown, beside 2, in 500 px; the host's order names 1 and 2, not 11.
  const stacked: Tree = { split: { axis: "x", a: { pane: 1 }, b: { pane: 2 } }, stacks: [{ id: "s", members: [1, 11], active: 1 }] };
  const stackedOptions = (floor: (key: number) => number, order: readonly number[] = [1, 2]): TilingDragOptions<Tree, number> => ({
    ops,
    area: { x: 0, y: 0, width: 500, height: 400 },
    min: 40,
    fold: { floor: (node) => ("pane" in node ? floor(node.pane) : 300), spine: 14, order },
  });

  it("a tab torn out of a stack leaves its mate in its slot, open as the tab was at the lift", () => {
    const drag = tilingDrag<Tree, number>(stacked, { kind: "pane", pane: 1 }, stackedOptions(() => 300));
    expect([[...drag.lift.layout.keys()], [...drag.lift.spines.keys()]], "torn tab: the lift draws 1 open, 2 folded").toEqual([[1], [2]]);
    expect(drag.base.order, "torn tab: the mate takes the tab's place in the base order").toEqual([1, 11, 2]);
    expect([...drag.base.layout.keys()], "torn tab: the mate open in the base").toEqual([11]);
    expect(drag.hit("lift").targets.some((t) => !t.home && t.at === 11), "torn tab: the slot is a target on the lift basis").toBe(true);
  });

  it("a torn tab's mate the base folds is a target on the lift basis, every place refused folded", () => {
    // 1 (200 px) and 2 (250 px) fit 500 px; the mate (400 px) does not beside 2, which the order names first.
    const drag = tilingDrag<Tree, number>(stacked, { kind: "pane", pane: 1 }, stackedOptions((key) => (key === 11 ? 400 : key === 1 ? 200 : 250), [2, 1]));
    expect([[...drag.lift.layout.keys()], [...drag.base.layout.keys()], [...drag.base.spines.keys()]], "remnant folded: the lift draws 1 and 2, the base 2 and folds 11").toEqual([[1, 2], [2], [11]]);
    const hit = drag.hit("lift");
    const slot = hit.targets.find((t) => !t.home && t.pane === 1);
    expect(slot?.at, "remnant folded: the slot is a target on the lift basis").toBe(11);
    const r = drag.lift.layout.get(1)!;
    expect(hit.placeAt({ x: r.x + r.width / 2, y: r.y + r.height / 2 }), "remnant folded: no place").toBeNull();
    expect(drag.after({ kind: "beside", at: 11, side: "left" }).refusal?.code, "remnant folded: refused folded").toBe("folded");
  });

  it("without a fold the drag's layouts carry no order, spines or folds", () => {
    const { fold: _fold, ...plain } = options;
    const drag = tilingDrag<Tree, number>({ split: tree }, { kind: "pane", pane: 2 }, plain);
    const a = drag.after({ kind: "swap", at: 0 });
    expect([drag.lift.order, drag.base.order, a.order], "without a fold: no order").toEqual([[], [], []]);
    expect([drag.lift.spines.size, drag.lift.folds.length, a.opened, a.closed], "without a fold: nothing folds").toEqual([0, 0, [], []]);
  });
});
