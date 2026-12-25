/**
 * Where an edge's slots land the item (`landingsOn`), and the cuts between them on a bar or a toolbar rail
 * (`cutByLandings`): the places follow one another in the order of their landings, and the one rule `lanes()` cuts its
 * spots by (`aimOrder`) says where one ends and the next begins.
 */
import { EPS, area, type Axis, type Rect } from "@n-uf/placement";
import { SPOT_PITCH, aimOrder, byLanding, zoneIn, type AimPlace } from "../aim";
import { sizeOf } from "../grab";
import type { DockLayout } from "../model";
import { onEdge, slideRange, slideRoom, type SlideEdge } from "../slide";
import { landedLayout } from "./edges";
import { less, type Ctx, type EdgeSpec, type Slot, type Span, type TileRange } from "./model";

/** How an edge's slots land the item, each in the layout its own drop commits. */
interface Landings {
  readonly axis: Axis;
  /** `[start, end]` of a rect along the edge. */
  readonly span: (r: Rect) => Span;
  /** Whether a slot is home's by where it lands: near the item's own place, in another order of the edge's items. */
  readonly nearHome: (s: Slot) => boolean;
  /** Where the slot's drop lands the item: its own rect for home. */
  readonly landingOf: (s: Slot) => Rect | undefined;
  /** The order the slot's drop leaves the edge's shown items in: home's is the order seen. */
  readonly orderOf: (s: Slot) => string;
}

export function landingsOn(c: Ctx, spec: EdgeSpec, halves: boolean): Landings {
  const v = spec.vertical;
  // Where a slot's drop lands the item (its own rect for home, as home's `after` lays it: a movable grower at its natural
  // length): what the aim cuts read.
  const ownRect = landedLayout(c.state, c.now, c.dragged, c.prev).items[c.dragged]?.rect ?? spec.own ?? undefined;
  /** Whether a slot's drop moves another item of the edge from where the lift leaves it (no drop into free room). */
  const movesOthers = (s: Slot): boolean =>
    Object.entries(c.base.items).some(([id, it]) => {
      if (id === c.dragged || it.edge !== spec.id || it.inMenu) return false;
      const now = s.result.layout.items[id];
      return !now || Math.abs(now.rect.x - it.rect.x) > 0.5 || Math.abs(now.rect.y - it.rect.y) > 0.5;
    });
  const span = (r: Rect): Span => (v ? [r.y, r.y + r.height] : [r.x, r.x + r.width]);
  // The order a layout leaves the edge's shown items in (fixed ones too).
  const orderIn = (l: DockLayout): string =>
    Object.entries(l.items)
      .filter(([, it]) => it.edge === spec.id && !it.inMenu && !it.floating && area(it.rect) > EPS)
      .sort(([, p], [, q]) => span(p.rect)[0] - span(q.rect)[0])
      .map(([id]) => id)
      .join(" ");
  const homeOrder = orderIn(c.now);
  // On a bar or a toolbar rail the item's own place is one landing for half a pitch around it (`aimSlack`), as in
  // `lanes()`: a slot landing that near is home's, so away and back to the press point is home. (Not a drop into free
  // room, which moves no other item: that is a sliding spot's there, never home's. Nor one that leaves home's order,
  // the item docked in another zone: it is home's place already, its zone's piece its own.)
  const nearHome = (s: Slot): boolean => {
    if (halves || s.home || !spec.own || !ownRect || c.now.items[c.dragged]?.inMenu) return false;
    const l = s.result.layout.items[c.dragged]?.rect;
    return !!l && Math.abs((v ? l.y : l.x) - (v ? ownRect.y : ownRect.x)) < c.slack && movesOthers(s) && orderIn(s.result.layout) !== homeOrder;
  };
  const landingOf = (s: Slot): Rect | undefined => (s.home || nearHome(s) ? ownRect : s.result.layout.items[c.dragged]?.rect);
  // The order a slot's drop leaves the edge's shown items in: home's is the order seen.
  const orders = new Map<Slot, string>();
  const orderOf = (s: Slot): string => {
    let k = orders.get(s);
    if (k === undefined) orders.set(s, (k = s.home || nearHome(s) ? homeOrder : orderIn(s.result.layout)));
    return k;
  };
  return { axis: v ? "y" : "x", span, nearHome, landingOf, orderOf };
}

/** A slot's stretch along the edge: of its zone's piece to begin with, of the landing cuts once they are made. */
export interface Stretch {
  readonly s: Slot;
  a: number;
  b: number;
}

/**
 * The sliding range a place over free room lies in (`slideRange`), by the order its drop leaves the edge's items in, as
 * `lanes()` slides a spot over a free stretch: its first and last landings, the item at either end, and its length. Null
 * where no zone takes a dock there, where no dock with no space lands between its neighbors (the tiles then read its
 * slots' landings as they are), and where the room is a point (a single start: the dock there is a slot's landing as it
 * is). Read once per generation: the edge's other tiling reads the same range (`Ctx.slideRanges`).
 */
