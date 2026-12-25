/** The stops: every place the item lands, in the order menus and the arrow keys take them. */
import { grabKey } from "../grab";
import type { DockLayout, DockState } from "../model";
import { generate } from "./generate";
import type { DockDrop, DockDropOptions } from "./model";

const SIDE_RANK: Record<string, number> = { left: 0, top: 1, bottom: 2, right: 3 };

/**
 * `stops(state, id, options?)`: the places for "Move to ›" and the arrow keys, in reading order (`home` and `none` left
 * out): the left side outer to inner, the top bars, the bottom bars, the right side inner to outer, floating last. Stops
 * are the places; the pointer takes the nearest. So a stop is every place the item lands, the targets and the gaps no
 * pointer reaches (a landing nearer every pointer than theirs: their `hit` is their landing, no part of `targets()`).
 * Its `after` is the move.
 *
 * Remembered per state: a state is an immutable value (every change returns a new one), so the stops of one item of one
 * state with the same options are solved once, and asking again (a menu redrawn, every group's list on each render) costs
 * nothing until the state is another object. The options count by value, `previous` by identity. The list is yours: a
 * new array each call, over the same targets.
 */
export function stops(state: DockState, dragged: string, options: DockDropOptions = {}): DockDrop[] {
  const key = stopsKey(dragged, options);
  let memo = stopsMemo.get(state);
  if (!memo) stopsMemo.set(state, (memo = new Map<string, readonly DockDrop[]>()));
  let list = memo.get(key);
  if (!list) {
    // A state asked about with many different options never holds more than this many lists.
    if (memo.size >= STOPS_PER_STATE) memo.clear();
    memo.set(key, (list = orderedStops(state, dragged, options)));
  }
  return [...list];
}

/** What `stops` has solved, by state object, then by item and options. */
const stopsMemo = new WeakMap<DockState, Map<string, readonly DockDrop[]>>();
const STOPS_PER_STATE = 512;
const layoutIds = new WeakMap<DockLayout, number>();
let nextLayoutId = 0;

/** The item and options as one string: the options by value, `previous` by the identity of its layout. */
function stopsKey(dragged: string, o: DockDropOptions): string {
  let prev: number | null = null;
  if (o.previous) {
    prev = layoutIds.get(o.previous) ?? nextLayoutId++;
    layoutIds.set(o.previous, prev);
  }
  return JSON.stringify([dragged, prev, o.endReach ?? null, o.floatOrient ?? null, o.floatSize ? [o.floatSize.width, o.floatSize.height] : null, o.fresh ?? null, grabKey(o.grab), o.pitch ?? null]);
}

function orderedStops(state: DockState, dragged: string, options: DockDropOptions): DockDrop[] {
  // Every place the item lands, whether or not a pointer reaches it: the targets and the lost gaps' places.
  const g = generate(state, dragged, options);
  const list = [...g.targets, ...(g.places ?? [])].filter((t) => t.place.kind !== "home" && t.place.kind !== "none");
  const sideOf = (t: DockDrop): string => {
    const p = t.place;
    if (p.kind === "float") return "float";
    if (p.kind === "column" || p.kind === "sideBar" || p.kind === "rail" || p.kind === "side") return p.side;
    if (p.kind === "gap") return state.edges.find((e) => e.id === p.edge)?.side ?? "float";
    return "float";
  };
  const key = (t: DockDrop): [number, number, number] => {
    const side = sideOf(t);
    const r = t.slot ?? t.hit;
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const rank = side === "float" ? 4 : SIDE_RANK[side]!;
    return side === "left" ? [rank, cx, cy] : side === "right" ? [rank, -cx, cy] : [rank, cy * (side === "bottom" ? -1 : 1), cx];
  };
  // Two stops at one point of one edge: in the edge's order of places (zone, then index), a place no pointer reaches
  // among the others as if it were a target.
  const ZONE_RANK = { start: 0, center: 1, end: 2 } as const;
  const inEdge = (a: DockDrop, b: DockDrop): number => {
    const p = a.place;
    const q = b.place;
    return p.kind === "gap" && q.kind === "gap" && p.edge === q.edge ? ZONE_RANK[p.zone] - ZONE_RANK[q.zone] || p.at - q.at : 0;
  };
  return list
    .map((t, i) => ({ t, i, k: key(t) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || inEdge(a.t, b.t) || a.i - b.i)
    .map((x) => x.t);
}
