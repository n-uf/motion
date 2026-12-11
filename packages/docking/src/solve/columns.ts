/**
 * Column give-way: while the content is narrower than `contentMin.width` (after the inset and a gutter after each side
 * edge and rail), columns give way a tier at a time: first the columns holding no panel the host declared last
 * (`givesWayLast`), then the ones that do. Within a tier the columns shrink toward their minimum, then fold whole into
 * their side's rail, unkept before kept, the oldest newest use first, the outer first, the left first. A column of the
 * last tier gives nothing while a column of the first tier that can give way is still open. Under `previous`, what
 * gave way stays so while the content still fits, and room coming back unfolds in the reverse of give-way order.
 */
import { EPS, type Rect } from "@n-uf/placement";
import { formCrossMin, formMenu, formSetsCross, type StackForm } from "@n-uf/placement/stack";
import { formsOf, isOutsideInsetSide, isOutsideSideBar, isSideBar, startOf } from "../helpers";
import type { DockEdge, DockState, DockNote } from "../model";
import type { Draft } from "./draft";
import { solveEdge, type EdgeSolve } from "./edge";
import type { Frame } from "./insets";
import { finite, giveWayOrder, holds, px } from "./order";

/**
 * Chrome: a side toolbar edge that never gives way (`isSideBar`, a compact rail included), not a panel column. The one
 * test the chrome floor's allowance and `columnRoom` both read.
 */
const isChrome = (state: DockState, c: Col): boolean => !c.dyn && isSideBar(state, c.edge);

/** One left or right edge as give-way weighs it. */
export interface Col {
  readonly edge: DockEdge;
  readonly side: "left" | "right";
  readonly solved: EdgeSolve;
  readonly width: number;
  readonly min: number;
  readonly visible: readonly string[];
  readonly dyn: boolean;
  readonly hand: boolean;
  readonly kept: boolean;
  /** In the last tier: it holds a panel the host declared last (`givesWayLast`), read as `kept` is (`holds`). */
  readonly last: boolean;
  readonly age: number;
}

/** Give-way's answer: the columns folded by it (in fold order), each other column's width, and how they show. */
export interface GiveWay {
  readonly auto: ReadonlySet<Col>;
  readonly widths: ReadonlyMap<Col, number>;
  readonly excess: number;
  /** In the side's rail: folded by give-way, or by hand and not riding. */
  readonly railed: (c: Col) => boolean;
  /** Riding as title bars over the side's first open column (`handFold: "ride"`). */
  readonly riding: (c: Col) => boolean;
  /** The columns in shrink order. */
  readonly shrinkOrder: readonly Col[];
}

/** The side edges solved at the area's height (`tall`: an edge outside the inset runs into it). */
export function columnsOf(d: Draft, sideEdges: readonly DockEdge[], area: Rect, tall: (edge: DockEdge) => number): Col[] {
  const { state } = d;
  // The declaration, read leniently: anything but a list of strings declares nothing, an id not in the state nothing.
  const declared = new Set(Array.isArray(state.givesWayLast) ? state.givesWayLast.filter((id): id is string => typeof id === "string") : []);
  return sideEdges.map((edge) => {
    const side = edge.side as "left" | "right";
    const solved = solveEdge(state, edge, d.owned.get(edge)!, tall(edge), Math.max(0, area.width), d.prevEdge(edge));
    const width = solved.stack.items.length === 0 ? 0 : Math.min(solved.stack.cross, area.width);
    const visible = d.owned.get(edge)!.filter((id) => !state.items[id]!.closed);
    // A dynamic column, or a static edge that gives way like one (`giveWay`).
    const dyn = (edge.column === true || edge.giveWay === true) && state.rails?.[side] !== undefined && visible.length > 0;
    const forms = (id: string): readonly StackForm[] => formsOf(state.items[id]!, "column");
    const setters = solved.free.items.filter((p) => !formMenu(forms(p.id)[p.form]!) && formSetsCross(forms(p.id)[p.form]!));
    const min = setters.length > 0 ? Math.min(width, Math.max(px(edge.cross.min), ...setters.map((p) => formCrossMin(forms(p.id)[p.form]!)))) : width;
    return {
      edge,
      side,
      solved,
      width,
      min,
      visible,
      dyn,
      hand: dyn && edge.column === true && visible.every((id) => startOf(state.items[id]!, formsOf(state.items[id]!, "column")) > 0),
      kept: holds(state, visible, (item) => item.kept === true),
      last: holds(state, visible, (_, id) => declared.has(id)),
      age: Math.max(-Infinity, ...visible.map((id) => finite(state.items[id]!.used, 0))),
    };
  });
}