function rangesOn(c: Ctx, spec: EdgeSpec, { axis, span }: Landings, slides: (TileRange & { readonly edge: string })[] | undefined): (order: string) => TileRange | null {
  // The edge as its sliding ranges read it: the one model `lanes()` slides its spots over (`../slide`). Its fixed items
  // are those drawn (`onEdge`, as `lanes()` reads them): one laid out at no size shows nothing a landing could move.
  const drawn = spec.edge ? (c.base.edges[spec.id]?.rect ?? c.now.edges[spec.id]?.rect) : undefined;
  const slideEdge: SlideEdge | null =
    spec.edge && drawn
      ? { state: c.state, dragged: c.dragged, e: spec.edge, axis, base: c.base, drawn, middle: (span(drawn)[0] + span(drawn)[1]) / 2, fixed: onEdge(c.base, spec.id, c.dragged, axis).filter((o) => c.state.items[o.id]?.fixed), prev: c.prev }
      : null;
  const read = (order: string): TileRange | null => {
    const n = neighborsIn(order, c.dragged);
    const ids = order.split(" ");
    const room = n && slideEdge ? slideRoom(slideEdge, n.before, n.after, ids.slice(0, ids.indexOf(c.dragged))) : null;
    const range = room && slideEdge ? slideRange(slideEdge, room, c.slack > 0 ? 2 * c.slack : SPOT_PITCH) : null;
    return room && range && range.to - range.from >= 1 ? { before: n?.before, after: n?.after, from: range.from, to: range.to, w: room.w, first: range.first, last: range.last } : null;
  };
  const ranges = new Map<string, TileRange | null>();
  return (order) => {
    if (ranges.has(order)) return ranges.get(order)!;
    const key = `${spec.id} ${order}`;
    const known = c.slideRanges.get(key);
    const r = known !== undefined ? known : read(order);
    c.slideRanges.set(key, r);
    ranges.set(order, r);
    if (r && slides) slides.push({ edge: spec.id, ...r });
    return r;
  };
}

/** The items either side of `dragged` in an edge's order, or null where it isn't in it. */
function neighborsIn(order: string, dragged: string): { before?: string; after?: string } | null {
  const ids = order.split(" ");
  const k = ids.indexOf(dragged);
  return k < 0 ? null : { ...(k > 0 ? { before: ids[k - 1] } : {}), ...(k + 1 < ids.length ? { after: ids[k + 1] } : {}) };
}

/** A place as the aim reads it, with its slots' stretches and the slots its facing landings are. */
interface Place extends AimPlace {
  readonly run: Stretch[];
  readonly firstSlot: Slot;
  readonly lastSlot: Slot;
}

/**
 * On a bar or a toolbar rail the places are cut by their landings, whatever their zones and pieces (the zone pieces only
 * say which places exist and fit: the room, growth off). Every slot's landing lies in the layout its own drop commits; a
 * place over free room is a sliding spot's (`rangesOn`), whose landings are at the hand over its range. In order of their
 * landings, the places follow one another along the edge, and between two the cut lies halfway between their facing
 * landings (`aimOrder`, as `lanes()` cuts its spots). A place's stretch runs from the cut before it to the cut after it;
 * slots of one place (one order, several zones: which zone a drop over free room docks in) share it by their zone pieces.
 * A place whose landing an earlier place has already is that place's (one landing, one place): it has no stretch, though
 * it stays a stop.
 *
 * Writes each of `stretches`' `a` and `b`. `own`: the item's own interval as home's stretch, when home has a slot here
 * (a cut beside it may hand part of it to the next place). `ends`: the edge as drawn. Every place that fits is added to
 * `lost`: one that ends with no hit (here, or under a pixel once clipped) is a stop all the same (`stops`), and a lost id
 * that a target carries is dropped later.
 */