/** Which columns fold and how wide the rest are, in `area` (`gutter` after each column and rail). */
export function giveWay(d: Draft, cols: readonly Col[], area: Rect, gutter: number): GiveWay {
  const { state, previous, fresh, opened } = d;
  const ride = state.handFold === "ride";
  const cmin = state.contentMin ? px(state.contentMin.width) : undefined;
  // The chrome floor (`contentMin.chromeWidth`), never above `cmin`; a value that isn't a number is no floor.
  const chromeWidth = state.contentMin?.chromeWidth;
  const floor = cmin !== undefined && typeof chromeWidth === "number" && Number.isFinite(chromeWidth) ? Math.min(cmin, px(chromeWidth)) : undefined;
  // What chrome takes across (it never gives way, so the same in every weighing), and the part of it within the floor's
  // allowance, which `columnRoom` and `content-narrow` leave out.
  const chrome = floor === undefined ? 0 : cols.filter((c) => isChrome(state, c) && c.width > 0).reduce((s, c) => s + c.width + (isOutsideSideBar(state, c.edge) ? 0 : gutter), 0);
  if (floor !== undefined) d.chromeAllowance = Math.min(chrome, cmin! - floor);
  // The columns that can give way (an anchor, a side toolbar bar or compact rail, a static edge without `giveWay`, a
  // column folded whole by hand and a column that shows no item can't), the first tier before the last, each in
  // give-way order. Both sides are one tier.
  const foldOrder = cols
    .filter((c) => c.dyn && !c.hand && c.width > 0)
    .sort((a, b) => Number(a.last) - Number(b.last) || giveWayOrder(a, b) || (a.side === b.side ? 0 : a.side === "left" ? -1 : 1));
  /** Whether a column of the first tier is open in `auto`: then the last tier gives nothing. */
  const firstOpen = (auto: ReadonlySet<Col>): boolean => foldOrder.some((c) => !c.last && !auto.has(c));
  // Under `previous`, the columns that were shrunk shrink first, in the order they did, so ages alone move nothing.
  const shrunkBefore = (previous?.notes ?? []).flatMap((n) => (n.code === "column-shrunk" ? [n.edge] : []));
  const rankOf = (c: Col): number => (shrunkBefore.includes(c.edge.id) ? shrunkBefore.indexOf(c.edge.id) : Infinity);
  const shrinkOrder = foldOrder.map((c, i) => ({ c, i })).sort((a, b) => (rankOf(a.c) === rankOf(b.c) ? a.i - b.i : rankOf(a.c) < rankOf(b.c) ? -1 : 1)).map((x) => x.c);
  const railW = (side: "left" | "right"): number => px(state.rails?.[side]?.width);
  const evaluate = (auto: ReadonlySet<Col>): GiveWay => {
    // Riders ride over an open panel column (never an anchor), every member of a hand-folded column a bar.
    const openOn = (side: "left" | "right"): boolean => cols.some((c) => c.side === side && c.dyn && c.edge.column === true && !c.hand && !auto.has(c) && c.width > 0);
    const riding = (c: Col): boolean => ride && c.hand && openOn(c.side);
    const railed = (c: Col): boolean => c.dyn && (auto.has(c) || (c.hand && !riding(c)));
    const widths = new Map(cols.filter((c) => !railed(c) && !riding(c)).map((c) => [c, c.width]));
    const railSides = (["left", "right"] as const).filter((s) => cols.some((c) => c.side === s && railed(c)));
    let used = 0;
    // An edge outside the inset has no gutter after it (the inset is there).
    for (const [c, w] of widths) used += w > 0 ? w + (isOutsideInsetSide(state, c.edge) ? 0 : gutter) : 0;
    for (const s of railSides) used += railW(s) + gutter;
    // With a chrome floor, the toolbar edges may take the content down to it; the columns alone still leave `cmin`.
    let excess = cmin === undefined ? -Infinity : floor === undefined ? used + cmin - area.width : Math.max(used - chrome + cmin, used + floor) - area.width;
    // The last tier shrinks only once the first has folded.
    const tierOpen = firstOpen(auto);
    for (const c of shrinkOrder) {
      if (excess <= EPS) break;
      if (tierOpen && c.last) continue;
      const w = widths.get(c);
      if (w === undefined) continue;
      const take = Math.min(excess, w - c.min);
      if (take > 0) {
        widths.set(c, w - take);
        excess -= take;
      }
    }
    return { auto, widths, excess, railed, riding, shrinkOrder };
  };
  let auto = new Set<Col>();
  if (cmin !== undefined) {
    // Room that came back unfolds in the reverse of the order the columns folded in (the fold notes' order), one at a
    // time, stopping at the first that can't come back: never by age, so a press can't unfold anything.
    const unfold = (): void => {
      for (const c of [...auto].reverse()) {
        const fewer = new Set([...auto].filter((x) => x !== c));
        if (evaluate(fewer).excess <= EPS) auto = fewer;
        else break;
      }
    };
    if (previous) {
      // What gave way before stays folded, in the order it folded, while the content still fits without it coming back.
      const byId = new Map(foldOrder.map((c) => [c.edge.id, c]));
      // A column with a `fresh` item (or itself `fresh`) is weighed anew, and so is one an item opens into beside items
      // already open there (a request to show it). A column whose items were all closed and open again is not: a closed
      // item is not a removed one, and its column's give-way, kept while it was closed, applies again.
      const anew = (c: Col): boolean =>
        fresh.has(c.edge.id) || c.visible.some((id) => fresh.has(id)) || (c.visible.some((id) => opened.has(id)) && c.visible.some((id) => !opened.has(id)));
      const was = previous.notes.flatMap((n) => ((n.code === "column-folded" || n.code === "kept-folded") && byId.has(n.edge) && !anew(byId.get(n.edge)!) ? [byId.get(n.edge)!] : []));
      // Tiers over `previous`: a column of the last tier stays folded only while every column of the first is folded
      // too (a panel declared since may have left one folded beside an open column), and the last tier's folds are
      // the newest, so room coming back reaches them first.
      const stays = was.some((c) => c.last) && firstOpen(new Set(was)) ? was.filter((c) => !c.last) : was;
      auto = new Set([...stays.filter((c) => !c.last), ...stays.filter((c) => c.last)]);
      if (evaluate(auto).excess <= EPS) unfold();
    }
    // A need for more folds the next in give-way order.
    for (const c of foldOrder) {
      if (evaluate(auto).excess <= EPS) break;
      if (!auto.has(c)) auto = new Set([...auto, c]);
    }
    // A fold can make an earlier one needless (a second column into a rail the first already paid for): unfold to a
    // fixpoint, so solving again from this layout changes nothing.
    for (let size = -1; size !== auto.size; ) {
      size = auto.size;
      unfold();
    }
  }
  return evaluate(auto);
}

/**
 * Whether one panel column at its minimum fits beside the content's minimum: a host's narrow fallback (the sheet)
 * reads it (`columnRoom`, with a `no-column-room` note when not). Anchors and rails don't count: every column, an anchor
 * included, can fold into its rail. A side toolbar bar with an item does: it never folds.
 * With no column edge yet (every panel floating), a side's column template says how narrow its column could be: its
 * `cross.min`, or more where the items it takes need more (their form's least width), as a column holding them would.
 * The question is hypothetical (could one column open?), so it is answered as if that column were open: a column
 * folded whole by hand counts at its open minimum, and the floating items a template takes at their open forms.
 * Every column edge with an item counts, whether its side has a rail or not.
 */
export function columnRoom(d: Draft, cols: readonly Col[], area: Rect, f: Frame): void {
  const { state } = d;
  const cmin = state.contentMin ? px(state.contentMin.width) : undefined;
  const openMin = (ids: readonly string[], least: number): number =>
    Math.max(
      least,
      ...ids.map((id) => {
        const form = formsOf(state.items[id]!, "column")[0];
        return form && formSetsCross(form) ? formCrossMin(form) : 0;
      }),
    );
  const open = cols.filter((c) => c.edge.column === true && c.visible.length > 0).map((c) => (c.hand ? openMin(c.visible, px(c.edge.cross.min)) : c.min));
  const templates = (["left", "right"] as const).flatMap((s) => {
    const t = state.columns?.[s];
    if (!t) return [];
    const takes = Object.values(state.items).filter((it) => !it.fixed && !it.closed && t.accepts.includes(it.kind));
    return [openMin(takes.map((it) => it.id), px(t.cross.min))];
  });
  const colMins = open.length > 0 ? open : templates;
  if (cmin === undefined || colMins.length === 0) return;
  // A side toolbar bar never folds: one that lays out an item takes its width (and the gutter after it, unless it
  // lies outside the inset, which the area already leaves out) from the room a column could have.
  // With a chrome floor, what they take within its allowance doesn't count: a toolbar rail never takes a column's room.
  const allBars = cols.filter((c) => c.width > 0 && isChrome(state, c)).reduce((s, c) => s + c.width + (isOutsideSideBar(state, c.edge) ? 0 : f.gutter), 0);
  const bars = d.chromeAllowance === undefined ? allBars : allBars - Math.min(allBars, d.chromeAllowance);
  // With `insetWhen: "docked"` and nothing docked now, the column that opens brings the inset with it.
  const width = area.width - bars - (state.insetWhen === "docked" && !f.docked ? px(state.inset?.left) + px(state.inset?.right) : 0);
  const need = cmin + Math.min(...colMins) + f.gutter;
  d.columnRoom = width >= need - EPS;
  if (!d.columnRoom) d.notes.push({ code: "no-column-room", width, need });
}