export function cutByLandings(c: Ctx, spec: EdgeSpec, at: Landings, stretches: readonly Stretch[], own: Stretch | null, ends: Span | null, lost: string[], slides?: (TileRange & { readonly edge: string })[]): void {
  const { axis, span, landingOf, nearHome, orderOf } = at;
  const all = own ? [...stretches, own] : [...stretches];
  const rangeOf = rangesOn(c, spec, at, slides);
  // The range a slot's landing lies in (its place's, the item at the same length), if any: its landings are then the
  // range's, at the hand.
  const rangeFor = (s: Slot): TileRange | null => {
    const l = landingOf(s);
    const r = l ? rangeOf(orderOf(s)) : null;
    const [l0, l1] = l ? span(l) : [NaN, NaN];
    return r && Math.abs(l1 - l0 - r.w) <= 1 && l0 >= r.from - 1 && l0 <= r.to + 1 ? r : null;
  };
  const aimed = (s: Slot): AimPlace => {
    const range = rangeFor(s);
    const landing = landingOf(s)!;
    return { first: range?.first ?? landing, last: range?.last ?? landing, home: s.home, beside: s.place.kind === "gap" && s.place.zone === zoneIn(c.base, neighborsIn(orderOf(s), c.dragged)?.before) };
  };
  // (The item in its » menu has no landing along the edge: home is its » entry, which keeps what no place takes.)
  const inMenu = !!c.now.items[c.dragged]?.inMenu;
  const lands = all.filter((r) => (r.s.ok || r.s.home) && !!landingOf(r.s) && !(inMenu && r.s.home));
  const sorted = lands.map((r) => ({ r, aim: aimed(r.s) })).sort((p, q) => byLanding(axis, p.aim, q.aim) || p.r.a - q.r.a);
  // Whether two slots land the item at one rect along the edge.
  const sameAt = (p: Slot, q: Slot): boolean => span(landingOf(p)!).every((x, n) => Math.abs(x - span(landingOf(q)!)[n]!) < 0.5);
  const runs: (typeof sorted)[] = [];
  const dropped: Stretch[] = [];
  for (const x of sorted) {
    const last = runs.at(-1);
    if (last && orderOf(last[0]!.r.s) === orderOf(x.r.s)) {
      last.push(x);
      continue;
    }
    if (runs.some((run) => run.some((y) => !rangeFor(y.r.s) && !rangeFor(x.r.s) && sameAt(y.r.s, x.r.s)))) dropped.push(x.r);
    else runs.push([x]);
  }
  // A place's facing landings: of its slots, the last landing faces the place after it, the first the place before.
  const places = runs.map((run): Place => {
    const first = run.reduce((m, x) => (span(x.aim.first)[0] < span(m.aim.first)[0] ? x : m));
    const last = run.reduce((m, x) => (span(x.aim.last)[1] > span(m.aim.last)[1] ? x : m));
    return { run: run.map((x) => x.r), first: first.aim.first, last: last.aim.last, firstSlot: first.r.s, lastSlot: last.r.s, home: run.some((x) => x.r.s.home), beside: run[0]!.aim.beside };
  });
  // Where the pointer holds the item in a facing landing: the grab in that landing's own form (home's as a drop counts it).
  const heldIn = (r: Rect, s: Slot): number => {
    const laid = s.home || nearHome(s) ? c.own : s.result.layout.items[c.dragged];
    return c.grab(laid ? { ...laid, rect: r } : undefined, sizeOf(r), "lane")[axis];
  };
  // Kept within the edge as drawn, as `lanes()` keeps its cuts within its lane's band. (Not within the places' zone
  // pieces: a cut between two landings may lie over a growing neighbor's slack, which the landings either side reach.)
  const cuts = aimOrder(places, { axis, band: ends ?? [-Infinity, Infinity], slack: c.slack }, (p, end) => (end === "first" ? heldIn(p.first, p.firstSlot) : heldIn(p.last, p.lastSlot)));
  const spans: Span[] = [];
  places.forEach(({ run }, i) => {
    // The place's stretch: from the cut before it to the cut after it (its slots' pieces at the edge's ends).
    const cp = i > 0 ? cuts[i - 1]! : Math.min(...run.map((r) => r.a));
    const cn = i + 1 < places.length ? cuts[i]! : Math.max(...run.map((r) => r.b));
    for (const r of run) [r.a, r.b] = [Math.min(Math.max(r.a, cp), cn), Math.max(Math.min(r.b, cn), cp)];
    // (The own interval is laid as home's own tile, over what its stretch keeps here.)
    const held = run.filter((r) => r.b - r.a > EPS).sort((p, q) => p.a - q.a);
    if (held.length === 0) {
      const one = run.find((r) => r !== own) ?? run[0]!;
      [one.a, one.b] = [cp, Math.max(cp, cn)];
    } else {
      held[0]!.a = cp;
      held.at(-1)!.b = Math.max(cp, cn);
    }
    if (cn - cp > EPS) spans.push([cp, cn]);
  });
  for (const r of dropped) r.a = r.b;
  for (const r of lands) if (r.s.ok && !r.s.home) lost.push(r.s.id);
  // A refused slot's stretch keeps only what no place's stretch takes.
  for (const r of all.filter((x) => !lands.includes(x))) {
    const left = less([[r.a, r.b]], spans).filter(([u, w]) => w - u > EPS);
    [r.a, r.b] = left.length ? left.reduce((m, x) => (x[1] - x[0] > m[1] - m[0] ? x : m)) : [r.a, r.a];
  }
}