/**
 * The give-way notes: each column shrunk, then each folded, in the order they folded (`previous` unfolds in reverse). A
 * column whose items are all closed keeps its notes from `previous`, at their place in that order: a closed item is not
 * a removed one, and its column's give-way applies again when it opens.
 */
export function giveWayNotes(d: Draft, g: GiveWay, cols: readonly Col[]): void {
  const { state, previous } = d;
  const dormant = new Set(cols.filter((c) => c.visible.length === 0 && (c.edge.column === true || c.edge.giveWay === true) && state.rails?.[c.side] !== undefined).map((c) => c.edge.id));
  const before = previous?.notes ?? [];
  const shrunk = new Map<string, DockNote>();
  for (const c of g.shrinkOrder) {
    const w = g.widths.get(c);
    if (w !== undefined && w < c.width - EPS) shrunk.set(c.edge.id, { code: "column-shrunk", edge: c.edge.id, from: c.width, to: w });
  }
  const folded = new Map<string, DockNote>([...g.auto].map((c) => [c.edge.id, { code: c.kept ? "kept-folded" : "column-folded", edge: c.edge.id }]));
  // Kept notes go where they were in `previous`'s order; the others after them, in their own order.
  const merge = (now: Map<string, DockNote>, kept: (n: DockNote) => boolean): void => {
    const order: DockNote[] = [];
    for (const n of before) {
      const edge = kept(n) && "edge" in n ? n.edge : undefined;
      if (edge === undefined) continue;
      if (dormant.has(edge)) order.push(n);
      else if (now.has(edge)) {
        order.push(now.get(edge)!);
        now.delete(edge);
      }
    }
    d.notes.push(...order, ...now.values());
  };
  // A shrink is no history to keep: a column shrinks again by the usual order when it opens.
  d.notes.push(...shrunk.values());
  merge(folded, (n) => n.code === "column-folded" || n.code === "kept-folded");
}
